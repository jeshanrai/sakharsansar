import { Router, Response } from "express";
import prisma from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { stockLevels, setStockAlert, STOCK_KINDS, type StockKind } from "../lib/stock";
import { recordDate } from "../lib/dates";
import { closedYearRefusal } from "../lib/owner";
import { audit } from "../lib/audit";

/** Stock on hand and the entries behind it. See lib/stock.ts. */
const router = Router();
router.use(requireAuth);

// GET /api/stock — one line per tracked product.
router.get("/", async (_req: AuthRequest, res: Response): Promise<void> => {
  res.json(await stockLevels());
});

// GET /api/stock/entries?product=&page=&limit=
router.get("/entries", async (req: AuthRequest, res: Response): Promise<void> => {
  const { product, page = "1", limit = "20" } = req.query;
  const take = Math.min(Math.max(Number(limit) || 20, 1), 500);
  const pageNo = Math.max(Number(page) || 1, 1);
  const where = { deletedAt: null, ...(typeof product === "string" && product ? { product } : {}) };
  const [entries, total, admins] = await Promise.all([
    prisma.stockEntry.findMany({ where, orderBy: { date: "desc" }, skip: (pageNo - 1) * take, take }),
    prisma.stockEntry.count({ where }),
    prisma.admin.findMany({ select: { id: true, name: true } }),
  ]);
  const names = new Map(admins.map((a) => [a.id, a.name]));
  res.json({
    entries: entries.map((e) => ({ ...e, createdByName: e.createdBy ? names.get(e.createdBy) ?? null : null })),
    total,
    page: pageNo,
    totalPages: Math.max(1, Math.ceil(total / take)),
  });
});

// POST /api/stock/entries — { product, quantity, kind, note?, date? }.
// PRODUCED must add (quantity > 0); ADJUSTED may go either way.
router.post("/entries", async (req: AuthRequest, res: Response): Promise<void> => {
  const { product, quantity, kind, note, date } = req.body ?? {};
  const name = typeof product === "string" ? product.trim().slice(0, 200) : "";
  const qty = Math.trunc(Number(quantity));
  if (!name) {
    res.status(400).json({ error: "Choose the product" });
    return;
  }
  if (!STOCK_KINDS.includes(kind as StockKind)) {
    res.status(400).json({ error: "Say whether stock was made or corrected" });
    return;
  }
  if (!Number.isFinite(qty) || qty === 0 || Math.abs(qty) > 100_000) {
    res.status(400).json({ error: "Enter the number of packs" });
    return;
  }
  if (kind === "PRODUCED" && qty < 0) {
    res.status(400).json({ error: "New stock adds packs; use a correction to take packs off" });
    return;
  }
  const when = recordDate(date);
  const refusal = await closedYearRefusal(req.adminId, [when]);
  if (refusal) {
    res.status(403).json({ error: refusal });
    return;
  }
  const entry = await prisma.stockEntry.create({
    data: {
      product: name,
      quantity: qty,
      kind,
      note: typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null,
      date: when,
      createdBy: req.adminId,
    },
  });
  audit({
    adminId: req.adminId,
    entity: "stock",
    entityId: entry.id,
    action: "create",
    summary: `${kind === "PRODUCED" ? "Stock added" : "Stock corrected"} · ${qty > 0 ? "+" : ""}${qty} × ${name}${entry.note ? ` · ${entry.note}` : ""}`,
  });
  res.status(201).json(entry);
});

// DELETE /api/stock/entries/:id
router.delete("/entries/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const existing = await prisma.stockEntry.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    res.status(404).json({ error: "Entry not found" });
    return;
  }
  const refusal = await closedYearRefusal(req.adminId, [existing.date]);
  if (refusal) {
    res.status(403).json({ error: refusal });
    return;
  }
  await prisma.stockEntry.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: req.adminId } });
  audit({
    adminId: req.adminId,
    entity: "stock",
    entityId: id,
    action: "delete",
    summary: `Stock entry removed · ${existing.quantity > 0 ? "+" : ""}${existing.quantity} × ${existing.product}`,
  });
  res.json({ success: true });
});

// PUT /api/stock/alert — { product, alertAt: number | null }: warn when
// available stock is at or below this many packs.
router.put("/alert", async (req: AuthRequest, res: Response): Promise<void> => {
  const { product, alertAt } = req.body ?? {};
  const name = typeof product === "string" ? product.trim() : "";
  if (!name) {
    res.status(400).json({ error: "Choose the product" });
    return;
  }
  let level: number | null = null;
  if (alertAt !== null && alertAt !== "" && alertAt !== undefined) {
    level = Math.trunc(Number(alertAt));
    if (!Number.isFinite(level) || level < 0) {
      res.status(400).json({ error: "The warning level is a number of packs, 0 or more" });
      return;
    }
  }
  const alerts = await setStockAlert(name, level, req.adminId);
  audit({
    adminId: req.adminId,
    entity: "settings",
    entityId: "stockAlerts",
    action: "update",
    summary: level === null ? `Low-stock warning off for ${name}` : `Low-stock warning for ${name} set to ${level} packs`,
  });
  res.json(alerts);
});

export default router;
