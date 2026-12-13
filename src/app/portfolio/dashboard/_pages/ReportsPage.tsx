"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, TrendingUp, TrendingDown, Wallet, HandCoins } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { Card, SectionHeading, Button, Stat, rs } from "../_components/primitives";
import { useSeason } from "../_data/season";
import { channelLabel, channelColor } from "../_data/channels";
import { CATEGORY_COLORS } from "../_data/types";
import { fetchRows, toCsv, downloadText, csvDate } from "../_data/csv";

type SaleRow = {
  date: string; customer: string; phone: string | null; shop: string | null; product: string; quantity: number; amount: number;
  paymentMethod: "CASH" | "ONLINE" | "CREDIT"; collected: number; owed: number; channel: string | null; description: string | null; by: string | null;
};
type ExpenseRow = { date: string; title: string; category: string; amount: number; description: string | null; by: string | null };
type CollectionRow = { date: string; customer: string; shop: string | null; product: string; amount: number; method: string; note: string | null; by: string | null };

/** Year and month of an instant in Kathmandu, as "2026-12". */
const monthKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" }).slice(0, 7);
const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
};

type Month = { key: string; sales: number; creditSold: number; collected: number; expenses: number; profit: number; count: number };

/**
 * The year's figures, month by month: what was sold, what came in, what went
 * out. Built here from the year's rows (/reports/rows) so every export and
 * every total on the page agree.
 */
export default function ReportsPage() {
  const { selected } = useSeason();
  const [data, setData] = useState<{ year: number; sales: SaleRow[]; expenses: ExpenseRow[]; collections: CollectionRow[] } | null>(null);
  const [failed, setFailed] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([
      fetchRows<SaleRow>("sales", selected),
      fetchRows<ExpenseRow>("expenses", selected),
      fetchRows<CollectionRow>("collections", selected),
    ])
      .then(([sales, expenses, collections]) => live && setData({ year: selected, sales, expenses, collections }))
      .catch(() => live && setFailed(selected));
    return () => {
      live = false;
    };
  }, [selected]);

  const report = useMemo(() => {
    if (!data) return null;
    const months = new Map<string, Month>();
    const month = (iso: string) => {
      const key = monthKey(iso);
      let m = months.get(key);
      if (!m) months.set(key, (m = { key, sales: 0, creditSold: 0, collected: 0, expenses: 0, profit: 0, count: 0 }));
      return m;
    };
    for (const s of data.sales) {
      const m = month(s.date);
      m.sales += s.amount;
      m.count += 1;
      if (s.paymentMethod === "CREDIT") m.creditSold += s.amount;
    }
    for (const c of data.collections) month(c.date).collected += c.amount;
    for (const e of data.expenses) month(e.date).expenses += e.amount;
    const rows = [...months.values()].sort((a, b) => a.key.localeCompare(b.key));
    for (const m of rows) m.profit = m.sales - m.expenses;

    const group = <T,>(items: T[], key: (t: T) => string, value: (t: T) => number, qty?: (t: T) => number) => {
      const g = new Map<string, { name: string; amount: number; qty: number; count: number }>();
      for (const it of items) {
        const k = key(it);
        const cur = g.get(k) ?? { name: k, amount: 0, qty: 0, count: 0 };
        cur.amount += value(it);
        cur.qty += qty ? qty(it) : 0;
        cur.count += 1;
        g.set(k, cur);
      }
      return [...g.values()].sort((a, b) => b.amount - a.amount);
    };

    const totalSales = data.sales.reduce((s, x) => s + x.amount, 0);
    const totalExpenses = data.expenses.reduce((s, x) => s + x.amount, 0);
    return {
      months: rows,
      totalSales,
      totalExpenses,
      profit: totalSales - totalExpenses,
      owed: data.sales.reduce((s, x) => s + x.owed, 0),
      collected: data.collections.reduce((s, x) => s + x.amount, 0),
      byProduct: group(data.sales, (s) => s.product, (s) => s.amount, (s) => s.quantity),
      byChannel: group(data.sales, (s) => s.channel ?? "", (s) => s.amount),
      byCategory: group(data.expenses, (e) => e.category, (e) => e.amount),
      byMethod: group(data.sales, (s) => s.paymentMethod, (s) => s.amount),
    };
  }, [data]);

  const exportPnl = () => {
    if (!report) return;
    downloadText(
      `profit-and-loss-year-${selected}.csv`,
      toCsv(report.months, [
        { header: "Month", value: (m) => monthLabel(m.key) },
        { header: "Sales", value: (m) => m.count },
        { header: "Sold (Rs.)", value: (m) => m.sales },
        { header: "Of which on credit (Rs.)", value: (m) => m.creditSold },
        { header: "Credit collected (Rs.)", value: (m) => m.collected },
        { header: "Expenses (Rs.)", value: (m) => m.expenses },
        { header: "Profit (Rs.)", value: (m) => m.profit },
        { header: "Margin", value: (m) => (m.sales ? `${Math.round((m.profit / m.sales) * 100)}%` : "") },
      ]),
    );
  };

  const exportRows = (kind: "expenses" | "collections") => {
    if (!data) return;
    if (kind === "expenses") {
      downloadText(
        `expenses-year-${selected}.csv`,
        toCsv(data.expenses, [
          { header: "Date", value: (e) => csvDate(e.date) },
          { header: "Title", value: (e) => e.title },
          { header: "Category", value: (e) => e.category },
          { header: "Amount (Rs.)", value: (e) => e.amount },
          { header: "Note", value: (e) => e.description },
          { header: "Recorded by", value: (e) => e.by },
        ]),
      );
    } else {
      downloadText(
        `credit-collected-year-${selected}.csv`,
        toCsv(data.collections, [
          { header: "Date", value: (c) => csvDate(c.date) },
          { header: "Customer", value: (c) => c.customer },
          { header: "B2B shop", value: (c) => c.shop },
          { header: "For", value: (c) => c.product },
          { header: "Amount (Rs.)", value: (c) => c.amount },
          { header: "Received as", value: (c) => c.method },
          { header: "Note", value: (c) => c.note },
          { header: "Recorded by", value: (c) => c.by },
        ]),
      );
    }
  };

  if (failed === selected && data?.year !== selected) {
    return <Card className="p-8 text-center text-sm text-[#1A1410]/55">Couldn&apos;t load the reports. Check the connection and open the page again.</Card>;
  }
  if (!report || data?.year !== selected) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-20 rounded-2xl bg-white/60" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-white/60" />)}</div>
        <div className="h-72 rounded-2xl bg-white/60" />
      </div>
    );
  }

  const chart = report.months.map((m) => ({ label: monthLabel(m.key).split(" ")[0], sales: m.sales, expenses: m.expenses }));

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow={`Year ${selected}`}
        title="Reports"
        description="Month by month: what was sold, what was spent, and what is still to come in. Months run in Nepal time."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => exportRows("expenses")}>
              <Download className="w-4 h-4" /> Expenses
            </Button>
            <Button variant="secondary" onClick={() => exportRows("collections")}>
              <Download className="w-4 h-4" /> Collections
            </Button>
            <Button onClick={exportPnl}>
              <FileSpreadsheet className="w-4 h-4" /> Profit &amp; loss
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Sold" value={rs(report.totalSales)} hint={`${data.sales.length} sales`} tone="emerald" icon={TrendingUp} />
        <Stat label="Spent" value={rs(report.totalExpenses)} hint={`${data.expenses.length} expenses`} tone="rose" icon={TrendingDown} />
        <Stat
          label="Profit"
          value={rs(report.profit)}
          hint={report.totalSales ? `${Math.round((report.profit / report.totalSales) * 100)}% of sales` : undefined}
          tone={report.profit >= 0 ? "amber" : "rose"}
          icon={Wallet}
        />
        <Stat label="Credit still owed" value={rs(report.owed)} hint={`${rs(report.collected)} collected this year`} tone="orange" icon={HandCoins} />
      </div>

      <Card className="p-5 sm:p-6">
        <p className="text-[11px] tracking-[0.18em] uppercase text-[#B8763E] font-medium">By month</p>
        <h3 className="font-serif text-xl text-[#1A1410] mt-1 mb-4">Profit and loss</h3>
        {report.months.length === 0 ? (
          <p className="text-sm text-[#1A1410]/45 py-6">Nothing recorded in Year {selected} yet.</p>
        ) : (
          <>
            <div className="h-56 mb-5">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 4, right: 0, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(26,20,16,0.06)" vertical={false} />
                  <XAxis dataKey="label" stroke="rgba(26,20,16,0.4)" style={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis stroke="rgba(26,20,16,0.4)" style={{ fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v) => rs(Number(v))} contentStyle={{ borderRadius: 12, border: "1px solid rgba(26,20,16,0.08)", fontSize: 12 }} cursor={{ fill: "rgba(184,118,62,0.05)" }} />
                  <Bar dataKey="sales" name="Sold" fill="#B8763E" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expenses" name="Spent" fill="#C4623E" fillOpacity={0.45} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="overflow-x-auto -mx-5 sm:-mx-6">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#FAF6EE] text-[10px] tracking-[0.14em] uppercase text-[#1A1410]/50">
                    <th className="text-left px-5 sm:px-6 py-2.5 font-medium">Month</th>
                    <th className="text-right px-3 py-2.5 font-medium">Sold</th>
                    <th className="text-right px-3 py-2.5 font-medium hidden sm:table-cell">On credit</th>
                    <th className="text-right px-3 py-2.5 font-medium hidden sm:table-cell">Collected</th>
                    <th className="text-right px-3 py-2.5 font-medium">Spent</th>
                    <th className="text-right px-5 sm:px-6 py-2.5 font-medium">Profit</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {report.months.map((m) => (
                    <tr key={m.key} className="border-t border-[#1A1410]/5">
                      <td className="px-5 sm:px-6 py-2.5 text-[#1A1410]">{monthLabel(m.key)}</td>
                      <td className="px-3 py-2.5 text-right">{rs(m.sales)}</td>
                      <td className="px-3 py-2.5 text-right text-[#1A1410]/55 hidden sm:table-cell">{m.creditSold ? rs(m.creditSold) : "—"}</td>
                      <td className="px-3 py-2.5 text-right text-[#1A1410]/55 hidden sm:table-cell">{m.collected ? rs(m.collected) : "—"}</td>
                      <td className="px-3 py-2.5 text-right text-rose-600/80">{rs(m.expenses)}</td>
                      <td className={`px-5 sm:px-6 py-2.5 text-right font-semibold ${m.profit >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{rs(m.profit)}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-[#1A1410]/15 font-semibold">
                    <td className="px-5 sm:px-6 py-3">Year {selected}</td>
                    <td className="px-3 py-3 text-right">{rs(report.totalSales)}</td>
                    <td className="px-3 py-3 text-right hidden sm:table-cell">{rs(report.months.reduce((s, m) => s + m.creditSold, 0))}</td>
                    <td className="px-3 py-3 text-right hidden sm:table-cell">{rs(report.collected)}</td>
                    <td className="px-3 py-3 text-right">{rs(report.totalExpenses)}</td>
                    <td className={`px-5 sm:px-6 py-3 text-right ${report.profit >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{rs(report.profit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
        <Breakdown
          eyebrow="Products"
          title="What sold"
          total={report.totalSales}
          rows={report.byProduct.map((p) => ({ label: p.name, amount: p.amount, detail: `${p.qty} packs`, color: "#B8763E" }))}
        />
        <Breakdown
          eyebrow="Channels"
          title="Where sales came from"
          total={report.totalSales}
          rows={report.byChannel.map((c) => ({ label: channelLabel(c.name || null), amount: c.amount, detail: `${c.count} sales`, color: channelColor(c.name || null) }))}
          footnote={report.byChannel.some((c) => !c.name) ? "“Not set”: sales recorded before channels were added." : undefined}
        />
        <Breakdown
          eyebrow="Expenses"
          title="Where money went"
          total={report.totalExpenses}
          rows={report.byCategory.map((c) => ({ label: c.name, amount: c.amount, detail: `${c.count} entries`, color: CATEGORY_COLORS[c.name] ?? "#7A6A5C" }))}
        />
      </div>
    </div>
  );
}

function Breakdown({
  eyebrow,
  title,
  total,
  rows,
  footnote,
}: {
  eyebrow: string;
  title: string;
  total: number;
  rows: { label: string; amount: number; detail: string; color: string }[];
  footnote?: string;
}) {
  return (
    <Card className="p-5 sm:p-6">
      <p className="text-[11px] tracking-[0.18em] uppercase text-[#B8763E] font-medium">{eyebrow}</p>
      <h3 className="font-serif text-xl text-[#1A1410] mt-1 mb-4">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-[#1A1410]/45">Nothing yet.</p>
      ) : (
        <div className="space-y-3.5">
          {rows.map((r) => {
            const share = total ? r.amount / total : 0;
            return (
              <div key={r.label}>
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-[#1A1410] truncate">{r.label}</span>
                  <span className="font-medium tabular-nums shrink-0">{rs(r.amount)}</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-[#FAF6EE] overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(2, share * 100)}%`, background: r.color }} />
                </div>
                <p className="text-[10px] text-[#1A1410]/45 mt-1">
                  {r.detail} · {Math.round(share * 100)}%
                </p>
              </div>
            );
          })}
        </div>
      )}
      {footnote && <p className="text-[10px] text-[#1A1410]/40 mt-4">{footnote}</p>}
    </Card>
  );
}
