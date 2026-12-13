import { apiFetch } from "@/lib/api";

/**
 * CSV exports. Rows come from /reports/rows (the whole year, not the page on
 * screen) and are written here, so the file can carry the same labels the
 * dashboard shows. A byte-order mark makes Excel read it as UTF-8, so Nepali
 * names survive.
 */

export type Column<T> = { header: string; value: (row: T) => unknown };

function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T>(rows: T[], columns: Column<T>[]): string {
  const lines = [columns.map((c) => cell(c.header)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => cell(c.value(r))).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type RowKind = "sales" | "orders" | "expenses" | "collections" | "stock" | "b2b" | "customers";

/** Every row of one kind for a year (stock, b2b and customers ignore the year). */
export async function fetchRows<T>(kind: RowKind, season?: number): Promise<T[]> {
  const qs = new URLSearchParams({ kind });
  if (season) qs.set("season", String(season));
  const res = await apiFetch(`/reports/rows?${qs.toString()}`);
  if (!res.ok) throw new Error("Could not load the rows to export");
  return res.json();
}

/** A date as YYYY-MM-DD in Nepal time, for spreadsheets. */
export const csvDate = (iso: string | Date | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" }) : "";
