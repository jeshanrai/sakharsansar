import { Router, Response } from "express";
import { randomUUID } from "node:crypto";
import prisma from "../lib/prisma";
import { sendSaleNotification } from "../lib/mailer";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { PaymentMethod, Prisma } from "@prisma/client";
import { seasonFromQuery, rangeOf } from "../lib/seasons";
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

  const where: Prisma.SaleWhereInput = { deletedAt: null };
  if (season) where.date = rangeOf(season);
  if (paymentMethod && paymentMethod !== "All" && Object.values(PaymentMethod).includes(paymentMethod as PaymentMethod)) {
    where.paymentMethod = paymentMethod as PaymentMethod;
  }
  if (createdBy && typeof createdBy === "string") where.createdBy = createdBy;
  if (typeof channel === "string" && isChannel(channel)) where.channel = channel;
  if (typeof b2bClientId === "string" && b2bClientId) where.b2bClientId = b2bClientId;

  const include = {
    createdByAdmin: { select: { name: true } },
    updatedByAdmin: { select: { name: true } },
    b2bClient: { select: { id: true, shopName: true, address: true, phone: true } },
  } as const;

  // "Still owed" depends on collections, which the database can't filter on
  // directly: take every credit sale in range, keep the ones with a balance,
  // and page through those.
  if (owed === "1") {
    const credit = await prisma.sale.findMany({
      where: { ...where, paymentMethod: "CREDIT" },
      orderBy: { date: "desc" },
      include,
    });
    const collected = await collectedBySale(credit.map((s) => s.id));
    const open = credit
      .map((s) => ({ ...s, collected: collected.get(s.id) || 0, owed: owedOn(s, collected.get(s.id) || 0) }))
      .filter((s) => s.owed > 0);
    const totalOwed = open.reduce((sum, s) => sum + s.owed, 0);
    res.json({
      sales: open.slice(skip, skip + take),
      total: open.length,
      totalOwed,
      page: pageNo,
      totalPages: Math.max(1, Math.ceil(open.length / take)),
    });
    return;
  }

  const [sales, total] = await Promise.all([
    prisma.sale.findMany({ where, orderBy: { date: "desc" }, skip, take, include }),
    prisma.sale.count({ where }),
  ]);
  const collected = await collectedBySale(sales.filter((s) => s.paymentMethod === "CREDIT").map((s) => s.id));

  res.json({
    sales: sales.map((s) => ({ ...s, collected: collected.get(s.id) || 0, owed: owedOn(s, collected.get(s.id) || 0) })),
    total,
    page: pageNo,
    totalPages: Math.ceil(total / take),
  });
});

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
