"use client";

import { useState } from "react";
import { CATALOG, catalogProduct } from "../_data/catalog";
import { Input, Select, rs } from "./primitives";

const OTHER = "__other__";

/**
 * Pick a product from the catalogue, or type one that isn't in it. Picking
 * from the list matters: stock and reports match sales to products by their
 * exact name. `onChange` gets the name and, for a catalogue product, its
 * price, so the form can fill in the amount.
 */
export default function ProductPicker({
  value,
  onChange,
  label = "Product",
}: {
  value: string;
  onChange: (name: string, price: number | null) => void;
  label?: string;
}) {
  // Typing a name of your own is a mode: once chosen it stays open, even
  // while the box is empty or half-typed.
  const [typing, setTyping] = useState(() => value !== "" && !catalogProduct(value));
  const inList = !!catalogProduct(value);
  const selectValue = typing ? OTHER : inList ? value : "";

  return (
    <div className="space-y-2">
      <Select
        label={label}
        required
        value={selectValue}
        onChange={(e) => {
          const v = e.target.value;
          if (v === OTHER) {
            setTyping(true);
            onChange("", null);
            return;
          }
          setTyping(false);
          onChange(v, catalogProduct(v)?.price ?? null);
        }}
      >
        <option value="" disabled>
          Choose a product…
        </option>
        {CATALOG.map((p) => (
          <option key={p.name} value={p.name}>
            {p.name}
            {p.weight ? ` · ${p.weight}` : ""} · {rs(p.price)}
          </option>
        ))}
        <option value={OTHER}>Something else (type it)</option>
      </Select>
      {typing && (
        <Input
          required
          placeholder="Product name, e.g. Gift box or 5kg wholesale block"
          value={value}
          onChange={(e) => onChange(e.target.value, null)}
          autoFocus
        />
      )}
    </div>
  );
}
