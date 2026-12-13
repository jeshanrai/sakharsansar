import { Router, Response } from "express";
import prisma from "../lib/prisma";
import { sendExpenseNotification } from "../lib/mailer";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { seasonFromQuery, rangeOf } from "../lib/seasons";
import { closedYearRefusal } from "../lib/owner";
import { recordDate } from "../lib/dates";
import { audit, rs } from "../lib/audit";

const router = Router();

// All expense routes are protected
router.use(requireAuth);

// GET /api/expenses
router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { category, createdBy, season: seasonParam, page = "1", limit = "20" } = req.query;
  const skip = (Number(page) - 1) * Number(limit);

  const { season, error } = await seasonFromQuery(seasonParam);
  if (error) {
    res.status(400).json({ error });
    return;
  }

  const where: Record<string, unknown> = { deletedAt: null };
  if (season) where.date = rangeOf(season);
  if (category && category !== "All") {
    where.category = category as string;
  }
  if (createdBy && typeof createdBy === "string") {
    where.createdBy = createdBy;
  }

  const [expenses, total] = await Promise.all([
    prisma.expense.findMany({
      where,
      orderBy: { date: "desc" },
      skip,
      take: Number(limit),
    }),
    prisma.expense.count({ where }),
  ]);

  res.json({ expenses, total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) });
});

// POST /api/expenses
router.post("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { title, amount, category, description, date } = req.body;

  if (!title || amount === undefined || !category) {
    res.status(400).json({ error: "Title, amount, and category required" });
    return;
  }

  // "Today" is stored as the moment of entry, not midnight UTC (lib/dates.ts).
  const when = recordDate(date);
  const refusal = await closedYearRefusal(req.adminId, [when]);
  if (refusal) {
    res.status(403).json({ error: refusal });
    return;
  }

  const expense = await prisma.expense.create({
    data: {
      title,
      amount: Number(amount),
      category,
      description: description || null,
      date: when,
      createdBy: req.adminId,
    },
  });
  audit({
    adminId: req.adminId,
    entity: "expense",
    entityId: expense.id,
    action: "create",
    summary: `Expense recorded · ${expense.title} · ${rs(expense.amount)} (${expense.category})`,
  });

  // Notify the shop inbox. Fire-and-forget: the mailer never throws.
  void prisma.admin
    .findUnique({ where: { id: req.adminId }, select: { name: true } })
    .catch(() => null)
    .then((admin) => sendExpenseNotification({
      title: expense.title,
      amount: expense.amount,
      category: expense.category,
      description: expense.description,
      date: expense.date,
      addedBy: admin?.name ?? null,
    }));

  res.status(201).json(expense);
});

// DELETE /api/expenses/:id — soft delete
router.delete("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const existing = await prisma.expense.findFirst({
    where: { id, deletedAt: null },
    select: { date: true, title: true, amount: true, category: true },
  });
  if (!existing) {
    res.status(404).json({ error: "Expense not found" });
    return;
  }
  const refusal = await closedYearRefusal(req.adminId, [existing.date]);
  if (refusal) {
    res.status(403).json({ error: refusal });
    return;
  }
  await prisma.expense.update({
    where: { id },
    data: { deletedAt: new Date(), deletedBy: req.adminId },
  });
  audit({
    adminId: req.adminId,
    entity: "expense",
    entityId: id,
    action: "delete",
    summary: `Expense deleted · ${existing.title} · ${rs(existing.amount)} (${existing.category})`,
  });
  res.json({ success: true });
});

export default router;
