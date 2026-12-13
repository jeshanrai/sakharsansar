import {
  BrowserWindow,
  Menu,
  app,
  dialog,
  ipcMain,
  shell,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from "electron";
import { appendFileSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describeDatabase, loadConnection, saveConnection, type Connection } from "./config";
import { checkDatabase, validUrl } from "./connection-check";
import { LocalServer } from "./server";

/**
 * SakharSansar Dashboard, the desktop app.
 *
 * The website's dashboard goes browser -> Render -> Neon, and Render's free
 * tier sleeps, so the first click of the day waits most of a minute. Here the
 * same backend code runs inside the app and talks to Neon directly; the same
 * dashboard code is served from 127.0.0.1. Nothing about the website changes,
 * and the website's dashboard keeps working alongside this one.
 */

const WEBSITE = "https://www.sakharsansar.com.np";

// Tests point the app at a throwaway profile; normal runs use the OS default
// (~/.config/SakharSansar Dashboard on Linux).
if (process.env.SS_DESKTOP_PROFILE) app.setPath("userData", process.env.SS_DESKTOP_PROFILE);

const server = new LocalServer(join(__dirname, "renderer"));
let win: BrowserWindow | null = null;
let connection: Connection | null = null;
let logDir = "";

function setupLogging() {
  logDir = join(app.getPath("userData"), "logs");
  mkdirSync(logDir, { recursive: true });
  const file = join(logDir, "main.log");
  try {
    if (statSync(file).size > 2_000_000) writeFileSync(file, "");
  } catch {
    // No log yet.
  }
  for (const level of ["log", "warn", "error"] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      original(...args);
      const line = args
        .map((a) => (a instanceof Error ? a.stack : typeof a === "string" ? a : JSON.stringify(a)))
        .join(" ");
      try {
        appendFileSync(file, `${new Date().toISOString()} ${level.toUpperCase()} ${line}\n`);
      } catch {
        // Logging must never take the app down.
      }
    };
  }
  process.on("unhandledRejection", (err) => console.error("unhandled rejection:", err));
}

/** Env first, then the import: the backend reads DATABASE_URL, JWT_SECRET,
 *  CORS_ORIGINS and RESEND_API_KEY once, when its modules load. */
async function startApi(c: Connection) {
  process.env.DATABASE_URL = c.databaseUrl;
  process.env.JWT_SECRET = c.jwtSecret;
  process.env.CORS_ORIGINS = server.origin;
  if (c.resendApiKey) process.env.RESEND_API_KEY = c.resendApiKey;
  else delete process.env.RESEND_API_KEY;
  const { default: api } = await import("../../backend/src/app");
  server.attachApi(api);
  console.log(`api: connected to ${describeDatabase(c.databaseUrl)}${c.resendApiKey ? ", emails on" : ", emails off"}`);
}

/**
 * At every launch, compares the database with what this build reads. An
 * update can need columns that production does not have yet (the portal
 * update of 13 Dec did); the pages would then fail one by one with Prisma
 * errors. Instead, say once what is missing and which SQL file adds it.
 * Read-only, and silent if the database cannot be reached: the dashboard
 * reports that itself.
 */
async function warnIfSchemaBehind(c: Connection) {
  const result = await checkDatabase(c.databaseUrl);
  if (!result.ok) {
    console.warn("schema check: skipped:", result.error);
    return;
  }
  if (result.missing.length === 0) {
    console.log("schema check: database has everything this build reads");
    return;
  }
  console.warn(`schema check: missing ${result.missing.join(", ")}; fixes: ${result.fixes.join(", ") || "none listed"}`);
  const todo =
    result.fixes.length > 0
      ? `Paste ${result.fixes.length === 1 ? "this file" : "these files, in this order,"} into the Neon SQL editor and run ${result.fixes.length === 1 ? "it" : "each"} (safe to run twice):\n\n${result.fixes.join("\n")}`
      : "They come from the backend's migrations (backend/prisma/migrations); apply them to the database.";
  const options = {
    type: "warning" as const,
    title: "The database needs an update",
    message: `The database is missing ${result.missing.length === 1 ? "a column" : `${result.missing.length} columns`} that this version of the dashboard uses. Until it is added, some pages will show errors.`,
    detail: `${todo}\n\nThe files are in the website's code. Then reopen the app.\n\nMissing: ${result.missing.join(", ")}`,
    buttons: ["OK"],
  };
  // Over the dashboard, once it is on screen: the check can finish first.
  const parent = win;
  if (parent && !parent.isDestroyed() && !parent.isVisible()) {
    await new Promise<void>((resolve) => {
      parent.once("show", () => resolve());
      parent.once("closed", () => resolve());
    });
  }
  if (parent && !parent.isDestroyed()) await dialog.showMessageBox(parent, options);
  else await dialog.showMessageBox(options);
}

/** Only the app's own pages may call the setup handlers. */
function fromApp(event: IpcMainInvokeEvent) {
  return (event.senderFrame?.url ?? "").startsWith(server.origin + "/");
}

interface SetupInput {
  databaseUrl?: string;
  resendApiKey?: string;
  removeEmailKey?: boolean;
}

function registerIpc() {
  ipcMain.handle("setup:info", (event) => {
    if (!fromApp(event)) return null;
    return {
      configured: connection !== null,
      database: connection ? describeDatabase(connection.databaseUrl) : null,
      hasEmailKey: Boolean(connection?.resendApiKey),
      version: app.getVersion(),
    };
  });

  ipcMain.handle("setup:test", async (event, input: SetupInput) => {
    if (!fromApp(event)) return null;
    const url = input?.databaseUrl?.trim() || connection?.databaseUrl || "";
    const result = await checkDatabase(url);
    return { ...result, database: describeDatabase(url) };
  });

  ipcMain.handle("setup:save", async (event, input: SetupInput) => {
    if (!fromApp(event)) return null;
    // A blank field keeps what is saved, so changing one does not mean
    // pasting the other again.
    const databaseUrl = input?.databaseUrl?.trim() || connection?.databaseUrl || "";
    const resendApiKey = input?.removeEmailKey ? "" : input?.resendApiKey?.trim() || connection?.resendApiKey || "";
    const invalid = validUrl(databaseUrl);
    if (invalid) return { ok: false, error: invalid };
    const check = await checkDatabase(databaseUrl);
    if (!check.ok) return check;

    const firstTime = !server.hasApi;
    connection = await saveConnection({ databaseUrl, resendApiKey });
    if (firstTime) {
      await startApi(connection);
      return { ok: true, restart: false };
    }
    // The Prisma client reads its URL once; a changed connection needs a
    // fresh process.
    setTimeout(() => {
      app.relaunch();
      app.exit(0);
    }, 400);
    return { ok: true, restart: true };
  });
}

function openOutside(url: string) {
  if (/^(https?:|mailto:|tel:)/i.test(url)) shell.openExternal(url).catch(() => {});
}

/** Payment screenshots arrive as data: URLs; show them in a plain window. */
function showImage(url: string) {
  const viewer = new BrowserWindow({
    width: 900,
    height: 1000,
    title: "Payment proof",
    parent: win ?? undefined,
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, javascript: false },
  });
  viewer.loadURL(url);
}

function go(path: string) {
  win?.loadURL(server.origin + path);
}

function buildMenu() {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "Dashboard",
      submenu: [
        { label: "Go to dashboard", accelerator: "CmdOrCtrl+Shift+D", click: () => go("/portfolio/dashboard") },
        { label: "Database connection…", click: () => go("/setup") },
        { type: "separator" },
        { label: "Open the website", click: () => openOutside(WEBSITE) },
        { label: "Open the log folder", click: () => shell.openPath(logDir) },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(path: string) {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: "SakharSansar Dashboard",
    icon: join(__dirname, "icon.png"),
    backgroundColor: "#F5EFE6",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  win.once("ready-to-show", () => win?.show());
  win.on("closed", () => (win = null));

  // The window only ever shows the app's own pages. Everything else (maps,
  // WhatsApp, the website) opens in the normal browser.
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(server.origin + "/")) {
      event.preventDefault();
      openOutside(url);
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("data:image/")) showImage(url);
    else openOutside(url);
    return { action: "deny" };
  });

  win.loadURL(server.origin + path);
}

async function start() {
  setupLogging();
  try {
    await server.listen();
  } catch (err) {
    dialog.showErrorBox("SakharSansar Dashboard can't start", String(err instanceof Error ? err.message : err));
    app.exit(1);
    return;
  }
  console.log(`app: ${app.getVersion()} serving on ${server.origin}`);

  connection = await loadConnection();
  if (connection) {
    try {
      await startApi(connection);
    } catch (err) {
      console.error("api: failed to start:", err);
    }
  }
  registerIpc();
  buildMenu();
  createWindow(connection ? "/portfolio/dashboard" : "/setup");
  if (connection && server.hasApi) {
    warnIfSchemaBehind(connection).catch((err) => console.error("schema check: failed:", err));
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(start);
  app.on("window-all-closed", () => {
    server.close();
    app.quit();
  });
}
