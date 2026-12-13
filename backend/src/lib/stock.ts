import prisma from "./prisma";

/**
 * Stock on hand, per product, in packs (the unit sales are counted in).
 *
 *   on hand   = stock entries − sales of that product since its first entry
 *   available = on hand − packs in open orders (not cancelled, not yet in sales)
 *
 * Counting starts at a product's first entry: record the opening count once
 * and every sale from then on comes off it. Sales before that are ignored, so
 * starting to track part-way through a year doesn't produce a large negative.
 *
 * Products are matched by name, exactly as the sale or order wrote it. The
 * dashboard's product picker writes the catalogue name, so a sale typed by
 * hand with a different spelling won't come off the stock: a reason to pick.
 */

const ALERTS_KEY = "stockAlerts";

export type StockKind = "PRODUCED" | "ADJUSTED";
export const STOCK_KINDS: StockKind[] = ["PRODUCED", "ADJUSTED"];

export type StockLine = {
  product: string;
  /** First entry: when counting began. */
  since: string;
  added: number;
  sold: number;
  onHand: number;
  inOpenOrders: number;
  available: number;
  /** Warn at or below this many packs; null for no warning. */
  alertAt: number | null;
  low: boolean;
  lastEntryAt: string;
};

/** Low-stock thresholds, { product: packs }. */
export async function getStockAlerts(): Promise<Record<string, number>> {
  try {
    const row = await prisma.setting.findUnique({ where: { key: ALERTS_KEY } });
    if (!row) return {};
    const parsed: unknown = JSON.parse(row.value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = Math.trunc(v);
    }
    return out;
  } catch (err) {
    console.error("⚠ Could not read stock alerts:");
    console.error(err instanceof Error ? err.message : err);
    return {};
  }
}

export async function setStockAlert(product: string, alertAt: number | null, adminId?: string): Promise<Record<string, number>> {
  const alerts = await getStockAlerts();
  if (alertAt === null) delete alerts[product];
  else alerts[product] = alertAt;
  const value = JSON.stringify(alerts);
  await prisma.setting.upsert({
    where: { key: ALERTS_KEY },
    create: { key: ALERTS_KEY, value, updatedBy: adminId },
    update: { value, updatedBy: adminId },
  });
  return alerts;
}

/** One line per product that has stock entries. */
export async function stockLevels(): Promise<StockLine[]> {
  const [entries, alerts] = await Promise.all([
    prisma.stockEntry.groupBy({
      by: ["product"],
      where: { deletedAt: null },
      _sum: { quantity: true },
      _min: { date: true },
      _max: { date: true },
    }),
    getStockAlerts(),
  ]);

  return Promise.all(
    entries.map(async (e) => {
      const since = e._min.date as Date;
      const [sold, open] = await Promise.all([
        prisma.sale.aggregate({
          where: { product: e.product, deletedAt: null, date: { gte: since } },
          _sum: { quantity: true },
        }),
        prisma.order.aggregate({
          where: {
            product: e.product,
            deletedAt: null,
            saleId: null,
            status: { not: "CANCELLED" },
            createdAt: { gte: since },
          },
          _sum: { quantity: true },
        }),
      ]);
      const added = e._sum.quantity || 0;
      const soldQty = sold._sum.quantity || 0;
      const inOpenOrders = open._sum.quantity || 0;
      const onHand = added - soldQty;
      const available = onHand - inOpenOrders;
      const alertAt = alerts[e.product] ?? null;
      return {
        product: e.product,
        since: since.toISOString(),
        added,
        sold: soldQty,
        onHand,
        inOpenOrders,
        available,
        alertAt,
        low: alertAt !== null && available <= alertAt,
        lastEntryAt: (e._max.date as Date).toISOString(),
      };
    }),
  );
}
