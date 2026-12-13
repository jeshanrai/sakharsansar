/**
 * The API as an Express app, without a server.
 *
 * index.ts listens on it for Render. The desktop app (../../desktop) imports
 * the same app and serves it on 127.0.0.1, so the dashboard on the desktop and
 * the one on the website run exactly the same routes. Anything that reads env
 * at load time (CORS_ORIGINS here, JWT_SECRET in the auth modules, the Prisma
 * client) reads it when this file is first imported, so set env before that.
 */
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth";
import orderRoutes from "./routes/orders";
import expenseRoutes from "./routes/expenses";
import dashboardRoutes from "./routes/dashboard";
import salesRoutes from "./routes/sales";
import enquiryRoutes from "./routes/enquiries";
import b2bRoutes from "./routes/b2b";
import settingsRoutes from "./routes/settings";
import seasonRoutes from "./routes/seasons";
import teamRoutes from "./routes/team";
import stockRoutes from "./routes/stock";
import customerRoutes from "./routes/customers";
import reportRoutes from "./routes/reports";
import activityRoutes from "./routes/activity";

const app = express();
// ── CORS ──────────────────────────────────────────────────────────────
// Allow the production frontend, all Vercel preview deploys, and localhost.
// Extra origins can be added via CORS_ORIGINS env (comma-separated).
const STATIC_ALLOWED = [
  // Official domain — www is canonical, apex is kept for the redirect hop.
  "https://www.sakharsansar.com.np",
  "https://sakharsansar.com.np",
  // Legacy domains, still allowed while old links and redirects drain.
  "https://sakharsansar.com",
  "https://www.sakharsansar.com",
  "https://sakharsansar.vercel.app",
  "http://localhost:3000",
  "http://localhost:3001",
];
const envAllowed = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const ALLOWED_ORIGINS = new Set([...STATIC_ALLOWED, ...envAllowed]);
// Matches any Vercel preview deploy URL for this project (e.g. sakharsansar-abc123.vercel.app)
const VERCEL_PREVIEW = /^https:\/\/sakharsansar-[a-z0-9-]+\.vercel\.app$/;

const corsOptions: cors.CorsOptions = {
  origin(origin, callback) {
    // Allow same-origin / curl / mobile apps (no Origin header)
    if (!origin) return callback(null, true);
    if (ALLOWED_ORIGINS.has(origin) || VERCEL_PREVIEW.test(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS: origin not allowed → ${origin}`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 86400, // cache preflight 24h
};

// cors() responds to OPTIONS preflight automatically because it short-circuits
// when req.method === "OPTIONS". No separate app.options() handler needed.
app.use(cors(corsOptions));

// 2 MB: an order may carry a compressed payment screenshot (≤ ~1.4 MB base64).
app.use(express.json({ limit: "2mb" }));

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/sales", salesRoutes);
app.use("/api/enquiries", enquiryRoutes);
app.use("/api/b2b", b2bRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/seasons", seasonRoutes);
app.use("/api/team", teamRoutes);
app.use("/api/stock", stockRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/activity", activityRoutes);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

export default app;
