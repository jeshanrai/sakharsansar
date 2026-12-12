import { Router, Response } from "express";
import prisma from "../lib/prisma";
import { sendSaleNotification } from "../lib/mailer";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { PaymentMethod } from "@prisma/client";
import { seasonFromQuery, rangeOf } from "../lib/seasons";
import { isOwner, closedYearRefusal } from "../lib/owner";
import { recordDate } from "../lib/dates";

const router = Router();

// All sales routes are protected
router.use(requireAuth);

// GET /api/sales
router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { paymentMethod, createdBy, season: seasonParam, page = "1", limit = "20" } = req.query;
  const skip = (Number(page) - 1) * Number(limit);

  const { season, error } = await seasonFromQuery(seasonParam);
  if (error) {
    res.status(400).json({ error });
    return;
  }

  const where: Record<string, unknown> = { deletedAt: null };
  if (season) where.date = rangeOf(season);
  if (paymentMethod && paymentMethod !== "All") {
    where.paymentMethod = paymentMethod as PaymentMethod;
  }
  if (createdBy && typeof createdBy === "string") {
    where.createdBy = createdBy;
  }

  const [sales, total] = await Promise.all([
    prisma.sale.findMany({
      where,
      orderBy: { date: "desc" },
      skip,
      take: Number(limit),
      include: {
        createdByAdmin: { select: { name: true } },
        updatedByAdmin: { select: { name: true } },
      },
    }),
    prisma.sale.count({ where }),
  ]);

  res.json({ sales, total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) });
});

// POST /api/sales
router.post("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { customer, phone, product, quantity, amount, paymentMethod, description, date } = req.body;

  if (!customer || !product || !quantity || amount === undefined || !paymentMethod) {
    res.status(400).json({ error: "Customer, product, quantity, amount, and payment method are required" });
    return;
  }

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
      createdBy: req.adminId,
    },
  });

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
  const { customer, phone, product, quantity, amount, paymentMethod, description, date } = req.body;

  const existing = await prisma.sale.findFirst({ where: { id, deletedAt: null }, select: { date: true } });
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

  const data: Record<string, unknown> = { updatedBy: req.adminId };
  if (customer !== undefined) data.customer = customer;
  if (phone !== undefined) data.phone = phone;
  if (product !== undefined) data.product = product;
  if (quantity !== undefined) data.quantity = Number(quantity);
  if (amount !== undefined) data.amount = Number(amount);
  if (paymentMethod !== undefined) data.paymentMethod = paymentMethod;
  if (description !== undefined) data.description = description;
  if (date !== undefined) data.date = when;

  const sale = await prisma.sale.update({
    where: { id },
    data,
  });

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

  await prisma.sale.update({
    where: { id },
    data: {
      deletedAt: new Date(),
      deletedBy: req.adminId,
    },
  });

  res.json({ success: true });
});

export default router;
