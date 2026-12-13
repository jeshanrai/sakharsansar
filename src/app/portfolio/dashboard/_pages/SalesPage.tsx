"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import { Plus, Edit3, Trash2, Search, ShoppingCart, Banknote, Landmark, CreditCard, FileText, HandCoins, Download, Store } from "lucide-react";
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
  Pagination,
  rs,
  ktmDay,
} from "../_components/primitives";
import ProductPicker from "../_components/ProductPicker";
import CollectModal, { type MoneyIn } from "../_components/CollectModal";
import { InvoiceModal, invoiceFromSale, type Invoice } from "../_components/InvoiceSheet";
import { PAYMENT_TONES, type Sale, type PaymentMethod } from "../_data/types";
import { CHANNELS, channelLabel, channelColor } from "../_data/channels";
import { catalogProduct } from "../_data/catalog";
import { toCsv, downloadText, fetchRows, csvDate } from "../_data/csv";
import { useSeason, errorText } from "../_data/season";
import { useTabVisit } from "../_data/tab";

const PM_ICONS: Record<PaymentMethod, React.ComponentType<{ className?: string }>> = {
  CASH: Banknote,
  ONLINE: Landmark,
  CREDIT: CreditCard,
};

type Filter = "ALL" | PaymentMethod | "OWED";
type ShopOption = { id: string; shopName: string; phone: string; address: string };

const emptyForm = () => ({
  customer: "",
  phone: "",
  product: "",
  quantity: "1",
  amount: "",
  paymentMethod: "CASH" as PaymentMethod,
  description: "",
  date: ktmDay(),
  channel: "",
  b2bClientId: "",
});

export default function SalesPage({ onToast }: { onToast: (msg: string) => void }) {
  const visit = useTabVisit();
  // Staff can record and edit sales in the current year; only the owner deletes.
  const { selected, isOwner, canEdit } = useSeason();
  const [sales, setSales] = useState<Sale[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOwed, setTotalOwed] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [channel, setChannel] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Sale | null>(null);
  const [confirmDel, setConfirmDel] = useState<Sale | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [collecting, setCollecting] = useState<Sale | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [shops, setShops] = useState<ShopOption[]>([]);
  const [exporting, setExporting] = useState(false);

  const [form, setForm] = useState(emptyForm);

  const fetchSales = useCallback(async (p: number, f: Filter, ch: string) => {
    setLoading(true);
    const qs = new URLSearchParams({ page: String(p), limit: "10" });
    if (f === "OWED") qs.set("owed", "1");
    else if (f !== "ALL") qs.set("paymentMethod", f);
    if (ch) qs.set("channel", ch);
    qs.set("season", String(selected));
    const res = await apiFetch(`/sales?${qs.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setSales(data.sales || []);
      setTotalPages(data.totalPages || 1);
      setTotalOwed(typeof data.totalOwed === "number" ? data.totalOwed : null);
    }
    setLoading(false);
  }, [selected]);

  useEffect(() => {
    fetchSales(page, filter, channel);
  }, [page, filter, channel, fetchSales, visit]);

  // The "sold to" list, loaded the first time the form opens.
  useEffect(() => {
    if (!formOpen || shops.length) return;
    apiFetch("/b2b/options")
      .then((r) => (r.ok ? r.json() : []))
      .then(setShops)
      .catch(() => {});
  }, [formOpen, shops.length]);

  const openForm = (sale?: Sale) => {
    if (sale) {
      setEditing(sale);
      setForm({
        customer: sale.customer,
        phone: sale.phone || "",
        product: sale.product,
        quantity: String(sale.quantity),
        amount: String(sale.amount),
        paymentMethod: sale.paymentMethod,
        description: sale.description || "",
        date: ktmDay(new Date(sale.date)),
        channel: sale.channel || "",
        b2bClientId: sale.b2bClientId || "",
      });
    } else {
      setEditing(null);
      setForm(emptyForm());
    }
    setFormOpen(true);
  };

  /** Catalogue price × quantity, when the product has a price. */
  const priced = (product: string, quantity: string, fallback: string) => {
    const p = catalogProduct(product);
    const q = Number(quantity);
    return p && q > 0 ? String(p.price * q) : fallback;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const payload = {
      ...form,
      quantity: Number(form.quantity),
      amount: Number(form.amount),
      channel: form.channel || null,
      b2bClientId: form.b2bClientId || null,
    };
    const res = editing
      ? await apiFetch(`/sales/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) })
      : await apiFetch("/sales", { method: "POST", body: JSON.stringify(payload) });
    setSubmitting(false);
    if (res.ok) {
      onToast(editing ? "Sale updated" : "Sale recorded");
      setFormOpen(false);
      setPage(1);
      fetchSales(1, filter, channel);
    } else {
      onToast(await errorText(res, "Save failed"));
    }
  };

  const remove = async () => {
    if (!confirmDel) return;
    const id = confirmDel.id;
    setConfirmDel(null);
    const res = await apiFetch(`/sales/${id}`, { method: "DELETE" });
    if (res.ok) {
      onToast("Sale deleted");
      fetchSales(page, filter, channel);
    } else {
      onToast(await errorText(res, "Delete failed"));
    }
  };

  const collect = async (m: MoneyIn): Promise<boolean> => {
    if (!collecting) return false;
    const res = await apiFetch(`/sales/${collecting.id}/collect`, { method: "POST", body: JSON.stringify(m) });
    if (!res.ok) {
      onToast(await errorText(res, "Could not record the payment"));
      return false;
    }
    const { owed } = await res.json();
    onToast(owed > 0 ? `${rs(m.amount)} recorded · ${rs(owed)} still owed` : `${collecting.customer} has paid in full`);
    fetchSales(page, filter, channel);
    return true;
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      type Row = {
        date: string; customer: string; phone: string | null; shop: string | null; product: string; quantity: number;
        amount: number; paymentMethod: string; collected: number; owed: number; channel: string | null; description: string | null; by: string | null;
      };
      const rows = await fetchRows<Row>("sales", selected);
      downloadText(
        `sales-year-${selected}.csv`,
        toCsv(rows, [
          { header: "Date", value: (r) => csvDate(r.date) },
          { header: "Customer", value: (r) => r.customer },
          { header: "Phone", value: (r) => r.phone },
          { header: "B2B shop", value: (r) => r.shop },
          { header: "Product", value: (r) => r.product },
          { header: "Qty", value: (r) => r.quantity },
          { header: "Amount (Rs.)", value: (r) => r.amount },
          { header: "Payment", value: (r) => r.paymentMethod },
          { header: "Collected (Rs.)", value: (r) => (r.paymentMethod === "CREDIT" ? r.collected : "") },
          { header: "Owed (Rs.)", value: (r) => (r.paymentMethod === "CREDIT" ? r.owed : "") },
          { header: "Channel", value: (r) => channelLabel(r.channel) },
          { header: "Note", value: (r) => r.description },
          { header: "Recorded by", value: (r) => r.by },
        ]),
      );
      onToast(`${rows.length} sales exported`);
    } catch {
      onToast("Export failed");
    }
    setExporting(false);
  };

  const filtered = useMemo(() => {
    if (!search) return sales;
    const q = search.toLowerCase();
    return sales.filter(
      (s) =>
        s.customer.toLowerCase().includes(q) ||
        s.product.toLowerCase().includes(q) ||
        (s.b2bClient?.shopName ?? "").toLowerCase().includes(q),
    );
  }, [sales, search]);

  const totals = useMemo(() => {
    const cash = sales.filter((s) => s.paymentMethod === "CASH").reduce((s, x) => s + x.amount, 0);
    const online = sales.filter((s) => s.paymentMethod === "ONLINE").reduce((s, x) => s + x.amount, 0);
    const credit = sales.filter((s) => s.paymentMethod === "CREDIT").reduce((s, x) => s + x.amount, 0);
    const owed = sales.reduce((s, x) => s + (x.owed ?? 0), 0);
    return { cash, online, credit, owed, all: cash + online + credit };
  }, [sales]);

  const shopFor = (id: string) => shops.find((s) => s.id === id);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Daily Log"
        title="Sales"
        description="Every in-store sale, repeat order, and walk-in, all captured here."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={exportCsv} disabled={exporting}>
              <Download className="w-4 h-4" /> {exporting ? "Exporting…" : "Export"}
            </Button>
            {canEdit && (
              <Button onClick={() => openForm()}>
                <Plus className="w-4 h-4" /> Record Sale
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {filter === "OWED" ? (
          <>
            <KPI label="Still to collect" value={rs(totalOwed ?? 0)} tone="orange" icon={HandCoins} />
            <KPI label="On this page" value={rs(totals.owed)} tone="orange" />
            <KPI label="Credit sales owing" value={String(sales.length)} />
            <KPI label="Page total sold" value={rs(totals.all)} />
          </>
        ) : (
          <>
            <KPI label="Page Total" value={rs(totals.all)} />
            <KPI label="Cash" value={rs(totals.cash)} tone="emerald" icon={Banknote} />
            <KPI label="Online" value={rs(totals.online)} tone="sky" icon={Landmark} />
            <KPI label="Credit" value={rs(totals.credit)} tone="orange" icon={CreditCard} />
          </>
        )}
      </div>

      <Card className="p-3 sm:p-4 flex flex-col lg:flex-row gap-3 lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#1A1410]/30" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search this page…"
            className="w-full h-10 pl-10 pr-3 rounded-xl bg-[#FAF6EE] border border-[#1A1410]/8 text-sm placeholder:text-[#1A1410]/30 focus:outline-none focus:border-[#B8763E]/50 focus:ring-2 focus:ring-[#B8763E]/15 transition-all"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide">
          {(["ALL", "CASH", "ONLINE", "CREDIT", "OWED"] as const).map((p) => (
            <button
              key={p}
              onClick={() => {
                setFilter(p);
                setPage(1);
              }}
              className={`h-9 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                filter === p ? "bg-[#1A1410] text-[#FAF6EE]" : "bg-[#FAF6EE] text-[#1A1410]/55 hover:text-[#1A1410]"
              }`}
            >
              {p === "ALL" ? "All" : p === "OWED" ? "Still owed" : p.charAt(0) + p.slice(1).toLowerCase()}
            </button>
          ))}
          <select
            value={channel}
            onChange={(e) => {
              setChannel(e.target.value);
              setPage(1);
            }}
            aria-label="Channel"
            className="h-9 px-3 rounded-lg text-xs font-medium bg-[#FAF6EE] text-[#1A1410]/70 border-none focus:outline-none cursor-pointer"
          >
            <option value="">All channels</option>
            {CHANNELS.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </div>
      </Card>

      <Card className="hidden md:block overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF6EE] border-b border-[#1A1410]/6">
                <Th>Customer</Th>
                <Th>Product</Th>
                <Th className="text-center">Qty</Th>
                <Th className="text-right">Amount</Th>
                <Th>Payment</Th>
                <Th>Date</Th>
                <Th>By</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((sale) => (
                <motion.tr
                  key={sale.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="border-b border-[#1A1410]/5 last:border-0 hover:bg-[#FAF6EE]/50 transition-colors"
                >
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-emerald-100 to-emerald-50 flex items-center justify-center text-emerald-700 text-xs font-semibold">
                        {sale.customer.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-[#1A1410] truncate">{sale.customer}</p>
                        {sale.b2bClient ? (
                          <p className="text-[11px] text-violet-700 flex items-center gap-1"><Store className="w-3 h-3" /> {sale.b2bClient.shopName}</p>
                        ) : (
                          sale.phone && <p className="text-[11px] text-[#1A1410]/45">{sale.phone}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-[#1A1410]/75">
                    {sale.product}
                    <ChannelTag channel={sale.channel} />
                  </td>
                  <td className="px-5 py-4 text-center text-[#1A1410]/75">×{sale.quantity}</td>
                  <td className="px-5 py-4 text-right font-semibold text-emerald-600 tabular-nums whitespace-nowrap">{rs(sale.amount)}</td>
                  <td className="px-5 py-4">
                    <Pill tone={PAYMENT_TONES[sale.paymentMethod]}>{sale.paymentMethod}</Pill>
                    <OwedLine sale={sale} />
                  </td>
                  <td className="px-5 py-4 text-[#1A1410]/45 text-xs">{new Date(sale.date).toLocaleDateString()}</td>
                  <td className="px-5 py-4 text-[#1A1410]/55 text-xs">
                    {sale.createdByAdmin?.name || "—"}
                    {sale.updatedByAdmin && <p className="text-[10px] text-[#1A1410]/30">edited by {sale.updatedByAdmin.name}</p>}
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex items-center justify-end gap-1">
                      {canEdit && (sale.owed ?? 0) > 0 && (
                        <button
                          onClick={() => setCollecting(sale)}
                          className="h-8 px-2.5 rounded-lg bg-orange-50 text-[#C4623E] hover:bg-orange-100 transition-colors flex items-center gap-1 text-[11px] font-semibold"
                        >
                          <HandCoins className="w-3.5 h-3.5" /> Collect
                        </button>
                      )}
                      <IconButton label="Invoice" onClick={() => setInvoice(invoiceFromSale(sale))}>
                        <FileText className="w-3.5 h-3.5" />
                      </IconButton>
                      {canEdit && (
                        <IconButton label="Edit sale" onClick={() => openForm(sale)}>
                          <Edit3 className="w-3.5 h-3.5" />
                        </IconButton>
                      )}
                      {isOwner && (
                        <button
                          onClick={() => setConfirmDel(sale)}
                          aria-label="Delete sale"
                          title="Delete sale"
                          className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 hover:text-rose-500 hover:bg-rose-50 transition-colors flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
        {loading && filtered.length === 0 && <div className="p-8 text-center text-sm text-[#1A1410]/40">Loading…</div>}
        {!loading && filtered.length === 0 && (
          <EmptyState
            icon={ShoppingCart}
            title={filter === "OWED" ? "Nothing owed" : "No sales found"}
            message={filter === "OWED" ? "Every credit sale this year has been paid." : "Try a different filter or add one."}
          />
        )}
        {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onPage={setPage} />}
      </Card>

      <div className="md:hidden space-y-3">
        {loading && filtered.length === 0 ? (
          <Card><div className="p-6 text-center text-sm text-[#1A1410]/40">Loading…</div></Card>
        ) : filtered.length === 0 ? (
          <Card><EmptyState icon={ShoppingCart} title={filter === "OWED" ? "Nothing owed" : "No sales yet"} message={filter === "OWED" ? "Every credit sale has been paid." : "Tap + to record one."} /></Card>
        ) : (
          filtered.map((sale) => {
            const Icon = PM_ICONS[sale.paymentMethod];
            return (
              <motion.div key={sale.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-emerald-100 to-emerald-50 flex items-center justify-center text-emerald-700 text-xs font-semibold shrink-0">
                      {sale.customer.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-[#1A1410] truncate">{sale.customer}</p>
                        <p className="font-semibold text-emerald-600 tabular-nums text-sm shrink-0">{rs(sale.amount)}</p>
                      </div>
                      <p className="text-xs text-[#1A1410]/50 truncate mt-0.5">
                        {sale.product} · ×{sale.quantity}
                        {sale.channel && ` · ${channelLabel(sale.channel)}`}
                      </p>
                      <OwedLine sale={sale} />
                      <div className="mt-3 flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs">
                          <Icon className="w-3.5 h-3.5 text-[#1A1410]/40" />
                          <Pill tone={PAYMENT_TONES[sale.paymentMethod]}>{sale.paymentMethod}</Pill>
                        </div>
                        <div className="flex items-center gap-1">
                          {canEdit && (sale.owed ?? 0) > 0 && (
                            <button onClick={() => setCollecting(sale)} aria-label="Collect payment" className="h-8 w-8 rounded-lg bg-orange-50 text-[#C4623E] flex items-center justify-center">
                              <HandCoins className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button onClick={() => setInvoice(invoiceFromSale(sale))} aria-label="Invoice" className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 flex items-center justify-center">
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && (
                            <button onClick={() => openForm(sale)} aria-label="Edit sale" className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 flex items-center justify-center">
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isOwner && (
                            <button onClick={() => setConfirmDel(sale)} aria-label="Delete sale" className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-rose-500 flex items-center justify-center">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>
              </motion.div>
            );
          })
        )}
        {totalPages > 1 && (
          <Card>
            <Pagination page={page} totalPages={totalPages} onPage={setPage} />
          </Card>
        )}
      </div>

      {canEdit && (
      <button
        onClick={() => openForm()}
        aria-label="Record sale"
        className="md:hidden fixed bottom-24 right-4 h-14 w-14 rounded-2xl bg-gradient-to-br from-[#B8763E] to-[#9A5F2E] text-white shadow-2xl shadow-[#B8763E]/30 flex items-center justify-center z-20 active:scale-95 transition-transform"
      >
        <Plus className="w-5 h-5" />
      </button>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? "Edit Sale" : "Record New Sale"}>
        <form onSubmit={submit} className="space-y-4">
          <Select
            label="Sold to a B2B shop? (optional)"
            value={form.b2bClientId}
            onChange={(e) => {
              const shop = shopFor(e.target.value);
              setForm({
                ...form,
                b2bClientId: e.target.value,
                customer: shop ? shop.shopName : form.customer,
                phone: shop ? shop.phone : form.phone,
                channel: shop ? "B2B" : form.channel === "B2B" ? "" : form.channel,
              });
            }}
          >
            <option value="">No, a customer</option>
            {editing?.b2bClient && !shopFor(editing.b2bClient.id) && (
              <option value={editing.b2bClient.id}>{editing.b2bClient.shopName}</option>
            )}
            {shops.map((s) => (
              <option key={s.id} value={s.id}>{s.shopName} · {s.address}</option>
            ))}
          </Select>
          <Input
            label="Customer"
            required
            placeholder="Customer name"
            value={form.customer}
            onChange={(e) => setForm({ ...form, customer: e.target.value })}
          />
          <Input
            label="Phone (optional)"
            placeholder="98XXXXXXXX"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <ProductPicker
            value={form.product}
            onChange={(name) => setForm({ ...form, product: name, amount: priced(name, form.quantity, form.amount) })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Quantity"
              type="number"
              min="1"
              required
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value, amount: priced(form.product, e.target.value, form.amount) })}
            />
            <Input
              label="Amount (Rs.)"
              type="number"
              required
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
          </div>
          {catalogProduct(form.product) && (
            <p className="text-[11px] text-[#1A1410]/45 -mt-2">
              List price {rs(catalogProduct(form.product)!.price)} each. Change the amount for a wholesale or agreed price.
            </p>
          )}
          <div>
            <label className="text-[11px] tracking-[0.14em] uppercase text-[#1A1410]/50 font-medium block mb-1.5">
              Payment Method
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["CASH", "ONLINE", "CREDIT"] as PaymentMethod[]).map((m) => {
                const active = form.paymentMethod === m;
                const Icon = PM_ICONS[m];
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setForm({ ...form, paymentMethod: m })}
                    className={`flex flex-col items-center gap-1.5 py-3 rounded-xl text-xs font-medium transition-all ${
                      active ? "bg-[#1A1410] text-[#FAF6EE] shadow-sm" : "bg-[#FAF6EE] text-[#1A1410]/55 hover:text-[#1A1410]"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {m}
                  </button>
                );
              })}
            </div>
            {editing && (editing.collected ?? 0) > 0 && (
              <p className="text-[11px] text-[#1A1410]/45 mt-1.5">
                {rs(editing.collected ?? 0)} has been collected on this sale, so it stays a credit sale.
              </p>
            )}
          </div>
          <Select
            label="Where did this sale come from?"
            required={!editing}
            value={form.channel}
            onChange={(e) => setForm({ ...form, channel: e.target.value })}
          >
            <option value="" disabled={!editing}>Choose a channel…</option>
            {CHANNELS.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </Select>
          <Textarea
            label="Note (optional)"
            rows={2}
            placeholder="Anything to remember…"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <Input
            label="Date"
            type="date"
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
          />
          <div className="flex gap-2.5 pt-2">
            <Button variant="secondary" type="button" onClick={() => setFormOpen(false)} className="flex-1">
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={submitting}>
              {submitting ? "Saving…" : editing ? "Update Sale" : "Record Sale"}
            </Button>
          </div>
        </form>
      </Modal>

      <CollectModal
        open={!!collecting}
        title="Collect payment"
        who={collecting ? collecting.b2bClient?.shopName ?? collecting.customer : ""}
        owed={collecting?.owed ?? 0}
        onClose={() => setCollecting(null)}
        onSubmit={collect}
      />

      <InvoiceModal invoice={invoice} onClose={() => setInvoice(null)} />

      <ConfirmDialog
        open={!!confirmDel}
        onClose={() => setConfirmDel(null)}
        onConfirm={remove}
        title="Delete sale?"
        message={`Remove the sale to ${confirmDel?.customer}? This cannot be undone.`}
        variant="danger"
        confirmLabel="Delete"
      />
    </div>
  );
}

function ChannelTag({ channel }: { channel?: string | null }) {
  if (!channel) return null;
  return (
    <span className="mt-1 flex items-center gap-1.5 text-[10px] text-[#1A1410]/45">
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: channelColor(channel) }} />
      {channelLabel(channel)}
    </span>
  );
}

function OwedLine({ sale }: { sale: Sale }) {
  if (sale.paymentMethod !== "CREDIT") return null;
  const owed = sale.owed ?? 0;
  const collected = sale.collected ?? 0;
  if (owed <= 0) return <p className="text-[10px] text-emerald-600 font-medium mt-1">Paid in full</p>;
  return (
    <p className="text-[10px] text-[#C4623E] font-medium mt-1">
      {rs(owed)} owed{collected > 0 ? ` · ${rs(collected)} paid` : ""}
    </p>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/60 hover:text-[#B8763E] hover:bg-[#B8763E]/10 transition-colors flex items-center justify-center"
    >
      {children}
    </button>
  );
}

function Th({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={`text-left px-5 py-3 font-medium text-[11px] tracking-[0.14em] uppercase text-[#1A1410]/50 ${className}`}>
      {children}
    </th>
  );
}

function KPI({
  label,
  value,
  tone = "default",
  icon: Icon,
}: {
  label: string;
  value: string;
  tone?: "emerald" | "sky" | "orange" | "default";
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const tones = {
    emerald: "text-emerald-600",
    sky: "text-sky-600",
    orange: "text-[#C4623E]",
    default: "text-[#1A1410]",
  };
  return (
    <Card className="p-4 sm:p-5" hover>
      <div className="flex items-start justify-between">
        <p className="text-[11px] tracking-[0.18em] uppercase text-[#1A1410]/45 font-medium">{label}</p>
        {Icon && <Icon className={`w-4 h-4 ${tones[tone]}`} />}
      </div>
      <p className={`font-serif text-xl sm:text-2xl mt-1.5 tabular-nums tracking-tight ${tones[tone]}`}>{value}</p>
    </Card>
  );
}
