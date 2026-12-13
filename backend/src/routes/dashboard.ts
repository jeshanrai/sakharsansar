import { Router, Request, Response } from "express";
import prisma from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { seasonFromQuery, rangeOf, within, type Season } from "../lib/seasons";
import { readRemoved, adminNames, byName } from "../lib/team";
import { isOwnerEmail } from "../lib/owner";
import { kathmanduMonth, kathmanduMonthStart, kathmanduDayStart, kathmanduWeekday } from "../lib/dates";
import { stockLevels } from "../lib/stock";
import { ts, inRange, ktmMonthKey, ktmMonthKeyOf } from "../lib/sql";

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

const ORDER_STATUSES = ["PENDING", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"] as const;
/** The one-row result of the Overview's totals query. */
type Totals = {
  orderCount: number; orderMonthCount: number; orderAmount: number; orderMonthAmount: number;
  orderQuantity: number; orderMonthQuantity: number;
  expenseAmount: number; expenseMonthAmount: number;
  saleCount: number; saleAmount: number; saleMonthCount: number; saleMonthAmount: number;
  cashCount: number; cash: number; onlineCount: number; online: number; creditCount: number; credit: number;
  owed: number;
} & Record<(typeof ORDER_STATUSES)[number], number>;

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

// GET /api/dashboard/stats
router.get("/stats", async (req: Request, res: Response): Promise<void> => {
  const { season, error } = await seasonFromQuery(req.query.season);
  if (error) {
    res.status(400).json({ error });
    return;
  }
  const { yr, now } = yearScope(season);
  const { year, month } = kathmanduMonth(now);
  const months = lastMonths(now, 6);
  const chartRange = within({ gte: months[0].start, lt: months[months.length - 1].end }, season);

  const monthStart = kathmanduMonthStart(year, month);

  // One stage of six queries: every one is independent, and the year comes
  // from the cache, so the page costs about one round trip to the database.
  // Sums are done in SQL with FILTER rather than a Prisma call per figure.
  const m = ts(monthStart);
  const [[t], chartRows, groups, recentOrders, recentExpenses, recentSalesRows, names] = await Promise.all([
    // Every total on the page, as one row.
    prisma.$queryRaw<[Totals]>`
      SELECT o.*, e.*, s.*, c.*
      FROM (
        SELECT count(*)::int AS "orderCount",
               count(*) FILTER (WHERE "createdAt" >= ${m})::int AS "orderMonthCount",
               coalesce(sum("amount"), 0)::float8 AS "orderAmount",
               coalesce(sum("amount") FILTER (WHERE "createdAt" >= ${m}), 0)::float8 AS "orderMonthAmount",
               coalesce(sum("quantity"), 0)::float8 AS "orderQuantity",
               coalesce(sum("quantity") FILTER (WHERE "createdAt" >= ${m}), 0)::float8 AS "orderMonthQuantity",
               count(*) FILTER (WHERE "status" = 'PENDING')::int AS "PENDING",
               count(*) FILTER (WHERE "status" = 'CONFIRMED')::int AS "CONFIRMED",
               count(*) FILTER (WHERE "status" = 'SHIPPED')::int AS "SHIPPED",
               count(*) FILTER (WHERE "status" = 'DELIVERED')::int AS "DELIVERED",
               count(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "CANCELLED"
        FROM "Order" WHERE "deletedAt" IS NULL AND ${inRange('"createdAt"', yr)}
      ) o, (
        SELECT coalesce(sum("amount"), 0)::float8 AS "expenseAmount",
               coalesce(sum("amount") FILTER (WHERE "date" >= ${m}), 0)::float8 AS "expenseMonthAmount"
        FROM "Expense" WHERE "deletedAt" IS NULL AND ${inRange('"date"', yr)}
      ) e, (
        SELECT count(*)::int AS "saleCount", coalesce(sum("amount"), 0)::float8 AS "saleAmount",
               count(*) FILTER (WHERE "date" >= ${m})::int AS "saleMonthCount",
               coalesce(sum("amount") FILTER (WHERE "date" >= ${m}), 0)::float8 AS "saleMonthAmount",
               count(*) FILTER (WHERE "paymentMethod" = 'CASH')::int AS "cashCount",
               coalesce(sum("amount") FILTER (WHERE "paymentMethod" = 'CASH'), 0)::float8 AS "cash",
               count(*) FILTER (WHERE "paymentMethod" = 'ONLINE')::int AS "onlineCount",
               coalesce(sum("amount") FILTER (WHERE "paymentMethod" = 'ONLINE'), 0)::float8 AS "online",
               count(*) FILTER (WHERE "paymentMethod" = 'CREDIT')::int AS "creditCount",
               coalesce(sum("amount") FILTER (WHERE "paymentMethod" = 'CREDIT'), 0)::float8 AS "credit"
        FROM "Sale" WHERE "deletedAt" IS NULL AND ${inRange('"date"', yr)}
      ) s, (
        -- Credit outstanding: this year's credit sales less what has come in
        -- on them, each never below zero, to the paisa (lib/credit.ts).
        SELECT coalesce(sum(greatest(0, round((sa."amount" - coalesce(cc."got", 0))::numeric * 100) / 100)), 0)::float8 AS "owed"
        FROM "Sale" sa
        LEFT JOIN (SELECT "saleId", sum("amount") AS "got" FROM "CreditCollection"
                   WHERE "deletedAt" IS NULL GROUP BY "saleId") cc ON cc."saleId" = sa."id"
        WHERE sa."deletedAt" IS NULL AND sa."paymentMethod" = 'CREDIT' AND ${inRange('sa."date"', yr)}
      ) c`,
    prisma.$queryRaw<{ kind: string; month: string; amount: number }[]>`
      SELECT 'sale' AS "kind", ${ktmMonthKey('"date"')} AS "month", sum("amount")::float8 AS "amount"
      FROM "Sale" WHERE "deletedAt" IS NULL AND ${inRange('"date"', chartRange)} GROUP BY 2
      UNION ALL
      SELECT 'expense', ${ktmMonthKey('"date"')}, sum("amount")::float8
      FROM "Expense" WHERE "deletedAt" IS NULL AND ${inRange('"date"', chartRange)} GROUP BY 2`,
    // Sales by channel, and credit collected by how it came in.
    prisma.$queryRaw<{ kind: string; name: string | null; amount: number; count: number }[]>`
      SELECT 'channel' AS "kind", "channel" AS "name", sum("amount")::float8 AS "amount", count(*)::int AS "count"
      FROM "Sale" WHERE "deletedAt" IS NULL AND ${inRange('"date"', yr)} GROUP BY "channel"
      UNION ALL
      SELECT 'collected', c."method"::text, sum(c."amount")::float8, count(*)::int
      FROM "CreditCollection" c JOIN "Sale" s ON s."id" = c."saleId"
      WHERE c."deletedAt" IS NULL AND s."deletedAt" IS NULL AND ${inRange('c."date"', yr)} GROUP BY c."method"`,
    prisma.order.findMany({ where: { deletedAt: null, createdAt: yr }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5, omit: { paymentProof: true } }),
    prisma.expense.findMany({ where: { deletedAt: null, date: yr }, orderBy: [{ date: "desc" }, { id: "desc" }], take: 5 }),
    prisma.sale.findMany({ where: { deletedAt: null, date: yr }, orderBy: [{ date: "desc" }, { id: "desc" }], take: 5 }),
    adminNames(),
  ]);
  const orderTotals = {
    count: t.orderCount, monthCount: t.orderMonthCount, amount: t.orderAmount, monthAmount: t.orderMonthAmount,
    quantity: t.orderQuantity, monthQuantity: t.orderMonthQuantity,
    PENDING: t.PENDING, CONFIRMED: t.CONFIRMED, SHIPPED: t.SHIPPED, DELIVERED: t.DELIVERED, CANCELLED: t.CANCELLED,
  };
  const expenseTotals = { amount: t.expenseAmount, monthAmount: t.expenseMonthAmount };
  const saleTotals = {
    count: t.saleCount, amount: t.saleAmount, monthCount: t.saleMonthCount, monthAmount: t.saleMonthAmount,
    cashCount: t.cashCount, cash: t.cash, onlineCount: t.onlineCount, online: t.online, creditCount: t.creditCount, credit: t.credit,
  };
  const credit = { owed: t.owed };
  const salesByChannel = groups
    .filter((g) => g.kind === "channel")
    .map((g) => ({ channel: g.name, _sum: { amount: g.amount }, _count: { id: g.count } }));
  const collectionsByMethod = groups
    .filter((g) => g.kind === "collected")
    .map((g) => ({ method: g.name, _sum: { amount: g.amount } }));

  const monthlyChart = months.map((m) => ({ month: m.label, revenue: 0, expenses: 0 }));
  const monthIndex = new Map(months.map((m, i) => [ktmMonthKeyOf(m.start), i]));
  for (const r of chartRows) {
    const i = monthIndex.get(r.month);
    if (i === undefined) continue;
    if (r.kind === "sale") monthlyChart[i].revenue += r.amount;
    else monthlyChart[i].expenses += r.amount;
  }

  // The shapes the dashboard already reads (they were Prisma groupBy results).
  const ordersByStatus = ORDER_STATUSES.filter((st) => orderTotals[st] > 0).map((st) => ({
    status: st,
    _count: { id: orderTotals[st] },
  }));
  const salesByPaymentMethod = (
    [
      ["CASH", saleTotals.cashCount, saleTotals.cash],
      ["ONLINE", saleTotals.onlineCount, saleTotals.online],
      ["CREDIT", saleTotals.creditCount, saleTotals.credit],
    ] as const
  )
    .filter(([, count]) => count > 0)
    .map(([paymentMethod, count, amount]) => ({ paymentMethod, _sum: { amount }, _count: { id: count } }));
  const recentSales = recentSalesRows.map((s) => ({ ...s, createdByAdmin: byName(names, s.createdBy) }));

  // Money in: cash and online sales, plus credit collected in that form.
  const collectedVia = (m: string) => collectionsByMethod.find((c) => c.method === m)?._sum.amount || 0;
  const creditAmount = credit.owed;
  const totalExpenses = { _sum: { amount: expenseTotals.amount } };
  const monthlyExpenses = { _sum: { amount: expenseTotals.monthAmount } };
  const totalOrders = orderTotals.count;
  const monthlyOrders = orderTotals.monthCount;
  const totalSalesAgg = { _sum: { amount: saleTotals.amount }, _count: saleTotals.count };
  const monthlySalesAgg = { _sum: { amount: saleTotals.monthAmount }, _count: saleTotals.monthCount };
  const methodSum = (m: "CASH" | "ONLINE") => (m === "CASH" ? saleTotals.cash : saleTotals.online);

  const totalSalesAmount = totalSalesAgg._sum.amount || 0;
  const monthlySalesAmount = monthlySalesAgg._sum.amount || 0;
  const totalExpenseAmount = totalExpenses._sum.amount || 0;
  const monthlyExpenseAmount = monthlyExpenses._sum.amount || 0;

  res.json({
    totalOrders,
    monthlyOrders,
    totalRevenue: orderTotals.amount,
    monthlyRevenue: orderTotals.monthAmount,
    totalQuantitySold: orderTotals.quantity,
    monthlyQuantitySold: orderTotals.monthQuantity,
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

  // Summed per bucket in SQL: twelve numbers come back, not a year of rows.
  // width_bucket gives 1 for [edge 0, edge 1), 2 for the next, and so on.
  const edges = [...buckets.map((b) => b.start), buckets[buckets.length - 1].end];
  const range = within({ gte: edges[0], lt: edges[edges.length - 1] }, season);
  const sums = await prisma.$queryRaw<{ i: number; amount: number }[]>`
    SELECT width_bucket("date", ${edges.map((d) => d.toISOString().slice(0, 23))}::timestamp(3)[])::int AS "i",
           sum("amount")::float8 AS "amount"
    FROM "Sale" WHERE "deletedAt" IS NULL AND ${inRange('"date"', range)}
    GROUP BY 1`;
  const chartData = buckets.map((b) => ({ label: b.label, sales: 0 }));
  for (const { i, amount } of sums) {
    if (i >= 1 && i <= chartData.length) chartData[i - 1].sales += amount;
  }
  res.json(chartData);
});

// GET /api/dashboard/pulse — what needs attention, for the bell and the
// menu badges. Small on purpose: the dashboard asks every minute or so
// while it's open and on screen.
router.get("/pulse", async (_req: Request, res: Response): Promise<void> => {
  const [[counts], newEnquiries, latestOrder, latestEnquiry, stock] = await Promise.all([
    prisma.$queryRaw<{ ordersNeedingAction: number; pendingOrders: number; paymentsToVerify: number }[]>`
      SELECT count(*) FILTER (WHERE "status" = 'PENDING'
                                 OR ("paymentMethod" = 'FONEPAY' AND "paymentStatus" = 'PENDING'))::int AS "ordersNeedingAction",
             count(*) FILTER (WHERE "status" = 'PENDING')::int AS "pendingOrders",
             count(*) FILTER (WHERE "paymentMethod" = 'FONEPAY' AND "paymentStatus" = 'PENDING')::int AS "paymentsToVerify"
      FROM "Order" WHERE "deletedAt" IS NULL`,
    prisma.enquiry.count({ where: { deletedAt: null, status: "NEW" } }),
    prisma.order.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, customer: true } }),
    prisma.enquiry.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, name: true } }),
    stockLevels().catch(() => []),
  ]);
  const lowStock = stock.filter((s) => s.low).map((s) => ({ product: s.product, available: s.available, alertAt: s.alertAt }));
  res.json({ ...counts, newEnquiries, latestOrder, latestEnquiry, lowStock });
});

export default router;
