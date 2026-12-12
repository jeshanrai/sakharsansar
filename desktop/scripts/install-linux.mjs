// Installs the packaged app for this user only: no sudo, no AppImage (Ubuntu
// 24.04+ ships without the libfuse2 an AppImage needs). Run by
// `npm run install-app` after electron-builder has made release/linux-unpacked.
//
// The launcher passes --no-sandbox: Ubuntu's AppArmor blocks the user
// namespaces Chromium's sandbox needs unless an app is installed system-wide
// with its own profile. The window only ever loads the app's own pages from
// 127.0.0.1; anything outside opens in the normal browser.
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const id = "sakharsansar-dashboard";
const source = join(desktop, "release/linux-unpacked");
if (!existsSync(join(source, id))) {
  console.error(`No build at ${source}. Run \`npm run package\` first.`);
  process.exit(1);
}

const share = join(homedir(), ".local/share");
const target = join(share, id);
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });

const iconDir = join(share, "icons/hicolor/512x512/apps");
mkdirSync(iconDir, { recursive: true });
copyFileSync(join(desktop, "build/icon.png"), join(iconDir, `${id}.png`));

const apps = join(share, "applications");
mkdirSync(apps, { recursive: true });
writeFileSync(
  join(apps, `${id}.desktop`),
  [
    "[Desktop Entry]",
    "Type=Application",
    "Name=SakharSansar Dashboard",
    "Comment=Sales, orders and expenses, straight from the database",
    `Exec="${join(target, id)}" --no-sandbox %U`,
    `Icon=${id}`,
    "Terminal=false",
    "Categories=Office;Finance;",
    `StartupWMClass=${id}`,
    "",
  ].join("\n"),
);
try {
  execFileSync("update-desktop-database", [apps], { stdio: "ignore" });
} catch {
  // Optional; the menu picks the launcher up on its own.
}

console.log(`Installed to ${target}`);
console.log(`Launcher: ${join(apps, `${id}.desktop`)} (search "SakharSansar" in Activities)`);
