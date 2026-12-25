"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ShoppingBag,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { AnimatedWave } from "@/components/ui/StoryArt";

/**
 * The page's one H1. It sits above the slides and does not change with them.
 *
 * Each slide's headline used to be the H1, so the H1 was whichever product
 * happened to be showing: the server HTML said "Sankhuwasabha Sakhar", but a
 * rendered check on 24 Dec 2026 caught "Dry Fruits. Sakhar-coated." as the
 * page's only H1. The business is the sakhar; the H1 says so on every slide,
 * and the slide headlines are H2s under it.
 */
const H1_LEAD = "Sakhar (सखर):";
const H1_REST = "pure jaggery, wood-fired in Sankhuwasabha";

type Slide = {
  id: string;
  eyebrow: string;
  eyebrowTone: "honey" | "terracotta" | "forest";
  headlineTop: string;
  headlineAccent: string;
  /** Third line of the slide's H2, at body scale. The two display lines above
   *  are set at 6–7.5rem and have to stay short to hold the layout; this line
   *  names the product category and the country in the whitespace that
   *  already sat between the headline and the CTA. */
  headlineContext: string;
  ctaLabel: string;
  ctaHref: string;
  product: string;
  /** Alt for the product photo. It was empty, which tells a screen reader the
   *  image is decorative — but it is the product, and it is the only picture
   *  of it above the fold. */
  productAlt: string;
  imageBg: string;
};

// Sakhar first: block, then powder, then dry fruits. The dry fruits are a side
// line and stay last (owner, 25 Dec 2026).
const SLIDES: Slide[] = [
  {
    id: "block",
    eyebrow: "Wood-Fired · No Chemicals Added",
    eyebrowTone: "honey",
    headlineTop: "Sankhuwasabha",
    headlineAccent: "Sakhar.",
    headlineContext: "100% organic jaggery (सखर), wood-fired in Nepal.",
    ctaLabel: "Shop sakhar",
    ctaHref: "/products/organic-jaggery-block",
    product: "/products/sakhar-block.jpg",
    productAlt: "A disc of wood-fired organic sakhar from Sankhuwasabha",
    imageBg: "from-honey/55 via-honey/15 to-transparent",
  },
  {
    id: "powder",
    eyebrow: "Direct from Farmers",
    eyebrowTone: "terracotta",
    headlineTop: "Organic Sakhar.",
    headlineAccent: "Ready to brew.",
    headlineContext: "Ground jaggery powder from Sankhuwasabha, Nepal.",
    ctaLabel: "Shop powder",
    ctaHref: "/products/jaggery-powder",
    product: "/products/sakhar-powder.jpg",
    productAlt: "A pouch of sakhar powder, crushed and sieved from the block",
    imageBg: "from-caramel/45 via-caramel/15 to-transparent",
  },
  {
    id: "dry-fruits",
    eyebrow: "Nuts · Set in Sakhar",
    eyebrowTone: "forest",
    headlineTop: "Dry Fruits.",
    headlineAccent: "Sakhar-coated.",
    headlineContext: "Nuts set in wood-fired jaggery from Sankhuwasabha, Nepal.",
    ctaLabel: "Shop dry fruits",
    ctaHref: "/products/mixed-dry-fruits",
    product: "/products/dry-fruits-mixed.jpg",
    productAlt: "Mixed nuts coated in wood-fired sakhar",
    imageBg: "from-forest/35 via-honey/15 to-transparent",
  },
];

const AUTO_MS = 6500;

const TONE_MAP: Record<Slide["eyebrowTone"], { ring: string; dot: string; text: string }> = {
  honey: { ring: "border-honey/50 bg-honey/20 backdrop-blur-sm", dot: "bg-honey", text: "text-honey" },
  terracotta: { ring: "border-terracotta/50 bg-terracotta/20 backdrop-blur-sm", dot: "bg-terracotta", text: "text-cream" },
  forest: { ring: "border-cream/35 bg-cream/15 backdrop-blur-sm", dot: "bg-honey", text: "text-cream" },
};

export default function HeroSection() {
  const [index, setIndex] = useState(0);
  // 0 until the first change of slide: the first slide is in the server HTML
  // and must paint at once, not play an entrance after hydration.
  const [direction, setDirection] = useState(0);
  const [paused, setPaused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const goTo = useCallback((next: number) => {
    setDirection(next > index ? 1 : -1);
    setIndex((next + SLIDES.length) % SLIDES.length);
  }, [index]);

  const goNext = useCallback(() => {
    setDirection(1);
    setIndex((prev) => (prev + 1) % SLIDES.length);
  }, []);

  const goPrev = useCallback(() => {
    setDirection(-1);
    setIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  }, []);

  // Auto-advance
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(goNext, AUTO_MS);
    return () => clearInterval(timer);
  }, [paused, goNext]);

  // Keyboard nav
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goNext();
      if (e.key === "ArrowLeft") goPrev();
    };
    const el = containerRef.current;
    el?.addEventListener("keydown", handler);
    return () => el?.removeEventListener("keydown", handler);
  }, [goNext, goPrev]);

  const slide = SLIDES[index];
  const tone = TONE_MAP[slide.eyebrowTone];
  const slideStyle = direction
    ? ({ "--slide-dir": direction } as React.CSSProperties)
    : undefined;

  return (
    <section aria-label="Hero" className="relative bg-cream pt-29 pb-0">
      {/* ─── Carousel container ─── */}
      <div
        ref={containerRef}
        tabIndex={0}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
        className="relative overflow-hidden focus:outline-none"
      >
        {/* Sugarcane backdrop — no overlay */}
        <div aria-hidden className="absolute inset-0 z-0">
          <Image
            src="/hero-cane-bg.jpg"
            alt=""
            fill
            priority
            fetchPriority="high"
            sizes="100vw"
            quality={75}
            className="object-cover"
          />
        </div>

        {/* Prev / Next arrows */}
        <button
          onClick={goPrev}
          aria-label="Previous slide"
          className="hidden lg:flex absolute left-4 xl:left-8 top-1/2 -translate-y-1/2 z-30 w-12 h-12 rounded-full bg-cream/95 backdrop-blur-sm border border-jaggery/10 text-jaggery items-center justify-center shadow-lg shadow-jaggery/10 hover:bg-jaggery hover:text-cream hover:-translate-y-[calc(50%+2px)] transition-all duration-300"
        >
          <ChevronLeft className="w-5 h-5" strokeWidth={1.75} />
        </button>
        <button
          onClick={goNext}
          aria-label="Next slide"
          className="hidden lg:flex absolute right-4 xl:right-8 top-1/2 -translate-y-1/2 z-30 w-12 h-12 rounded-full bg-cream/95 backdrop-blur-sm border border-jaggery/10 text-jaggery items-center justify-center shadow-lg shadow-jaggery/10 hover:bg-jaggery hover:text-cream hover:-translate-y-[calc(50%+2px)] transition-all duration-300"
        >
          <ChevronRight className="w-5 h-5" strokeWidth={1.75} />
        </button>

        <div className="relative max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-20 min-h-[600px] sm:min-h-[70svh] lg:min-h-[76svh] flex items-center py-10 sm:py-14 lg:py-16">
          {/* The grid and the H1 stay put. The slide's copy and its photo are
              keyed by slide, so each new slide mounts fresh and plays its CSS
              entrance (globals.css, .animate-slide-in). The first slide carries
              no animation class: it is in the server HTML at full opacity and
              paints before any JavaScript has run. */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center w-full">
              {/* ── Left copy ── */}
              <div className="lg:col-span-6 xl:col-span-7 order-2 lg:order-1">
                <h1 className="font-serif text-cream text-[clamp(1.15rem,1.9vw,1.5rem)] leading-snug tracking-tight text-balance max-w-[34ch] drop-shadow-[0_1px_0_rgba(26,20,16,0.25)]">
                  <span className="font-semibold">{H1_LEAD}</span> {H1_REST}
                </h1>

                {/* The min-heights hold the tallest slide (the powder one: 584px
                    at 1248px wide, 525px from 1280px up), so the hero keeps one
                    height on desktop and the H1 above, which the grid centres
                    vertically, does not jump when a shorter slide comes in.
                    Below lg the copy sits under the photo and flows from the
                    top, so nothing moves there. */}
                <div
                  key={slide.id}
                  className={`mt-6 lg:min-h-[600px] xl:min-h-[540px] ${direction ? "animate-slide-in" : ""}`}
                  style={slideStyle}
                >
                  {/* Eyebrow chip */}
                  <div className={`inline-flex items-center gap-2 px-3 sm:px-3.5 py-1.5 rounded-full border ${tone.ring} ${tone.text}`}>
                    <span className="relative flex w-2 h-2">
                      <span className={`absolute inline-flex w-full h-full rounded-full ${tone.dot} animate-ping opacity-60`} />
                      <span className={`relative inline-flex w-2 h-2 rounded-full ${tone.dot}`} />
                    </span>
                    <span className="label-caps min-[350px]:whitespace-nowrap">{slide.eyebrow}</span>
                  </div>

                  {/* Headline — chunky display with sticker-cut accent */}
                  {/* The two lines are separate <span>s so each can carry its
                      own size and colour, but adjacent elements leave no
                      whitespace between their text nodes: the heading parsed as
                      "Pure Sakhar.Wood-fired." for every crawler and screen
                      reader. The {" "} restores the word break in the accessible
                      name without affecting the layout, since the spans are
                      `block` and the space collapses at the line end. */}
                  <h2 className="mt-5 font-display font-bold text-cream tracking-tight text-balance leading-[0.95]">
                    <span className="block text-[clamp(2.25rem,7vw,6rem)] drop-shadow-[0_3px_0_rgba(26,20,16,0.18)]">
                      {slide.headlineTop}
                    </span>{" "}
                    <span className="block text-[clamp(3.25rem,9vw,7.5rem)] text-forest text-sticker leading-[1.05] mt-2 sm:mt-3">
                      {slide.headlineAccent}
                    </span>{" "}
                    <span className="block mt-4 font-sans font-medium tracking-normal text-cream/80 text-[clamp(0.95rem,1.6vw,1.15rem)] leading-snug">
                      {slide.headlineContext}
                    </span>
                  </h2>

                  {/* CTA row */}
                  <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-4">
                    <Link
                      href={slide.ctaHref}
                      className="group relative inline-flex items-center justify-center gap-3 px-7 py-4 rounded-full bg-jaggery text-cream font-medium overflow-hidden shadow-lg shadow-jaggery/25 hover:shadow-xl hover:shadow-jaggery/35 hover:-translate-y-0.5 transition-all duration-500"
                    >
                      <span className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out bg-gradient-to-r from-transparent via-honey/40 to-transparent" />
                      <ShoppingBag className="w-4 h-4 relative" strokeWidth={1.75} />
                      <span className="relative label-caps">{slide.ctaLabel}</span>
                      <ArrowUpRight className="w-4 h-4 relative group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" strokeWidth={1.75} />
                    </Link>

                  </div>
                </div>
              </div>

              {/* ── Right product visual ── */}
              <div
                key={`${slide.id}-photo`}
                className={`lg:col-span-6 xl:col-span-5 relative order-1 lg:order-2 ${
                  direction ? "animate-slide-in" : ""
                }`}
                style={slideStyle}
              >
                <div className="relative mx-auto max-w-[460px] aspect-square">
                  {/* Color-shifting blob backdrop */}
                  <div
                    aria-hidden
                    className={`absolute -inset-4 lg:-inset-6 rounded-[40%_60%_55%_45%/55%_45%_60%_40%] bg-gradient-to-br ${slide.imageBg} blur-2xl animate-pulse`}
                    style={{ animationDuration: "6s" }}
                  />
                  {/* Sparkle accent */}
                  <Sparkles aria-hidden className="absolute -top-2 left-2 w-6 h-6 text-honey/70 z-20" strokeWidth={1.5} />

                  {/* Image */}
                  <div className="relative w-full h-full rounded-[40%_60%_55%_45%/55%_45%_60%_40%] overflow-hidden bg-ivory shadow-2xl shadow-jaggery/20 ring-1 ring-jaggery/5">
                    <Image
                      src={slide.product}
                      alt={slide.productAlt}
                      fill
                      priority={index === 0}
                      sizes="(max-width: 1024px) 80vw, 40vw"
                      className="object-cover scale-105"
                    />
                    <div aria-hidden className="absolute inset-0 bg-gradient-to-tr from-jaggery/15 via-transparent to-transparent" />
                  </div>

                  {/* Floating badge */}
                  <div
                    className={`absolute -top-3 -right-2 sm:-top-2 sm:-right-6 rotate-6 ${direction ? "animate-badge-pop" : ""} bg-jaggery text-cream rounded-2xl px-3.5 py-2.5 shadow-xl shadow-jaggery/30 max-w-[150px]`}
                  >
                    <p className="label-caps text-honey-ink text-[12px]">100% Pure</p>
                    <p className="font-serif text-cream text-[13px] tracking-tight mt-0.5">
                      Sankhuwasabha sakhar
                    </p>
                  </div>
                </div>
              </div>
          </div>
        </div>

        {/* ─── Dots + progress + arrows mobile ─── */}
        <div className="relative z-20 pb-6 sm:pb-8 flex items-center justify-center gap-5">
          <button
            onClick={goPrev}
            aria-label="Previous slide"
            className="lg:hidden w-10 h-10 rounded-full bg-cream border border-jaggery/10 text-jaggery flex items-center justify-center shadow-sm"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
          </button>

          {/* gap-4 rather than gap-2.5. The dots are 8px, so at the old spacing
              their centres were 18px apart and the 24px minimum tap target
              could not fit between them — Lighthouse reported it, and on a
              phone they were genuinely fiddly. 16px of gap puts the centres
              exactly 24px apart, which is the smallest change that fits. */}
          <div className="flex items-center gap-4" role="tablist" aria-label="Hero slides">
            {SLIDES.map((s, i) => {
              const active = i === index;
              return (
                <button
                  key={s.id}
                  role="tab"
                  aria-selected={active}
                  aria-label={`Go to slide ${i + 1}`}
                  onClick={() => goTo(i)}
                  // The ::before is an invisible 24x24 hit area centred on the
                  // dot. The dot itself stays 8px — this buys the tap target
                  // without making the control heavier on screen.
                  className={`relative h-2 rounded-full transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] before:absolute before:left-1/2 before:top-1/2 before:h-6 before:w-6 before:-translate-x-1/2 before:-translate-y-1/2 before:content-[''] ${
                    active ? "w-12 bg-cream/25" : "w-2 bg-cream/35 hover:bg-cream/55"
                  }`}
                >
                  {active && !paused && (
                    <span
                      key={`progress-${index}`}
                      className="absolute inset-0 rounded-full bg-honey animate-progress-fill"
                      style={{ "--progress-ms": `${AUTO_MS}ms` } as React.CSSProperties}
                    />
                  )}
                  {active && paused && (
                    <span className="absolute inset-0 rounded-full bg-honey" />
                  )}
                </button>
              );
            })}
          </div>

          <button
            onClick={goNext}
            aria-label="Next slide"
            className="lg:hidden w-10 h-10 rounded-full bg-cream border border-jaggery/10 text-jaggery flex items-center justify-center shadow-sm"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Green snake border flowing into the "Why our sakhar" band below */}
      <AnimatedWave className="pointer-events-none absolute bottom-0 left-0 z-10 w-full h-[48px] sm:h-[72px] text-grove" />
    </section>
  );
}
