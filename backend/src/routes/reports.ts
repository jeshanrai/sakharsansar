import { Router, Response } from "express";
import prisma from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { seasonFromQuery, rangeOf } from "../lib/seasons";
import { collectedBySale, owedOn } from "../lib/credit";
import { stockLevels } from "../lib/stock";
import { allCustomers } from "./customers";

/**
 * Whole tables for one year, for the dashboard's exports and its Reports
 * page. The dashboard turns these into CSV and month-by-month figures itself,
 * so it can label months by the English or the Nepali calendar.
 *
 * GET /api/reports/rows?kind=sales|orders|expenses|collections|stock|b2b|customers&season=N
 * (stock, b2b and customers are not per year: the season is ignored.)
 */
const router = Router();
router.use(requireAuth);

router.get("/rows", async (req: AuthRequest, res: Response): Promise<void> => {
  const { kind } = req.query;
  const { season, error } = await seasonFromQuery(req.query.season);
  if (error) {
    res.status(400).json({ error });
    return;
  }
  const range = season ? rangeOf(season) : undefined;
  const admins = new Map((await prisma.admin.findMany({ select: { id: true, name: true } })).map((a) => [a.id, a.name]));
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
