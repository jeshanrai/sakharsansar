import { Router, Request, Response } from "express";
import prisma from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { seasonFromQuery, rangeOf, within, type Season } from "../lib/seasons";
import { readRemoved } from "../lib/team";
import { isOwnerEmail } from "../lib/owner";
import { kathmanduMonth, kathmanduMonthStart, kathmanduDayStart, kathmanduWeekday } from "../lib/dates";
import { collectedBySale, owedOn } from "../lib/credit";
import { stockLevels } from "../lib/stock";

const router = Router();

router.use(requireAuth);

/**
 * Every figure here can be asked for one year with `?season=N`. For a closed
 * year, "this month" and the charts end where the year ended, so Year 1 reads
 * as it did on its last day.
 *
 * Months are Kathmandu months (lib/dates.ts), and each chart is one query
 * bucketed here rather than one query per month: Render's free tier and
 * Neon both pay for every round trip.
 */
function yearScope(season: Season | null) {
  const yr = season ? rangeOf(season) : {};
  const now = yr.lt ? new Date(yr.lt.getTime() - 1) : new Date();
  return { yr, now };
}

const SHORT_MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The last `n` Kathmandu months up to `now`, oldest first. */
function lastMonths(now: Date, n: number) {
  const { year, month } = kathmanduMonth(now);
  return Array.from({ length: n }, (_, i) => {
    const m = month - (n - 1 - i);
    const start = kathmanduMonthStart(year, m);
    const { month: mm } = kathmanduMonth(start);
    return { start, end: kathmanduMonthStart(year, m + 1), label: SHORT_MONTH[mm] };
  });
}

/** Index of the bucket an instant falls in, or -1. Buckets are contiguous. */
function bucketOf(buckets: { start: Date; end: Date }[], at: Date): number {
  const t = at.getTime();
  for (let i = 0; i < buckets.length; i++) {
    if (t >= buckets[i].start.getTime() && t < buckets[i].end.getTime()) return i;
  }
  return -1;
}

// GET /api/dashboard/stats
router.get("/stats", async (req: Request, res: Response): Promise<void> => {
  const { season, error } = await seasonFromQuery(req.query.season);
  if (error) {
    res.status(400).json({ error });
    return;
  }
  const { yr, now } = yearScope(season);
  const { year, month } = kathmanduMonth(now);
  const thisMonth = within({ gte: kathmanduMonthStart(year, month) }, season);
  const months = lastMonths(now, 6);
  const chartRange = within({ gte: months[0].start, lt: months[months.length - 1].end }, season);

  const activeOrderFilter = { deletedAt: null, createdAt: yr };
  const activeSaleFilter = { deletedAt: null, date: yr };
  const activeExpenseFilter = { deletedAt: null, date: yr };

  const [
    totalOrders,
    monthlyOrders,
    orderTotals,
    monthlyOrderTotals,
    totalExpenses,
    monthlyExpenses,
    recentOrders,
    recentExpenses,
    ordersByStatus,
    totalSalesAgg,
    monthlySalesAgg,
    recentSales,
    salesByPaymentMethod,
    salesByChannel,
    creditSales,
    collectionsByMethod,
    chartSales,
    chartExpenses,
  ] = await Promise.all([
    prisma.order.count({ where: activeOrderFilter }),
    prisma.order.count({ where: { createdAt: thisMonth, deletedAt: null } }),
    prisma.order.aggregate({ where: activeOrderFilter, _sum: { amount: true, quantity: true } }),
    prisma.order.aggregate({ where: { createdAt: thisMonth, deletedAt: null }, _sum: { amount: true, quantity: true } }),
    prisma.expense.aggregate({ where: activeExpenseFilter, _sum: { amount: true } }),
    prisma.expense.aggregate({ where: { ...activeExpenseFilter, date: thisMonth }, _sum: { amount: true } }),
    prisma.order.findMany({ where: activeOrderFilter, orderBy: { createdAt: "desc" }, take: 5, omit: { paymentProof: true } }),
    prisma.expense.findMany({ where: activeExpenseFilter, orderBy: { date: "desc" }, take: 5 }),
    prisma.order.groupBy({ by: ["status"], where: activeOrderFilter, _count: { id: true } }),
    prisma.sale.aggregate({ where: activeSaleFilter, _sum: { amount: true }, _count: true }),
    prisma.sale.aggregate({ where: { ...activeSaleFilter, date: thisMonth }, _sum: { amount: true }, _count: true }),
    prisma.sale.findMany({
      where: activeSaleFilter,
      orderBy: { date: "desc" },
      take: 5,
      include: { createdByAdmin: { select: { name: true } } },
    }),
    prisma.sale.groupBy({ by: ["paymentMethod"], where: activeSaleFilter, _sum: { amount: true }, _count: { id: true } }),
    prisma.sale.groupBy({ by: ["channel"], where: activeSaleFilter, _sum: { amount: true }, _count: { id: true } }),
    prisma.sale.findMany({ where: { ...activeSaleFilter, paymentMethod: "CREDIT" }, select: { id: true, amount: true, paymentMethod: true } }),
    prisma.creditCollection.groupBy({
      by: ["method"],
      where: { deletedAt: null, sale: { deletedAt: null }, date: yr },
      _sum: { amount: true },
    }),
    prisma.sale.findMany({ where: { deletedAt: null, date: chartRange }, select: { date: true, amount: true } }),
    prisma.expense.findMany({ where: { deletedAt: null, date: chartRange }, select: { date: true, amount: true } }),
  ]);

  const monthlyChart = months.map((m) => ({ month: m.label, revenue: 0, expenses: 0 }));
  for (const s of chartSales) {
    const i = bucketOf(months, s.date);
    if (i >= 0) monthlyChart[i].revenue += s.amount;
  }
  for (const e of chartExpenses) {
    const i = bucketOf(months, e.date);
    if (i >= 0) monthlyChart[i].expenses += e.amount;
  }

  // Money in: cash and online sales, plus credit collected in that form.
  // Credit outstanding: this year's credit sales less what has come in on them.
  const methodSum = (m: string) => salesByPaymentMethod.find((p) => p.paymentMethod === m)?._sum.amount || 0;
  const collectedVia = (m: string) => collectionsByMethod.find((c) => c.method === m)?._sum.amount || 0;
  const collected = await collectedBySale(creditSales.map((s) => s.id));
  const creditAmount = creditSales.reduce((sum, s) => sum + owedOn(s, collected.get(s.id) || 0), 0);

  const totalSalesAmount = totalSalesAgg._sum.amount || 0;
  const monthlySalesAmount = monthlySalesAgg._sum.amount || 0;
  const totalExpenseAmount = totalExpenses._sum.amount || 0;
  const monthlyExpenseAmount = monthlyExpenses._sum.amount || 0;

  res.json({
    totalOrders,
    monthlyOrders,
    totalRevenue: orderTotals._sum.amount || 0,
    monthlyRevenue: monthlyOrderTotals._sum.amount || 0,
    totalQuantitySold: orderTotals._sum.quantity || 0,
    monthlyQuantitySold: monthlyOrderTotals._sum.quantity || 0,
    totalExpenses: totalExpenseAmount,
    monthlyExpenses: monthlyExpenseAmount,
    totalProfit: totalSalesAmount - totalExpenseAmount,
    monthlyProfit: monthlySalesAmount - monthlyExpenseAmount,
    recentOrders,
    recentExpenses,
    ordersByStatus,
    monthlyChart,
    totalSales: totalSalesAmount,
    monthlySales: monthlySalesAmount,
    totalSalesCount: totalSalesAgg._count,
    monthlySalesCount: monthlySalesAgg._count,
    cashInHand: methodSum("CASH") + collectedVia("CASH"),
    moneyInBank: methodSum("ONLINE") + collectedVia("ONLINE"),
    creditAmount,
    creditCollected: collectedVia("CASH") + collectedVia("ONLINE"),
    recentSales,
    salesByPaymentMethod,
    salesByChannel: salesByChannel
      .map((c) => ({ channel: c.channel, amount: c._sum.amount || 0, count: c._count.id }))
      .sort((a, b) => b.amount - a.amount),
  });
});

// GET /api/dashboard/users-stats
router.get("/users-stats", async (req: Request, res: Response): Promise<void> => {
  const { season, error } = await seasonFromQuery(req.query.season);
  if (error) {
    res.status(400).json({ error });
    return;
  }
  const { yr } = yearScope(season);

  const [admins, removed, sales, expenses] = await Promise.all([
    prisma.admin.findMany({ select: { id: true, name: true, email: true } }),
    readRemoved(),
    prisma.sale.groupBy({ by: ["createdBy"], where: { deletedAt: null, date: yr }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.expense.groupBy({ by: ["createdBy"], where: { deletedAt: null, date: yr }, _sum: { amount: true }, _count: { _all: true } }),
  ]);
  const removedIds = new Set(removed.map((r) => r.adminId));
  const salesBy = new Map(sales.map((s) => [s.createdBy, s]));
  const expensesBy = new Map(expenses.map((e) => [e.createdBy, e]));

  const userStats = admins.map((admin) => {
    const s = salesBy.get(admin.id);
    const e = expensesBy.get(admin.id);
    return {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      isOwner: isOwnerEmail(admin.email),
      removed: removedIds.has(admin.id),
      totalSales: s?._sum.amount || 0,
      totalSalesCount: s?._count._all || 0,
      totalExpenses: e?._sum.amount || 0,
      totalExpensesCount: e?._count._all || 0,
    };
  });

  // A removed member is listed only in years where they recorded something,
  // so their history stays visible and later years leave them out.
  res.json(userStats.filter((u) => !u.removed || u.totalSalesCount + u.totalExpensesCount > 0));
});

// GET /api/dashboard/sales-chart — 12 weeks (Sunday to Saturday, Nepal's
// week) or 12 months of sales, oldest first.
router.get("/sales-chart", async (req: Request, res: Response): Promise<void> => {
  const { timeframe = "monthly" } = req.query;
  const { season, error } = await seasonFromQuery(req.query.season);
  if (error) {
    res.status(400).json({ error });
    return;
  }
  const { now } = yearScope(season);

  let buckets: { start: Date; end: Date; label: string }[];
  if (timeframe === "weekly") {
    const thisWeek = kathmanduDayStart(now, -kathmanduWeekday(now));
    buckets = Array.from({ length: 12 }, (_, i) => {
      const start = kathmanduDayStart(thisWeek, -7 * (11 - i));
      const end = kathmanduDayStart(start, 7);
      const label = start.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kathmandu" });
      return { start, end, label };
    });
  } else {
    buckets = lastMonths(now, 12);
  }

  const sales = await prisma.sale.findMany({
    where: { deletedAt: null, date: within({ gte: buckets[0].start, lt: buckets[buckets.length - 1].end }, season) },
    select: { date: true, amount: true },
  });
  const chartData = buckets.map((b) => ({ label: b.label, sales: 0 }));
  for (const s of sales) {
    const i = bucketOf(buckets, s.date);
    if (i >= 0) chartData[i].sales += s.amount;
  }
  res.json(chartData);
});

// GET /api/dashboard/pulse — what needs attention, for the bell and the
// menu badges. Small on purpose: the dashboard asks every minute or so
// while it's open and on screen.
router.get("/pulse", async (_req: Request, res: Response): Promise<void> => {
  const [ordersNeedingAction, pendingOrders, paymentsToVerify, newEnquiries, latestOrder, latestEnquiry, stock] = await Promise.all([
    prisma.order.count({
      where: { deletedAt: null, OR: [{ status: "PENDING" }, { paymentMethod: "FONEPAY", paymentStatus: "PENDING" }] },
    }),
    prisma.order.count({ where: { deletedAt: null, status: "PENDING" } }),
    prisma.order.count({ where: { deletedAt: null, paymentMethod: "FONEPAY", paymentStatus: "PENDING" } }),
    prisma.enquiry.count({ where: { deletedAt: null, status: "NEW" } }),
    prisma.order.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, customer: true } }),
    prisma.enquiry.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, name: true } }),
    stockLevels().catch(() => []),
  ]);
  const lowStock = stock.filter((s) => s.low).map((s) => ({ product: s.product, available: s.available, alertAt: s.alertAt }));
  res.json({ ordersNeedingAction, pendingOrders, paymentsToVerify, newEnquiries, latestOrder, latestEnquiry, lowStock });
});

export default router;
