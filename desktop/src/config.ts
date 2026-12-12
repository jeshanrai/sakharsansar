import { app, safeStorage } from "electron";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The connection details, kept on this computer only.
 *
 * Secrets go through Electron's safeStorage, which on Linux is the desktop
 * keyring (GNOME Keyring / KWallet) and on Windows and macOS the OS's own
 * store. Where no keyring is available the value is stored as plain text, and
 * the file is readable by this user only either way.
 */

export interface Connection {
  databaseUrl: string;
  /** Resend key, so sales and orders entered here still send the email. */
  resendApiKey: string;
  /** Signs this app's logins. Per computer: a desktop login is not a website login. */
  jwtSecret: string;
}

interface Stored {
  version: 1;
  databaseUrl: string;
  resendApiKey: string;
  jwtSecret: string;
}

const file = () => join(app.getPath("userData"), "connection.json");

// The async calls, not the sync ones: on Linux the sync API can run before
// the keyring is ready and use a different key, so a URL saved in one launch
// would not open in the next (seen in testing on 12 Dec 2026).
async function seal(value: string): Promise<string> {
  if (!value) return "";
  if (await safeStorage.isAsyncEncryptionAvailable()) {
    return "enc:" + (await safeStorage.encryptStringAsync(value)).toString("base64");
  }
  return "plain:" + value;
}

async function open(value: string): Promise<string> {
  if (!value) return "";
  if (value.startsWith("enc:")) {
    return (await safeStorage.decryptStringAsync(Buffer.from(value.slice(4), "base64"))).result;
  }
  if (value.startsWith("plain:")) return value.slice(6);
  return "";
}

export async function loadConnection(): Promise<Connection | null> {
  if (!existsSync(file())) return null;
  try {
    const stored = JSON.parse(readFileSync(file(), "utf8")) as Stored;
    const databaseUrl = await open(stored.databaseUrl);
    if (!databaseUrl) return null;
    return {
      databaseUrl,
      resendApiKey: await open(stored.resendApiKey),
      jwtSecret: stored.jwtSecret,
    };
  } catch (err) {
    console.error("config: could not read the saved connection:", err);
    return null;
  }
}

export async function saveConnection(input: { databaseUrl: string; resendApiKey: string }): Promise<Connection> {
  const previous = await loadConnection();
  const connection: Connection = {
    databaseUrl: input.databaseUrl,
    resendApiKey: input.resendApiKey,
    jwtSecret: previous?.jwtSecret || randomBytes(32).toString("hex"),
  };
  const stored: Stored = {
    version: 1,
    databaseUrl: await seal(connection.databaseUrl),
    resendApiKey: await seal(connection.resendApiKey),
    jwtSecret: connection.jwtSecret,
  };
  writeFileSync(file(), JSON.stringify(stored, null, 2), { mode: 0o600 });
  chmodSync(file(), 0o600);
  return connection;
}

/** "ep-cool-name-123.ap-southeast-1.aws.neon.tech / neondb": enough to tell
 *  which database it is, without the password. */
export function describeDatabase(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname && u.pathname !== "/" ? " / " + u.pathname.slice(1) : ""}`;
  } catch {
    return "unknown";
  }
}
