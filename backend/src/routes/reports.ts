import { Router, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { adminNames } from "../lib/team";
import { inRange } from "../lib/sql";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { seasonFromQuery, rangeOf } from "../lib/seasons";
import { collectedBySale, owedOn } from "../lib/credit";
import { stockLevels } from "../lib/stock";
import { allCustomers } from "./customers";

/**
 * Whole tables for one year, for the dashboard's exports. The dashboard turns
 * these into CSV itself. (The Reports page reads /summary instead.)
 *
 * GET /api/reports/rows?kind=sales|orders|expenses|collections|stock|b2b|customers&season=N
 * (stock, b2b and customers are not per year: the season is ignored.)
 */
const router = Router();
router.use(requireAuth);

/**
 * GET /api/reports/summary?season=N — what the Reports page shows, added up
 * here so the page loads a few kilobytes rather than every row of the year.
 * Totals come per Kathmandu day, and the page groups days into months, so it
 * can still label months by the English or the Nepali calendar.
 */
router.get("/summary", async (req: AuthRequest, res: Response): Promise<void> => {
  const { season, error } = await seasonFromQuery(req.query.season);
  if (error) {
    res.status(400).json({ error });
    return;
  }
  const range = season ? rangeOf(season) : undefined;
  const day = (column: string) => Prisma.sql`to_char(${Prisma.raw(column)} + interval '345 minutes', 'YYYY-MM-DD')`;

  const [days, groups, [owed]] = await Promise.all([
    prisma.$queryRaw<{ day: string; sales: number; count: number; creditSold: number; collected: number; expenses: number; expenseCount: number }[]>`
      WITH s AS (
        SELECT ${day('"date"')} AS "day", sum("amount") AS "sales", count(*) AS "count",
               coalesce(sum("amount") FILTER (WHERE "paymentMethod" = 'CREDIT'), 0) AS "creditSold"
        FROM "Sale" WHERE "deletedAt" IS NULL AND ${inRange('"date"', range)} GROUP BY 1
      ), c AS (
        SELECT ${day('c."date"')} AS "day", sum(c."amount") AS "collected"
        FROM "CreditCollection" c JOIN "Sale" sa ON sa."id" = c."saleId"
        WHERE c."deletedAt" IS NULL AND sa."deletedAt" IS NULL AND ${inRange('c."date"', range)} GROUP BY 1
      ), e AS (
        SELECT ${day('"date"')} AS "day", sum("amount") AS "expenses", count(*) AS "expenseCount"
        FROM "Expense" WHERE "deletedAt" IS NULL AND ${inRange('"date"', range)} GROUP BY 1
      )
      SELECT "day",
             coalesce(s."sales", 0)::float8 AS "sales", coalesce(s."count", 0)::int AS "count",
             coalesce(s."creditSold", 0)::float8 AS "creditSold",
             coalesce(c."collected", 0)::float8 AS "collected", coalesce(e."expenses", 0)::float8 AS "expenses",
             coalesce(e."expenseCount", 0)::int AS "expenseCount"
      FROM s FULL JOIN c USING ("day") FULL JOIN e USING ("day")
      ORDER BY "day"`,
    prisma.$queryRaw<{ kind: string; name: string; amount: number; qty: number; count: number }[]>`
      SELECT 'product' AS "kind", "product" AS "name", sum("amount")::float8 AS "amount", sum("quantity")::int AS "qty", count(*)::int AS "count"
      FROM "Sale" WHERE "deletedAt" IS NULL AND ${inRange('"date"', range)} GROUP BY "product"
      UNION ALL
      SELECT 'channel', coalesce("channel", ''), sum("amount")::float8, 0, count(*)::int
      FROM "Sale" WHERE "deletedAt" IS NULL AND ${inRange('"date"', range)} GROUP BY coalesce("channel", '')
      UNION ALL
      SELECT 'method', "paymentMethod"::text, sum("amount")::float8, 0, count(*)::int
      FROM "Sale" WHERE "deletedAt" IS NULL AND ${inRange('"date"', range)} GROUP BY "paymentMethod"
      UNION ALL
      SELECT 'category', "category", sum("amount")::float8, 0, count(*)::int
      FROM "Expense" WHERE "deletedAt" IS NULL AND ${inRange('"date"', range)} GROUP BY "category"
      ORDER BY 1, 3 DESC, 2`,
    // Still owed on the year's credit sales (lib/credit.ts: never below zero, to the paisa).
    prisma.$queryRaw<{ owed: number }[]>`
      SELECT coalesce(sum(greatest(0, round((s."amount" - coalesce(c."got", 0))::numeric * 100) / 100)), 0)::float8 AS "owed"
      FROM "Sale" s
      LEFT JOIN (SELECT "saleId", sum("amount") AS "got" FROM "CreditCollection"
                 WHERE "deletedAt" IS NULL GROUP BY "saleId") c ON c."saleId" = s."id"
      WHERE s."deletedAt" IS NULL AND s."paymentMethod" = 'CREDIT' AND ${inRange('s."date"', range)}`,
  ]);

  const of = (kind: string) => groups.filter((g) => g.kind === kind).map(({ kind: _k, ...g }) => g);
  res.json({
    days,
    owed: owed.owed,
    byProduct: of("product"),
    byChannel: of("channel"),
    byMethod: of("method"),
    byCategory: of("category"),
  });
});

router.get("/rows", async (req: AuthRequest, res: Response): Promise<void> => {
  const { kind } = req.query;
  const { season, error } = await seasonFromQuery(req.query.season);
  if (error) {
    res.status(400).json({ error });
    return;
  }
  const range = season ? rangeOf(season) : undefined;
  const admins = await adminNames();
  const by = (id: string | null) => (id ? admins.get(id) ?? null : null);

  switch (kind) {
    case "sales": {
      const sales = await prisma.sale.findMany({
        where: { deletedAt: null, ...(range ? { date: range } : {}) },
        orderBy: { date: "asc" },
        include: { b2bClient: { select: { shopName: true } } },
      });
      const collected = await collectedBySale(sales.filter((s) => s.paymentMethod === "CREDIT").map((s) => s.id));
      res.json(
        sales.map((s) => ({
          id: s.id,
          date: s.date,
          customer: s.customer,
          phone: s.phone,
          shop: s.b2bClient?.shopName ?? null,
          product: s.product,
          quantity: s.quantity,
          amount: s.amount,
          paymentMethod: s.paymentMethod,
          collected: collected.get(s.id) || 0,
          owed: owedOn(s, collected.get(s.id) || 0),
          channel: s.channel,
          description: s.description,
          by: by(s.createdBy),
        })),
      );
      return;
    }
    case "orders": {
      const orders = await prisma.order.findMany({
        where: { deletedAt: null, ...(range ? { createdAt: range } : {}) },
        orderBy: { createdAt: "asc" },
        omit: { paymentProof: true },
      });
      res.json(
        orders.map((o) => ({
          id: o.id,
          date: o.createdAt,
          customer: o.customer,
          phone: o.phone,
          email: o.email,
          address: o.address,
          product: o.product,
          quantity: o.quantity,
          unitPrice: o.unitPrice,
          subtotal: o.subtotal,
          discount: o.discount,
          discountCode: o.discountCode,
          deliveryFee: o.deliveryFee,
          amount: o.amount,
          status: o.status,
          paymentMethod: o.paymentMethod,
          paymentStatus: o.paymentStatus,
          paymentRef: o.paymentRef,
          channel: o.channel,
          inSales: !!o.saleId,
          by: by(o.createdBy),
        })),
      );
      return;
    }
    case "expenses": {
      const expenses = await prisma.expense.findMany({
        where: { deletedAt: null, ...(range ? { date: range } : {}) },
        orderBy: { date: "asc" },
      });
      res.json(
        expenses.map((e) => ({
          id: e.id,
          date: e.date,
          title: e.title,
          category: e.category,
          amount: e.amount,
          description: e.description,
          by: by(e.createdBy),
        })),
      );
      return;
    }
    case "collections": {
      const collections = await prisma.creditCollection.findMany({
        where: { deletedAt: null, sale: { deletedAt: null }, ...(range ? { date: range } : {}) },
        orderBy: { date: "asc" },
        include: { sale: { select: { customer: true, product: true, b2bClient: { select: { shopName: true } } } } },
      });
      res.json(
        collections.map((c) => ({
          id: c.id,
          date: c.date,
          customer: c.sale.customer,
          shop: c.sale.b2bClient?.shopName ?? null,
          product: c.sale.product,
          amount: c.amount,
          method: c.method,
          note: c.note,
          by: by(c.createdBy),
        })),
      );
      return;
    }
    case "stock": {
      res.json(await stockLevels());
      return;
    }
    case "b2b": {
      const clients = await prisma.b2BClient.findMany({ where: { deletedAt: null }, orderBy: { shopName: "asc" } });
      res.json(clients);
      return;
    }
    case "customers": {
      res.json(await allCustomers());
      return;
    }
    default:
      res.status(400).json({ error: "kind must be sales, orders, expenses, collections, stock, b2b or customers" });
  }
});

export default router;
