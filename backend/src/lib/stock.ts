import prisma from "./prisma";
import { cached, forget } from "./cache";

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
/** Read by the dashboard's minute-by-minute check, so through the cache. */
export async function getStockAlerts(): Promise<Record<string, number>> {
  return { ...(await cached(ALERTS_KEY, loadStockAlerts)) };
}

async function loadStockAlerts(): Promise<Record<string, number>> {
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
  const alerts = await loadStockAlerts();
  if (alertAt === null) delete alerts[product];
  else alerts[product] = alertAt;
  const value = JSON.stringify(alerts);
  await prisma.setting.upsert({
    where: { key: ALERTS_KEY },
    create: { key: ALERTS_KEY, value, updatedBy: adminId },
    update: { value, updatedBy: adminId },
  });
  forget(ALERTS_KEY);
  return alerts;
}

/**
 * One line per product that has stock entries. One query: the dashboard asks
 * for this every minute (low-stock badge), so it costs one round trip, not
 * one per product.
 */
export async function stockLevels(): Promise<StockLine[]> {
  const [rows, alerts] = await Promise.all([
    prisma.$queryRaw<{ product: string; added: number; since: Date; lastEntryAt: Date; sold: number; inOpenOrders: number }[]>`
      WITH e AS (
        SELECT "product", sum("quantity")::int AS "added", min("date") AS "since", max("date") AS "lastEntryAt"
        FROM "StockEntry" WHERE "deletedAt" IS NULL GROUP BY "product"
      )
      SELECT e."product", e."added", e."since", e."lastEntryAt",
        (SELECT coalesce(sum(s."quantity"), 0)::int FROM "Sale" s
          WHERE s."product" = e."product" AND s."deletedAt" IS NULL AND s."date" >= e."since") AS "sold",
        (SELECT coalesce(sum(o."quantity"), 0)::int FROM "Order" o
          WHERE o."product" = e."product" AND o."deletedAt" IS NULL AND o."saleId" IS NULL
            AND o."status" <> 'CANCELLED' AND o."createdAt" >= e."since") AS "inOpenOrders"
      FROM e ORDER BY e."product"`,
    getStockAlerts(),
  ]);

  return rows.map((r) => {
    const onHand = r.added - r.sold;
    const available = onHand - r.inOpenOrders;
    const alertAt = alerts[r.product] ?? null;
    return {
      product: r.product,
      since: r.since.toISOString(),
      added: r.added,
      sold: r.sold,
      onHand,
      inOpenOrders: r.inOpenOrders,
      available,
      alertAt,
      low: alertAt !== null && available <= alertAt,
      lastEntryAt: r.lastEntryAt.toISOString(),
    };
  });
}
