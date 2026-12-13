import { Router, Response } from "express";
import { randomUUID } from "node:crypto";
import prisma from "../lib/prisma";
import { sendSaleNotification } from "../lib/mailer";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { PaymentMethod, Prisma, type Sale } from "@prisma/client";
import { seasonFromQuery, rangeOf } from "../lib/seasons";
import { adminNames, byName } from "../lib/team";
import { inRange } from "../lib/sql";
import { isOwner, closedYearRefusal } from "../lib/owner";
import { recordDate } from "../lib/dates";
import { audit, diff, rs } from "../lib/audit";
import { channelFrom, isChannel } from "../lib/channels";
import { collectedBySale, owedOn, amountFrom } from "../lib/credit";

const router = Router();

// All sales routes are protected
router.use(requireAuth);

const SALE_FIELDS = [
  "customer", "phone", "product", "quantity", "amount", "paymentMethod", "description", "date", "channel", "b2bClientId",
] as const;

const saleSummary = (s: { customer: string; quantity: number; product: string; amount: number; paymentMethod: string }) =>
  `${s.customer} · ${s.quantity} × ${s.product} · ${rs(s.amount)} ${s.paymentMethod.toLowerCase()}`;

/** A B2B shop id from a request: the id if the shop exists, null to clear, undefined if absent or unknown. */
async function shopFrom(v: unknown): Promise<string | null | undefined> {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string") return undefined;
  const shop = await prisma.b2BClient.findFirst({ where: { id: v, deletedAt: null }, select: { id: true } });
  return shop ? shop.id : undefined;
}

// GET /api/sales
// Filters: paymentMethod, createdBy, channel, b2bClientId, owed=1 (credit
// sales with money still to collect). Each sale carries `collected` and
// `owed`.
router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { paymentMethod, createdBy, channel, b2bClientId, owed, season: seasonParam, page = "1", limit = "20" } = req.query;
  const take = Math.min(Math.max(Number(limit) || 20, 1), 500);
  const pageNo = Math.max(Number(page) || 1, 1);
  const skip = (pageNo - 1) * take;

  const { season, error } = await seasonFromQuery(seasonParam);
  if (error) {
    res.status(400).json({ error });
    return;
  }

  // One query for the page, joined to its shop and to what has been
  // collected, and one for the count, side by side: a single round trip.
  // "Still owed" is the same query with a balance condition, since Prisma
  // can't filter on collections.
  const onlyOwed = owed === "1";
  const conds: Prisma.Sql[] = [Prisma.sql`s."deletedAt" IS NULL`, inRange('s."date"', season ? rangeOf(season) : undefined)];
  if (onlyOwed) {
    conds.push(Prisma.sql`s."paymentMethod" = 'CREDIT'`);
    conds.push(Prisma.sql`round((s."amount" - coalesce(c."got", 0))::numeric * 100) > 0`);
  } else if (typeof paymentMethod === "string" && (Object.values(PaymentMethod) as string[]).includes(paymentMethod)) {
    conds.push(Prisma.sql`s."paymentMethod" = ${paymentMethod}::"PaymentMethod"`);
  }
  if (createdBy && typeof createdBy === "string") conds.push(Prisma.sql`s."createdBy" = ${createdBy}`);
  if (typeof channel === "string" && isChannel(channel)) conds.push(Prisma.sql`s."channel" = ${channel}`);
  if (typeof b2bClientId === "string" && b2bClientId) conds.push(Prisma.sql`s."b2bClientId" = ${b2bClientId}`);
  const from = Prisma.sql`
    FROM "Sale" s
    LEFT JOIN (SELECT "saleId", sum("amount") AS "got" FROM "CreditCollection"
               WHERE "deletedAt" IS NULL GROUP BY "saleId") c ON c."saleId" = s."id"
    LEFT JOIN "B2BClient" b ON b."id" = s."b2bClientId"
    WHERE ${Prisma.join(conds, " AND ")}`;

  const [rows, [agg], names] = await Promise.all([
    prisma.$queryRaw<ListRow[]>`
      SELECT s.*, coalesce(c."got", 0)::float8 AS "got",
             b."id" AS "shopId", b."shopName" AS "shopName", b."address" AS "shopAddress", b."phone" AS "shopPhone"
      ${from}
      ORDER BY s."date" DESC, s."id" DESC
      LIMIT ${take} OFFSET ${skip}`,
    prisma.$queryRaw<[{ total: number; totalOwed: number }]>`
      SELECT count(*)::int AS "total",
             coalesce(sum(CASE WHEN s."paymentMethod" = 'CREDIT'
                               THEN greatest(0, round((s."amount" - coalesce(c."got", 0))::numeric * 100) / 100) END), 0)::float8 AS "totalOwed"
      ${from}`,
    adminNames(),
  ]);

  const sales = rows.map((r) => listed(r, names));
  if (onlyOwed) {
    res.json({
      sales,
      total: agg.total,
      totalOwed: agg.totalOwed,
      page: pageNo,
      totalPages: Math.max(1, Math.ceil(agg.total / take)),
    });
    return;
  }
  res.json({ sales, total: agg.total, page: pageNo, totalPages: Math.ceil(agg.total / take) });
});

/** A row of the list query: the sale, what has been collected on it, and its shop. */
type ListRow = Sale & { got: number; shopId: string | null; shopName: string | null; shopAddress: string | null; shopPhone: string | null };

/** A sale as the list sends it: staff names, its shop, and what has been collected and is still owed. */
function listed(r: ListRow, names: Map<string, string>) {
  const { got, shopId, shopName, shopAddress, shopPhone, ...sale } = r;
  const collected = sale.paymentMethod === "CREDIT" ? got : 0;
  return {
    ...sale,
    createdByAdmin: byName(names, sale.createdBy),
    updatedByAdmin: byName(names, sale.updatedBy),
    b2bClient: shopId ? { id: shopId, shopName, address: shopAddress, phone: shopPhone } : null,
    collected,
    owed: owedOn(sale, collected),
  };
}

// POST /api/sales
router.post("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { customer, phone, product, quantity, amount, paymentMethod, description, date, channel, b2bClientId } = req.body ?? {};

  if (!customer || !product || !quantity || amount === undefined || !paymentMethod) {
    res.status(400).json({ error: "Customer, product, quantity, amount, and payment method are required" });
    return;
  }
  if (!Object.values(PaymentMethod).includes(paymentMethod)) {
    res.status(400).json({ error: "Payment method must be cash, online or credit" });
    return;
  }
  const shopId = await shopFrom(b2bClientId);
  if (b2bClientId && shopId === undefined) {
    res.status(400).json({ error: "That B2B shop no longer exists" });
    return;
  }
  // A sale to a B2B shop is a B2B sale unless staff said otherwise.
  const ch = channelFrom(channel) ?? (shopId ? "B2B" : null);

  // "Today" is stored as the moment of entry, not midnight UTC, so a sale
  // made after a year closes lands in the new year (see lib/dates.ts).
  const when = recordDate(date);
  const refusal = await closedYearRefusal(req.adminId, [when]);
  if (refusal) {
    res.status(403).json({ error: refusal });
    return;
  }

  const sale = await prisma.sale.create({
    data: {
      customer,
      phone: phone || null,
      product,
      quantity: Number(quantity),
      amount: Number(amount),
      paymentMethod: paymentMethod as PaymentMethod,
      description: description || null,
      date: when,
      channel: ch,
      b2bClientId: shopId ?? null,
      createdBy: req.adminId,
    },
  });

  audit({ adminId: req.adminId, entity: "sale", entityId: sale.id, action: "create", summary: `Sale recorded · ${saleSummary(sale)}` });

  // Notify the shop inbox. Fire-and-forget: the mailer never throws.
  void prisma.admin
    .findUnique({ where: { id: req.adminId }, select: { name: true } })
    .catch(() => null)
    .then((admin) => sendSaleNotification({
      customer: sale.customer,
      phone: sale.phone,
      product: sale.product,
      quantity: sale.quantity,
      amount: sale.amount,
      paymentMethod: sale.paymentMethod,
      description: sale.description,
      date: sale.date,
      addedBy: admin?.name ?? null,
    }));

  res.status(201).json(sale);
});

// PATCH /api/sales/:id
router.patch("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const { customer, phone, product, quantity, amount, paymentMethod, description, date, channel, b2bClientId } = req.body ?? {};

  const existing = await prisma.sale.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    res.status(404).json({ error: "Sale not found" });
    return;
  }
  // Same day as before keeps the original timestamp; see lib/dates.ts.
  const when = date !== undefined ? recordDate(date, existing.date) : existing.date;
  // Staff may edit sales, but not into or out of a closed year.
  const refusal = await closedYearRefusal(req.adminId, [existing.date, when]);
  if (refusal) {
    res.status(403).json({ error: refusal });
    return;
  }
  if (paymentMethod !== undefined && !Object.values(PaymentMethod).includes(paymentMethod)) {
    res.status(400).json({ error: "Payment method must be cash, online or credit" });
    return;
  }

  // Money already collected against a credit sale pins it: it can't stop
  // being credit, or drop below what was collected.
  const collected = (await collectedBySale([id])).get(id) || 0;
  if (collected > 0) {
    if (paymentMethod !== undefined && paymentMethod !== "CREDIT") {
      res.status(400).json({ error: `${rs(collected)} has been collected on this credit sale. Remove those collections first, or record the rest as collected.` });
      return;
    }
    if (amount !== undefined && Number(amount) < collected) {
      res.status(400).json({ error: `${rs(collected)} has already been collected; the amount can't be less than that.` });
      return;
    }
  }

  const shopId = await shopFrom(b2bClientId);
  if (b2bClientId && shopId === undefined) {
    res.status(400).json({ error: "That B2B shop no longer exists" });
    return;
  }

  const data: Prisma.SaleUncheckedUpdateInput = { updatedBy: req.adminId };
  if (customer !== undefined) data.customer = customer;
  if (phone !== undefined) data.phone = phone || null;
  if (product !== undefined) data.product = product;
  if (quantity !== undefined) data.quantity = Number(quantity);
  if (amount !== undefined) data.amount = Number(amount);
  if (paymentMethod !== undefined) data.paymentMethod = paymentMethod;
  if (description !== undefined) data.description = description || null;
  if (date !== undefined) data.date = when;
  const ch = channelFrom(channel);
  if (ch !== undefined) data.channel = ch;
  if (shopId !== undefined) data.b2bClientId = shopId;

  const sale = await prisma.sale.update({ where: { id }, data });

  const changes = diff(existing, sale, SALE_FIELDS);
  if (changes) {
    audit({ adminId: req.adminId, entity: "sale", entityId: id, action: "update", summary: `Sale edited · ${saleSummary(sale)}`, changes });
  }
  res.json(sale);
});

// DELETE /api/sales/:id — soft delete, owner only. Staff can edit a sale but
// not remove it.
router.delete("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;

  if (!(await isOwner(req.adminId))) {
    res.status(403).json({ error: "Only the owner can delete sales." });
    return;
  }
  const existing = await prisma.sale.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    res.status(404).json({ error: "Sale not found" });
    return;
  }

  await prisma.sale.update({
    where: { id },
    data: {
      deletedAt: new Date(),
      deletedBy: req.adminId,
    },
  });

  audit({ adminId: req.adminId, entity: "sale", entityId: id, action: "delete", summary: `Sale deleted · ${saleSummary(existing)}` });
  res.json({ success: true });
});

// ── Collecting credit ─────────────────────────────────────────────────

// GET /api/sales/:id/collections — what has been collected on one sale.
router.get("/:id/collections", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const sale = await prisma.sale.findFirst({ where: { id, deletedAt: null }, select: { id: true, amount: true, paymentMethod: true } });
  if (!sale) {
    res.status(404).json({ error: "Sale not found" });
    return;
  }
  const collections = await prisma.creditCollection.findMany({
    where: { saleId: id, deletedAt: null },
    orderBy: { date: "asc" },
  });
  const collected = collections.reduce((sum, c) => sum + c.amount, 0);
  res.json({ collections, collected, owed: owedOn(sale, collected) });
});

// POST /api/sales/:id/collect — record money received on a credit sale.
// Body { amount, method: CASH | ONLINE, date?, note? }. Part payments are
// fine; more than is owed is refused.
router.post("/:id/collect", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const { amount, method, date, note } = req.body ?? {};

  const sale = await prisma.sale.findFirst({ where: { id, deletedAt: null } });
  if (!sale) {
    res.status(404).json({ error: "Sale not found" });
    return;
  }
  if (sale.paymentMethod !== "CREDIT") {
    res.status(400).json({ error: "Only a credit sale has money to collect" });
    return;
  }
  const value = amountFrom(amount);
  if (value === null) {
    res.status(400).json({ error: "Enter the amount received" });
    return;
  }
  if (method !== "CASH" && method !== "ONLINE") {
    res.status(400).json({ error: "Say whether it came in cash or online" });
    return;
  }
  const owed = owedOn(sale, (await collectedBySale([id])).get(id) || 0);
  if (value > owed) {
    res.status(400).json({ error: owed > 0 ? `Only ${rs(owed)} is owed on this sale` : "Nothing is owed on this sale" });
    return;
  }
  const when = recordDate(date);
  const refusal = await closedYearRefusal(req.adminId, [when]);
  if (refusal) {
    res.status(403).json({ error: refusal });
    return;
  }

  const collection = await prisma.creditCollection.create({
    data: {
      saleId: id,
      amount: value,
      method,
      date: when,
      note: typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null,
      batchId: randomUUID(),
      createdBy: req.adminId,
    },
  });

  audit({
    adminId: req.adminId,
    entity: "collection",
    entityId: collection.id,
    action: "create",
    summary: `${rs(value)} collected (${method.toLowerCase()}) from ${sale.customer} · ${rs(owed - value)} still owed`,
  });
  res.status(201).json({ collection, owed: owed - value });
});

// DELETE /api/sales/collections/:id — undo a collection entered by mistake.
// The sale is owed that much again.
router.delete("/collections/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const existing = await prisma.creditCollection.findFirst({
    where: { id, deletedAt: null },
    include: { sale: { select: { customer: true } } },
  });
  if (!existing) {
    res.status(404).json({ error: "Collection not found" });
    return;
  }
  const refusal = await closedYearRefusal(req.adminId, [existing.date]);
  if (refusal) {
    res.status(403).json({ error: refusal });
    return;
  }
  await prisma.creditCollection.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: req.adminId } });
  audit({
    adminId: req.adminId,
    entity: "collection",
    entityId: id,
    action: "delete",
    summary: `Collection of ${rs(existing.amount)} from ${existing.sale.customer} removed`,
  });
  res.json({ success: true });
});

export default router;
