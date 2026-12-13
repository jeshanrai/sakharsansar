import { Prisma } from "@prisma/client";
import prisma from "./prisma";

/**
 * The change history behind the dashboard's Activity page.
 *
 * Records keep only who created and last updated them; this keeps every
 * change, with the old and new value of each field that moved. Writing is
 * fire-and-forget like the mailer: a history row that fails to save must
 * never fail the change it describes, so errors are logged, not thrown.
 */

/** { field: [before, after] } */
export type Changes = Record<string, [unknown, unknown]>;

export type AuditEntry = {
  adminId?: string | null;
  entity: "order" | "sale" | "expense" | "b2b" | "enquiry" | "stock" | "collection" | "settings" | "team" | "year";
  entityId?: string | null;
  action: string;
  summary: string;
  changes?: Changes | null;
};

/** Comparable form of a value: dates as ISO strings, absent as null. */
function plain(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (v === undefined) return null;
  return v;
}

/** The fields among `fields` whose value differs between the two records. */
export function diff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: readonly string[],
): Changes | null {
  const out: Changes = {};
  for (const f of fields) {
    const a = plain(before[f]);
    const b = plain(after[f]);
    if (JSON.stringify(a) !== JSON.stringify(b)) out[f] = [a, b];
  }
  return Object.keys(out).length ? out : null;
}

export function audit(entry: AuditEntry): void {
  void prisma.auditLog
    .create({
      data: {
        adminId: entry.adminId ?? null,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        action: entry.action,
        summary: entry.summary.slice(0, 500),
        ...(entry.changes ? { changes: entry.changes as Prisma.InputJsonValue } : {}),
      },
    })
    .catch((err) => {
      console.error(`⚠ Could not save history for ${entry.entity} ${entry.action}:`);
      console.error(err instanceof Error ? err.message : err);
    });
}

/** "Rs. 1,250", as the emails write it. */
export const rs = (n: number) => `Rs. ${Math.round(n || 0).toLocaleString("en-US")}`;
