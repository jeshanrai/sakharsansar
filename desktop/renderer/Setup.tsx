import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Database, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { navigate } from "./shims/next-navigation";
import type { SetupInfo, TestResult } from "./desktop";

/**
 * First launch, and Dashboard > Database connection… afterwards.
 *
 * Asks for the Neon URL the website's backend already uses, tries it, and
 * says plainly what it found: connected, how many team accounts, and any
 * table or column this version of the dashboard needs that the database
 * does not have yet.
 */

const inputClass =
  "w-full h-12 pl-11 pr-11 rounded-2xl bg-white border border-[#1A1410]/10 text-[14px] text-[#1A1410] placeholder:text-[#1A1410]/25 font-mono shadow-[0_1px_2px_rgba(26,20,16,0.04)] focus:outline-none focus:border-[#B8763E]/60 focus:ring-4 focus:ring-[#B8763E]/10 transition-all";
const labelClass = "text-[11px] tracking-[0.18em] uppercase text-[#1A1410]/55 font-semibold block mb-2";

export default function Setup() {
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [databaseUrl, setDatabaseUrl] = useState("");
  const [resendApiKey, setResendApiKey] = useState("");
  const [removeEmailKey, setRemoveEmailKey] = useState(false);
  const [showUrl, setShowUrl] = useState(false);
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [result, setResult] = useState<TestResult | null>(null);
  const [error, setError] = useState("");
  const [restarting, setRestarting] = useState(false);

  useEffect(() => {
    window.desktop.info().then(setInfo).catch(() => setInfo(null));
  }, []);

  const configured = info?.configured === true;
  const input = { databaseUrl, resendApiKey, removeEmailKey };
  const canSubmit = (configured || databaseUrl.trim().length > 0) && busy === null;

  async function test() {
    setBusy("test");
    setError("");
    setResult(null);
    try {
      setResult(await window.desktop.test(input));
    } finally {
      setBusy(null);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy("save");
    setError("");
    setResult(null);
    try {
      const saved = await window.desktop.save(input);
      if (!saved.ok) {
        setError(saved.error);
        return;
      }
      if (saved.restart) setRestarting(true);
      else navigate("/portfolio");
    } finally {
      setBusy(null);
    }
  }

  if (restarting) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] flex flex-col items-center justify-center gap-3 text-[#1A1410]/60">
        <Loader2 className="w-6 h-6 animate-spin text-[#B8763E]" />
        <p className="text-sm">Saved. Restarting with the new connection…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6EE] flex justify-center px-6 py-12">
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element -- no Next image optimiser in the app */}
          <img src="/word-logo.svg" alt="SakharSansar" className="h-9 w-auto" />
          {configured && (
            <button
              type="button"
              onClick={() => navigate("/portfolio/dashboard")}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#B8763E] hover:underline underline-offset-4"
            >
              <ArrowLeft className="w-4 h-4" /> Back to the dashboard
            </button>
          )}
        </div>

        <p className="mt-12 text-[11px] tracking-[0.22em] uppercase text-[#B8763E] font-semibold">
          Desktop app · Database
        </p>
        <h1 className="font-serif text-[40px] leading-[1.05] text-[#1A1410] mt-2 tracking-tight">
          {configured ? "Database connection." : "Connect to your database."}
        </h1>
        <p className="mt-4 text-[15px] text-[#1A1410]/60 leading-relaxed">
          This app talks to the same Neon database as the website, directly, without waiting for Render. Paste the{" "}
          <code className="font-mono text-[13px] bg-[#1A1410]/5 rounded px-1">DATABASE_URL</code> from Render
          (sakharsansar → Environment) or from Neon (Connect). It is saved on this computer only, locked with your
          system keyring.
        </p>

        {configured && info?.database && (
          <div className="mt-6 flex items-center gap-2.5 bg-white border border-[#1A1410]/10 rounded-2xl px-4 py-3 text-[13px] text-[#1A1410]/70">
            <Database className="w-4 h-4 text-[#B8763E] shrink-0" />
            <span>
              Connected to <span className="font-mono text-[#1A1410]">{info.database}</span>
            </span>
          </div>
        )}

        <form onSubmit={save} className="mt-8 flex flex-col gap-6">
          <div>
            <label className={labelClass} htmlFor="db">
              Database URL{configured ? " (leave blank to keep the current one)" : ""}
            </label>
            <div className="relative group">
              <Database className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#1A1410]/35 group-focus-within:text-[#B8763E] transition-colors" />
              <input
                id="db"
                type={showUrl ? "text" : "password"}
                value={databaseUrl}
                onChange={(e) => setDatabaseUrl(e.target.value)}
                placeholder="postgresql://user:password@ep-….neon.tech/neondb?sslmode=require"
                autoComplete="off"
                spellCheck={false}
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => setShowUrl(!showUrl)}
                tabIndex={-1}
                title={showUrl ? "Hide" : "Show"}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-[#1A1410]/40 hover:text-[#1A1410] hover:bg-[#FAF6EE] transition-colors"
              >
                {showUrl ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className={labelClass} htmlFor="resend">
              Email key (optional)
            </label>
            <div className="relative group">
              <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#1A1410]/35 group-focus-within:text-[#B8763E] transition-colors" />
              <input
                id="resend"
                type="password"
                value={resendApiKey}
                onChange={(e) => setResendApiKey(e.target.value)}
                placeholder={info?.hasEmailKey ? "Saved. Leave blank to keep it" : "re_…"}
                autoComplete="off"
                spellCheck={false}
                disabled={removeEmailKey}
                className={inputClass}
              />
            </div>
            <p className="mt-2 text-[12px] text-[#1A1410]/50 leading-relaxed">
              <code className="font-mono">RESEND_API_KEY</code> from Render. With it, a sale or order added here sends
              the same notification email as the website. Without it everything works, but no email goes out.
            </p>
            {info?.hasEmailKey && (
              <label className="mt-2 flex items-center gap-2 text-[12px] text-[#1A1410]/60">
                <input
                  type="checkbox"
                  checked={removeEmailKey}
                  onChange={(e) => setRemoveEmailKey(e.target.checked)}
                  className="accent-[#B8763E]"
                />
                Remove the saved email key
              </label>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2.5 bg-rose-50 border border-rose-200/60 text-rose-700 text-sm px-4 py-3 rounded-2xl">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && <TestOutcome result={result} />}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={test}
              disabled={!canSubmit}
              className="h-12 px-5 rounded-2xl border border-[#1A1410]/15 bg-white text-[#1A1410] font-semibold text-[14px] hover:border-[#B8763E]/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all inline-flex items-center gap-2"
            >
              {busy === "test" && <Loader2 className="w-4 h-4 animate-spin" />}
              Test connection
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="h-12 px-6 rounded-2xl bg-[#1A1410] text-[#FAF6EE] font-semibold text-[14px] hover:bg-[#3D2817] disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-[#1A1410]/15 transition-all inline-flex items-center gap-2"
            >
              {busy === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {configured ? "Save and restart" : "Save and open the dashboard"}
              {busy !== "save" && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        </form>

        <p className="mt-10 text-[11px] text-[#1A1410]/35">
          SakharSansar Dashboard {info?.version ?? ""} · Signing in here is separate from signing in on the website.
        </p>
      </div>
    </div>
  );
}

function TestOutcome({ result }: { result: TestResult }) {
  if (!result.ok) {
    return (
      <div className="flex items-start gap-2.5 bg-rose-50 border border-rose-200/60 text-rose-700 text-sm px-4 py-3 rounded-2xl">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
        <span>{result.error}</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2.5 bg-emerald-50 border border-emerald-200/60 text-emerald-800 text-sm px-4 py-3 rounded-2xl">
        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          Connected to <span className="font-mono">{result.database}</span>.{" "}
          {result.admins === 1 ? "1 team account" : `${result.admins} team accounts`} found.
        </span>
      </div>
      {result.admins === 0 && (
        <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200/70 text-amber-900 text-sm px-4 py-3 rounded-2xl">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>This database has no team accounts, so nobody can sign in to it. Is it the right database?</span>
        </div>
      )}
      {result.missing.length > 0 && (
        <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200/70 text-amber-900 text-sm px-4 py-3 rounded-2xl">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <div>
            <p>
              The database is missing {result.missing.length === 1 ? "a column" : `${result.missing.length} columns`}{" "}
              the dashboard uses, so some pages will show errors until it is added:
            </p>
            <p className="mt-1.5 font-mono text-[12px] break-words">{result.missing.join(", ")}</p>
            {result.fixes.length > 0 ? (
              <p className="mt-1.5 text-[12px]">
                The website has the same gap. Paste {result.fixes.length === 1 ? "this file" : "these files, in this order,"}{" "}
                into the Neon SQL editor, run {result.fixes.length === 1 ? "it" : "each"}, and test again:{" "}
                {result.fixes.map((f, i) => (
                  <span key={f}>
                    {i > 0 && ", then "}
                    <span className="font-mono break-all">{f}</span>
                  </span>
                ))}
              </p>
            ) : (
              <p className="mt-1.5 text-[12px]">
                The website has the same gap. They come from the backend&rsquo;s migrations
                (backend/prisma/migrations); apply them, then test again.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
