"use client";

import { useState } from "react";
import { Banknote, Landmark } from "lucide-react";
import { Modal, Input, Button, rs, ktmDay } from "./primitives";

export type MoneyIn = { amount: number; method: "CASH" | "ONLINE"; date: string; note: string };

/**
 * Record money received against credit: one sale's balance, or a B2B shop's
 * whole balance (paid off oldest sale first by the backend). The amount
 * starts at everything owed; a part payment is just a smaller number.
 */
export default function CollectModal({
  open,
  title,
  who,
  owed,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  who: string;
  owed: number;
  onClose: () => void;
  /** Resolves true when saved, so the modal can close. */
  onSubmit: (m: MoneyIn) => Promise<boolean>;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      {/* Keyed so each opening starts from that balance. */}
      {open && <CollectForm key={`${who}-${owed}`} who={who} owed={owed} onClose={onClose} onSubmit={onSubmit} />}
    </Modal>
  );
}

function CollectForm({ who, owed, onClose, onSubmit }: { who: string; owed: number; onClose: () => void; onSubmit: (m: MoneyIn) => Promise<boolean> }) {
  const [amount, setAmount] = useState(String(owed));
  const [method, setMethod] = useState<"CASH" | "ONLINE">("CASH");
  const [date, setDate] = useState(ktmDay());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const value = Number(amount);
  const tooMuch = value > owed + 0.001;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(value > 0) || tooMuch) return;
    setSaving(true);
    const done = await onSubmit({ amount: value, method, date, note });
    setSaving(false);
    if (done) onClose();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="rounded-xl bg-[#FAF6EE] p-4 text-sm flex justify-between gap-3">
        <span className="font-medium text-[#1A1410] truncate">{who}</span>
        <span className="text-[#C4623E] font-semibold tabular-nums shrink-0">{rs(owed)} owed</span>
      </div>
      <Input
        label="Amount received (Rs.)"
        type="number"
        min="1"
        step="any"
        required
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      {tooMuch && <p className="text-xs text-rose-600 -mt-2">That&apos;s more than the {rs(owed)} owed.</p>}
      <div>
        <p className="text-[11px] tracking-[0.14em] uppercase text-[#1A1410]/50 font-medium mb-1.5">Received as</p>
        <div className="grid grid-cols-2 gap-2">
          {([
            ["CASH", "Cash", Banknote],
            ["ONLINE", "Online / bank", Landmark],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMethod(id)}
              className={`flex items-center justify-center gap-2 h-11 rounded-xl text-xs font-medium transition-all ${
                method === id ? "bg-[#1A1410] text-[#FAF6EE] shadow-sm" : "bg-[#FAF6EE] text-[#1A1410]/55 hover:text-[#1A1410]"
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <Input label="Note (optional)" placeholder="eSewa ref, cheque no…" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex gap-2.5 pt-1">
        <Button variant="secondary" type="button" onClick={onClose} className="flex-1">
          Cancel
        </Button>
        <Button type="submit" className="flex-1" disabled={saving || !(value > 0) || tooMuch}>
          {saving ? "Saving…" : value > 0 && value < owed ? `Record ${rs(value)}` : "Record payment"}
        </Button>
      </div>
    </form>
  );
}
