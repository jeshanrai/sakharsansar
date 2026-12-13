"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Card, SectionHeading, Button, Input, Textarea } from "./primitives";
import { forgetBusiness, loadBusiness } from "./InvoiceSheet";
import { useSeason } from "../_data/season";

/** What every printed invoice carries besides the shop's address and phone. */
export default function InvoicePanel({ onToast }: { onToast: (msg: string) => void }) {
  const { isOwner } = useSeason();
  const [saved, setSaved] = useState<{ pan: string; invoiceNote: string } | null>(null);
  const [pan, setPan] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadBusiness().then((b) => {
      if (!alive) return;
      setSaved(b);
      setPan(b.pan);
      setNote(b.invoiceNote);
    });
    return () => {
      alive = false;
    };
  }, []);

  const dirty = saved !== null && (pan.trim() !== saved.pan || note.trim() !== saved.invoiceNote);

  const save = async () => {
    setSaving(true);
    setError(null);
    const res = await apiFetch("/settings/business", {
      method: "PUT",
      body: JSON.stringify({ pan, invoiceNote: note }),
    });
    const data = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) {
      setError(data?.error ?? "Could not save.");
      return;
    }
    forgetBusiness();
    setSaved(data);
    setPan(data.pan);
    setNote(data.invoiceNote);
    onToast("Invoice details saved");
  };

  return (
    <div className="space-y-4">
      <SectionHeading
        eyebrow="Settings"
        title="Invoices"
        description="Printed on every invoice and statement, under the shop's name, address and phone."
      />
      <Card className="p-5 sm:p-6 space-y-4">
        {!saved ? (
          <div className="w-6 h-6 border-2 border-[#B8763E] border-t-transparent rounded-full animate-spin" />
        ) : (
          <>
            <Input
              label="PAN / VAT number"
              value={pan}
              onChange={(e) => setPan(e.target.value)}
              placeholder="Leave blank if not registered"
              maxLength={40}
              disabled={!isOwner}
            />
            <Textarea
              label="Note at the bottom"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Thank you for your order."
              rows={2}
              maxLength={300}
              disabled={!isOwner}
            />
            {error && <p className="text-sm text-rose-700">{error}</p>}
            {isOwner ? (
              <div className="flex justify-end">
                <Button onClick={save} disabled={!dirty || saving}>
                  {saving ? "Saving…" : "Save"}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-[#1A1410]/50">Only the owner can change these.</p>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
