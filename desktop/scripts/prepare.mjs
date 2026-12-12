// Copies in what the desktop build takes from the rest of the repo, so there
// is one source for each: the Prisma schema from backend/, the logo and the
// app icon from the website's public/. Run by `npm run build`.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(desktop, "..");

// 1. Prisma client, generated from the backend's schema. The desktop never
//    migrates: the schema is only read to build the client.
mkdirSync(join(desktop, "prisma"), { recursive: true });
const schema = readFileSync(join(repo, "backend/prisma/schema.prisma"), "utf8");
writeFileSync(
  join(desktop, "prisma/schema.prisma"),
  "// Copied from backend/prisma/schema.prisma by desktop/scripts/prepare.mjs.\n" +
    "// Do not edit here; edit the backend's schema.\n\n" +
    schema,
);
execFileSync(join(desktop, "node_modules/.bin/prisma"), ["generate", "--schema", "prisma/schema.prisma"], {
  cwd: desktop,
  stdio: "inherit",
});

// 2. The one image the dashboard loads by URL.
mkdirSync(join(desktop, "renderer/public"), { recursive: true });
copyFileSync(join(repo, "public/word-logo.svg"), join(desktop, "renderer/public/word-logo.svg"));

// 3. The window and launcher icon, from the site's logo mark. sharp is the
//    website's own dependency, so it is borrowed rather than installed twice.
//    The logo file has a transparent border (the circle fills 80% of it),
//    which made the dock icon visibly smaller than its neighbours. Crop to
//    the circle, then fill 94% of the square, as other app icons do.
const sharp = createRequire(join(repo, "package.json"))("sharp");
mkdirSync(join(desktop, "build"), { recursive: true });
const SIZE = 512;
const MARGIN = 16;
const clear = { r: 0, g: 0, b: 0, alpha: 0 };
const circle = await sharp(join(repo, "public/logo-mark.webp")).trim({ threshold: 10 }).toBuffer();
await sharp(circle)
  .resize(SIZE - 2 * MARGIN, SIZE - 2 * MARGIN, { fit: "contain", background: clear, kernel: "lanczos3" })
  .extend({ top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, background: clear })
  .png()
  .toFile(join(desktop, "build/icon.png"));

console.log("prepare: prisma client, logo and icon ready");
