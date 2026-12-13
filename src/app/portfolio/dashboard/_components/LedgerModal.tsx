"use client";

import { useEffect, useState } from "react";
import { HandCoins, Printer, Download, MessageCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { SITE } from "@/lib/site";
import { Modal, Button, EmptyState, rs, fmtDate } from "./primitives";
import CollectModal, { type MoneyIn } from "./CollectModal";
import { PrintArea, loadBusiness, whatsappDigits } from "./InvoiceSheet";
import { toCsv, downloadText, csvDate } from "../_data/csv";
import { errorText } from "../_data/season";
import type { B2BClient, LedgerEntry } from "../_data/types";

type Ledger = {
  client: B2BClient;
  entries: LedgerEntry[];
  totals: { totalSales: number; totalPaid: number; owed: number; salesCount: number };
};

const METHOD_LABEL: Record<string, string> = { CASH: "Cash", ONLINE: "Online", CREDIT: "Credit" };

/**
 * One shop's account: every sale to it and every payment from it, oldest
 * first, with the running balance. All years. A payment recorded here is
 * set against its oldest unpaid sales.
 */
export default function LedgerModal({
  client,
  canEdit,
  onClose,
  onToast,
  onChanged,
}: {
  client: B2BClient | null;
  canEdit: boolean;
  onClose: () => void;
  onToast: (m: string) => void;
  onChanged: () => void;
}) {
  // The payment form sits beside the account modal, not inside it: a modal
  // inside another is positioned against the outer one and gets cut off.
  const [paying, setPaying] = useState<number | null>(null);
  const [version, setVersion] = useState(0);

  const pay = async (m: MoneyIn): Promise<boolean> => {
    if (!client) return false;
    const res = await apiFetch(`/b2b/${client.id}/payment`, { method: "POST", body: JSON.stringify(m) });
    if (!res.ok) {
      onToast(await errorText(res, "Could not record the payment"));
      return false;
    }
    const { owed } = await res.json();
    onToast(owed > 0 ? `${rs(m.amount)} recorded · ${client.shopName} owes ${rs(owed)}` : `${client.shopName} is paid up`);
    setVersion((v) => v + 1);
    onChanged();
    return true;
  };

  return (
    <>
      <Modal open={!!client} onClose={onClose} title={client ? `${client.shopName} · account` : "Account"} size="lg">
        {client && <LedgerBody key={client.id} client={client} canEdit={canEdit} version={version} onPay={setPaying} />}
      </Modal>
      <CollectModal
        open={paying !== null}
        title="Payment received"
        who={client?.shopName ?? ""}
        owed={paying ?? 0}
        onClose={() => setPaying(null)}
        onSubmit={pay}
      />
    </>
  );
}

function LedgerBody({ client, canEdit, version, onPay }: { client: B2BClient; canEdit: boolean; version: number; onPay: (owed: number) => void }) {
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [pan, setPan] = useState("");

  // Refetched after a payment (version goes up).
  useEffect(() => {
    let live = true;
    apiFetch(`/b2b/${client.id}/ledger`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && d && setLedger(d));
    return () => {
      live = false;
    };
  }, [client.id, version]);

  useEffect(() => {
    let live = true;
    loadBusiness().then((b) => live && setPan(b.pan));
    return () => {
      live = false;
    };
  }, []);

  const exportCsv = () => {
    if (!ledger) return;
    downloadText(
      `${client.shopName.replace(/[^\w-]+/g, "-").toLowerCase()}-account.csv`,
      toCsv(ledger.entries, [
        { header: "Date", value: (e) => csvDate(e.date) },
        { header: "Details", value: (e) => e.details },
        { header: "Payment", value: (e) => METHOD_LABEL[e.method] ?? e.method },
        { header: "Bought (Rs.)", value: (e) => e.charge || "" },
        { header: "Paid (Rs.)", value: (e) => e.paid || "" },
        { header: "Balance (Rs.)", value: (e) => e.balance },
      ]),
    );
  };

  if (!ledger) return <div className="p-8 text-center text-sm text-[#1A1410]/40">Loading the account…</div>;
  const { totals, entries } = ledger;
  const wa = whatsappDigits(client.phone);
  const reminder = [
    `Namaste ${client.contactPerson || client.shopName},`,
    `Your ${SITE.name} account balance is ${rs(totals.owed)} as of ${fmtDate(new Date())}.`,
    `Thank you. ${SITE.phone}`,
  ].join("\n");

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2.5">
        <Total label="Bought" value={rs(totals.totalSales)} hint={`${totals.salesCount} sales`} />
        <Total label="Paid" value={rs(totals.totalPaid)} tone="text-emerald-600" />
        <Total label="Owes" value={rs(totals.owed)} tone={totals.owed > 0 ? "text-[#C4623E]" : "text-[#1A1410]"} />
      </div>

      <div className="flex flex-wrap gap-2">
        {canEdit && totals.owed > 0 && (
          <Button size="sm" onClick={() => onPay(totals.owed)}>
            <HandCoins className="w-4 h-4" /> Record payment
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={() => window.print()} disabled={entries.length === 0}>
          <Printer className="w-4 h-4" /> Print statement
        </Button>
        <Button size="sm" variant="secondary" onClick={exportCsv} disabled={entries.length === 0}>
          <Download className="w-4 h-4" /> Export
        </Button>
        {wa && totals.owed > 0 && (
          <a href={`https://wa.me/${wa}?text=${encodeURIComponent(reminder)}`} target="_blank" rel="noopener noreferrer">
            <Button size="sm" variant="secondary">
              <MessageCircle className="w-4 h-4" /> Send reminder
            </Button>
          </a>
        )}
      </div>

      {entries.length === 0 ? (
        <EmptyState icon={HandCoins} title="No sales yet" message="Sales recorded as 'Sold to' this shop show up here." />
      ) : (
        <div className="rounded-2xl border border-[#1A1410]/8 overflow-x-auto">
          <StatementTable entries={entries} />
        </div>
      )}

      <PrintArea>
        <div className="text-[#1A1410] text-[13px]">
          <div className="flex justify-between items-start pb-4 border-b-2 border-[#1A1410]">
            <div>
              <p className="font-serif text-2xl">{SITE.name}</p>
              <p className="text-[#1A1410]/60">{SITE.address.street}, {SITE.address.locality} · {SITE.phone}</p>
              {pan && <p className="text-[#1A1410]/60">PAN/VAT: {pan}</p>}
            </div>
            <div className="text-right">
              <p className="font-serif text-xl uppercase tracking-[0.12em]">Statement</p>
              <p className="text-[#1A1410]/60">{fmtDate(new Date())}</p>
            </div>
          </div>
          <div className="py-4">
            <p className="font-semibold">{client.shopName}</p>
            {client.contactPerson && <p>{client.contactPerson}</p>}
            <p>{client.phone}</p>
            <p className="text-[#1A1410]/70">{client.address}</p>
          </div>
          <StatementTable entries={entries} />
          <div className="flex justify-end pt-4">
            <div className="w-64 space-y-1 tabular-nums">
              <div className="flex justify-between"><span>Total bought</span><span>{rs(totals.totalSales)}</span></div>
              <div className="flex justify-between"><span>Total paid</span><span>{rs(totals.totalPaid)}</span></div>
              <div className="flex justify-between font-semibold text-[15px] border-t border-[#1A1410]/30 pt-1.5"><span>Balance due</span><span>{rs(totals.owed)}</span></div>
            </div>
          </div>
        </div>
      </PrintArea>
    </div>
  );
}

function StatementTable({ entries }: { entries: LedgerEntry[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="bg-[#FAF6EE] text-[10px] tracking-[0.14em] uppercase text-[#1A1410]/50">
          <th className="text-left px-4 py-2.5 font-medium">Date</th>
          <th className="text-left px-4 py-2.5 font-medium">Details</th>
          <th className="text-right px-4 py-2.5 font-medium">Bought</th>
          <th className="text-right px-4 py-2.5 font-medium">Paid</th>
          <th className="text-right px-4 py-2.5 font-medium">Balance</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((e) => (
          <tr key={`${e.kind}-${e.id}`} className="border-t border-[#1A1410]/5">
            <td className="px-4 py-2.5 text-xs text-[#1A1410]/55 whitespace-nowrap">{fmtDate(e.date)}</td>
            <td className="px-4 py-2.5">
              <p className={e.kind === "payment" ? "text-emerald-700 font-medium" : "text-[#1A1410]/80"}>{e.details}</p>
              <p className="text-[10px] text-[#1A1410]/40">{METHOD_LABEL[e.method] ?? e.method}</p>
            </td>
            <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{e.charge ? rs(e.charge) : ""}</td>
            <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap text-emerald-700">{e.paid ? rs(e.paid) : ""}</td>
            <td className={`px-4 py-2.5 text-right tabular-nums whitespace-nowrap font-medium ${e.balance > 0 ? "text-[#C4623E]" : ""}`}>{rs(e.balance)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Total({ label, value, hint, tone = "text-[#1A1410]" }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-[#FAF6EE] p-3.5">
      <p className="text-[10px] tracking-[0.16em] uppercase text-[#1A1410]/45 font-medium">{label}</p>
      <p className={`font-serif text-lg sm:text-xl tabular-nums mt-0.5 ${tone}`}>{value}</p>
      {hint && <p className="text-[10px] text-[#1A1410]/45">{hint}</p>}
    </div>
  );
}
