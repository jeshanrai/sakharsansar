// Bundles the Electron main process, with the backend's Express app inside
// it, and the preload script. The backend's own dependencies (express, cors,
// jsonwebtoken, bcryptjs, resend) are resolved from backend/node_modules and
// bundled in. The Prisma client stays external: it loads a native query
// engine and is shipped as files under node_modules.
import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");

const common = {
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  sourcemap: "linked",
  logLevel: "info",
  external: ["electron", "@prisma/client", ".prisma/client"],
};

await build({
  ...common,
  entryPoints: [join(desktop, "src/main.ts")],
  outfile: join(desktop, "dist/main.js"),
});

await build({
  ...common,
  entryPoints: [join(desktop, "src/preload.ts")],
  outfile: join(desktop, "dist/preload.js"),
});

mkdirSync(join(desktop, "dist"), { recursive: true });
copyFileSync(join(desktop, "build/icon.png"), join(desktop, "dist/icon.png"));
