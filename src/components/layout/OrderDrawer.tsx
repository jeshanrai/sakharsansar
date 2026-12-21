"use client";

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { X, CheckCircle, Minus, Plus, ArrowRight, ArrowLeft, AlertCircle, Banknote, QrCode, Download, ImagePlus, MapPin, Truck } from 'lucide-react';
import Image from "next/image";
import data from "@/data/content.json";
import JaggeryLoader from "../ui/JaggeryLoader";
import { usePathname } from "next/navigation";
import { formatPrice, localeFromPath, productName, t } from "@/lib/i18n";
import type { Locale } from "@/lib/hreflang";
import { OPEN_ORDER_DRAWER, type OpenOrderDetail } from "@/lib/order-drawer";
import { codeStatus, normaliseCode, orderRef, priceOrder, type DeliveryArea, type OrderPricing } from "@/lib/order-pricing";
import { COMMERCE } from "@/lib/site";
import { MagheLine } from "@/components/seasonal/MagheNotice";

type Product = { name: string; price: string; weight?: string; image?: string };
const PRODUCTS = data.products as Product[];
const CUSTOM = "Custom Order";

const parsePrice = (s?: string) => (s ? parseInt(s.replace(/[^0-9]/g, ""), 10) || 0 : 0);
// "Rs. 1,500" on English pages, "रु. 1,500" on Nepali ones.
const money = (n: number, locale: Locale) => formatPrice(n, locale);

type Step = "order" | "delivery" | "payment";
type PayMethod = "COD" | "FONEPAY";

// The shop's Fonepay QR (Sakhar Sansar, terminal 2222090020996830).
const FONEPAY_QR = "/payments/fonepay-qr.jpg";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The backend refuses screenshots over ~1.4 MB of base64.
const MAX_PROOF_CHARS = 1_300_000;

/**
 * Shrinks a payment screenshot to a JPEG data URL small enough to post with the
 * order. Screenshots are tall phone captures; 1400px on the long side keeps the
 * transaction ID readable.
 */
async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    for (const [side, quality] of [[1400, 0.8], [1200, 0.7], [1000, 0.6], [800, 0.5]] as const) {
      const scale = Math.min(1, side / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.length <= MAX_PROOF_CHARS) return data;
    }
    throw new Error("too large");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function OrderDrawer({
  initialRequest,
}: {
  /** The click that caused this drawer to load, if one did. See OrderDrawerHost. */
  initialRequest?: OpenOrderDetail;
}) {
  // Mounted in the root layout; the path says which language to speak.
  const locale = localeFromPath(usePathname());
  const m = t(locale);
  const rs = (n: number) => money(n, locale);
  // Mounted by the click that loaded it, if any: start open on that product.
  const [isOpen, setIsOpen] = useState(Boolean(initialRequest));
  const [show, setShow] = useState(false); // drives the slide/fade transition
  const [step, setStep] = useState<Step>("order");
  const [selectedProduct, setSelectedProduct] = useState(initialRequest?.productName ?? "");
  const [quantity, setQuantity] = useState(1);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [formData, setFormData] = useState({ name: "", phone: "", email: "", address: "" });
  // Inside or outside Kathmandu Valley. Free delivery depends on it, and a
  // free-text address can't be trusted to say which, so the customer picks.
  const [area, setArea] = useState<DeliveryArea | null>(null);
  const [payMethod, setPayMethod] = useState<PayMethod>("COD");
  const [paymentRef, setPaymentRef] = useState("");
  const [paymentProof, setPaymentProof] = useState<string | null>(null);
  const [proofError, setProofError] = useState(false);
  const [payTouched, setPayTouched] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [appliedCode, setAppliedCode] = useState("");
  const [orderId, setOrderId] = useState<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const product = PRODUCTS.find((p) => p.name === selectedProduct);
  const isCustom = selectedProduct === CUSTOM;
  const unitPrice = parsePrice(product?.price);
  const lineTotal = unitPrice * quantity;
  // The code is re-checked against the live subtotal, so lowering the quantity
  // under the minimum after applying it drops the discount rather than keeping it.
  const pricing = priceOrder(lineTotal, appliedCode, area);
  const appliedStatus = codeStatus(appliedCode, lineTotal);

  const phoneValid = /\d{7,}/.test(formData.phone.replace(/\D/g, ""));
  const detailsValid = formData.name.trim() !== "" && phoneValid && formData.address.trim() !== "" && area !== null;
  const email = formData.email.trim();
  const emailValid = email === "" || EMAIL_RE.test(email);
  // Paying now needs an email (to say it's verified) and something to verify.
  const fonepay = payMethod === "FONEPAY" && !isCustom;
  const paymentValid = !fonepay || (EMAIL_RE.test(email) && (paymentRef.trim() !== "" || paymentProof !== null));

  const resetState = useCallback(() => {
    setStep("order");
    setSelectedProduct("");
    setQuantity(1);
    setIsSubmitted(false);
    setIsLoading(false);
    setError(null);
    setTouched(false);
    setFormData({ name: "", phone: "", email: "", address: "" });
    setArea(null);
    setPayMethod("COD");
    setPaymentRef("");
    setPaymentProof(null);
    setProofError(false);
    setPayTouched(false);
    setCodeInput("");
    setAppliedCode("");
    setOrderId(null);
  }, []);

  const closeDrawer = useCallback(() => {
    setShow(false);
    document.body.style.overflow = 'auto';
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      setIsOpen(false);
      resetState();
    }, 450);
  }, [resetState]);

  const openDrawer = useCallback((productName?: string) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    resetState();
    if (productName) setSelectedProduct(productName);
    setIsOpen(true);
    document.body.style.overflow = 'hidden';
    // Next frame: flip `show` so the panel slides in from off-screen.
    requestAnimationFrame(() => requestAnimationFrame(() => setShow(true)));
  }, [resetState]);

  useEffect(() => {
    const handleOpen = (e: Event) =>
      openDrawer((e as CustomEvent<OpenOrderDetail>).detail?.productName);
    window.addEventListener(OPEN_ORDER_DRAWER, handleOpen);
    return () => window.removeEventListener(OPEN_ORDER_DRAWER, handleOpen);
  }, [openDrawer]);

  // The click that loaded us arrived before the listener above existed. The
  // state already starts open; this does the rest of what openDrawer does.
  const openedOnMount = useRef(Boolean(initialRequest));
  useEffect(() => {
    if (!openedOnMount.current) return;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => requestAnimationFrame(() => setShow(true)));
  }, []);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, closeDrawer]);

  if (!isOpen) return null;

  const goToDelivery = () => {
    if (!selectedProduct) return;
    setStep("delivery");
    setError(null);
  };

  const goToPayment = () => {
    setTouched(true);
    if (!detailsValid || !emailValid) return;
    if (isCustom) setPayMethod("COD");
    setStep("payment");
    setError(null);
  };

  const onProofFile = async (file: File | undefined) => {
    setProofError(false);
    if (!file) return;
    try {
      setPaymentProof(await compressImage(file));
    } catch {
      setPaymentProof(null);
      setProofError(true);
    }
  };

  const submitOrder = async () => {
    setTouched(true);
    setPayTouched(true);
    if (!detailsValid || !emailValid) { setStep("delivery"); return; }
    if (!paymentValid) return;
    setIsLoading(true);
    setError(null);

    const amount = isCustom ? 0 : pricing.total;
    // The shop reads the area off the address, in English whatever the page.
    const shopAddress = `${formData.address.trim()}\n(${area === "valley" ? "Inside Kathmandu Valley" : "Outside Kathmandu Valley"})`;
    const discountCode = isCustom ? null : pricing.discountCode;
    const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

    let backendOk = false;
    try {
      const res = await fetch(`${API_BASE}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: formData.name,
          phone: formData.phone,
          address: shopAddress,
          product: selectedProduct || "Custom Order",
          quantity,
          amount,
          subtotal: isCustom ? 0 : pricing.subtotal,
          discountCode,
          discount: isCustom ? 0 : pricing.discount,
          freeDelivery: !isCustom && pricing.freeDelivery,
          // For the shop's notification email: the photo and pack size.
          unitPrice: isCustom ? 0 : unitPrice,
          weight: product?.weight ?? null,
          image: product?.image ?? null,
          email: email || null,
          paymentMethod: fonepay ? "FONEPAY" : "COD",
          paymentRef: fonepay ? paymentRef.trim() || null : null,
          paymentProof: fonepay ? paymentProof : null,
        }),
      });
      backendOk = res.ok;
      if (!res.ok && res.status === 400) {
        // A validation refusal is the customer's to fix; don't paper over it
        // with the Google Form backup (which can't carry the screenshot).
        const body = await res.json().catch(() => null);
        setIsLoading(false);
        setError(body?.error || m.drawerError);
        return;
      }
      if (res.ok) {
        const saved = await res.json().catch(() => null);
        if (saved?.id) setOrderId(String(saved.id));
      }
    } catch {
      backendOk = false;
    }

    // Google Form backup — fire-and-forget (no-cors gives no readable response).
    const googleFormUrl =
      "https://docs.google.com/forms/d/e/1FAIpQLSdR-DgALi4vB1TjYrcqS9f6RBx-DpSTnSk9BxJ6y4hpteOmqA/formResponse";
    const params = new URLSearchParams();
    params.append("entry.396614209", formData.name);
    params.append("entry.597621673", formData.phone);
    params.append("entry.1534389057", shopAddress);
    params.append("entry.1575432690", String(quantity));
    params.append("entry.1497466413", selectedProduct || "");
    // The form's free-text field: the figures the customer was quoted, so the
    // backup copy of an order carries the same total as the real one.
    params.append(
      "entry.1057130625",
      isCustom
        ? ""
        : [
            `Total ${rs(pricing.total)}`,
            discountCode ? `code ${discountCode} −${rs(pricing.discount)}` : "",
            pricing.freeDelivery ? "free delivery" : "",
            fonepay ? `FONEPAY txn ${paymentRef.trim() || "(screenshot only)"}` : "COD",
            email ? `email ${email}` : "",
          ].filter(Boolean).join(" · "),
    );

    let backupOk = false;
    try {
      await fetch(googleFormUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
      });
      backupOk = true;
    } catch {
      backupOk = false;
    }

    setIsLoading(false);
    if (backendOk || backupOk) {
      setIsSubmitted(true);
    } else {
      setError(m.drawerError);
    }
  };

  return (
    <>
      <div
        onClick={closeDrawer}
        className={`fixed inset-0 bg-black/40 z-[90] transition-opacity duration-500 ${show ? "opacity-100" : "opacity-0"}`}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={isSubmitted ? m.drawerAriaDone : m.drawerAria}
        className={`fixed right-0 top-0 h-full w-full sm:w-[500px] bg-[#F4F1ED] z-[100] transform transition-transform duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] flex flex-col ${
          show ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="flex justify-between items-center p-6 sm:px-10 sm:py-7 border-b border-black/10 bg-white">
          <div>
            <h2 className="font-poppins text-xl font-medium tracking-[0.1em] uppercase text-black">
              {isSubmitted ? (fonepay ? m.drawerPlaced : m.drawerTitleDone) : m.drawerTitle}
            </h2>
            {!isSubmitted && (
              <div className="mt-2 flex items-center gap-2">
                <StepDot active={step === "order"} done={step !== "order"} label={m.drawerStepOrder} />
                <span className="w-6 h-px bg-black/15" />
                <StepDot active={step === "delivery"} done={step === "payment"} label={m.drawerStepDelivery} />
                <span className="w-6 h-px bg-black/15" />
                <StepDot active={step === "payment"} done={false} label={m.drawerStepPayment} />
              </div>
            )}
          </div>
          <button onClick={closeDrawer} aria-label={m.drawerClose} className="text-black/50 hover:text-black transition-colors">
            <X className="w-6 h-6" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="h-full flex items-center justify-center">
              <JaggeryLoader />
            </div>
          ) : isSubmitted ? (
            <SuccessView
              product={isCustom ? m.drawerCustomShort : productName(selectedProduct || "Jaggery", locale)}
              m={m}
              rs={rs}
              quantity={quantity}
              pricing={isCustom ? null : pricing}
              reference={orderId ? orderRef(orderId) : null}
              fonepay={fonepay}
              email={email}
              name={formData.name}
              phone={formData.phone}
              address={formData.address}
              onClose={closeDrawer}
            />
          ) : step === "order" ? (
            /* ───── Step 1: Order ───── */
            <div className="p-6 sm:p-10 flex flex-col gap-8">
              {/* Product picker: every product shows its photo, name and price
                  before anything is chosen, rather than a bare dropdown. */}
              <div className="flex flex-col gap-2">
                <span id="drawer-product-label" className="text-[12px] font-semibold tracking-[0.2em] text-black/50 uppercase">{m.drawerSelect}</span>
                <div role="radiogroup" aria-labelledby="drawer-product-label" className="flex flex-col gap-2">
                  {[...PRODUCTS.map((p) => ({ value: p.name, image: p.image as string | undefined, price: parsePrice(p.price), weight: p.weight })),
                    { value: CUSTOM, image: undefined, price: 0, weight: undefined }].map((opt) => {
                    const selected = selectedProduct === opt.value;
                    const custom = opt.value === CUSTOM;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setSelectedProduct(opt.value)}
                        className={`w-full text-left bg-white border p-3 flex gap-4 items-center transition-colors ${
                          selected ? "border-black ring-1 ring-black" : "border-black/10 hover:border-black/40"
                        }`}
                      >
                        <span className="relative w-16 h-16 shrink-0 bg-[#F4F1ED] overflow-hidden">
                          {opt.image ? (
                            <Image src={opt.image} alt="" fill className="object-cover" sizes="64px" />
                          ) : (
                            <span className="w-full h-full flex items-center justify-center text-black/30 text-[12px] tracking-[0.15em] uppercase text-center px-1">
                              {m.drawerCustomShort}
                            </span>
                          )}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block font-poppins text-sm font-medium text-black">
                            {custom ? m.drawerCustom : productName(opt.value, locale)}
                          </span>
                          <span className="block text-xs text-black/50 mt-1">
                            {custom ? m.drawerPricingOnCall : `${rs(opt.price)}${opt.weight ? ` · ${opt.weight}` : ""} ${m.drawerEach}`}
                          </span>
                        </span>
                        <span
                          aria-hidden
                          className={`w-5 h-5 shrink-0 rounded-full border flex items-center justify-center ${
                            selected ? "bg-black border-black" : "border-black/25"
                          }`}
                        >
                          {selected && <span className="w-2 h-2 rounded-full bg-white" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quantity stepper */}
              <div className="flex flex-col gap-2">
                <label className="text-[12px] font-semibold tracking-[0.2em] text-black/50 uppercase">{m.drawerQuantity}</label>
                <div className="flex items-center gap-4">
                  <div className="flex items-center border border-black/10 bg-white">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      aria-label={m.drawerDecrease}
                      className="w-12 h-12 flex items-center justify-center text-black hover:bg-black/5 disabled:opacity-30 transition-colors"
                    >
                      <Minus className="w-4 h-4" strokeWidth={2} />
                    </button>
                    <span className="w-14 text-center font-poppins text-base font-medium text-black tabular-nums">{quantity}</span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                      aria-label={m.drawerIncrease}
                      className="w-12 h-12 flex items-center justify-center text-black hover:bg-black/5 transition-colors"
                    >
                      <Plus className="w-4 h-4" strokeWidth={2} />
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    {[1, 3, 5, 10].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setQuantity(n)}
                        className={`w-9 h-9 text-xs font-poppins transition-colors ${
                          quantity === n ? "bg-black text-white" : "bg-white border border-black/10 text-black hover:bg-black/5"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Discount code */}
              {selectedProduct && !isCustom && (
                <div className="flex flex-col gap-2">
                  <label htmlFor="order-code" className="text-[12px] font-semibold tracking-[0.2em] text-black/50 uppercase">{m.drawerCode}</label>
                  {appliedCode ? (
                    <div className="flex items-center justify-between bg-white border border-black/10 px-4 py-3 text-sm">
                      <span className="font-poppins font-medium text-black tracking-[0.1em]">{normaliseCode(appliedCode)}</span>
                      <button
                        type="button"
                        onClick={() => { setAppliedCode(""); setCodeInput(""); }}
                        className="text-[12px] font-semibold tracking-[0.2em] uppercase text-black/50 hover:text-black transition-colors"
                      >
                        {m.drawerCodeRemove}
                      </button>
                    </div>
                  ) : (
                    <div className="flex">
                      <input
                        id="order-code"
                        type="text"
                        autoComplete="off"
                        autoCapitalize="characters"
                        className="flex-1 min-w-0 bg-white border border-black/10 px-4 py-3 text-base focus:border-black outline-none text-black uppercase transition-colors"
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") { e.preventDefault(); setAppliedCode(codeInput); }
                        }}
                        placeholder={m.drawerCodePh}
                      />
                      <button
                        type="button"
                        onClick={() => setAppliedCode(codeInput)}
                        disabled={!codeInput.trim()}
                        className="px-5 bg-black text-white text-[12px] font-semibold tracking-[0.2em] uppercase hover:bg-black/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        {m.drawerCodeApply}
                      </button>
                    </div>
                  )}
                  {appliedStatus === "applied" && (
                    <span className="text-xs text-green-700">{m.drawerCodeApplied}</span>
                  )}
                  {appliedStatus === "invalid" && (
                    <span className="text-xs text-red-600">{m.drawerCodeInvalid}</span>
                  )}
                  {appliedStatus === "below-minimum" && (
                    <span className="text-xs text-black/60">
                      {m.drawerCodeBelowMin
                        .replace("{min}", rs(COMMERCE.discountMinimum))
                        .replace("{more}", rs(COMMERCE.discountMinimum - lineTotal))}
                    </span>
                  )}
                </div>
              )}

              {/* Live total */}
              {selectedProduct && !isCustom && (
                <div className="border-t border-black/10 pt-5 flex flex-col gap-2">
                  <Breakdown pricing={pricing} area={area} m={m} rs={rs} />
                  <p className="text-xs text-black/50">
                    {pricing.freeDelivery
                      ? m.drawerFreeNote
                      : area === "outside"
                        ? m.drawerOutsideNote
                        : pricing.freeIfValley
                          ? m.drawerFreeIfValley
                          : m.drawerToFree.replace("{more}", rs(pricing.toFreeDelivery))}
                  </p>
                </div>
              )}

              {/* Maghe Sankranti order-by dates and delivery times; CSS shows today's, or none. */}
              <MagheLine locale={locale} delivery />

              <button
                type="button"
                onClick={goToDelivery}
                disabled={!selectedProduct}
                className="group w-full py-4 bg-black text-white text-[12px] font-semibold tracking-[0.2em] uppercase hover:bg-black/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {m.drawerContinue}
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" strokeWidth={2} />
              </button>
            </div>
          ) : step === "delivery" ? (
            /* ───── Step 2: Delivery ───── */
            <form
              onSubmit={(e) => { e.preventDefault(); goToPayment(); }}
              className="p-6 sm:p-10 flex flex-col gap-7"
            >
              {/* Compact order summary */}
              <div className="bg-white border border-black/10 px-4 py-3 flex items-center justify-between text-sm">
                <span className="text-black/60">
                  <span className="font-medium text-black">{quantity}×</span> {isCustom ? m.drawerCustom : productName(selectedProduct, locale)}
                </span>
                {!isCustom && <span className="font-medium text-[#C17A2A]">{rs(pricing.total)}</span>}
              </div>

              <Field label={m.drawerName}>
                <input
                  type="text"
                  required
                  className="w-full bg-white border border-black/10 px-4 py-3 text-base focus:border-black outline-none text-black transition-colors"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder={m.drawerNamePh}
                />
              </Field>

              <Field label={m.drawerPhone} error={touched && !phoneValid ? m.drawerPhoneInvalid : undefined}>
                <input
                  type="tel"
                  required
                  className={`w-full bg-white border px-4 py-3 text-base outline-none text-black transition-colors ${
                    touched && !phoneValid ? "border-red-400 focus:border-red-500" : "border-black/10 focus:border-black"
                  }`}
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="98XXXXXXXX"
                />
              </Field>

              <Field
                label={m.drawerEmailOptional}
                error={touched && !emailValid ? m.drawerEmailInvalid : undefined}
                hint={m.drawerEmailHint}
              >
                <input
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  className={`w-full bg-white border px-4 py-3 text-base outline-none text-black transition-colors ${
                    touched && !emailValid ? "border-red-400 focus:border-red-500" : "border-black/10 focus:border-black"
                  }`}
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder={m.drawerEmailPh}
                />
              </Field>

              <Field label={m.drawerArea} error={touched && area === null ? m.drawerAreaNeeded : undefined}>
                <div role="radiogroup" aria-label={m.drawerArea} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <PayOption
                    selected={area === "valley"}
                    onSelect={() => setArea("valley")}
                    icon={<MapPin className="w-5 h-5" strokeWidth={1.5} />}
                    title={m.drawerAreaValley}
                    sub={m.drawerAreaValleySub}
                  />
                  <PayOption
                    selected={area === "outside"}
                    onSelect={() => setArea("outside")}
                    icon={<Truck className="w-5 h-5" strokeWidth={1.5} />}
                    title={m.drawerAreaOutside}
                    sub={m.drawerAreaOutsideSub}
                  />
                </div>
                {!isCustom && area !== null && (
                  <p className="text-xs text-black/50">
                    {pricing.freeDelivery
                      ? m.drawerFreeNote
                      : area === "outside"
                        ? m.drawerOutsideNote
                        : m.drawerToFree.replace("{more}", rs(pricing.toFreeDelivery))}
                  </p>
                )}
              </Field>

              <Field label={m.drawerAddress}>
                <textarea
                  required
                  rows={3}
                  className="w-full bg-white border border-black/10 px-4 py-3 text-base focus:border-black outline-none text-black transition-colors resize-none"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder={m.drawerAddressPh}
                />
              </Field>

              {error && (
                <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => { setStep("order"); setError(null); }}
                  className="group inline-flex items-center justify-center gap-2 px-6 py-4 bg-white border border-black/15 text-black text-[12px] font-semibold tracking-[0.2em] uppercase hover:bg-black/5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-1 transition-transform" strokeWidth={2} />
                  {m.drawerBack}
                </button>
                <button
                  type="submit"
                  className="group flex-1 py-4 bg-black text-white text-[12px] font-semibold tracking-[0.2em] uppercase hover:bg-black/80 transition-colors flex items-center justify-center gap-2"
                >
                  {m.drawerContinuePayment}
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" strokeWidth={2} />
                </button>
              </div>
            </form>
          ) : (
            /* ───── Step 3: Payment ───── */
            <form
              onSubmit={(e) => { e.preventDefault(); submitOrder(); }}
              className="p-6 sm:p-10 flex flex-col gap-6"
            >
              <div className="bg-white border border-black/10 px-4 py-3 flex items-center justify-between text-sm">
                <span className="text-black/60">
                  <span className="font-medium text-black">{quantity}×</span> {isCustom ? m.drawerCustom : productName(selectedProduct, locale)}
                </span>
                {!isCustom && <span className="font-medium text-[#C17A2A]">{rs(pricing.total)}</span>}
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-semibold tracking-[0.2em] text-black/50 uppercase">{m.drawerPayHow}</span>
                <div role="radiogroup" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <PayOption
                    selected={!fonepay}
                    onSelect={() => setPayMethod("COD")}
                    icon={<Banknote className="w-5 h-5" strokeWidth={1.5} />}
                    title={m.drawerPayCod}
                    sub={m.drawerPayCodSub}
                  />
                  <PayOption
                    selected={fonepay}
                    disabled={isCustom}
                    onSelect={() => setPayMethod("FONEPAY")}
                    icon={<QrCode className="w-5 h-5" strokeWidth={1.5} />}
                    title={m.drawerPayNow}
                    sub={m.drawerPayNowSub}
                  />
                </div>
                {isCustom && <p className="text-xs text-black/50">{m.drawerPayCustomCod}</p>}
              </div>

              {fonepay ? (
                <div className="flex flex-col gap-5 animate-in fade-in duration-300">
                  <div className="bg-white border border-black/10 p-4 flex flex-col items-center gap-3">
                    <div className="w-full flex items-baseline justify-between">
                      <span className="text-[12px] font-semibold tracking-[0.2em] text-black/50 uppercase">{m.drawerPayAmount}</span>
                      <span className="font-poppins text-2xl font-medium text-[#C17A2A] tabular-nums">{rs(pricing.total)}</span>
                    </div>
                    <div className="relative w-full max-w-[280px] aspect-[900/1078] bg-white">
                      <Image src={FONEPAY_QR} alt="Fonepay QR: Sakhar Sansar" fill sizes="280px" className="object-contain" />
                    </div>
                    <a
                      href={FONEPAY_QR}
                      download="sakharsansar-fonepay-qr.jpg"
                      className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.2em] uppercase text-black/70 hover:text-black border border-black/15 px-4 py-2 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" strokeWidth={2} /> {m.drawerPaySaveQr}
                    </a>
                    <p className="text-[12px] text-black/45 text-center sm:hidden">{m.drawerPayMobileTip}</p>
                  </div>

                  <ol className="text-sm text-black/70 leading-relaxed list-decimal pl-5 space-y-1">
                    <li>{m.drawerPayStep1}</li>
                    <li>{m.drawerPayStep2.replace("{amount}", rs(pricing.total))}</li>
                    <li>{m.drawerPayStep3}</li>
                  </ol>
                  {!pricing.freeDelivery && <p className="text-xs text-black/45 -mt-3">{m.drawerPayDeliveryNote}</p>}

                  <Field label={m.drawerPayTxn}>
                    <input
                      type="text"
                      autoComplete="off"
                      className="w-full bg-white border border-black/10 px-4 py-3 text-base focus:border-black outline-none text-black transition-colors"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder={m.drawerPayTxnPh}
                    />
                  </Field>

                  <Field label={m.drawerPayProof} error={proofError ? m.drawerPayProofError : undefined}>
                    {paymentProof ? (
                      <div className="bg-white border border-black/10 p-3 flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element -- a local data: URL */}
                        <img src={paymentProof} alt="" className="w-14 h-20 object-cover bg-[#F4F1ED]" />
                        <span className="flex-1 text-xs text-green-700">✓</span>
                        <label className="cursor-pointer text-[12px] font-semibold tracking-[0.2em] uppercase text-black/50 hover:text-black">
                          {m.drawerPayProofChange}
                          <input type="file" accept="image/*" className="sr-only" onChange={(e) => onProofFile(e.target.files?.[0])} />
                        </label>
                        <button
                          type="button"
                          onClick={() => setPaymentProof(null)}
                          className="text-[12px] font-semibold tracking-[0.2em] uppercase text-black/50 hover:text-black"
                        >
                          {m.drawerPayProofRemove}
                        </button>
                      </div>
                    ) : (
                      <label className="cursor-pointer bg-white border border-dashed border-black/25 hover:border-black px-4 py-4 flex items-center justify-center gap-2 text-sm text-black/60 transition-colors">
                        <ImagePlus className="w-4 h-4" strokeWidth={1.75} /> {m.drawerPayProofAdd}
                        <input type="file" accept="image/*" className="sr-only" onChange={(e) => onProofFile(e.target.files?.[0])} />
                      </label>
                    )}
                  </Field>
                  {payTouched && !paymentRef.trim() && !paymentProof && (
                    <span className="text-xs text-red-600 -mt-3">{m.drawerPayNeedProof}</span>
                  )}

                  {!EMAIL_RE.test(email) && (
                    <Field
                      label={m.drawerEmail}
                      error={payTouched ? (email ? m.drawerEmailInvalid : m.drawerEmailNeeded) : undefined}
                      hint={payTouched ? undefined : m.drawerEmailNeeded}
                    >
                      <input
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        className="w-full bg-white border border-black/10 px-4 py-3 text-base focus:border-black outline-none text-black transition-colors"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder={m.drawerEmailPh}
                      />
                    </Field>
                  )}

                  <p className="text-xs text-black/45 leading-relaxed">{m.drawerPayVerifyNote}</p>
                </div>
              ) : (
                <p className="text-xs text-black/45 leading-relaxed">
                  {m.drawerCallNote}{" "}
                  {isCustom ? m.drawerCallNoteCustom : pricing.freeDelivery ? m.drawerFreeNote : m.drawerCallNoteCharges}
                </p>
              )}

              {error && (
                <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
                  <span>{error}</span>
                </div>
              )}

              <MagheLine locale={locale} delivery />

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => { setStep("delivery"); setError(null); }}
                  className="group inline-flex items-center justify-center gap-2 px-6 py-4 bg-white border border-black/15 text-black text-[12px] font-semibold tracking-[0.2em] uppercase hover:bg-black/5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-1 transition-transform" strokeWidth={2} />
                  {m.drawerBack}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-4 bg-black text-white text-[12px] font-semibold tracking-[0.2em] uppercase hover:bg-black/80 transition-colors"
                >
                  {isCustom ? m.drawerRequest : fonepay ? m.drawerSubmitPaid : `${m.drawerPlace} · ${rs(pricing.total)}`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}

function StepDot({ active, done, label }: { active: boolean; done: boolean; label: string }) {
  return (
    <span
      className={`text-[12px] font-semibold tracking-[0.15em] uppercase transition-colors ${
        active ? "text-black" : done ? "text-[#C17A2A]" : "text-black/30"
      }`}
    >
      {label}
    </span>
  );
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <label className="text-[12px] font-semibold tracking-[0.2em] text-black/50 uppercase">{label}</label>
      {children}
      {error ? <span className="text-xs text-red-600">{error}</span> : hint ? <span className="text-xs text-black/45">{hint}</span> : null}
    </div>
  );
}

function PayOption({
  selected, disabled, onSelect, icon, title, sub,
}: {
  selected: boolean; disabled?: boolean; onSelect: () => void; icon: React.ReactNode; title: string; sub: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`text-left p-4 border transition-colors flex gap-3 items-start disabled:opacity-35 disabled:cursor-not-allowed ${
        selected ? "bg-black text-white border-black" : "bg-white text-black border-black/10 hover:border-black/40"
      }`}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="flex flex-col gap-1">
        <span className="font-poppins text-sm font-medium">{title}</span>
        <span className={`text-xs leading-snug ${selected ? "text-white/70" : "text-black/50"}`}>{sub}</span>
      </span>
    </button>
  );
}

function Breakdown({
  pricing,
  area,
  m,
  rs,
}: {
  pricing: OrderPricing;
  area: DeliveryArea | null;
  m: ReturnType<typeof t>;
  rs: (n: number) => string;
}) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      {pricing.discount > 0 && (
        <>
          <div className="flex justify-between text-black/60">
            <span>{m.drawerSubtotal}</span>
            <span className="tabular-nums">{rs(pricing.subtotal)}</span>
          </div>
          <div className="flex justify-between text-green-700">
            <span>{m.drawerDiscount} ({pricing.discountCode})</span>
            <span className="tabular-nums">−{rs(pricing.discount)}</span>
          </div>
        </>
      )}
      <div className="flex justify-between text-black/60">
        <span>{m.drawerDelivery}</span>
        <span>
          {pricing.freeDelivery
            ? m.drawerDeliveryFree
            : pricing.freeIfValley && area === null
              ? m.drawerDeliveryFreeInValley
              : m.drawerDeliveryOnCall}
        </span>
      </div>
      <div className="flex items-center justify-between pt-1">
        <span className="text-[12px] font-semibold tracking-[0.2em] text-black/50 uppercase">{m.drawerTotal}</span>
        <span className="font-poppins text-2xl font-medium text-[#C17A2A] tabular-nums">{rs(pricing.total)}</span>
      </div>
    </div>
  );
}

function SuccessView({
  product,
  quantity,
  pricing,
  reference,
  fonepay,
  email,
  name,
  phone,
  address,
  onClose,
  m,
  rs,
}: {
  m: ReturnType<typeof t>;
  rs: (n: number) => string;
  product: string;
  quantity: number;
  pricing: OrderPricing | null;
  /** Null when only the Google Form backup got through: there is no id to quote. */
  reference: string | null;
  fonepay: boolean;
  email: string;
  name: string;
  phone: string;
  address: string;
  onClose: () => void;
}) {
  return (
    <div className="p-6 sm:p-10 min-h-full flex flex-col items-center justify-center text-center space-y-6 animate-in fade-in duration-500">
      <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center">
        <CheckCircle className="w-12 h-12 text-green-600" strokeWidth={1.5} />
      </div>
      <h3 className="font-poppins text-2xl font-medium tracking-[0.1em] uppercase text-black">{fonepay ? m.drawerPlaced : m.drawerConfirmed}</h3>
      <div className="bg-white rounded-lg p-5 w-full text-left space-y-3 border border-black/10">
        {reference && <Row label={m.drawerRef} value={`#${reference}`} />}
        <Row label={m.drawerRowProduct} value={product} />
        <Row label={m.drawerQuantity} value={String(quantity)} />
        {pricing && pricing.discount > 0 && (
          <Row label={`${m.drawerDiscount} (${pricing.discountCode})`} value={`−${rs(pricing.discount)}`} />
        )}
        {pricing && (
          <Row
            label={m.drawerDelivery}
            value={pricing.freeDelivery ? m.drawerDeliveryFree : m.drawerDeliveryOnCall}
          />
        )}
        {pricing && <Row label={m.drawerRowTotal} value={rs(pricing.total)} highlight />}
        <Row label={m.drawerRowPayment} value={fonepay ? m.drawerPayVerifying : m.drawerPayCod} />
        <Row label={m.drawerRowName} value={name} />
        <Row label={m.drawerRowPhone} value={phone} />
        <Row label={m.drawerRowAddress} value={address} wrap />
      </div>
      <p className="text-black/60 text-sm leading-relaxed">
        {fonepay
          ? m.drawerThanksFonepay.replace("{name}", name).replace("{email}", email)
          : m.drawerThanks.replace("{name}", name).replace("{phone}", phone)}
        {!fonepay && email && <> {m.drawerEmailSent.replace("{email}", email)}</>}
      </p>
      <button
        onClick={onClose}
        className="mt-2 w-full py-4 bg-black text-white text-[12px] font-semibold tracking-[0.2em] uppercase hover:bg-black/80 transition-colors"
      >
        {m.drawerKeepShopping}
      </button>
    </div>
  );
}

function Row({ label, value, highlight, wrap }: { label: string; value: string; highlight?: boolean; wrap?: boolean }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-black/50">{label}</span>
      <span className={`font-medium ${highlight ? "text-[#C17A2A]" : "text-black"} ${wrap ? "text-right max-w-[60%]" : ""}`}>
        {value}
      </span>
    </div>
  );
}
