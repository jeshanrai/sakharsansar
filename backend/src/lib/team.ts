import prisma from "./prisma";
import { cached, forget } from "./cache";

/**
 * Who has been removed from the team.
 *
 * An admin is never deleted: every sale, expense and order they recorded
 * points at their row (createdBy / updatedBy, ON DELETE SET NULL), and
 * deleting it would blank the "By" column on all of their history. Removing
 * someone instead means: they can no longer log in or use an existing token,
 * and the Team page stops listing them in any year where they recorded
 * nothing. Their past years still show them, marked as removed.
 *
 * Kept in one Setting row, like the business years (seasons.ts), so it needs
 * no migration. Restoring someone just drops their entry.
 */
const KEY = "removedAdmins";

export type RemovedAdmin = { adminId: string; removedAt: string; removedBy?: string };

/** Checked on every request (middleware/auth.ts), so read through the cache. */
export async function readRemoved(): Promise<RemovedAdmin[]> {
  return [...(await cached(KEY, loadRemoved))];
}

/** Straight from the database: what changes are based on. */
async function loadRemoved(): Promise<RemovedAdmin[]> {
  try {
    const row = await prisma.setting.findUnique({ where: { key: KEY } });
    if (!row) return [];
    const parsed: unknown = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is RemovedAdmin => !!r && typeof r.adminId === "string" && typeof r.removedAt === "string",
    );
  } catch (err) {
    // Unreadable: treat nobody as removed rather than locking everyone out.
    console.error("⚠ Could not read removed team members:");
    console.error(err instanceof Error ? err.message : err);
    return [];
  }
}

export async function isRemoved(adminId: string): Promise<boolean> {
  return (await readRemoved()).some((r) => r.adminId === adminId);
}

async function write(list: RemovedAdmin[], by?: string): Promise<void> {
  const value = JSON.stringify(list);
  await prisma.setting.upsert({
    where: { key: KEY },
    create: { key: KEY, value, updatedBy: by },
    update: { value, updatedBy: by },
  });
  forget(KEY);
}

export async function removeAdmin(adminId: string, by?: string): Promise<void> {
  const list = await loadRemoved();
  if (list.some((r) => r.adminId === adminId)) return;
  list.push({ adminId, removedAt: new Date().toISOString(), removedBy: by });
  await write(list, by);
}

export async function restoreAdmin(adminId: string, by?: string): Promise<void> {
  const list = await loadRemoved();
  await write(list.filter((r) => r.adminId !== adminId), by);
}

/**
 * Staff names by id, for the "By" column of lists. There are a handful of
 * staff and names don't change from the dashboard, so lists attach them from
 * here instead of joining Admin on every query.
 */
export function adminNames(): Promise<Map<string, string>> {
  return cached("adminNames", async () => {
    const admins = await prisma.admin.findMany({ select: { id: true, name: true } });
    return new Map(admins.map((a) => [a.id, a.name]));
  });
}

/** `{ name }` for a staff id, the shape the dashboard reads; null if unknown. */
export function byName(names: Map<string, string>, id: string | null | undefined): { name: string } | null {
  const name = id ? names.get(id) : undefined;
  return name === undefined ? null : { name };
}
