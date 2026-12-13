# SakharSansar Dashboard (desktop app)

The website's admin dashboard (`/portfolio`) as a desktop app. It runs the
same dashboard code and the same backend routes, but on this computer, and
talks to the Neon database directly. That cuts out the wait while Render's
free tier wakes up. The website's dashboard keeps working alongside it.

```
window (dashboard from src/app/portfolio)
   │  /api on 127.0.0.1:41733
   ▼
backend/src/app.ts, running inside the app
   │  Prisma
   ▼
Neon (the production database)
```

## Install or update (Linux)

From the repo root:

```
npm run desktop:install
```

This builds the app, installs it to `~/.local/share/sakharsansar-dashboard`
and adds **SakharSansar Dashboard** to the applications menu. Run the same
command after pulling changes to the dashboard or the backend: the app is a
snapshot of the code it was built from.

Some updates read new database columns (1.1.0, the 13 Dec portal update with
ledger, stock, invoices and change history, does). At every launch the app
compares the database with what it reads, and if anything is missing it says
so and names the file in `backend/prisma/fixes/` to paste into the Neon SQL
editor. Until that runs, the pages that read the new columns show errors,
on the website too.

No sudo is needed. The launcher starts the app with `--no-sandbox`, because
Ubuntu's AppArmor blocks Chromium's sandbox for apps installed per user. The
window only ever loads the app's own pages, and every outside link opens in
the normal browser.

## First launch

The app asks for:

- **Database URL**: the same value as `DATABASE_URL` on Render (sakharsansar →
  Environment), or the connection string from Neon (Connect).
- **Email key** (optional): `RESEND_API_KEY` from Render. With it, a sale or
  order added in the app sends the usual notification email. Without it,
  everything else works but no email goes out.

**Test connection** checks three things: that the URL connects, that the
database has every table and column this build of the dashboard uses, and
that there are team accounts to sign in with. Nothing is written to the
database.

You sign in with the usual team email and password. A desktop sign-in is
separate from a website sign-in.

To change the connection later, use **Dashboard → Database connection…** in
the menu (press Alt if the menu bar is hidden).

## Where things are kept

- `~/.config/SakharSansar Dashboard/connection.json` holds the URL and key,
  encrypted with the desktop keyring. Only your user can read the file.
- `~/.config/SakharSansar Dashboard/logs/main.log` is the app's log
  (**Dashboard → Open the log folder**).

To forget the connection, quit the app and delete `connection.json`.

## What it does not do

- It never migrates the database. Schema changes still go through the
  backend's migrations; the app only reads the schema to build its client.
- It never creates accounts. The backend's first-run seed is not called.

## Development

```
cd desktop
npm install
npm start        # build and run from source
npm run typecheck
```

- `scripts/prepare.mjs` generates the Prisma client from
  `backend/prisma/schema.prisma` and copies the logo and icon from `public/`.
- `vite.config.ts` builds the window from `src/app/portfolio`. `next/navigation`
  and `next/image` are replaced by the small stand-ins in `renderer/shims/`.

Windows or macOS builds would need `electron-builder --win` / `--mac` run on
those systems, plus the Prisma engine for that platform.
