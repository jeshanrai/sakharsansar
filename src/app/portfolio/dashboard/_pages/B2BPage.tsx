"use client";

import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import {
  Plus,
  Trash2,
  Search,
  Store,
  MapPin,
  Phone,
  Mail,
  User,
  Pencil,
  ExternalLink,
  Navigation,
  HandCoins,
  Clock,
  Download,
  BookOpen,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  Card,
  SectionHeading,
  Button,
  Pill,
  Modal,
  Input,
  Select,
  Textarea,
  ConfirmDialog,
  EmptyState,
  Segmented,
  rs,
  fmtDate,
} from "../_components/primitives";
import LedgerModal from "../_components/LedgerModal";
import { B2B_TONES, B2B_TYPES, type B2BClient, type B2BType } from "../_data/types";
import { useSeason } from "../_data/season";
import { toCsv, downloadText } from "../_data/csv";
import { useTabVisit } from "../_data/tab";

/** Build a Google Maps link for a shop — prefer a saved pin, else search the address. */
const mapsLink = (c: Pick<B2BClient, "mapUrl" | "address" | "shopName">) =>
  c.mapUrl?.trim()
    ? c.mapUrl
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.shopName} ${c.address}`)}`;

/** Keyless embeddable map — works off the address/pin with no API key. */
const mapsEmbed = (c: Pick<B2BClient, "address" | "shopName">) =>
  `https://maps.google.com/maps?q=${encodeURIComponent(`${c.shopName} ${c.address}`)}&z=14&output=embed`;

const emptyForm = {
  shopName: "",
  contactPerson: "",
  phone: "",
  altPhone: "",
  email: "",
  type: "RETAILER" as B2BType,
  address: "",
  mapUrl: "",
  notes: "",
};

type Stats = {
  total: number;
  retailers: number;
  wholesale: number;
  pinned: number;
  owedTotal?: number;
  owing?: number;
  quiet?: number;
  quietDays?: number;
};
type View = "all" | "owing" | "quiet";
type Sort = "recent" | "owed" | "lastSale";

/** "today", "3 days ago", "5 weeks ago" */
function since(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}

export default function B2BPage({ onToast }: { onToast: (msg: string) => void }) {
  const visit = useTabVisit();
  const { canEdit } = useSeason();
  const [clients, setClients] = useState<B2BClient[]>([]);
  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [account, setAccount] = useState<B2BClient | null>(null);
  const [exporting, setExporting] = useState(false);
  const [stats, setStats] = useState<Stats>({ total: 0, retailers: 0, wholesale: 0, pinned: 0 });
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"ALL" | B2BType>("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const perPage = 8;

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<B2BClient | null>(null);
  const [viewing, setViewing] = useState<B2BClient | null>(null);
  const [confirmDel, setConfirmDel] = useState<B2BClient | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const fetchClients = useCallback(async (p: number, f: "ALL" | B2BType, s: string, v: View = "all", so: Sort = "recent") => {
    setLoading(true);
    const qs = new URLSearchParams({ page: String(p), limit: String(perPage), view: v, sort: so });
    if (f !== "ALL") qs.set("type", f);
    if (s.trim()) qs.set("search", s.trim());
    const res = await apiFetch(`/b2b?${qs.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setClients(data.clients || []);
      setTotalPages(data.totalPages || 1);
      if (data.stats) setStats(data.stats);
    }
    setLoading(false);
  }, []);

  // Debounce so typing in the search box doesn't fire a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => fetchClients(page, filter, search, view, sort), 250);
    return () => clearTimeout(t);
  }, [page, filter, search, view, sort, fetchClients, visit]);

  const refresh = () => fetchClients(page, filter, search, view, sort);

  const exportCsv = async () => {
    setExporting(true);
    const res = await apiFetch(`/b2b?limit=500`);
    setExporting(false);
    if (!res.ok) {
      onToast("Export failed");
      return;
    }
    const rows: B2BClient[] = (await res.json()).clients;
    downloadText(
      "b2b-shops.csv",
      toCsv(rows, [
        { header: "Shop", value: (c) => c.shopName },
        { header: "Type", value: (c) => B2B_TONES[c.type].label },
        { header: "Contact person", value: (c) => c.contactPerson },
        { header: "Phone", value: (c) => c.phone },
        { header: "Alternate phone", value: (c) => c.altPhone },
        { header: "Email", value: (c) => c.email },
        { header: "Address", value: (c) => c.address },
        { header: "Map", value: (c) => c.mapUrl },
        { header: "Sales", value: (c) => c.salesCount ?? 0 },
        { header: "Bought (Rs.)", value: (c) => c.totalSales ?? 0 },
        { header: "Owes (Rs.)", value: (c) => c.owed ?? 0 },
        { header: "Last bought", value: (c) => (c.lastSaleAt ? fmtDate(c.lastSaleAt) : "") },
        { header: "Notes", value: (c) => c.notes },
      ]),
    );
    onToast(`${rows.length} shops exported`);
  };

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (c: B2BClient) => {
    setEditing(c);
    setForm({
      shopName: c.shopName,
      contactPerson: c.contactPerson ?? "",
      phone: c.phone,
      altPhone: c.altPhone ?? "",
      email: c.email ?? "",
      type: c.type,
      address: c.address,
      mapUrl: c.mapUrl ?? "",
      notes: c.notes ?? "",
    });
    setFormOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const payload = {
      shopName: form.shopName.trim(),
      contactPerson: form.contactPerson.trim() || null,
      phone: form.phone.trim(),
      altPhone: form.altPhone.trim() || null,
      email: form.email.trim() || null,
      type: form.type,
      address: form.address.trim(),
      mapUrl: form.mapUrl.trim() || null,
      notes: form.notes.trim() || null,
    };

    const res = editing
      ? await apiFetch(`/b2b/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) })
      : await apiFetch("/b2b", { method: "POST", body: JSON.stringify(payload) });
    setSubmitting(false);

    if (res.ok) {
      onToast(editing ? `${payload.shopName} updated` : `${payload.shopName} added`);
      setFormOpen(false);
      setEditing(null);
      setForm(emptyForm);
      const nextPage = editing ? page : 1;
      setPage(nextPage);
      fetchClients(nextPage, filter, search, view, sort);
    } else {
      onToast("Save failed");
    }
  };

  const remove = async () => {
    if (!confirmDel) return;
    const target = confirmDel;
    setConfirmDel(null);
    const res = await apiFetch(`/b2b/${target.id}`, { method: "DELETE" });
    if (res.ok) {
      onToast(`${target.shopName} removed`);
      // If we just removed the last row on a page, step back so we don't land on an empty page.
      const nextPage = clients.length === 1 && page > 1 ? page - 1 : page;
      setPage(nextPage);
      fetchClients(nextPage, filter, search, view, sort);
    } else {
      onToast("Delete failed");
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Wholesale · B2B"
        title="B2B Shops"
        description="Your directory of shops and businesses you supply, with main contact and location for each."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={exportCsv} disabled={exporting}>
              <Download className="w-4 h-4" /> {exporting ? "Exporting…" : "Export"}
            </Button>
            <Button onClick={openAdd}>
              <Plus className="w-4 h-4" /> Add Shop
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KPI label="Total Shops" value={String(stats.total)} icon={Store} />
        <KPI label="Owed to you" value={rs(stats.owedTotal ?? 0)} tone="orange" icon={HandCoins} hint={`${stats.owing ?? 0} shops owe`} />
        <KPI label={`Quiet ${stats.quietDays ?? 30}+ days`} value={String(stats.quiet ?? 0)} tone="violet" icon={Clock} hint="Bought before, not lately" />
        <KPI label="Map Pinned" value={String(stats.pinned)} tone="emerald" icon={MapPin} />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <Segmented<View>
          value={view}
          onChange={(v) => {
            setView(v);
            setPage(1);
            if (v === "owing") setSort("owed");
            if (v === "quiet") setSort("lastSale");
          }}
          options={[
            { id: "all", label: "All shops" },
            { id: "owing", label: "Owes money", count: stats.owing },
            { id: "quiet", label: `Quiet ${stats.quietDays ?? 30}+ days`, count: stats.quiet },
          ]}
        />
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as Sort);
            setPage(1);
          }}
          aria-label="Sort"
          className="h-9 px-3 rounded-lg text-xs font-medium bg-white border border-[#1A1410]/8 text-[#1A1410]/70 focus:outline-none cursor-pointer"
        >
          <option value="recent">Newest added</option>
          <option value="owed">Owes the most</option>
          <option value="lastSale">Longest since they bought</option>
        </select>
      </div>

      {/* Search + filter bar */}
      <Card className="p-3 sm:p-4 flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#1A1410]/30" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by shop, contact, area, or phone…"
            className="w-full h-10 pl-10 pr-3 rounded-xl bg-[#FAF6EE] border border-[#1A1410]/8 text-sm placeholder:text-[#1A1410]/30 focus:outline-none focus:border-[#B8763E]/50 focus:ring-2 focus:ring-[#B8763E]/15 transition-all"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1">
          {(["ALL", ...B2B_TYPES] as const).map((s) => (
            <button
              key={s}
              onClick={() => {
                setFilter(s);
                setPage(1);
              }}
              className={`h-9 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                filter === s ? "bg-[#1A1410] text-[#FAF6EE]" : "bg-[#FAF6EE] text-[#1A1410]/55 hover:text-[#1A1410]"
              }`}
            >
              {s === "ALL" ? "All" : B2B_TONES[s as B2BType].label}
            </button>
          ))}
        </div>
      </Card>

      {/* Desktop table */}
      <Card className="hidden md:block overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF6EE] border-b border-[#1A1410]/6">
                <Th>Shop</Th>
                <Th>Main Contact</Th>
                <Th>Type</Th>
                <Th className="text-right">Bought</Th>
                <Th className="text-right">Owes</Th>
                <Th>Last bought</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <motion.tr
                  key={c.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="border-b border-[#1A1410]/5 last:border-0 hover:bg-[#FAF6EE]/50 transition-colors"
                >
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#E8A857]/30 to-[#B8763E]/20 flex items-center justify-center text-[#B8763E] shrink-0">
                        <Store className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <button
                          onClick={() => setViewing(c)}
                          className="font-medium text-[#1A1410] truncate hover:text-[#B8763E] transition-colors text-left"
                        >
                          {c.shopName}
                        </button>
                        <a
                          href={mapsLink(c)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-[#1A1410]/45 truncate flex items-center gap-1 hover:text-[#B8763E] max-w-[220px]"
                        >
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">{c.contactPerson ? `${c.contactPerson} · ${c.address}` : c.address}</span>
                        </a>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <a href={`tel:${c.phone}`} className="font-medium text-[#1A1410] hover:text-[#B8763E] transition-colors flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-[#1A1410]/40" /> {c.phone}
                    </a>
                    {c.altPhone && <p className="text-[11px] text-[#1A1410]/45 mt-0.5 pl-[18px]">{c.altPhone}</p>}
                  </td>
                  <td className="px-5 py-4">
                    <Pill tone={B2B_TONES[c.type]}>{B2B_TONES[c.type].label}</Pill>
                  </td>
                  <td className="px-5 py-4 text-right tabular-nums">
                    <p className="font-medium text-[#1A1410]">{rs(c.totalSales ?? 0)}</p>
                    <p className="text-[11px] text-[#1A1410]/45">{c.salesCount ?? 0} sales</p>
                  </td>
                  <td className={`px-5 py-4 text-right tabular-nums font-semibold ${(c.owed ?? 0) > 0 ? "text-[#C4623E]" : "text-[#1A1410]/30"}`}>
                    {(c.owed ?? 0) > 0 ? rs(c.owed ?? 0) : "—"}
                  </td>
                  <td className="px-5 py-4 text-xs text-[#1A1410]/60 whitespace-nowrap">{since(c.lastSaleAt)}</td>
                  <td className="px-5 py-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => setAccount(c)}
                        title="Account: sales, payments, balance"
                        className="h-8 px-2.5 rounded-lg bg-[#FAF6EE] text-[#1A1410]/70 hover:text-[#B8763E] hover:bg-[#B8763E]/10 transition-colors flex items-center gap-1 text-[11px] font-semibold"
                      >
                        <BookOpen className="w-3.5 h-3.5" /> Account
                      </button>
                      <a
                        href={mapsLink(c)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open in Maps"
                        className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 hover:text-emerald-600 hover:bg-emerald-50 transition-colors flex items-center justify-center"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                      </a>
                      <button
                        onClick={() => openEdit(c)}
                        title="Edit"
                        className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 hover:text-[#B8763E] hover:bg-[#B8763E]/10 transition-colors flex items-center justify-center"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setConfirmDel(c)}
                        title="Remove"
                        className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 hover:text-rose-500 hover:bg-rose-50 transition-colors flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
        {clients.length === 0 && (
          <EmptyState icon={Store} title={loading ? "Loading…" : "No shops found"} message={loading ? "Fetching your directory." : "Try a different filter or add one."} />
        )}
        {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onPage={setPage} />}
      </Card>

      {/* Mobile cards */}
      <div className="md:hidden space-y-3">
        {clients.length === 0 ? (
          <Card><EmptyState icon={Store} title={loading ? "Loading…" : "No shops"} message={loading ? "Fetching your directory." : "Tap + to add one."} /></Card>
        ) : (
          clients.map((c) => (
            <motion.div key={c.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
              <Card className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <button onClick={() => setViewing(c)} className="font-medium text-[#1A1410] truncate text-left">
                      {c.shopName}
                    </button>
                    {c.contactPerson && <p className="text-xs text-[#1A1410]/50 truncate">{c.contactPerson}</p>}
                  </div>
                  <Pill tone={B2B_TONES[c.type]}>{B2B_TONES[c.type].label}</Pill>
                </div>
                <div className="mt-2 flex items-center gap-3 text-xs">
                  <span className="text-[#1A1410]/60">Bought <span className="font-medium text-[#1A1410] tabular-nums">{rs(c.totalSales ?? 0)}</span></span>
                  {(c.owed ?? 0) > 0 && <span className="font-semibold text-[#C4623E] tabular-nums">Owes {rs(c.owed ?? 0)}</span>}
                  <span className="text-[#1A1410]/45 ml-auto">{since(c.lastSaleAt)}</span>
                </div>
                <div className="mt-3 pt-3 border-t border-[#1A1410]/5 grid grid-cols-1 gap-1.5 text-xs text-[#1A1410]/55">
                  <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 text-[#1A1410] font-medium">
                    <Phone className="w-3 h-3 shrink-0 text-[#1A1410]/40" /> {c.phone}
                  </a>
                  <a href={mapsLink(c)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5">
                    <MapPin className="w-3 h-3 shrink-0 text-[#1A1410]/40" /> <span className="truncate">{c.address}</span>
                  </a>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <a
                    href={mapsLink(c)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 h-9 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    <Navigation className="w-3.5 h-3.5" /> Map
                  </a>
                  <a
                    href={`tel:${c.phone}`}
                    className="flex-1 h-9 rounded-lg bg-[#1A1410] text-[#FAF6EE] text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5" /> Call
                  </a>
                  <button
                    onClick={() => setAccount(c)}
                    className="flex-1 h-9 rounded-lg bg-[#FAF6EE] text-[#1A1410] text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    <BookOpen className="w-3.5 h-3.5" /> Account
                  </button>
                  <button
                    onClick={() => openEdit(c)}
                    className="h-9 w-9 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 flex items-center justify-center shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setConfirmDel(c)}
                    className="h-9 w-9 rounded-lg bg-[#FAF6EE] text-rose-500 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </Card>
            </motion.div>
          ))
        )}
        {totalPages > 1 && (
          <Card>
            <Pagination page={page} totalPages={totalPages} onPage={setPage} />
          </Card>
        )}
      </div>

      {/* Floating add */}
      <button
        onClick={openAdd}
        className="md:hidden fixed bottom-24 right-4 h-14 w-14 rounded-2xl bg-gradient-to-br from-[#B8763E] to-[#9A5F2E] text-white shadow-2xl shadow-[#B8763E]/30 flex items-center justify-center z-20 active:scale-95 transition-transform"
      >
        <Plus className="w-5 h-5" />
      </button>

      {/* Add / Edit modal */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? "Edit Shop" : "Add B2B Shop"} size="lg">
        <form onSubmit={submit} className="space-y-4">
          <Input
            label="Shop / Business Name"
            required
            placeholder="e.g. Himalayan Organics Mart"
            value={form.shopName}
            onChange={(e) => setForm({ ...form, shopName: e.target.value })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Contact Person"
              placeholder="Who to ask for"
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
            />
            <Select label="Shop Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as B2BType })}>
              {B2B_TYPES.map((t) => <option key={t} value={t}>{B2B_TONES[t].label}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Main Contact Number"
              required
              type="tel"
              placeholder="98XXXXXXXX"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              label="Alternate Phone"
              type="tel"
              placeholder="Optional"
              value={form.altPhone}
              onChange={(e) => setForm({ ...form, altPhone: e.target.value })}
            />
          </div>
          <Input
            label="Email"
            type="email"
            placeholder="Optional"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Input
            label="Location / Address"
            required
            placeholder="Area, City"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <Input
            label="Google Maps Link (location pin)"
            type="url"
            placeholder="https://maps.app.goo.gl/…  (optional)"
            value={form.mapUrl}
            onChange={(e) => setForm({ ...form, mapUrl: e.target.value })}
          />
          <Textarea
            label="Notes (optional)"
            rows={2}
            placeholder="Order volume, credit terms, delivery preferences…"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
          <div className="flex gap-2.5 pt-2">
            <Button variant="secondary" type="button" onClick={() => setFormOpen(false)} className="flex-1">
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="flex-1">
              {submitting ? "Saving…" : editing ? "Save Changes" : "Add Shop"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Detail view with embedded map */}
      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.shopName ?? "Shop"} size="lg">
        {viewing && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <Pill tone={B2B_TONES[viewing.type]}>{B2B_TONES[viewing.type].label}</Pill>
              <span className="text-[11px] text-[#1A1410]/40">
                Added {new Date(viewing.createdAt).toLocaleDateString()}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DetailRow icon={User} label="Contact person" value={viewing.contactPerson ?? "—"} />
              <DetailRow icon={Phone} label="Main number" value={viewing.phone} href={`tel:${viewing.phone}`} />
              {viewing.altPhone && <DetailRow icon={Phone} label="Alternate" value={viewing.altPhone} href={`tel:${viewing.altPhone}`} />}
              {viewing.email && <DetailRow icon={Mail} label="Email" value={viewing.email} href={`mailto:${viewing.email}`} />}
              <DetailRow icon={MapPin} label="Location" value={viewing.address} />
            </div>

            {viewing.notes && (
              <div className="rounded-xl bg-[#FAF6EE] px-4 py-3 text-sm text-[#1A1410]/70">{viewing.notes}</div>
            )}

            {/* Keyless embedded map */}
            <div className="rounded-2xl overflow-hidden border border-[#1A1410]/8 aspect-video bg-[#FAF6EE]">
              <iframe
                title={`Map of ${viewing.shopName}`}
                src={mapsEmbed(viewing)}
                className="w-full h-full"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>

            <div className="flex gap-2.5">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  const c = viewing;
                  setViewing(null);
                  setAccount(c);
                }}
              >
                <BookOpen className="w-4 h-4" /> Account
              </Button>
              <a href={`tel:${viewing.phone}`} className="flex-1">
                <Button className="w-full"><Phone className="w-4 h-4" /> Call</Button>
              </a>
              <a href={mapsLink(viewing)} target="_blank" rel="noopener noreferrer" className="flex-1">
                <Button variant="secondary" className="w-full"><ExternalLink className="w-4 h-4" /> Open in Maps</Button>
              </a>
            </div>
          </div>
        )}
      </Modal>

      <LedgerModal client={account} canEdit={canEdit} onClose={() => setAccount(null)} onToast={onToast} onChanged={refresh} />

      <ConfirmDialog
        open={!!confirmDel}
        onClose={() => setConfirmDel(null)}
        onConfirm={remove}
        title="Remove shop?"
        message={`${confirmDel?.shopName} will be removed from your B2B directory.`}
        variant="danger"
        confirmLabel="Remove"
      />
    </div>
  );
}

function Th({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={`text-left px-5 py-3 font-medium text-[11px] tracking-[0.14em] uppercase text-[#1A1410]/50 ${className}`}>
      {children}
    </th>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  href?: string;
}) {
  const body = (
    <div className="flex items-start gap-2.5">
      <div className="h-8 w-8 rounded-lg bg-[#FAF6EE] flex items-center justify-center shrink-0">
        <Icon className="w-3.5 h-3.5 text-[#B8763E]" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] tracking-[0.14em] uppercase text-[#1A1410]/45 font-medium">{label}</p>
        <p className="text-sm text-[#1A1410] truncate">{value}</p>
      </div>
    </div>
  );
  return href ? (
    <a href={href} className="hover:opacity-75 transition-opacity">{body}</a>
  ) : (
    body
  );
}

function Pagination({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (p: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 p-4 border-t border-[#1A1410]/5">
      <button
        onClick={() => onPage(Math.max(1, page - 1))}
        disabled={page === 1}
        className="h-9 px-3 rounded-lg text-xs font-medium bg-[#FAF6EE] text-[#1A1410]/70 disabled:opacity-40 hover:bg-[#1A1410]/5 transition-colors"
      >
        Previous
      </button>
      <span className="text-xs text-[#1A1410]/50">
        Page {page} of {totalPages}
      </span>
      <button
        onClick={() => onPage(Math.min(totalPages, page + 1))}
        disabled={page === totalPages}
        className="h-9 px-3 rounded-lg text-xs font-medium bg-[#FAF6EE] text-[#1A1410]/70 disabled:opacity-40 hover:bg-[#1A1410]/5 transition-colors"
      >
        Next
      </button>
    </div>
  );
}

function KPI({
  label,
  value,
  tone = "default",
  icon: Icon,
  hint,
}: {
  label: string;
  value: string;
  tone?: "sky" | "emerald" | "violet" | "orange" | "default";
  icon?: React.ComponentType<{ className?: string }>;
  hint?: string;
}) {
  const tones = {
    orange: "text-[#C4623E]",
    sky: "text-sky-600",
    emerald: "text-emerald-600",
    violet: "text-violet-600",
    default: "text-[#1A1410]",
  };
  return (
    <Card className="p-4 sm:p-5" hover>
      <div className="flex items-start justify-between">
        <p className="text-[11px] tracking-[0.18em] uppercase text-[#1A1410]/45 font-medium">{label}</p>
        {Icon && <Icon className={`w-4 h-4 ${tones[tone]}`} />}
      </div>
      <p className={`font-serif text-2xl sm:text-3xl mt-1.5 tabular-nums tracking-tight ${tones[tone]}`}>{value}</p>
      {hint && <p className="text-[11px] text-[#1A1410]/45 mt-1">{hint}</p>}
    </Card>
  );
}
