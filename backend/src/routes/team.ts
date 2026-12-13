import { Router, Response } from "express";
import prisma from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { isOwner, isOwnerEmail } from "../lib/owner";
import { removeAdmin, restoreAdmin } from "../lib/team";
import { audit } from "../lib/audit";

/**
 * Removing and restoring team members. Owner only. See lib/team.ts for what
 * "removed" means (no login, no API access, history kept).
 */
const router = Router();
router.use(requireAuth);

async function guard(req: AuthRequest, res: Response): Promise<{ id: string; name: string } | null> {
  if (!(await isOwner(req.adminId))) {
    res.status(403).json({ error: "Only the owner can change who is on the team." });
    return null;
  }
  const id = req.params.id as string;
  const admin = await prisma.admin.findUnique({ where: { id }, select: { id: true, email: true, name: true } });
  if (!admin) {
    res.status(404).json({ error: "Team member not found" });
    return null;
  }
  if (admin.id === req.adminId || isOwnerEmail(admin.email)) {
    res.status(400).json({ error: "The owner cannot be removed." });
    return null;
  }
  return admin;
}

// POST /api/team/:id/remove
router.post("/:id/remove", async (req: AuthRequest, res: Response): Promise<void> => {
  const admin = await guard(req, res);
  if (!admin) return;
  await removeAdmin(admin.id, req.adminId);
  audit({ adminId: req.adminId, entity: "team", entityId: admin.id, action: "remove", summary: `${admin.name} removed from the team` });
  res.json({ success: true });
});

// POST /api/team/:id/restore
router.post("/:id/restore", async (req: AuthRequest, res: Response): Promise<void> => {
  const admin = await guard(req, res);
  if (!admin) return;
  await restoreAdmin(admin.id, req.adminId);
  audit({ adminId: req.adminId, entity: "team", entityId: admin.id, action: "restore", summary: `${admin.name} restored to the team` });
  res.json({ success: true });
});

export default router;
