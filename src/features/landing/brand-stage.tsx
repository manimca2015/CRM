"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { normalizeHex, readableTextOn } from "@/lib/branding";
import { cn } from "@/lib/utils";

// The landing page's one idea: the product is white-label, so the page lets a
// visitor put their own brand on it. Everything brand-colored on the page reads
// two CSS variables set here, and the mock screens read the name.

type Brand = { name: string; color: string };

export const BRAND_PRESETS: Brand[] = [
  // First is the platform's own indigo, so the page opens in the product's color.
  { name: "Monsoon Media", color: "#4f35e8" },
  { name: "Lotus Digital", color: "#be185d" },
  { name: "Northlight", color: "#0f766e" },
  { name: "Brick & Beam", color: "#b45309" },
];

const BrandContext = createContext<{
  brand: Brand;
  setName: (name: string) => void;
  setColor: (color: string) => void;
} | null>(null);

function useBrand() {
  const value = useContext(BrandContext);
  if (!value) throw new Error("Brand components must be inside <BrandStage>.");
  return value;
}

/** "Monsoon Media" → "monsoonmedia", for the address bar and email sender. */
function domainLabel(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 24) || "yourbrand"
  );
}

const monogram = (name: string) => name.trim().charAt(0).toUpperCase() || "Y";
const shown = (name: string) => name.trim() || "Your brand";

export function BrandStage({ children }: { children: ReactNode }) {
  const [brand, setBrand] = useState<Brand>(BRAND_PRESETS[0]);
  const value = useMemo(
    () => ({
      brand,
      setName: (name: string) =>
        setBrand((current) => ({ ...current, name: name.slice(0, 28) })),
      setColor: (color: string) =>
        setBrand((current) => ({
          ...current,
          color: normalizeHex(color) ?? current.color,
        })),
    }),
    [brand],
  );
  const style = {
    "--brand": brand.color,
    "--brand-fg": readableTextOn(brand.color),
  } as CSSProperties;

  return (
    <BrandContext value={value}>
      <div style={style} className="lp flex min-h-dvh flex-col">
        {children}
      </div>
    </BrandContext>
  );
}

/** Primary call to action. Takes the visitor's chosen brand color. */
export function BrandLink({
  href,
  children,
  size = "md",
  className,
}: {
  href: string;
  children: ReactNode;
  size?: "md" | "lg";
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "lp-cta inline-flex items-center justify-center rounded-lg bg-[var(--brand)] font-medium text-[var(--brand-fg)] outline-none focus-visible:ring-3 focus-visible:ring-[var(--brand)]/40 active:translate-y-px",
        size === "lg" ? "h-12 px-6 text-base" : "h-11 px-4 text-sm md:h-9",
        className,
      )}
    >
      {children}
    </Link>
  );
}

/** The controls under the hero mock: name it, color it. */
export function BrandControls() {
  const { brand, setName, setColor } = useBrand();
  const nameId = useId();
  const colorId = useId();
  const groupId = useId();

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1">
        <label htmlFor={nameId} className="text-sm font-medium">
          Put your brand on it
        </label>
        <input
          id={nameId}
          value={brand.name}
          onChange={(event) => setName(event.target.value)}
          maxLength={28}
          autoComplete="off"
          spellCheck={false}
          placeholder="Your agency's name"
          className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background px-3 text-base outline-none transition-shadow focus-visible:border-[var(--brand)] focus-visible:ring-3 focus-visible:ring-[var(--brand)]/25 md:text-sm"
        />
      </div>
      <div role="group" aria-labelledby={groupId} className="shrink-0">
        <p id={groupId} className="text-sm font-medium">
          Brand color
        </p>
        <div className="mt-1.5 flex h-11 items-center gap-2">
          {BRAND_PRESETS.map((preset) => {
            const active = preset.color === brand.color;
            return (
              <button
                key={preset.color}
                type="button"
                onClick={() => setColor(preset.color)}
                aria-pressed={active}
                aria-label={`Use ${preset.name}'s color`}
                className={cn(
                  "size-8 rounded-full outline-none ring-offset-2 ring-offset-background transition-[box-shadow] duration-200 hover:ring-2 hover:ring-foreground/40 focus-visible:ring-2 focus-visible:ring-foreground",
                  active && "ring-2 ring-foreground hover:ring-foreground",
                )}
                style={{ backgroundColor: preset.color }}
              />
            );
          })}
          <label
            htmlFor={colorId}
            className="relative flex size-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-foreground/40 text-xs text-muted-foreground focus-within:ring-2 focus-within:ring-foreground"
            title="Pick any color"
          >
            <span aria-hidden>+</span>
            <span className="sr-only">Pick any color</span>
            <input
              id={colorId}
              type="color"
              value={brand.color}
              onChange={(event) => setColor(event.target.value)}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

const frame =
  "overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_24px_60px_-28px_rgb(0_0_0/0.35)]";

function AddressBar({ path }: { path: string }) {
  const { brand } = useBrand();
  return (
    <div className="flex items-center gap-2 border-b bg-muted/60 px-3 py-2">
      <span className="flex gap-1" aria-hidden>
        <i className="size-2.5 rounded-full bg-foreground/15" />
        <i className="size-2.5 rounded-full bg-foreground/15" />
        <i className="size-2.5 rounded-full bg-foreground/15" />
      </span>
      <span className="min-w-0 flex-1 truncate rounded-md bg-background px-2.5 py-1 text-xs text-muted-foreground">
        crm.{domainLabel(brand.name)}.com{path}
      </span>
    </div>
  );
}

function Mark({ className }: { className?: string }) {
  const { brand } = useBrand();
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-md bg-[var(--brand)] font-semibold text-[var(--brand-fg)] transition-colors duration-300",
        className,
      )}
    >
      {monogram(brand.name)}
    </span>
  );
}

const PIPELINE = [
  {
    stage: "Qualified",
    total: "₹4.2L",
    deals: [
      { title: "Website redesign", value: "₹2,40,000", who: "Kaveri Foods" },
      { title: "SEO retainer", value: "₹1,80,000", who: "Aarav Motors" },
    ],
  },
  {
    stage: "Proposal",
    total: "₹6.5L",
    deals: [
      { title: "Brand refresh", value: "₹3,75,000", who: "Tulsi Wellness" },
      { title: "App launch campaign", value: "₹2,75,000", who: "Finch Pay" },
    ],
  },
  {
    stage: "Won",
    total: "₹3.1L",
    deals: [
      {
        title: "Annual social plan",
        value: "₹3,10,000",
        who: "Blue Kettle Cafe",
      },
    ],
  },
];

const NAV = ["Dashboard", "Contacts", "Companies", "Deals", "Tasks"];

/** The deal that moves from Proposal to Won in the opening sequence. */
const CLOSING_DEAL = "App launch campaign";
const TOTALS_AFTER_CLOSE: Record<string, string> = {
  Proposal: "₹3.75L",
  Won: "₹5.85L",
};

/**
 * True once the opening sequence should show the deal as won: shortly after
 * load, only where all three columns are visible, and never for visitors who
 * asked for reduced motion (they see the calm starting board).
 */
function useDealCloses() {
  const [won, setWon] = useState(false);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 640px)").matches;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!wide || calm) return;
    const timer = window.setTimeout(() => setWon(true), 1700);
    return () => window.clearTimeout(timer);
  }, []);
  return won;
}

/** Leans its content toward the pointer. Mouse only; touch and reduced motion get a flat panel. */
function Tilt({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const inner = useRef<HTMLDivElement>(null);
  function onMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || !inner.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    inner.current.style.setProperty("--ry", `${(x * 7).toFixed(2)}deg`);
    inner.current.style.setProperty("--rx", `${(-y * 6).toFixed(2)}deg`);
  }
  function onLeave() {
    inner.current?.style.removeProperty("--rx");
    inner.current?.style.removeProperty("--ry");
  }
  return (
    <div
      className={cn("lp-tilt", className)}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      <div ref={inner} className="lp-tilt-inner">
        {children}
      </div>
    </div>
  );
}

/** The CRM as the visitor's client would see it. Illustration, not a live app. */
export function BrandWindow() {
  const { brand } = useBrand();
  const won = useDealCloses();
  return (
    <Tilt className="lp-window">
      <figure className={frame}>
        <figcaption className="sr-only">
          Preview of the CRM carrying the brand {shown(brand.name)}: its own
          address, logo and color on the deal pipeline.
        </figcaption>
        <div aria-hidden>
          <AddressBar path="/deals" />
          <div className="flex">
            <div className="hidden w-40 shrink-0 border-r bg-muted/40 p-3 sm:block">
              <div className="flex items-center gap-2">
                <Mark className="size-6 text-xs" />
                <span className="truncate text-xs font-semibold">
                  {shown(brand.name)}
                </span>
              </div>
              <ul className="mt-4 space-y-0.5 text-xs">
                {NAV.map((item) => (
                  <li
                    key={item}
                    className={cn(
                      "rounded-md px-2 py-1.5",
                      item === "Deals"
                        ? "bg-[var(--brand)]/12 font-medium text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="min-w-0 flex-1 p-3 sm:p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2 sm:hidden">
                  <Mark className="size-6 text-xs" />
                  <span className="truncate text-xs font-semibold">
                    {shown(brand.name)}
                  </span>
                </div>
                <span className="hidden text-sm font-semibold sm:block">
                  Deals
                </span>
                <span className="rounded-md bg-[var(--brand)] px-2.5 py-1 text-xs font-medium text-[var(--brand-fg)] transition-colors duration-300">
                  New deal
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {PIPELINE.map((column, index) => (
                  <div
                    key={column.stage}
                    className={cn(
                      "rounded-lg bg-muted/60 p-2",
                      index === 2 && "hidden sm:block",
                    )}
                  >
                    <div className="flex items-baseline justify-between px-1 text-[0.7rem]">
                      <span className="font-medium">{column.stage}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {(won && TOTALS_AFTER_CLOSE[column.stage]) ||
                          column.total}
                      </span>
                    </div>
                    <div className="mt-2 space-y-2">
                      {column.deals.map((deal) => (
                        <div
                          key={deal.title}
                          className={cn(
                            "rounded-md border bg-background p-2",
                            deal.title === CLOSING_DEAL && "lp-deal",
                          )}
                          data-won={
                            deal.title === CLOSING_DEAL && won
                              ? "true"
                              : undefined
                          }
                        >
                          {deal.title === CLOSING_DEAL && (
                            <span className="lp-won-chip absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full bg-[var(--brand)] text-[var(--brand-fg)]">
                              <svg
                                viewBox="0 0 16 16"
                                className="size-3"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                              </svg>
                            </span>
                          )}
                          <p className="truncate text-[0.7rem] font-medium">
                            {deal.title}
                          </p>
                          <p className="mt-0.5 text-[0.7rem] font-semibold tabular-nums">
                            {deal.value}
                          </p>
                          <p className="mt-0.5 truncate text-[0.65rem] text-muted-foreground">
                            {deal.who}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </figure>
    </Tilt>
  );
}

/** The sign-in page a client's team lands on. */
export function BrandSignIn() {
  const { brand } = useBrand();
  return (
    <div className="lp-frame" aria-hidden>
      <div className={cn(frame, "lp-frame-inner")}>
        <AddressBar path="/login" />
        <div className="bg-muted/40 px-6 py-7">
          <div className="mx-auto max-w-52">
            <div className="flex items-center justify-center gap-2">
              <Mark className="size-7 text-sm" />
              <span className="truncate text-sm font-semibold">
                {shown(brand.name)}
              </span>
            </div>
            <div className="mt-4 rounded-lg border bg-background p-4">
              <p className="text-xs font-semibold">
                Sign in to {shown(brand.name)}
              </p>
              <div className="mt-3 h-7 rounded-md border bg-background" />
              <div className="mt-2 h-7 rounded-md border bg-background" />
              <div className="mt-3 flex h-7 items-center justify-center rounded-md bg-[var(--brand)] text-[0.7rem] font-medium text-[var(--brand-fg)] transition-colors duration-300">
                Sign in
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The invitation email a new team member receives. */
export function BrandEmail() {
  const { brand } = useBrand();
  return (
    <div className="lp-frame" aria-hidden>
      <div className={cn(frame, "lp-frame-inner")}>
        <div className="border-b bg-muted/60 px-4 py-2.5 text-xs">
          <p className="truncate">
            <span className="text-muted-foreground">From </span>
            <span className="font-medium">{shown(brand.name)}</span>
            <span className="text-muted-foreground">
              {" "}
              &lt;hello@{domainLabel(brand.name)}.com&gt;
            </span>
          </p>
          <p className="mt-0.5 truncate text-muted-foreground">
            You&apos;re invited to join {shown(brand.name)}
          </p>
        </div>
        <div className="px-6 py-6">
          <div className="flex items-center gap-2">
            <Mark className="size-7 text-sm" />
            <span className="truncate text-sm font-semibold">
              {shown(brand.name)}
            </span>
          </div>
          <p className="mt-4 text-sm font-semibold">Join the team</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Priya invited you as a sales rep. Accept to see your contacts and
            deals.
          </p>
          <span className="mt-4 inline-flex h-8 items-center rounded-md bg-[var(--brand)] px-3 text-xs font-medium text-[var(--brand-fg)] transition-colors duration-300">
            Accept invitation
          </span>
          <p className="mt-5 border-t pt-3 text-[0.7rem] text-muted-foreground">
            Sent by {shown(brand.name)}.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Inline brand name, for copy that should follow the demo. */
export function BrandName() {
  const { brand } = useBrand();
  return <>{shown(brand.name)}</>;
}

/**
 * Background artwork: the logo's two strokes (a W that ends in a tick),
 * oversized and cropped by its container. It takes the visitor's brand colour
 * like everything else, and draws itself in once on load.
 */
export function StrokeBackdrop({ light = true }: { light?: boolean }) {
  return (
    <div className={cn("lp-backdrop", light && "lp-backdrop-soft")} aria-hidden>
      {light && <div className="lp-hero-light" />}
      <svg viewBox="30 50 200 150" preserveAspectRatio="xMaxYMid meet">
        <path
          className="lp-stroke lp-stroke-a"
          pathLength={1}
          d="M58 90 L94 172 L128 104"
        />
        <path
          className="lp-stroke lp-stroke-b"
          pathLength={1}
          d="M128 104 L162 172 L200 82"
        />
      </svg>
    </div>
  );
}
