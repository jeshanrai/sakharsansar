"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Search, Users, Repeat, Phone, MessageCircle, Download, UserCheck, Hourglass, Store } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Card, SectionHeading, Button, EmptyState, Pagination, Segmented, Stat, rs, fmtDate } from "../_components/primitives";
import { whatsappDigits } from "../_components/InvoiceSheet";
import { channelLabel } from "../_data/channels";
import { toCsv, downloadText, fetchRows, csvDate } from "../_data/csv";
import type { Customer } from "../_data/types";
import { useTabVisit } from "../_data/tab";

type View = "all" | "repeat" | "lapsed";
type Sort = "recent" | "spent" | "purchases";
type Stats = { customers: number; repeat: number; repeatShare: number; repeatSpent: number; lapsed: number };

/**
 * Everyone who has bought, worked out from orders and sales by phone number.
 * All years. See backend/src/routes/customers.ts for how people are matched.
 */
export default function CustomersPage({ onToast }: { onToast: (msg: string) => void }) {
  const visit = useTabVisit();
  const [rows, setRows] = useState<Customer[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p: number, q: string, v: View, so: Sort) => {
    const qs = new URLSearchParams({ page: String(p), limit: "15", view: v, sort: so });
    if (q.trim()) qs.set("search", q.trim());
    const res = await apiFetch(`/customers?${qs.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setRows(data.customers);
      setStats(data.stats);
      setTotalPages(data.totalPages);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(page, search, view, sort), 250);
    return () => clearTimeout(t);
  }, [page, search, view, sort, load, visit]);

  const exportCsv = async () => {
    try {
      const all = await fetchRows<Customer>("customers");
      downloadText(
        "customers.csv",
        toCsv(all, [
          { header: "Name", value: (c) => c.name },
          { header: "Phone", value: (c) => c.phone },
          { header: "Email", value: (c) => c.email },
          { header: "Address", value: (c) => c.address },
          { header: "B2B shop", value: (c) => c.shop },
          { header: "Purchases", value: (c) => c.purchases },
          { header: "Packs", value: (c) => c.packs },
          { header: "Spent (Rs.)", value: (c) => c.spent },
          { header: "First bought", value: (c) => csvDate(c.firstAt) },
          { header: "Last bought", value: (c) => csvDate(c.lastAt) },
          { header: "Channels", value: (c) => c.channels.map(channelLabel).join("; ") },
          { header: "Products", value: (c) => c.products.join("; ") },
        ]),
      );
      onToast(`${all.length} customers exported`);
    } catch {
      onToast("Export failed");
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="People"
        title="Customers"
        description="Everyone who has bought, from orders and sales, matched by phone number. All years."
        action={
          <Button variant="secondary" onClick={exportCsv}>
            <Download className="w-4 h-4" /> Export
          </Button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Customers" value={String(stats?.customers ?? "…")} icon={Users} />
        <Stat
          label="Came back"
          value={String(stats?.repeat ?? "…")}
          hint={stats ? `${Math.round(stats.repeatShare * 100)}% bought more than once` : undefined}
          tone="emerald"
          icon={Repeat}
        />
        <Stat label="Spent by repeat buyers" value={rs(stats?.repeatSpent ?? 0)} tone="sky" icon={UserCheck} />
        <Stat label="Repeat buyers gone quiet" value={String(stats?.lapsed ?? "…")} hint="Nothing in 60+ days" tone="orange" icon={Hourglass} />
      </div>

      <Card className="p-3 sm:p-4 flex flex-col lg:flex-row gap-3 lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#1A1410]/30" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search everyone by name, phone, area or shop…"
            className="w-full h-10 pl-10 pr-3 rounded-xl bg-[#FAF6EE] border border-[#1A1410]/8 text-sm placeholder:text-[#1A1410]/30 focus:outline-none focus:border-[#B8763E]/50 focus:ring-2 focus:ring-[#B8763E]/15 transition-all"
          />
        </div>
        <Segmented<View>
          value={view}
          onChange={(v) => {
            setView(v);
            setPage(1);
          }}
          options={[
            { id: "all", label: "Everyone" },
            { id: "repeat", label: "Came back" },
            { id: "lapsed", label: "Gone quiet", count: stats?.lapsed },
          ]}
        />
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as Sort);
            setPage(1);
          }}
          aria-label="Sort"
          className="h-9 px-3 rounded-lg text-xs font-medium bg-[#FAF6EE] text-[#1A1410]/70 focus:outline-none cursor-pointer"
        >
          <option value="recent">Most recent</option>
          <option value="spent">Spent the most</option>
          <option value="purchases">Bought most often</option>
        </select>
      </Card>

      <Card className="overflow-hidden">
        {loading && rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#1A1410]/40">Loading…</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={Users} title="No customers found" message="Try another search or filter." />
        ) : (
          <div className="divide-y divide-[#1A1410]/5">
            {rows.map((c) => {
              const wa = whatsappDigits(c.phone);
              return (
                <motion.div key={c.key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#E8A857]/25 to-[#B8763E]/15 flex items-center justify-center text-[#9A5F2E] text-xs font-semibold shrink-0">
                      {c.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-[#1A1410] truncate flex items-center gap-2">
                        {c.name}
                        {c.purchases > 1 && (
                          <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 rounded-full px-2 py-0.5">×{c.purchases}</span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#1A1410]/50 truncate">
                        {c.shop && (
                          <span className="text-violet-700 inline-flex items-center gap-1 mr-1.5"><Store className="w-3 h-3" />{c.shop} ·</span>
                        )}
                        {c.phone ?? "No phone"}
                        {c.address ? ` · ${c.address.split("\n")[0]}` : ""}
                      </p>
                      <p className="text-[11px] text-[#1A1410]/40 truncate">
                        {c.products.join(", ")}
                        {c.channels.length > 0 && ` · via ${c.channels.map(channelLabel).join(", ")}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 sm:gap-6 pl-[52px] sm:pl-0">
                    <div className="text-right">
                      <p className="font-semibold text-sm tabular-nums text-[#1A1410]">{rs(c.spent)}</p>
                      <p className="text-[10px] text-[#1A1410]/45">{c.packs} packs</p>
                    </div>
                    <div className="text-right w-24">
                      <p className="text-xs text-[#1A1410]/70">{fmtDate(c.lastAt)}</p>
                      <p className="text-[10px] text-[#1A1410]/40">since {fmtDate(c.firstAt)}</p>
                    </div>
                    <div className="flex gap-1">
                      {c.phone && (
                        <a href={`tel:${c.phone}`} aria-label={`Call ${c.name}`} className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 hover:text-[#B8763E] flex items-center justify-center">
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {wa && (
                        <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${c.name}`} className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 hover:text-emerald-600 flex items-center justify-center">
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
        {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onPage={setPage} />}
      </Card>
    </div>
  );
}
