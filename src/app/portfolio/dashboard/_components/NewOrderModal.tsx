"use client";

import { useState } from "react";
import { Banknote, QrCode } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Modal, Input, Select, Textarea, Button, rs } from "./primitives";
import ProductPicker from "./ProductPicker";
import { ORDER_CHANNELS } from "../_data/channels";
import { errorText } from "../_data/season";
import type { Order } from "../_data/types";

/**
 * An order taken by phone, WhatsApp, in person or on another channel. The
 * backend works out the total from the same fields; the figure here is a
 * preview of it.
 */
export default function NewOrderModal({
  open,
  onClose,
  onCreated,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (o: Order) => void;
  onToast: (m: string) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="New order" size="lg">
      {open && <OrderForm onClose={onClose} onCreated={onCreated} onToast={onToast} />}
    </Modal>
  );
}

function OrderForm({ onClose, onCreated, onToast }: { onClose: () => void; onCreated: (o: Order) => void; onToast: (m: string) => void }) {
  const [f, setF] = useState({
    customer: "",
    phone: "",
    email: "",
    address: "",
    product: "",
    quantity: "1",
    unitPrice: "",
    discount: "",
    deliveryFee: "",
    channel: "PHONE",
    paymentMethod: "COD" as "COD" | "FONEPAY",
  });
  const [saving, setSaving] = useState(false);

  const qty = Number(f.quantity) || 0;
  const subtotal = (Number(f.unitPrice) || 0) * qty;
  const total = subtotal - (Number(f.discount) || 0) + (Number(f.deliveryFee) || 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await apiFetch("/orders/manual", { method: "POST", body: JSON.stringify(f) });
    setSaving(false);
    if (!res.ok) {
      onToast(await errorText(res, "Could not save the order"));
      return;
    }
    const order: Order = await res.json();
    onToast(`Order for ${order.customer} saved${order.email ? " · customer emailed" : ""}`);
    onCreated(order);
    onClose();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Select label="Came in by" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
          {ORDER_CHANNELS.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </Select>
        <Input label="Customer" required placeholder="Full name" value={f.customer} onChange={(e) => setF({ ...f, customer: e.target.value })} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input label="Phone" required type="tel" placeholder="98XXXXXXXX" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <Input label="Email (optional)" type="email" placeholder="For order updates" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </div>
      <Textarea label="Delivery address" required rows={2} placeholder="Tole, area, city" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
      <ProductPicker
        value={f.product}
        onChange={(name, price) => setF({ ...f, product: name, unitPrice: price !== null ? String(price) : f.unitPrice })}
      />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Input label="Qty" type="number" min="1" required value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} />
        <Input label="Price each" type="number" min="0" step="any" required value={f.unitPrice} onChange={(e) => setF({ ...f, unitPrice: e.target.value })} />
        <Input label="Discount" type="number" min="0" step="any" placeholder="0" value={f.discount} onChange={(e) => setF({ ...f, discount: e.target.value })} />
        <Input label="Delivery" type="number" min="0" step="any" placeholder="Not set" value={f.deliveryFee} onChange={(e) => setF({ ...f, deliveryFee: e.target.value })} />
      </div>
      <div>
        <p className="text-[11px] tracking-[0.14em] uppercase text-[#1A1410]/50 font-medium mb-1.5">Payment</p>
        <div className="grid grid-cols-2 gap-2">
          {([
            ["COD", "Cash on delivery", Banknote],
            ["FONEPAY", "Fonepay (check it after)", QrCode],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setF({ ...f, paymentMethod: id })}
              className={`flex items-center justify-center gap-2 h-11 rounded-xl text-xs font-medium transition-all ${
                f.paymentMethod === id ? "bg-[#1A1410] text-[#FAF6EE] shadow-sm" : "bg-[#FAF6EE] text-[#1A1410]/55 hover:text-[#1A1410]"
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-xl bg-[#FAF6EE] p-4 text-sm space-y-1 tabular-nums">
        <div className="flex justify-between text-[#1A1410]/60"><span>Subtotal</span><span>{rs(subtotal)}</span></div>
        {Number(f.discount) > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>−{rs(Number(f.discount))}</span></div>}
        <div className="flex justify-between text-[#1A1410]/60">
          <span>Delivery</span>
          <span>{f.deliveryFee === "" ? "Not set" : Number(f.deliveryFee) === 0 ? "Free" : rs(Number(f.deliveryFee))}</span>
        </div>
        <div className="flex justify-between font-semibold text-[#1A1410] pt-1 border-t border-[#1A1410]/10"><span>Total</span><span>{rs(total)}</span></div>
      </div>
      <div className="flex gap-2.5 pt-1">
        <Button variant="secondary" type="button" onClick={onClose} className="flex-1">Cancel</Button>
        <Button type="submit" className="flex-1" disabled={saving || total < 0}>{saving ? "Saving…" : "Save order"}</Button>
      </div>
    </form>
  );
}
