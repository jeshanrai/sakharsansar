"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Plus, Boxes, AlertTriangle, Trash2, Bell, Download, PackagePlus, PackageMinus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  Card,
  SectionHeading,
  Button,
  Modal,
  Input,
  Textarea,
  ConfirmDialog,
  EmptyState,
  Pagination,
  fmtDate,
  ktmDay,
} from "../_components/primitives";
import ProductPicker from "../_components/ProductPicker";
import { CATALOG } from "../_data/catalog";
import { useSeason, errorText } from "../_data/season";
import { toCsv, downloadText } from "../_data/csv";
import type { StockLine, StockEntry } from "../_data/types";
import { useTabVisit } from "../_data/tab";

/**
 * Stock on hand. Counting for a product starts at its first entry (the
 * opening count); every sale of it from then on comes off. See
 * backend/src/lib/stock.ts.
 */
export default function StockPage({ onToast }: { onToast: (msg: string) => void }) {
  const visit = useTabVisit();
  const { canEdit } = useSeason();
  const [lines, setLines] = useState<StockLine[] | null>(null);
  const [entries, setEntries] = useState<StockEntry[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [product, setProduct] = useState("");
  const [adding, setAdding] = useState<{ product: string; opening: boolean } | null>(null);
  const [alerting, setAlerting] = useState<StockLine | null>(null);
  const [confirmDel, setConfirmDel] = useState<StockEntry | null>(null);

  // Bumped after every change, to fetch both lists again.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    apiFetch("/stock")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StockLine[] | null) => alive && data && setLines(data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [version, visit]);

  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({ page: String(page), limit: "10" });
    if (product) qs.set("product", product);
    apiFetch(`/stock/entries?${qs.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { entries: StockEntry[]; totalPages: number } | null) => {
        if (!alive || !data) return;
        setEntries(data.entries);
        setTotalPages(data.totalPages);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [page, product, version, visit]);

  const reload = () => setVersion((v) => v + 1);

  // Catalogue products first, tracked or not; then anything else with entries.
  const cards = useMemo(() => {
    const byName = new Map((lines ?? []).map((l) => [l.product, l]));
    const fromCatalog = CATALOG.map((p) => ({ name: p.name, weight: p.weight, line: byName.get(p.name) ?? null }));
    const others = (lines ?? [])
      .filter((l) => !CATALOG.some((p) => p.name === l.product))
      .map((l) => ({ name: l.product, weight: null, line: l }));
    return [...fromCatalog, ...others];
  }, [lines]);

  const remove = async () => {
    if (!confirmDel) return;
    const e = confirmDel;
    setConfirmDel(null);
    const res = await apiFetch(`/stock/entries/${e.id}`, { method: "DELETE" });
    if (res.ok) {
      onToast("Entry removed");
      reload();
    } else onToast(await errorText(res, "Could not remove it"));
  };

  const exportCsv = () => {
    if (!lines) return;
    downloadText(
      `stock-${ktmDay()}.csv`,
      toCsv(lines, [
        { header: "Product", value: (l) => l.product },
        { header: "Counting since", value: (l) => fmtDate(l.since) },
        { header: "Added", value: (l) => l.added },
        { header: "Sold", value: (l) => l.sold },
        { header: "On hand", value: (l) => l.onHand },
        { header: "In open orders", value: (l) => l.inOpenOrders },
        { header: "Available", value: (l) => l.available },
        { header: "Warn at", value: (l) => l.alertAt ?? "" },
      ]),
    );
  };

  const low = (lines ?? []).filter((l) => l.low);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Inventory"
        title="Stock"
        description="Packs on hand. Record each batch as it comes in; sales take packs off on their own."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={exportCsv} disabled={!lines?.length}>
              <Download className="w-4 h-4" /> Export
            </Button>
            {canEdit && (
              <Button onClick={() => setAdding({ product: "", opening: false })}>
                <Plus className="w-4 h-4" /> Add stock
              </Button>
            )}
          </div>
        }
      />

      {low.length > 0 && (
        <div className="rounded-2xl border border-[#C4623E]/30 bg-[#C4623E]/8 px-4 py-3 text-sm text-[#5A3B22] flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-[#C4623E] mt-0.5 shrink-0" />
          <p>
            Running low: {low.map((l) => `${l.product} (${l.available} left)`).join(", ")}.
          </p>
        </div>
      )}

      {lines === null ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-48 rounded-2xl bg-white/60 animate-pulse" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {cards.map(({ name, weight, line }) => (
            <Card key={name} className={`p-5 ${line?.low ? "ring-2 ring-[#C4623E]/30" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-[#1A1410] truncate">{name}</p>
                  {weight && <p className="text-[11px] text-[#1A1410]/45">{weight} packs</p>}
                </div>
                {line?.low && (
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#C4623E] bg-[#C4623E]/10 rounded-full px-2 py-1">Low</span>
                )}
              </div>
              {line ? (
                <>
                  <div className="flex items-end gap-2 mt-3">
                    <p className={`font-serif text-4xl tabular-nums ${line.available <= 0 ? "text-rose-600" : "text-[#1A1410]"}`}>{line.available}</p>
                    <p className="text-xs text-[#1A1410]/50 pb-1.5">available</p>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <Mini label="On hand" value={line.onHand} />
                    <Mini label="In orders" value={line.inOpenOrders} />
                    <Mini label="Sold" value={line.sold} />
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 text-[11px] text-[#1A1410]/45">
                    <span>Counting since {fmtDate(line.since)}</span>
                    <button onClick={() => setAlerting(line)} className="flex items-center gap-1 hover:text-[#B8763E]">
                      <Bell className="w-3 h-3" /> {line.alertAt !== null ? `Warn at ${line.alertAt}` : "Set warning"}
                    </button>
                  </div>
                  {canEdit && (
                    <Button size="sm" variant="secondary" className="w-full mt-3" onClick={() => setAdding({ product: name, opening: false })}>
                      <Plus className="w-3.5 h-3.5" /> Add or correct
                    </Button>
                  )}
                </>
              ) : (
                <div className="mt-3">
                  <p className="text-sm text-[#1A1410]/55">Not counted yet.</p>
                  <p className="text-[11px] text-[#1A1410]/40 mt-1">Count the packs you have now and record it as the opening stock. Sales from then on come off it.</p>
                  {canEdit && (
                    <Button size="sm" className="w-full mt-3" onClick={() => setAdding({ product: name, opening: true })}>
                      <PackagePlus className="w-3.5 h-3.5" /> Record opening stock
                    </Button>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-[#1A1410]/5">
          <div>
            <p className="text-[11px] tracking-[0.18em] uppercase text-[#B8763E] font-medium">History</p>
            <h3 className="font-serif text-xl text-[#1A1410] mt-0.5">Stock entries</h3>
          </div>
          <select
            value={product}
            onChange={(e) => {
              setProduct(e.target.value);
              setPage(1);
            }}
            aria-label="Product"
            className="h-9 px-3 rounded-lg text-xs font-medium bg-[#FAF6EE] text-[#1A1410]/70 focus:outline-none cursor-pointer"
          >
            <option value="">All products</option>
            {cards.map((c) => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
          </select>
        </div>
        {entries.length === 0 ? (
          <EmptyState icon={Boxes} title="No entries yet" message="Opening counts, new batches and corrections show up here." />
        ) : (
          <div className="divide-y divide-[#1A1410]/5">
            {entries.map((e) => (
              <motion.div key={e.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-3 px-4 sm:px-5 py-3">
                <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${e.quantity > 0 ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}>
                  {e.quantity > 0 ? <PackagePlus className="w-4 h-4" /> : <PackageMinus className="w-4 h-4" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-[#1A1410] truncate">
                    <span className="font-semibold tabular-nums">{e.quantity > 0 ? "+" : ""}{e.quantity}</span> × {e.product}
                  </p>
                  <p className="text-[11px] text-[#1A1410]/45 truncate">
                    {e.kind === "PRODUCED" ? "New stock" : "Correction"} · {fmtDate(e.date)}
                    {e.createdByName ? ` · ${e.createdByName}` : ""}
                    {e.note ? ` · ${e.note}` : ""}
                  </p>
                </div>
                {canEdit && (
                  <button
                    onClick={() => setConfirmDel(e)}
                    aria-label="Remove entry"
                    className="h-8 w-8 rounded-lg bg-[#FAF6EE] text-[#1A1410]/50 hover:text-rose-500 hover:bg-rose-50 flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </motion.div>
            ))}
          </div>
        )}
        {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onPage={setPage} />}
      </Card>

      <Modal open={!!adding} onClose={() => setAdding(null)} title={adding?.opening ? "Opening stock" : "Add or correct stock"}>
        {adding && (
          <StockForm
            initialProduct={adding.product}
            opening={adding.opening}
            onClose={() => setAdding(null)}
            onSaved={(msg) => {
              onToast(msg);
              setAdding(null);
              reload();
            }}
            onError={onToast}
          />
        )}
      </Modal>

      <Modal open={!!alerting} onClose={() => setAlerting(null)} title="Low-stock warning" size="sm">
        {alerting && (
          <AlertForm
            line={alerting}
            onClose={() => setAlerting(null)}
            onSaved={() => {
              setAlerting(null);
              reload();
            }}
            onToast={onToast}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmDel}
        onClose={() => setConfirmDel(null)}
        onConfirm={remove}
        title="Remove this entry?"
        message={confirmDel ? `${confirmDel.quantity > 0 ? "+" : ""}${confirmDel.quantity} × ${confirmDel.product} will no longer count towards stock.` : ""}
        variant="danger"
        confirmLabel="Remove"
      />
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-[#FAF6EE] py-2">
      <p className="font-semibold text-sm tabular-nums text-[#1A1410]">{value}</p>
      <p className="text-[10px] text-[#1A1410]/45">{label}</p>
    </div>
  );
}

function StockForm({
  initialProduct,
  opening,
  onClose,
  onSaved,
  onError,
}: {
  initialProduct: string;
  opening: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [productName, setProductName] = useState(initialProduct);
  const [kind, setKind] = useState<"IN" | "OUT">("IN");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState(opening ? "Opening count" : "");
  const [date, setDate] = useState(ktmDay());
  const [reason, setReason] = useState<"PRODUCED" | "ADJUSTED">(opening ? "ADJUSTED" : "PRODUCED");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.trunc(Number(quantity));
    if (!(qty > 0)) return;
    const signed = kind === "OUT" ? -qty : qty;
    setSaving(true);
    const res = await apiFetch("/stock/entries", {
      method: "POST",
      body: JSON.stringify({ product: productName, quantity: signed, kind: kind === "OUT" ? "ADJUSTED" : reason, note, date }),
    });
    setSaving(false);
    if (res.ok) onSaved(`${signed > 0 ? "+" : ""}${signed} × ${productName} recorded`);
    else onError(await errorText(res, "Could not save"));
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <ProductPicker value={productName} onChange={(n) => setProductName(n)} />
      {!opening && (
        <div className="grid grid-cols-2 gap-2">
          {([
            ["IN", "Add packs", PackagePlus],
            ["OUT", "Take packs off", PackageMinus],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setKind(id)}
              className={`flex items-center justify-center gap-2 h-11 rounded-xl text-xs font-medium transition-all ${
                kind === id ? "bg-[#1A1410] text-[#FAF6EE] shadow-sm" : "bg-[#FAF6EE] text-[#1A1410]/55 hover:text-[#1A1410]"
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      )}
      {!opening && kind === "IN" && (
        <div className="grid grid-cols-2 gap-2">
          {([
            ["PRODUCED", "New batch made or received"],
            ["ADJUSTED", "Recount found more"],
          ] as const).map(([id, label]) => (
            <label key={id} className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs cursor-pointer ${reason === id ? "bg-[#B8763E]/10 text-[#1A1410]" : "bg-[#FAF6EE] text-[#1A1410]/55"}`}>
              <input type="radio" name="reason" checked={reason === id} onChange={() => setReason(id)} className="accent-[#B8763E]" />
              {label}
            </label>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Input
          label={opening ? "Packs you have now" : "Number of packs"}
          type="number"
          min="1"
          required
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
        <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <Textarea
        label="Note (optional)"
        rows={2}
        placeholder={kind === "OUT" ? "Damaged, given as samples, recount…" : "Batch, supplier…"}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {opening && (
        <p className="text-[11px] text-[#1A1410]/50">
          Sales of {productName || "this product"} from this date on will come off this count. Earlier sales are left out.
        </p>
      )}
      <div className="flex gap-2.5 pt-1">
        <Button variant="secondary" type="button" onClick={onClose} className="flex-1">Cancel</Button>
        <Button type="submit" className="flex-1" disabled={saving || !productName || !(Number(quantity) > 0)}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function AlertForm({ line, onClose, onSaved, onToast }: { line: StockLine; onClose: () => void; onSaved: () => void; onToast: (m: string) => void }) {
  const [level, setLevel] = useState(line.alertAt !== null ? String(line.alertAt) : "");
  const [saving, setSaving] = useState(false);
  const save = async (value: string) => {
    setSaving(true);
    const res = await apiFetch("/stock/alert", { method: "PUT", body: JSON.stringify({ product: line.product, alertAt: value === "" ? null : Number(value) }) });
    setSaving(false);
    if (res.ok) {
      onToast(value === "" ? "Warning turned off" : `You'll be warned at ${value} packs`);
      onSaved();
    } else onToast(await errorText(res, "Could not save"));
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(level);
      }}
      className="space-y-4"
    >
      <p className="text-sm text-[#1A1410]/60">
        Show {line.product} as running low, here and on the bell, when this many packs or fewer are available.
      </p>
      <Input label="Warn at (packs)" type="number" min="0" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="e.g. 20" />
      <div className="flex gap-2.5">
        {line.alertAt !== null ? (
          <Button variant="secondary" type="button" className="flex-1" onClick={() => save("")} disabled={saving}>Turn off</Button>
        ) : (
          <Button variant="secondary" type="button" className="flex-1" onClick={onClose}>Cancel</Button>
        )}
        <Button type="submit" className="flex-1" disabled={saving || level === ""}>Save</Button>
      </div>
    </form>
  );
}
