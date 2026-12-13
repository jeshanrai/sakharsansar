"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { History, Search, ShoppingCart, ClipboardList, Receipt, Store, Inbox, Boxes, HandCoins, Settings, Users, CalendarRange } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Card, SectionHeading, EmptyState, Pagination, Segmented } from "../_components/primitives";
import type { AuditLog } from "../_data/types";
import { useTabVisit } from "../_data/tab";

const ENTITIES: { id: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "", label: "Everything", icon: History },
  { id: "sale", label: "Sales", icon: ShoppingCart },
  { id: "collection", label: "Payments", icon: HandCoins },
  { id: "order", label: "Orders", icon: ClipboardList },
  { id: "expense", label: "Expenses", icon: Receipt },
  { id: "b2b", label: "Shops", icon: Store },
  { id: "stock", label: "Stock", icon: Boxes },
  { id: "enquiry", label: "Enquiries", icon: Inbox },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "team", label: "Team", icon: Users },
  { id: "year", label: "Years", icon: CalendarRange },
];

const FIELD_LABEL: Record<string, string> = {
  customer: "Customer",
  phone: "Phone",
  product: "Product",
  quantity: "Qty",
  amount: "Amount",
  paymentMethod: "Payment",
  description: "Note",
  date: "Date",
  channel: "Channel",
  b2bClientId: "Shop",
  status: "Status",
  paymentStatus: "Payment status",
  shopName: "Shop name",
  contactPerson: "Contact",
  altPhone: "Alt. phone",
  email: "Email",
  type: "Type",
  address: "Address",
  mapUrl: "Map link",
  notes: "Notes",
  emails: "Emails",
  pan: "PAN/VAT",
  invoiceNote: "Invoice note",
};

/** A value from the history, written for people. */
function show(field: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (field === "date" && typeof v === "string") {
    return new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kathmandu" });
  }
  if (field === "b2bClientId") return "(a shop)";
  if (typeof v === "boolean") return v ? "on" : "off";
  if (Array.isArray(v)) return v.join(", ") || "—";
  if (typeof v === "number") return v.toLocaleString("en-US");
  return String(v);
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kathmandu" });

/**
 * Who changed what and when, newest first: every sale, payment, order,
 * expense, shop, stock and settings change made in the dashboard since this
 * history began. Edits show the old and new value of each field.
 */
export default function ActivityPage() {
  const visit = useTabVisit();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [entity, setEntity] = useState("");
  const [person, setPerson] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p: number, e: string, a: string, q: string) => {
    const qs = new URLSearchParams({ page: String(p), limit: "25" });
    if (e) qs.set("entity", e);
    if (a) qs.set("adminId", a);
    if (q.trim()) qs.set("search", q.trim());
    const res = await apiFetch(`/activity?${qs.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setLogs(data.logs);
      setPeople(data.people);
      setTotalPages(data.totalPages);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(page, entity, person, search), 250);
    return () => clearTimeout(t);
  }, [page, entity, person, search, load, visit]);

  const iconFor = (e: string) => ENTITIES.find((x) => x.id === e)?.icon ?? History;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Change history"
        title="Activity"
        description="Who added, changed or removed what, newest first. Edits show the old and new value."
      />

      <Card className="p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#1A1410]/30" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by customer, shop, product…"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-[#FAF6EE] border border-[#1A1410]/8 text-sm placeholder:text-[#1A1410]/30 focus:outline-none focus:border-[#B8763E]/50 focus:ring-2 focus:ring-[#B8763E]/15 transition-all"
            />
          </div>
          <select
            value={person}
            onChange={(e) => {
              setPerson(e.target.value);
              setPage(1);
            }}
            aria-label="Person"
            className="h-10 px-3 rounded-xl text-sm bg-[#FAF6EE] text-[#1A1410]/70 focus:outline-none cursor-pointer"
          >
            <option value="">Everyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <Segmented
          value={entity}
          onChange={(v) => {
            setEntity(v);
            setPage(1);
          }}
          options={ENTITIES.map((e) => ({ id: e.id, label: e.label }))}
        />
      </Card>

      <Card className="overflow-hidden">
        {loading && logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#1A1410]/40">Loading…</div>
        ) : logs.length === 0 ? (
          <EmptyState icon={History} title="Nothing here yet" message="Changes made from now on are recorded here." />
        ) : (
          <div className="divide-y divide-[#1A1410]/5">
            {logs.map((l) => {
              const Icon = iconFor(l.entity);
              const deleted = l.action === "delete" || l.action === "remove";
              return (
                <motion.div key={l.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3 px-4 sm:px-5 py-3.5">
                  <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${deleted ? "bg-rose-50 text-rose-500" : "bg-[#FAF6EE] text-[#B8763E]"}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-[#1A1410]">{l.summary}</p>
                    <p className="text-[11px] text-[#1A1410]/45 mt-0.5">
                      {l.adminName ?? "Someone"} · {when(l.at)}
                    </p>
                    {l.changes && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {Object.entries(l.changes).map(([field, [before, after]]) => (
                          <span key={field} className="text-[11px] rounded-lg bg-[#FAF6EE] px-2 py-1 text-[#1A1410]/70">
                            <span className="font-medium text-[#1A1410]">{FIELD_LABEL[field] ?? field}:</span>{" "}
                            <span className="line-through text-[#1A1410]/40">{show(field, before)}</span> → {show(field, after)}
                          </span>
                        ))}
                      </div>
                    )}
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
