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
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Search,
  Sun,
} from "lucide-react";
import { NAV_ITEMS } from "@/components/shell/nav-items";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { HorizontalBars, type BarTone } from "@/features/dashboard/charts";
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

// What the dashboard of a small agency looks like a quarter in. The stages,
// colours and probabilities are the ones every new workspace starts with, and
// figures are formatted the way the app formats them.
const STAGES: Array<{
  name: string;
  color: string;
  deals: number;
  value: number;
  text: string;
  tone: BarTone;
}> = [
  { name: "New", color: "#64748b", deals: 4, value: 320, text: "₹320K", tone: "primary" },
  { name: "Qualified", color: "#0ea5e9", deals: 5, value: 420, text: "₹420K", tone: "primary" },
  { name: "Proposal", color: "#8b5cf6", deals: 4, value: 650, text: "₹650K", tone: "primary" },
  { name: "Negotiation", color: "#f59e0b", deals: 2, value: 510, text: "₹510K", tone: "primary" },
  { name: "Won", color: "#16a34a", deals: 6, value: 1200, text: "₹1.2M", tone: "chart-2" },
  { name: "Lost", color: "#dc2626", deals: 3, value: 280, text: "₹280K", tone: "chart-3" },
];

const KPIS = [
  { label: "Open pipeline", value: "₹1.9M", hint: "15 open deals right now" },
  { label: "Weighted pipeline", value: "₹844.5K", hint: "Open value × probability" },
  { label: "Revenue won", value: "₹1.2M", hint: "6 deals won, last 90 days" },
  { label: "Win rate", value: "67%", hint: "6 won, 3 lost" },
];

const TASKS: Array<{
  content: string;
  due: string;
  state: "overdue" | "soon";
  record: string;
}> = [
  { content: "Send revised proposal", due: "Yesterday, 5:00 PM", state: "overdue", record: "Brand refresh" },
  { content: "Schedule technical review", due: "Today, 3:30 PM", state: "soon", record: "App launch campaign" },
  { content: "Confirm procurement contact", due: "Tomorrow, 11:00 AM", state: "soon", record: "Website redesign" },
];

const RANGE_TABS = ["30 days", "90 days", "This year", "All time"];

/**
 * Keeps the dashboard replica at its real proportions: the canvas is laid out
 * at a desktop width and scaled to whatever room the hero gives it. The CSS
 * carries a close default, so the first paint is already near the final size.
 */
function useFitScale() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outer = box.current;
    const inner = canvas.current;
    if (!outer || !inner) return;
    const fit = () => {
      // offsetWidth is the layout width, unaffected by the transform.
      const scale = outer.clientWidth / inner.offsetWidth;
      if (Number.isFinite(scale) && scale > 0) {
        outer.style.setProperty("--s", scale.toFixed(4));
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  return { box, canvas };
}

function MockWidget({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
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

/**
 * The CRM as the visitor's client would see it: the real dashboard screen
 * (same shell, cards and charts as the app) with sample numbers, carrying the
 * visitor's brand. Illustration, not a live app.
 */
export function BrandWindow() {
  const { brand } = useBrand();
  const { box, canvas } = useFitScale();
  // The app paints with the theme's primary colour; here that is the brand.
  const theme = {
    "--primary": "var(--brand)",
    "--primary-foreground": "var(--brand-fg)",
  } as CSSProperties;

  return (
    <Tilt className="lp-window">
      <figure className={frame}>
        <figcaption className="sr-only">
          Preview of the CRM carrying the brand {shown(brand.name)}: its own
          address, logo and color on the sales dashboard, with pipeline totals,
          deals by stage and upcoming tasks.
        </figcaption>
        <div aria-hidden>
          <AddressBar path="/dashboard" />
          <div ref={box} className="lp-mock">
            <div
              ref={canvas}
              style={theme}
              className="lp-mock-canvas flex bg-background text-foreground"
            >
              <div className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground max-sm:hidden">
                <div className="flex h-14 items-center px-4">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">
                      {monogram(brand.name)}
                    </span>
                    <span className="truncate text-sm font-semibold tracking-tight">
                      {shown(brand.name)}
                    </span>
                  </span>
                </div>
                <div className="flex flex-col gap-1 px-3 py-2">
                  {NAV_ITEMS.map((item) => (
                    <div
                      key={item.href}
                      className={cn(
                        "flex min-h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium",
                        item.href === "/dashboard"
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "text-sidebar-foreground/70",
                      )}
                    >
                      <item.icon className="size-4 shrink-0" />
                      {item.label}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex h-14 shrink-0 items-center gap-2 border-b px-6">
                  <div className="min-w-0 flex-1">
                    <div className="flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm text-muted-foreground dark:bg-input/30">
                      <Search className="size-4 shrink-0" />
                      <span className="flex-1 truncate">
                        Search contacts, companies, deals…
                      </span>
                      <kbd className="rounded border bg-muted px-1.5 font-sans text-[0.7rem] font-medium">
                        Ctrl K
                      </kbd>
                    </div>
                  </div>
                  <span className="flex size-9 items-center justify-center">
                    <Sun className="size-4" />
                  </span>
                  <span className="flex size-8 items-center justify-center rounded-full bg-muted text-sm text-muted-foreground">
                    PN
                  </span>
                </div>

                <div className="flex-1 px-8 py-6 max-sm:px-6">
                  <div className="mb-6">
                    <p className="truncate text-2xl font-semibold tracking-tight">
                      Dashboard
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Team numbers · Last 90 days
                    </p>
                  </div>

                  <div className="mb-6 flex items-center justify-between gap-3">
                    <div className="flex w-max gap-1 rounded-lg bg-muted p-1">
                      {RANGE_TABS.map((tab) => (
                        <span
                          key={tab}
                          className={cn(
                            "inline-flex h-8 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap",
                            tab === "90 days"
                              ? "bg-background text-foreground shadow-sm"
                              : "text-muted-foreground",
                          )}
                        >
                          {tab}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 max-sm:hidden">
                      <span className="text-sm text-muted-foreground">Rep</span>
                      <span className="flex h-9 w-52 items-center justify-between rounded-lg border border-input bg-background px-3 text-sm dark:bg-input/30">
                        Everyone
                        <ChevronDown className="size-4 text-muted-foreground" />
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div className="col-span-3 grid grid-cols-4 gap-3">
                      {KPIS.map((kpi) => (
                        <Card key={kpi.label} size="sm">
                          <CardContent>
                            <p className="text-sm font-medium text-muted-foreground max-sm:text-xs">
                              {kpi.label}
                            </p>
                            <p className="mt-1 truncate text-3xl font-semibold tracking-tight tabular-nums max-sm:text-2xl">
                              {kpi.value}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {kpi.hint}
                            </p>
                          </CardContent>
                        </Card>
                      ))}
                    </div>

                    <MockWidget
                      className="col-span-2"
                      title="Deals by stage"
                      description="Open stages show the pipeline today; won and lost show deals closed last 90 days. Bars compare value in INR."
                    >
                      <HorizontalBars
                        bars={STAGES.map((stage) => ({
                          key: stage.name,
                          label: (
                            <>
                              <span
                                className="size-2.5 shrink-0 rounded-full ring-1 ring-foreground/10"
                                style={{ backgroundColor: stage.color }}
                              />
                              <span className="truncate">{stage.name}</span>
                            </>
                          ),
                          valueText: `${stage.deals} deals · ${stage.text}`,
                          value: stage.value,
                          tone: stage.tone,
                        }))}
                      />
                    </MockWidget>

                    <MockWidget
                      title="Your upcoming tasks"
                      description="Overdue, or due in the next 7 days."
                    >
                      <ul className="grid gap-3">
                        {TASKS.map((task) => (
                          <li
                            key={task.content}
                            className="border-b pb-3 last:border-0 last:pb-0"
                          >
                            <p className="text-sm font-medium">{task.content}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <span>Due {task.due}</span>
                              {task.state === "overdue" && (
                                <Badge variant="destructive">
                                  <AlertTriangle />
                                  Overdue
                                </Badge>
                              )}
                              {task.state === "soon" && (
                                <Badge variant="outline">
                                  <Clock />
                                  Due soon
                                </Badge>
                              )}
                              <span className="font-medium text-foreground">
                                {task.record}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </MockWidget>

                  </div>
                </div>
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
