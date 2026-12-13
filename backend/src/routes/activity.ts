import { Router, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";

/**
 * The change history (lib/audit.ts), newest first.
 *
 * GET /api/activity?entity=&entityId=&adminId=&search=&page=&limit=
 */
const router = Router();
router.use(requireAuth);

router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { entity, entityId, adminId, search, page = "1", limit = "30" } = req.query;
  const take = Math.min(Math.max(Number(limit) || 30, 1), 200);
  const pageNo = Math.max(Number(page) || 1, 1);

  const where: Prisma.AuditLogWhereInput = {};
  if (typeof entity === "string" && entity) where.entity = entity;
  if (typeof entityId === "string" && entityId) where.entityId = entityId;
  if (typeof adminId === "string" && adminId) where.adminId = adminId;
  if (typeof search === "string" && search.trim()) where.summary = { contains: search.trim(), mode: "insensitive" };

  const [logs, total, admins] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { at: "desc" }, skip: (pageNo - 1) * take, take }),
    prisma.auditLog.count({ where }),
    prisma.admin.findMany({ select: { id: true, name: true } }),
  ]);
  const names = new Map(admins.map((a) => [a.id, a.name]));

  res.json({
    logs: logs.map((l) => ({ ...l, adminName: l.adminId ? names.get(l.adminId) ?? null : null })),
    total,
    page: pageNo,
    totalPages: Math.max(1, Math.ceil(total / take)),
    people: admins,
  });
});

export default router;
