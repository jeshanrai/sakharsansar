import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize, sep } from "node:path";

/**
 * One local server on 127.0.0.1 for both halves of the app.
 *
 * The dashboard's files and its API share an origin, so the dashboard's
 * relative "/api" calls need no CORS and no Render. The port is fixed because
 * the login token lives in localStorage, which is kept per origin: a new port
 * on every launch would mean signing in on every launch.
 *
 * The API is attached after the connection is set up; until then /api
 * answers 503 and the window shows the setup screen.
 */

export const PREFERRED_PORT = 41733;

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".map": "application/json",
};

export class LocalServer {
  private api: Handler | null = null;
  private server: Server | null = null;
  port = 0;

  constructor(private readonly root: string) {}

  get origin() {
    return `http://127.0.0.1:${this.port}`;
  }

  get hasApi() {
    return this.api !== null;
  }

  attachApi(handler: Handler) {
    this.api = handler;
  }

  async listen(): Promise<void> {
    // The preferred port, or the next few if something else holds it. Moving
    // port only costs a sign-in.
    for (let port = PREFERRED_PORT; port < PREFERRED_PORT + 10; port++) {
      try {
        await this.tryListen(port);
        this.port = port;
        return;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EADDRINUSE") throw err;
      }
    }
    throw new Error(`Ports ${PREFERRED_PORT}-${PREFERRED_PORT + 9} are all in use.`);
  }

  private tryListen(port: number) {
    return new Promise<void>((resolve, reject) => {
      const server = createServer((req, res) => this.handle(req, res));
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", reject);
        this.server = server;
        resolve();
      });
    });
  }

  close() {
    this.server?.close();
  }

  private handle(req: IncomingMessage, res: ServerResponse) {
    const url = req.url ?? "/";
    if (url === "/api" || url.startsWith("/api/")) {
      if (this.api) return this.api(req, res);
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Set up the database connection first." }));
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end();
      return;
    }
    this.serveFile(decodeURIComponent(url.split("?")[0]), res);
  }

  private serveFile(pathname: string, res: ServerResponse) {
    const target = normalize(join(this.root, pathname));
    const inside = target === this.root || target.startsWith(this.root + sep);
    const isFile = inside && existsSync(target) && statSync(target).isFile();
    // Anything that is not a built file is a dashboard route: serve the app.
    const file = isFile ? target : join(this.root, "index.html");
    const hashed = isFile && file.includes(`${sep}assets${sep}`);
    res.writeHead(200, {
      "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      "Cache-Control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    createReadStream(file).pipe(res);
  }
}
