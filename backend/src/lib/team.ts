import prisma from "./prisma";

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

export async function readRemoved(): Promise<RemovedAdmin[]> {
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
}

export async function removeAdmin(adminId: string, by?: string): Promise<void> {
  const list = await readRemoved();
  if (list.some((r) => r.adminId === adminId)) return;
  list.push({ adminId, removedAt: new Date().toISOString(), removedBy: by });
  await write(list, by);
}

export async function restoreAdmin(adminId: string, by?: string): Promise<void> {
  const list = await readRemoved();
  await write(list.filter((r) => r.adminId !== adminId), by);
}
