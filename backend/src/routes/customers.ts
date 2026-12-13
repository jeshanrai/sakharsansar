import { Router, Response } from "express";
import prisma from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";

/**
 * Customers, worked out from orders and sales: nothing new is stored.
 *
 * One customer is one phone number (its last ten digits, so +977 98… and
 * 98… match). A sale with no phone is grouped by name instead, which is the
 * best that can be done for a walk-in. An order that was moved to sales is
 * counted once, as its sale; open orders count too, cancelled ones don't.
 * All years.
 */
const router = Router();
router.use(requireAuth);

type Purchase = {
  at: Date;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  amount: number;
  product: string;
  quantity: number;
  channel: string | null;
  shop: string | null;
};

export type Customer = {
  key: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  purchases: number;
  spent: number;
  packs: number;
  firstAt: string;
  lastAt: string;
  channels: string[];
  products: string[];
  shop: string | null;
};

/** A sale as the customer list reads it, with its shop's details when it has one. */
type SaleRow = {
  date: Date;
  customer: string;
  phone: string | null;
  amount: number;
  product: string;
  quantity: number;
  channel: string | null;
  shopName: string | null;
  shopPhone: string | null;
  shopAddress: string | null;
};

const digits = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").slice(-10);

/** Every customer, most recent first. */
export async function allCustomers(): Promise<Customer[]> {
  // One stage: the three reads are independent.
  const [orders, sales, linked] = await Promise.all([
    prisma.order.findMany({
      where: { deletedAt: null, saleId: null, status: { not: "CANCELLED" } },
      select: { createdAt: true, customer: true, phone: true, email: true, address: true, amount: true, product: true, quantity: true, channel: true },
    }),
    // Joined in SQL: a Prisma include would be a second, sequential query.
    prisma.$queryRaw<SaleRow[]>`
      SELECT s."date", s."customer", s."phone", s."amount", s."product", s."quantity", s."channel",
             b."shopName" AS "shopName", b."phone" AS "shopPhone", b."address" AS "shopAddress"
      FROM "Sale" s LEFT JOIN "B2BClient" b ON b."id" = s."b2bClientId"
      WHERE s."deletedAt" IS NULL`,
    // Sales made from an order keep the order's email and address.
    prisma.order.findMany({
      where: { deletedAt: null, saleId: { not: null } },
      select: { phone: true, email: true, address: true, createdAt: true },
    }),
  ]);

  const purchases: Purchase[] = [
    ...orders.map((o) => ({
      at: o.createdAt, name: o.customer, phone: o.phone, email: o.email, address: o.address,
      amount: o.amount, product: o.product, quantity: o.quantity, channel: o.channel, shop: null,
    })),
    ...sales.map((s) => ({
      // A sale to a shop with no number of its own uses the shop's.
      at: s.date, name: s.customer, phone: s.phone || s.shopPhone || null, email: null, address: s.shopAddress,
      amount: s.amount, product: s.product, quantity: s.quantity, channel: s.channel, shop: s.shopName,
    })),
  ];

  const byKey = new Map<string, Purchase[]>();
  for (const p of purchases) {
    const d = digits(p.phone);
    const key = d.length >= 7 ? `tel:${d}` : `name:${p.name.trim().toLowerCase()}`;
    const list = byKey.get(key);
    if (list) list.push(p);
    else byKey.set(key, [p]);
  }
  const contactByPhone = new Map<string, { email: string | null; address: string | null; at: Date }>();
  for (const o of linked) {
    const d = digits(o.phone);
    const prev = contactByPhone.get(d);
    if (d && (!prev || prev.at < o.createdAt)) contactByPhone.set(d, { email: o.email, address: o.address, at: o.createdAt });
  }

  const out: Customer[] = [];
  for (const [key, list] of byKey) {
    list.sort((a, b) => b.at.getTime() - a.at.getTime());
    const latest = list[0];
    const fromOrders = contactByPhone.get(digits(latest.phone));
    out.push({
      key,
      name: latest.name,
      phone: list.find((p) => p.phone)?.phone ?? null,
      email: list.find((p) => p.email)?.email ?? fromOrders?.email ?? null,
      address: list.find((p) => p.address)?.address ?? fromOrders?.address ?? null,
      purchases: list.length,
      spent: list.reduce((s, p) => s + p.amount, 0),
      packs: list.reduce((s, p) => s + p.quantity, 0),
      firstAt: list[list.length - 1].at.toISOString(),
      lastAt: latest.at.toISOString(),
      channels: [...new Set(list.map((p) => p.channel).filter((c): c is string => !!c))],
      products: [...new Set(list.map((p) => p.product))],
      shop: list.find((p) => p.shop)?.shop ?? null,
    });
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

// GET /api/customers?search=&view=all|repeat|lapsed&sort=recent|spent|purchases&page=&limit=
// "lapsed": bought more than once, but not in the last 60 days.
router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { search, view = "all", sort = "recent", page = "1", limit = "20" } = req.query;
  const take = Math.min(Math.max(Number(limit) || 20, 1), 5000);
  const pageNo = Math.max(Number(page) || 1, 1);

  const everyone = await allCustomers();
  let rows = everyone;
  if (typeof search === "string" && search.trim()) {
    const q = search.trim().toLowerCase();
    const qd = q.replace(/\D/g, "");
    rows = rows.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (qd.length >= 3 && digits(c.phone).includes(qd)) ||
        (c.address ?? "").toLowerCase().includes(q) ||
        (c.shop ?? "").toLowerCase().includes(q),
    );
  }
  const lapsedBefore = new Date(Date.now() - 60 * 86_400_000).toISOString();
  if (view === "repeat") rows = rows.filter((c) => c.purchases > 1);
  if (view === "lapsed") rows = rows.filter((c) => c.purchases > 1 && c.lastAt < lapsedBefore);
  if (sort === "spent") rows = [...rows].sort((a, b) => b.spent - a.spent);
  if (sort === "purchases") rows = [...rows].sort((a, b) => b.purchases - a.purchases || b.spent - a.spent);

  const repeat = everyone.filter((c) => c.purchases > 1);
  res.json({
    customers: rows.slice((pageNo - 1) * take, pageNo * take),
    total: rows.length,
    page: pageNo,
    totalPages: Math.max(1, Math.ceil(rows.length / take)),
    stats: {
      customers: everyone.length,
      repeat: repeat.length,
      repeatShare: everyone.length ? repeat.length / everyone.length : 0,
      repeatSpent: repeat.reduce((s, c) => s + c.spent, 0),
      lapsed: repeat.filter((c) => c.lastAt < lapsedBefore).length,
    },
  });
});

export default router;
