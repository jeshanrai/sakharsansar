/**
 * Turning the dashboard's date pickers into stored timestamps.
 *
 * The Sales and Expenses forms send a calendar day ("2026-12-12"), and the
 * routes used to store `new Date("2026-12-12")`: midnight UTC, which is 05:45
 * in Kathmandu. A business year starts at the instant the owner closes the
 * last one (see seasons.ts), so a sale entered on the afternoon Year 2 began,
 * dated "today", was stamped earlier that morning and filed under Year 1: it
 * saved, it emailed, and it never appeared in the current year's list
 * (12 Dec 2026).
 *
 * The day is read in Nepal time, because that is the day the person meant:
 * - today            -> the moment it was entered (now)
 * - any other day    -> 12:00 that day in Kathmandu, safely inside the day
 *                       whichever timezone later displays it
 * - a full timestamp -> kept as sent
 * - nothing          -> now
 */
const TZ = "Asia/Kathmandu";
/** Kathmandu is UTC+05:45 all year (no daylight saving). */
const NOON_KTM_AS_UTC = "06:15:00.000Z";
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** The calendar day of an instant in Kathmandu, as YYYY-MM-DD. */
export function kathmanduDay(d: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return d.toLocaleDateString("en-CA", { timeZone: TZ });
}

/**
 * The timestamp to store for a submitted date.
 *
 * `keep` is the record's current timestamp when editing: if the form sends
 * back the same day it already had, nothing moves (re-saving an old sale
 * must not shift it to noon, or across a year boundary).
 */
export function recordDate(input: unknown, keep?: Date | null): Date {
  const now = new Date();
  if (input === undefined || input === null || input === "") return keep ?? now;
  const raw = String(input).trim();

  if (DAY_ONLY.test(raw)) {
    if (keep && kathmanduDay(keep) === raw) return keep;
    if (raw === kathmanduDay(now)) return now;
    return new Date(`${raw}T${NOON_KTM_AS_UTC}`);
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? keep ?? now : parsed;
}
