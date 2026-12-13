import { Prisma } from "@prisma/client";
import type { DateRange } from "./seasons";

/**
 * Pieces for the few raw queries that replace a row of Prisma calls with one
 * round trip (dashboard totals, stock, reports).
 *
 * Dates are stored as `timestamp(3)` holding UTC. A JS Date sent as a query
 * parameter arrives as timestamptz, and comparing the two goes through the
 * session's time zone, which differs between Neon (GMT) and a laptop. So a
 * date goes in as UTC text cast to timestamp: the same on every server.
 */
export function ts(d: Date): Prisma.Sql {
  return Prisma.sql`${d.toISOString().slice(0, 23)}::timestamp(3)`;
}

/** `column` within a range; TRUE when the range is open on both ends. */
export function inRange(column: string, range: DateRange | undefined): Prisma.Sql {
  const col = Prisma.raw(column);
  const parts: Prisma.Sql[] = [];
  if (range?.gte) parts.push(Prisma.sql`${col} >= ${ts(range.gte)}`);
  if (range?.lt) parts.push(Prisma.sql`${col} < ${ts(range.lt)}`);
  return parts.length ? Prisma.join(parts, " AND ") : Prisma.sql`TRUE`;
}

/** "YYYY-MM" of a timestamp column, in Kathmandu (UTC+5:45, no DST). */
export function ktmMonthKey(column: string): Prisma.Sql {
  return Prisma.sql`to_char(${Prisma.raw(column)} + interval '345 minutes', 'YYYY-MM')`;
}

/** The same key for a JS Date, to match rows to buckets. */
export function ktmMonthKeyOf(d: Date): string {
  const k = new Date(d.getTime() + (5 * 60 + 45) * 60 * 1000);
  return `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, "0")}`;
}
