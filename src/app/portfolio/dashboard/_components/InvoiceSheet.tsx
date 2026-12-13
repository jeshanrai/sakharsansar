"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Printer, MessageCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { SITE } from "@/lib/site";
import { orderRef } from "@/lib/order-pricing";
import { Modal, Button, rs, fmtDate } from "./primitives";
import { channelLabel } from "../_data/channels";
import type { Order, Sale } from "../_data/types";

/**
 * Invoices and receipts for an order or a sale: shown in a modal, printed
 * (or saved as PDF from the print dialog) and sent on WhatsApp as text.
 *
 * The business name, address and phone come from src/lib/site.ts; a PAN or
 * VAT number and a footer line are printed only if the owner has set them in
 * Settings. Nothing is invented: no tax lines, because no tax is recorded.
 */

export type InvoiceLine = { description: string; quantity: number; unitPrice: number; amount: number };

export type Invoice = {
  number: string;
  date: string;
  reference: string;
  billTo: { name: string; phone?: string | null; email?: string | null; address?: string | null };
  lines: InvoiceLine[];
  subtotal: number;
  discount: { label: string; amount: number } | null;
  /** null: not charged on this invoice (quoted separately). */
  delivery: number | null;
  total: number;
  paid: number;
  due: number;
  paymentNote: string;
  /** A line under the totals, e.g. how delivery is charged. */
  note?: string | null;
};

export function invoiceFromOrder(o: Order): Invoice {
  const unit = o.unitPrice ?? (o.subtotal ? o.subtotal / o.quantity : o.amount / o.quantity);
  const subtotal = o.subtotal ?? Math.round(unit * o.quantity * 100) / 100;
  const discount = o.discount ? { label: o.discountCode ? `Discount (${o.discountCode})` : "Discount", amount: o.discount } : null;
  const delivery = o.deliveryFee ?? (o.freeDelivery ? 0 : null);
  const paidOnline = o.paymentMethod === "FONEPAY" && o.paymentStatus === "VERIFIED";
  const paid = paidOnline ? o.amount : 0;
  return {
    number: `#${orderRef(o.id)}`,
    date: o.createdAt,
    reference: `Order #${orderRef(o.id)} · ${channelLabel(o.channel ?? "WEBSITE")}`,
    billTo: { name: o.customer, phone: o.phone, email: o.email ?? null, address: o.address },
    lines: [{ description: o.product, quantity: o.quantity, unitPrice: unit, amount: subtotal }],
    subtotal,
    discount,
    delivery,
    total: o.amount,
    paid,
    due: Math.max(0, o.amount - paid),
    paymentNote:
      o.paymentMethod === "FONEPAY"
        ? paidOnline
          ? "Paid by Fonepay QR"
          : "Fonepay payment being checked"
        : "Cash on delivery",
    note: delivery === null ? "Delivery, if any, is charged separately as agreed on the call." : null,
  };
}

export function invoiceFromSale(s: Sale): Invoice {
  const paid = s.paymentMethod === "CREDIT" ? s.collected ?? 0 : s.amount;
  const due = s.paymentMethod === "CREDIT" ? s.owed ?? s.amount - paid : 0;
  const ref = s.id.slice(-6).toUpperCase();
  return {
    number: `#S${ref}`,
    date: s.date,
    reference: `Sale #S${ref}${s.channel ? ` · ${channelLabel(s.channel)}` : ""}`,
    billTo: { name: s.b2bClient?.shopName ?? s.customer, phone: s.phone ?? s.b2bClient?.phone ?? null, address: s.b2bClient?.address ?? null },
    lines: [{ description: s.product, quantity: s.quantity, unitPrice: s.amount / s.quantity, amount: s.amount }],
    subtotal: s.amount,
    discount: null,
    delivery: null,
    total: s.amount,
    paid,
    due,
    paymentNote:
      s.paymentMethod === "CASH" ? "Paid in cash" : s.paymentMethod === "ONLINE" ? "Paid online" : due > 0 ? "On credit" : "Credit, paid in full",
  };
}

// ── Business details (PAN, footer), fetched once per session ──────────
type Business = { pan: string; invoiceNote: string };
let businessCache: Promise<Business> | null = null;
export function loadBusiness(): Promise<Business> {
  businessCache ??= apiFetch("/settings/business")
    .then((r) => (r.ok ? r.json() : { pan: "", invoiceNote: "" }))
    .catch(() => ({ pan: "", invoiceNote: "" }));
  return businessCache;
}
/** After Settings saves new details. */
export function forgetBusiness() {
  businessCache = null;
}

// ── Printing ──────────────────────────────────────────────────────────
// What to print is rendered into its own element at the end of <body>, and
// the print stylesheet hides everything else. The modal it is previewed in
// is fixed-position and scrolls, which would cut a printed page short.
const PRINT_CSS = `
#print-root { display: none; }
@media print {
  body > *:not(#print-root) { display: none !important; }
  #print-root { display: block !important; }
  @page { margin: 14mm; }
}`;

export function PrintArea({ children }: { children: ReactNode }) {
  const [el] = useState(() => {
    if (typeof document === "undefined") return null;
    const div = document.createElement("div");
    div.id = "print-root";
    return div;
  });
  useEffect(() => {
    if (!el) return;
    document.body.appendChild(el);
    return () => el.remove();
  }, [el]);
  if (!el) return null;
  return createPortal(
    <>
      <style>{PRINT_CSS}</style>
      {children}
    </>,
    el,
  );
}

/** 98XXXXXXXX → 97798XXXXXXXX, for wa.me. Null if it isn't a usable number. */
export function whatsappDigits(phone?: string | null): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length === 10 && d.startsWith("9")) return `977${d}`;
  if (d.length === 13 && d.startsWith("977")) return d;
  return d.length >= 10 ? d : null;
}

function invoiceText(inv: Invoice, business: Business): string {
  return [
    `${SITE.name} · ${inv.due > 0 ? "Invoice" : "Receipt"} ${inv.number}`,
    fmtDate(inv.date),
    "",
    ...inv.lines.map((l) => `${l.quantity} × ${l.description} @ ${rs(l.unitPrice)} = ${rs(l.amount)}`),
    ...(inv.discount ? [`${inv.discount.label}: −${rs(inv.discount.amount)}`] : []),
    ...(inv.delivery !== null ? [`Delivery: ${inv.delivery === 0 ? "Free" : rs(inv.delivery)}`] : []),
    `Total: ${rs(inv.total)}`,
    inv.due > 0 ? `Paid: ${rs(inv.paid)} · Due: ${rs(inv.due)}` : `Paid in full · ${inv.paymentNote}`,
    "",
    business.invoiceNote || `Thank you for buying from ${SITE.name}.`,
    `${SITE.phone} · ${SITE.url.replace(/^https?:\/\//, "")}`,
  ].join("\n");
}

export function InvoiceDocument({ invoice: inv, business }: { invoice: Invoice; business: Business }) {
  const title = inv.due > 0 ? "Invoice" : "Receipt";
  return (
    <div className="bg-white text-[#1A1410] text-[13px] leading-relaxed">
      <div className="flex items-start justify-between gap-6 pb-5 border-b-2 border-[#1A1410]">
        <div>
          <p className="font-serif text-2xl">{SITE.name}</p>
          <p className="text-[#1A1410]/60">
            {SITE.address.street}, {SITE.address.locality}, Nepal
          </p>
          <p className="text-[#1A1410]/60">
            {SITE.phone} · {SITE.email}
          </p>
          {business.pan && <p className="text-[#1A1410]/60">PAN/VAT: {business.pan}</p>}
        </div>
        <div className="text-right">
          <p className="font-serif text-2xl uppercase tracking-[0.12em]">{title}</p>
          <p className="font-mono font-semibold">{inv.number}</p>
          <p className="text-[#1A1410]/60">{fmtDate(inv.date)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6 py-5">
        <div>
          <p className="text-[10px] tracking-[0.16em] uppercase text-[#1A1410]/45 font-semibold mb-1">Bill to</p>
          <p className="font-semibold">{inv.billTo.name}</p>
          {inv.billTo.phone && <p>{inv.billTo.phone}</p>}
          {inv.billTo.email && <p>{inv.billTo.email}</p>}
          {inv.billTo.address && <p className="whitespace-pre-line text-[#1A1410]/70">{inv.billTo.address}</p>}
        </div>
        <div className="text-right">
          <p className="text-[10px] tracking-[0.16em] uppercase text-[#1A1410]/45 font-semibold mb-1">Reference</p>
          <p>{inv.reference}</p>
          <p className="text-[#1A1410]/70">{inv.paymentNote}</p>
        </div>
      </div>

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-y border-[#1A1410]/20 text-[10px] tracking-[0.14em] uppercase text-[#1A1410]/55">
            <th className="text-left py-2 font-semibold">Item</th>
            <th className="text-right py-2 font-semibold">Qty</th>
            <th className="text-right py-2 font-semibold">Rate</th>
            <th className="text-right py-2 font-semibold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.lines.map((l, i) => (
            <tr key={i} className="border-b border-[#1A1410]/10">
              <td className="py-2.5">{l.description}</td>
              <td className="py-2.5 text-right tabular-nums">{l.quantity}</td>
              <td className="py-2.5 text-right tabular-nums">{rs(l.unitPrice)}</td>
              <td className="py-2.5 text-right tabular-nums">{rs(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex justify-end pt-3">
        <div className="w-full max-w-[260px] space-y-1 tabular-nums">
          {(inv.discount || inv.delivery !== null) && <Row label="Subtotal" value={rs(inv.subtotal)} />}
          {inv.discount && <Row label={inv.discount.label} value={`−${rs(inv.discount.amount)}`} />}
          {inv.delivery !== null && <Row label="Delivery" value={inv.delivery === 0 ? "Free" : rs(inv.delivery)} />}
          <div className="border-t border-[#1A1410]/30 pt-1.5 mt-1.5">
            <Row label="Total" value={rs(inv.total)} bold />
          </div>
          {inv.paid > 0 && inv.due > 0 && <Row label="Paid" value={rs(inv.paid)} />}
          {inv.due > 0 && <Row label="Balance due" value={rs(inv.due)} bold />}
        </div>
      </div>
      {inv.note && <p className="text-[11px] text-[#1A1410]/50 pt-3">{inv.note}</p>}

      <p className="pt-8 text-center text-[#1A1410]/60">{business.invoiceNote || `Thank you for buying from ${SITE.name}.`}</p>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${bold ? "font-semibold text-[14px]" : ""}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

export function InvoiceModal({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const [business, setBusiness] = useState<Business>({ pan: "", invoiceNote: "" });
  useEffect(() => {
    let live = true;
    loadBusiness().then((b) => live && setBusiness(b));
    return () => {
      live = false;
    };
  }, []);

  const wa = whatsappDigits(invoice?.billTo.phone);
  return (
    <Modal open={!!invoice} onClose={onClose} title={invoice ? `${invoice.due > 0 ? "Invoice" : "Receipt"} ${invoice.number}` : "Invoice"} size="lg">
      {invoice && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#1A1410]/8 p-5 sm:p-6">
            <InvoiceDocument invoice={invoice} business={business} />
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Button type="button" onClick={() => window.print()} className="flex-1">
              <Printer className="w-4 h-4" /> Print or save as PDF
            </Button>
            {wa && (
              <a
                href={`https://wa.me/${wa}?text=${encodeURIComponent(invoiceText(invoice, business))}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1"
              >
                <Button type="button" variant="secondary" className="w-full">
                  <MessageCircle className="w-4 h-4" /> Send on WhatsApp
                </Button>
              </a>
            )}
          </div>
          <p className="text-[11px] text-[#1A1410]/45">
            To save a PDF, choose &ldquo;Save as PDF&rdquo; as the printer. WhatsApp sends the invoice as a text message.
            {!business.pan && " A PAN/VAT number can be added in Settings."}
          </p>
          <PrintArea>
            <InvoiceDocument invoice={invoice} business={business} />
          </PrintArea>
        </div>
      )}
    </Modal>
  );
}
