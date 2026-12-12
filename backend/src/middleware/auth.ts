import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { isRemoved } from "../lib/team";

const JWT_SECRET = process.env.JWT_SECRET || "fallback-secret";

export interface AuthRequest extends Request {
  adminId?: string;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  let id: string;
  try {
    const token = header.slice(7);
    id = (jwt.verify(token, JWT_SECRET) as { id: string }).id;
  } catch {
    res.status(401).json({ error: "Invalid token" });
    return;
  }

  // A token stays valid for 7 days, so removal is checked on every request,
  // not only at login (lib/team.ts).
  if (await isRemoved(id)) {
    res.status(401).json({ error: "This account has been removed from the team." });
    return;
  }

  req.adminId = id;
  next();
}
