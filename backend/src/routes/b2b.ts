import { Router, Response } from "express";
import { randomUUID } from "node:crypto";
import prisma from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { B2BType, Prisma } from "@prisma/client";
import { audit, diff, rs } from "../lib/audit";
import { collectedBySale, owedOn, amountFrom } from "../lib/credit";
import { recordDate } from "../lib/dates";
import { closedYearRefusal } from "../lib/owner";

const router = Router();

// All B2B routes are protected
router.use(requireAuth);

const VALID_TYPES = new Set<B2BType>([
  B2BType.RETAILER,
  B2BType.WHOLESALER,
  B2BType.DISTRIBUTOR,
  B2BType.CAFE_RESTAURANT,
  B2BType.SUPERMARKET,
  B2BType.OTHER,
]);

const CLIENT_FIELDS = ["shopName", "contactPerson", "phone", "altPhone", "email", "type", "address", "mapUrl", "notes"] as const;

/** A shop that bought before but nothing in this many days is "quiet". */
const QUIET_DAYS = 30;

// Trim a string field, returning null when empty so optional fields stay clean.
const clean = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length ? t : null;
};

type ShopTotals = { totalSales: number; salesCount: number; owed: number; lastSaleAt: Date | null };

/**
 * Lifetime totals per shop: what they bought, what they still owe, when they
 * last bought. All years: a debt doesn't end with the business year.
 */
async function shopTotals(): Promise<Map<string, ShopTotals>> {
  // One query: what each shop bought, when it last did, and what its credit
  // sales still owe (amount less collections, never below zero, to the paisa).
  const rows = await prisma.$queryRaw<({ id: string } & ShopTotals)[]>`
    SELECT s."b2bClientId" AS "id",
           sum(s."amount")::float8 AS "totalSales",
           count(*)::int AS "salesCount",
           max(s."date") AS "lastSaleAt",
           coalesce(sum(CASE WHEN s."paymentMethod" = 'CREDIT'
                             THEN greatest(0, round((s."amount" - coalesce(c."got", 0))::numeric * 100) / 100) END), 0)::float8 AS "owed"
    FROM "Sale" s
    LEFT JOIN (SELECT "saleId", sum("amount") AS "got" FROM "CreditCollection"
               WHERE "deletedAt" IS NULL GROUP BY "saleId") c ON c."saleId" = s."id"
    WHERE s."deletedAt" IS NULL AND s."b2bClientId" IS NOT NULL
    GROUP BY s."b2bClientId"`;
  return new Map(rows.map(({ id, ...t }) => [id, t]));
}

const EMPTY: ShopTotals = { totalSales: 0, salesCount: 0, owed: 0, lastSaleAt: null };

// GET /api/b2b — the directory, with each shop's totals.
// Query: type, search, view = all | owing | quiet, sort = recent | owed | lastSale,
// page, limit. The KPI stats cover the whole directory, whatever the filter.
router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { type, search, view = "all", sort = "recent", page = "1", limit = "20" } = req.query;
  const take = Math.min(Math.max(Number(limit) || 20, 1), 500);
  const pageNo = Math.max(Number(page) || 1, 1);

  const where: Prisma.B2BClientWhereInput = { deletedAt: null };
  if (type && VALID_TYPES.has(type as B2BType)) {
    where.type = type as B2BType;
  }
  if (search && typeof search === "string" && search.trim()) {
    const q = search.trim();
    where.OR = [
      { shopName: { contains: q, mode: "insensitive" } },
      { contactPerson: { contains: q, mode: "insensitive" } },
      { address: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
    ];
  }

  // The directory is small (tens to a few hundred shops), so the filters
  // that depend on sales are applied here rather than in SQL.
  // One stage: the filtered shops, every shop's totals, and the whole
  // directory for the summary cards.
  const [all, totals, directory] = await Promise.all([
    prisma.b2BClient.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    shopTotals(),
    prisma.b2BClient.findMany({ where: { deletedAt: null }, select: { id: true, type: true, mapUrl: true } }),
  ]);
  const quietBefore = Date.now() - QUIET_DAYS * 86_400_000;
  const isQuiet = (t: ShopTotals) => t.salesCount > 0 && !!t.lastSaleAt && t.lastSaleAt.getTime() < quietBefore;

  let rows = all.map((c) => ({ ...c, ...(totals.get(c.id) ?? EMPTY) }));
  if (view === "owing") rows = rows.filter((r) => r.owed > 0);
  if (view === "quiet") rows = rows.filter(isQuiet);
  if (sort === "owed") rows.sort((a, b) => b.owed - a.owed);
  if (sort === "lastSale") {
    // Longest since they last bought first; never bought goes last.
    rows.sort((a, b) => (a.lastSaleAt?.getTime() ?? Infinity) - (b.lastSaleAt?.getTime() ?? Infinity));
  }

  const dirTotals = directory.map((c) => totals.get(c.id) ?? EMPTY);

  res.json({
    clients: rows.slice((pageNo - 1) * take, pageNo * take),
    total: rows.length,
    page: pageNo,
    totalPages: Math.max(1, Math.ceil(rows.length / take)),
    stats: {
      total: directory.length,
      retailers: directory.filter((c) => c.type === "RETAILER").length,
      wholesale: directory.filter((c) => c.type === "WHOLESALER" || c.type === "DISTRIBUTOR").length,
      pinned: directory.filter((c) => c.mapUrl).length,
      owedTotal: dirTotals.reduce((s, t) => s + t.owed, 0),
      owing: dirTotals.filter((t) => t.owed > 0).length,
      quiet: dirTotals.filter(isQuiet).length,
      quietDays: QUIET_DAYS,
    },
  });
});

// GET /api/b2b/options — every shop, for the "sold to" picker on a sale.
router.get("/options", async (_req: AuthRequest, res: Response): Promise<void> => {
  const shops = await prisma.b2BClient.findMany({
    where: { deletedAt: null },
    orderBy: { shopName: "asc" },
    select: { id: true, shopName: true, phone: true, address: true, contactPerson: true },
  });
  res.json(shops);
});

// GET /api/b2b/:id/ledger — every sale to the shop and every payment from
// it, oldest first, with the running balance. All years.
router.get("/:id/ledger", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  // Both at once; the sales are simply unused if the shop is gone.
  const [client, sales] = await Promise.all([
    prisma.b2BClient.findFirst({ where: { id, deletedAt: null } }),
    prisma.sale.findMany({
      where: { b2bClientId: id, deletedAt: null },
      orderBy: [{ date: "asc" }, { id: "asc" }],
      include: { collections: { where: { deletedAt: null }, orderBy: { date: "asc" } } },
    }),
  ]);
  if (!client) {
    res.status(404).json({ error: "Shop not found" });
    return;
  }

  type Entry = {
    kind: "sale" | "payment";
    date: Date;
    id: string;
    details: string;
    method: string;
    /** What was bought. */
    charge: number;
    /** What was paid, at the sale or later. */
    paid: number;
    balance: number;
    collectionIds?: string[];
  };
  const entries: Omit<Entry, "balance">[] = [];
  const payments = new Map<string, Omit<Entry, "balance">>();
  for (const s of sales) {
    entries.push({
      kind: "sale",
      date: s.date,
      id: s.id,
      details: `${s.quantity} × ${s.product}${s.description ? ` · ${s.description}` : ""}`,
      method: s.paymentMethod,
      charge: s.amount,
      paid: s.paymentMethod === "CREDIT" ? 0 : s.amount,
    });
    for (const c of s.collections) {
      // One payment spread over several sales shares a batchId: show it once.
      const key = c.batchId ?? c.id;
      const p = payments.get(key);
      if (p) {
        p.paid += c.amount;
        p.collectionIds!.push(c.id);
      } else {
        payments.set(key, {
          kind: "payment",
          date: c.date,
          id: key,
          details: `Payment received${c.note ? ` · ${c.note}` : ""}`,
          method: c.method,
          charge: 0,
          paid: c.amount,
          collectionIds: [c.id],
        });
      }
    }
  }
  entries.push(...payments.values());
  // Oldest first; on the same instant, the sale before the payment for it.
  entries.sort((a, b) => a.date.getTime() - b.date.getTime() || (a.kind === "sale" ? -1 : 1));

  let balance = 0;
  const ledger: Entry[] = entries.map((e) => {
    balance = Math.round((balance + e.charge - e.paid) * 100) / 100;
    return { ...e, balance };
  });
  const totalSales = ledger.reduce((s, e) => s + e.charge, 0);
  const totalPaid = ledger.reduce((s, e) => s + e.paid, 0);

  res.json({ client, entries: ledger, totals: { totalSales, totalPaid, owed: balance, salesCount: sales.length } });
});

// POST /api/b2b/:id/payment — money received from a shop against what it
// owes. Body { amount, method: CASH | ONLINE, date?, note? }. Paid off
// against its credit sales oldest first; refused if more than it owes.
router.post("/:id/payment", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const { amount, method, date, note } = req.body ?? {};

  const client = await prisma.b2BClient.findFirst({ where: { id, deletedAt: null }, select: { shopName: true } });
  if (!client) {
    res.status(404).json({ error: "Shop not found" });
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
  const when = recordDate(date);
  const refusal = await closedYearRefusal(req.adminId, [when]);
  if (refusal) {
    res.status(403).json({ error: refusal });
    return;
  }

  const credit = await prisma.sale.findMany({
    where: { b2bClientId: id, deletedAt: null, paymentMethod: "CREDIT" },
    orderBy: { date: "asc" },
    select: { id: true, amount: true, paymentMethod: true },
  });
  const collected = await collectedBySale(credit.map((s) => s.id));
  const open = credit.map((s) => ({ id: s.id, owed: owedOn(s, collected.get(s.id) || 0) })).filter((s) => s.owed > 0);
  const owedTotal = Math.round(open.reduce((s, x) => s + x.owed, 0) * 100) / 100;
  if (value > owedTotal) {
    res.status(400).json({
      error: owedTotal > 0 ? `${client.shopName} owes ${rs(owedTotal)}; that's the most you can record` : `${client.shopName} owes nothing`,
    });
    return;
  }

  const batchId = randomUUID();
  const memo = typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;
  const plan: { saleId: string; amount: number }[] = [];
  let left = value;
  for (const s of open) {
    if (left <= 0) break;
    const take = Math.min(s.owed, left);
    plan.push({ saleId: s.id, amount: Math.round(take * 100) / 100 });
    left = Math.round((left - take) * 100) / 100;
  }

  await prisma.creditCollection.createMany({
    data: plan.map((p) => ({ ...p, method, date: when, note: memo, batchId, createdBy: req.adminId })),
  });

  audit({
    adminId: req.adminId,
    entity: "collection",
    entityId: batchId,
    action: "create",
    summary: `${rs(value)} received (${method.toLowerCase()}) from ${client.shopName} · ${rs(owedTotal - value)} still owed`,
  });
  res.status(201).json({ batchId, applied: plan, owed: Math.round((owedTotal - value) * 100) / 100 });
});

// POST /api/b2b
router.post("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { shopName, contactPerson, phone, altPhone, email, type, address, mapUrl, notes } = req.body ?? {};

  if (!shopName || !String(shopName).trim() || !phone || !String(phone).trim() || !address || !String(address).trim()) {
    res.status(400).json({ error: "Shop name, phone, and address are required" });
    return;
  }

  const safeType: B2BType = VALID_TYPES.has(type) ? type : B2BType.RETAILER;

  const client = await prisma.b2BClient.create({
    data: {
      shopName: String(shopName).trim(),
      contactPerson: clean(contactPerson),
      phone: String(phone).trim(),
      altPhone: clean(altPhone),
      email: clean(email),
      type: safeType,
      address: String(address).trim(),
      mapUrl: clean(mapUrl),
      notes: clean(notes),
      createdBy: req.adminId,
    },
  });

  audit({ adminId: req.adminId, entity: "b2b", entityId: client.id, action: "create", summary: `Shop added · ${client.shopName} (${client.address})` });
  res.status(201).json(client);
});

// PATCH /api/b2b/:id
router.patch("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const { shopName, contactPerson, phone, altPhone, email, type, address, mapUrl, notes } = req.body ?? {};

  const existing = await prisma.b2BClient.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    res.status(404).json({ error: "Shop not found" });
    return;
  }

  const data: Record<string, unknown> = { updatedBy: req.adminId };
  if (shopName !== undefined) data.shopName = String(shopName).trim();
  if (contactPerson !== undefined) data.contactPerson = clean(contactPerson);
  if (phone !== undefined) data.phone = String(phone).trim();
  if (altPhone !== undefined) data.altPhone = clean(altPhone);
  if (email !== undefined) data.email = clean(email);
  if (type !== undefined && VALID_TYPES.has(type as B2BType)) data.type = type as B2BType;
  if (address !== undefined) data.address = String(address).trim();
  if (mapUrl !== undefined) data.mapUrl = clean(mapUrl);
  if (notes !== undefined) data.notes = clean(notes);

  const client = await prisma.b2BClient.update({ where: { id }, data });

  const changes = diff(existing, client, CLIENT_FIELDS);
  if (changes) {
    audit({ adminId: req.adminId, entity: "b2b", entityId: id, action: "update", summary: `Shop edited · ${client.shopName}`, changes });
  }
  res.json(client);
});

// DELETE /api/b2b/:id — soft delete. Its sales keep pointing at it, so its
// history still reads right in reports.
router.delete("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const existing = await prisma.b2BClient.findFirst({ where: { id, deletedAt: null }, select: { shopName: true } });
  if (!existing) {
    res.status(404).json({ error: "Shop not found" });
    return;
  }
  await prisma.b2BClient.update({
    where: { id },
    data: { deletedAt: new Date(), deletedBy: req.adminId },
  });
  audit({ adminId: req.adminId, entity: "b2b", entityId: id, action: "delete", summary: `Shop removed · ${existing.shopName}` });
  res.json({ success: true });
});

export default router;
