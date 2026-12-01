"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from "motion/react";
import {
  ArrowRight,
  ArrowUp,
  Bell,
  Building2,
  Calculator,
  Check,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Kanban,
  Landmark,
  LayoutGrid,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

/* =========================================================================
   Corbel MortgageUAE Dashboard — Betterway Mortgages LLC (Dubai, UAE)
   Lighter Betterway logo palette (#1b9474 emerald teal + #c69f42 gold)
   Full working views:
   - Overview (KPI count-ups, Origination Score gauge, monthly AED disbursal
     bars with travelling hover lens, UAE enquiry heatmap, Emirate donut)
   - Cases Queue (status-filtered UAE mortgage cases + 5-step fulfilment sheet
     with optional Hide Bank Name privacy toggle)
   - Settings (Brokerage profile, Logo palette & glass theme, CBUAE Desk rules,
     Alerts, Advisory team)
   - Module previews + direct deep-link navigation into live Betterway OS apps
   ========================================================================= */

export type CorbelPalette = "betterway" | "sage" | "ocean" | "mono";
export type CorbelTheme = "light" | "dark";

export type MortgageCaseStage =
  | "enquiry"
  | "pre_approved"
  | "valuation"
  | "fol_signed"
  | "disbursed"
  | "hold";

export interface MortgageCaseItem {
  id: string;
  ref: string;
  clientName: string;
  clientEmail?: string;
  phone?: string;
  emirate: string;
  propertyType: string;
  loanAmountAed: number;
  propertyValueAed: number;
  ltvPct: number;
  dbrPct: number;
  bankName: string;
  rateLabel: string;
  expectedDsaAed: number;
  channel: "direct" | "broker";
  stage: MortgageCaseStage;
  advisor: string;
  minutesAgo: number;
  residency: "UAE National" | "UAE Resident" | "Non-Resident";
  notes?: string;
}

export interface LiveMortgageMetrics {
  loanBookAed: number;
  expectedDsaAed: number;
  disbursedCount: number;
  approvalRatePct: number;
  originationScore: number;
  activePipelineCount: number;
  openTasksCount: number;
}

export interface CorbelDashboardProps {
  /** Brokerage name displayed in the top glass header. */
  storeName?: string;
  /** Signed-in advisor or owner; initials are derived from it. */
  ownerName?: string;
  /** Starting colour palette: defaults to lighter Betterway logo emerald & gold. */
  palette?: CorbelPalette;
  /** Starting colour mode. */
  theme?: CorbelTheme;
  /** Optional live Betterway OS mortgage cases from /api/v1/pipeline/cases. */
  liveCases?: MortgageCaseItem[];
  /** Optional live Betterway OS KPI metrics from /api/v1/dashboard/overview. */
  liveMetrics?: LiveMortgageMetrics | null;
  /** Optional callback to advance a case stage in live Betterway OS. */
  onAdvanceCase?: (caseId: string, nextStage: MortgageCaseStage) => Promise<void> | void;
  /** Optional callback to navigate to a live Betterway OS route (e.g. /os/sales). */
  onNavigate?: (href: string) => void;
  className?: string;
}

/* ── motion vocabulary ──────────────────────────────────────────────────── */
const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
const IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

/* ── AED formatters ─────────────────────────────────────────────────────── */
const aed = (n: number) => `AED ${Math.round(n).toLocaleString("en-US")}`;
const aedCompact = (n: number) => {
  if (Math.abs(n) >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 1_000) return `AED ${(n / 1_000).toFixed(0)}k`;
  return `AED ${Math.round(n)}`;
};
const num = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (n: number, d = 1) => `${n.toFixed(d)}%`;
const initialsOf = (name: string) =>
  name
    .replace(/&/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("") || "BW";

function relTime(min: number) {
  if (min < 1) return "just now";
  if (min < 60) return `${Math.round(min)} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  const d = Math.round(min / 1440);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/* ── UAE Mortgage scopes & baseline data ────────────────────────────────── */
type Scope = "all" | "direct" | "broker";
const SCOPES: { id: Scope; label: string }[] = [
  { id: "all", label: "All UAE" },
  { id: "direct", label: "Direct Desk" },
  { id: "broker", label: "Broker Channel" },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SLOTS = ["9–11 AM", "11–1 PM", "1–3 PM", "3–5 PM", "5–7 PM", "7–9 PM"];

interface ScopeData {
  loanBookAed: number;
  expectedDsaAed: number;
  disbursedCases: number;
  approvalRatePct: number;
  originationScore: number;
  scoreDelta: string;
  loanDelta: string;
  dsaDelta: string;
  disbursedDelta: string;
  approvalDelta: string;
  monthlyM: number[];
  heatmap: number[][];
  emirates: { label: string; value: number; amountM: number }[];
}

const SCOPE_DATA: Record<Scope, ScopeData> = {
  all: {
    loanBookAed: 148_400_000,
    expectedDsaAed: 1_246_500,
    disbursedCases: 64,
    approvalRatePct: 86.4,
    originationScore: 91,
    scoreDelta: "+4.2 pts vs Q3",
    loanDelta: "+18.4% MoM",
    dsaDelta: "+14.2% MoM",
    disbursedDelta: "+9 cases",
    approvalDelta: "+3.1% CBUAE clean",
    monthlyM: [8.4, 9.8, 11.2, 10.6, 12.9, 13.8, 12.1, 14.4, 15.6, 13.9, 12.5, 13.2],
    heatmap: [
      [12, 18, 22, 16, 10, 6],
      [24, 42, 48, 44, 32, 18],
      [28, 46, 54, 49, 34, 20],
      [26, 44, 51, 47, 36, 22],
      [30, 52, 58, 50, 38, 24],
      [18, 26, 22, 19, 16, 14],
      [14, 24, 30, 26, 18, 10],
    ],
    emirates: [
      { label: "Dubai", value: 62, amountM: 92.0 },
      { label: "Abu Dhabi", value: 19, amountM: 28.2 },
      { label: "Sharjah", value: 9, amountM: 13.4 },
      { label: "RAK & Northern", value: 6, amountM: 8.9 },
      { label: "Non-Resident", value: 4, amountM: 5.9 },
    ],
  },
  direct: {
    loanBookAed: 94_200_000,
    expectedDsaAed: 812_000,
    disbursedCases: 41,
    approvalRatePct: 89.2,
    originationScore: 93,
    scoreDelta: "+5.1 pts vs Q3",
    loanDelta: "+21.0% MoM",
    dsaDelta: "+16.8% MoM",
    disbursedDelta: "+6 cases",
    approvalDelta: "+4.0% direct KYC",
    monthlyM: [5.4, 6.2, 7.1, 6.8, 8.2, 8.8, 7.6, 9.1, 9.9, 8.8, 7.9, 8.4],
    heatmap: [
      [8, 12, 15, 11, 7, 4],
      [16, 28, 32, 29, 21, 11],
      [19, 31, 36, 33, 22, 13],
      [17, 29, 34, 31, 24, 14],
      [20, 34, 39, 33, 25, 16],
      [11, 17, 14, 12, 10, 8],
      [9, 15, 20, 17, 12, 7],
    ],
    emirates: [
      { label: "Dubai", value: 66, amountM: 62.2 },
      { label: "Abu Dhabi", value: 18, amountM: 17.0 },
      { label: "Sharjah", value: 7, amountM: 6.6 },
      { label: "RAK & Northern", value: 5, amountM: 4.7 },
      { label: "Non-Resident", value: 4, amountM: 3.7 },
    ],
  },
  broker: {
    loanBookAed: 54_200_000,
    expectedDsaAed: 434_500,
    disbursedCases: 23,
    approvalRatePct: 81.8,
    originationScore: 87,
    scoreDelta: "+2.6 pts vs Q3",
    loanDelta: "+13.9% MoM",
    dsaDelta: "+10.4% MoM",
    disbursedDelta: "+3 cases",
    approvalDelta: "+1.9% partner pack",
    monthlyM: [3.0, 3.6, 4.1, 3.8, 4.7, 5.0, 4.5, 5.3, 5.7, 5.1, 4.6, 4.8],
    heatmap: [
      [4, 6, 7, 5, 3, 2],
      [8, 14, 16, 15, 11, 7],
      [9, 15, 18, 16, 12, 7],
      [9, 15, 17, 16, 12, 8],
      [10, 18, 19, 17, 13, 8],
      [7, 9, 8, 7, 6, 6],
      [5, 9, 10, 9, 6, 3],
    ],
    emirates: [
      { label: "Dubai", value: 55, amountM: 29.8 },
      { label: "Abu Dhabi", value: 21, amountM: 11.4 },
      { label: "Sharjah", value: 12, amountM: 6.5 },
      { label: "RAK & Northern", value: 8, amountM: 4.3 },
      { label: "Non-Resident", value: 4, amountM: 2.2 },
    ],
  },
};

const SEED_CASES: MortgageCaseItem[] = [
  {
    id: "bw-9041",
    ref: "BW-2026-9041",
    clientName: "Tariq Al Mansoori",
    clientEmail: "t.almansoori@example.ae",
    phone: "+971 50 482 1190",
    emirate: "Dubai · Dubai Hills Estate",
    propertyType: "Ready Villa (4BR)",
    loanAmountAed: 4_250_000,
    propertyValueAed: 5_312_500,
    ltvPct: 80,
    dbrPct: 38.5,
    bankName: "Emirates NBD",
    rateLabel: "3.99% Fixed · 3 Years",
    expectedDsaAed: 36_125,
    channel: "direct",
    stage: "fol_signed",
    advisor: "Warda Fatima",
    minutesAgo: 28,
    residency: "UAE National",
    notes: "Final Offer Letter countersigned; DLD mortgage registration scheduled at Trustee Office.",
  },
  {
    id: "bw-9038",
    ref: "BW-2026-9038",
    clientName: "Priya & Rohan Deshmukh",
    clientEmail: "priya.deshmukh@example.ae",
    phone: "+971 55 719 4402",
    emirate: "Dubai · Downtown Residences",
    propertyType: "Ready Apartment (2BR)",
    loanAmountAed: 2_640_000,
    propertyValueAed: 3_300_000,
    ltvPct: 80,
    dbrPct: 41.2,
    bankName: "ADCB",
    rateLabel: "4.14% Fixed · 3 Years",
    expectedDsaAed: 22_440,
    channel: "direct",
    stage: "valuation",
    advisor: "Shabib",
    minutesAgo: 94,
    residency: "UAE Resident",
    notes: "RICS bank valuation inspection completed; awaiting final valuation report upload.",
  },
  {
    id: "bw-9034",
    ref: "BW-2026-9034",
    clientName: "Oliver Harrington",
    clientEmail: "o.harrington@example.co.uk",
    phone: "+971 52 801 3349",
    emirate: "Abu Dhabi · Saadiyat Island",
    propertyType: "Ready Townhouse",
    loanAmountAed: 3_150_000,
    propertyValueAed: 5_250_000,
    ltvPct: 60,
    dbrPct: 31.8,
    bankName: "FAB",
    rateLabel: "4.49% Fixed · 3 Years",
    expectedDsaAed: 26_775,
    channel: "broker",
    stage: "pre_approved",
    advisor: "Warda Fatima",
    minutesAgo: 210,
    residency: "Non-Resident",
    notes: "60% Non-Resident LTV pre-approval issued valid for 60 days. MOU drafted.",
  },
  {
    id: "bw-9029",
    ref: "BW-2026-9029",
    clientName: "Nadia Al Hashimi",
    clientEmail: "nadia.hashimi@example.ae",
    phone: "+971 50 932 6012",
    emirate: "Dubai · Palm Jumeirah",
    propertyType: "Buyout + Equity Release",
    loanAmountAed: 5_800_000,
    propertyValueAed: 8_500_000,
    ltvPct: 68.2,
    dbrPct: 43.0,
    bankName: "Mashreq",
    rateLabel: "3.94% Fixed · 3 Years",
    expectedDsaAed: 49_300,
    channel: "direct",
    stage: "disbursed",
    advisor: "Shabib",
    minutesAgo: 440,
    residency: "UAE Resident",
    notes: "Liability letter cleared and funds disbursed; bank DSA invoice queued.",
  },
  {
    id: "bw-9025",
    ref: "BW-2026-9025",
    clientName: "Karim Haddad",
    clientEmail: "k.haddad@example.ae",
    phone: "+971 56 308 7721",
    emirate: "Sharjah · Aljada District",
    propertyType: "Ready Apartment (3BR)",
    loanAmountAed: 1_520_000,
    propertyValueAed: 1_900_000,
    ltvPct: 80,
    dbrPct: 46.4,
    bankName: "Dubai Islamic Bank",
    rateLabel: "4.09% Murabaha · 3 Years",
    expectedDsaAed: 12_920,
    channel: "broker",
    stage: "enquiry",
    advisor: "Advisory Desk",
    minutesAgo: 620,
    residency: "UAE Resident",
    notes: "AECB score 748 verified; collecting 6-month salary statements and credit card limits.",
  },
  {
    id: "bw-9019",
    ref: "BW-2026-9019",
    clientName: "Elena Petrova",
    clientEmail: "elena.p@example.ae",
    phone: "+971 58 614 2905",
    emirate: "Dubai · Marina Gate",
    propertyType: "Investment Unit (2BR)",
    loanAmountAed: 1_980_000,
    propertyValueAed: 3_300_000,
    ltvPct: 60,
    dbrPct: 35.1,
    bankName: "HSBC UAE",
    rateLabel: "4.19% Fixed · 3 Years",
    expectedDsaAed: 16_830,
    channel: "direct",
    stage: "pre_approved",
    advisor: "Warda Fatima",
    minutesAgo: 1120,
    residency: "UAE Resident",
    notes: "Second-property 60% LTV cap satisfied; ready for valuation order once Form F signed.",
  },
];

const STAGE_FLOW: MortgageCaseStage[] = [
  "enquiry",
  "pre_approved",
  "valuation",
  "fol_signed",
  "disbursed",
];

const STAGE_META: Record<
  MortgageCaseStage,
  { label: string; short: string; nextAction?: string; badgeBg: string; badgeInk: string }
> = {
  enquiry: {
    label: "Enquiry & KYC",
    short: "Enquiry",
    nextAction: "Issue Pre-Approval",
    badgeBg: "rgba(27,148,116,0.12)",
    badgeInk: "#136e56",
  },
  pre_approved: {
    label: "Pre-Approved",
    short: "Pre-Approved",
    nextAction: "Order Valuation",
    badgeBg: "rgba(198,159,66,0.16)",
    badgeInk: "#7d5d14",
  },
  valuation: {
    label: "Bank Valuation",
    short: "Valuation",
    nextAction: "Generate FOL",
    badgeBg: "rgba(56,142,126,0.15)",
    badgeInk: "#155e4c",
  },
  fol_signed: {
    label: "FOL Signed",
    short: "FOL Signed",
    nextAction: "Mark Disbursed",
    badgeBg: "rgba(22,90,72,0.16)",
    badgeInk: "#0f4b3b",
  },
  disbursed: {
    label: "Disbursed",
    short: "Disbursed",
    badgeBg: "rgba(27,148,116,0.2)",
    badgeInk: "#0e5945",
  },
  hold: {
    label: "On Hold",
    short: "Hold",
    nextAction: "Resume Enquiry",
    badgeBg: "rgba(180,62,62,0.13)",
    badgeInk: "#8f2626",
  },
};

/* ── Palette Tokens (Lighter Betterway Logo Colors Default) ─────────────── */
interface PaletteTokens {
  label: string;
  swatch: string[];
  canvasLight: string;
  canvasDark: string;
  accent: string;
  accentDeep: string;
  accentSoft: string;
  gold: string;
  featureBg: string;
  featureInk: string;
  tilesLight: [string, string, string, string];
  tilesDark: [string, string, string, string];
  chartBar: string;
  chartBarActive: string;
  donut: string[];
}

const PALETTES: Record<CorbelPalette, PaletteTokens> = {
  betterway: {
    label: "Betterway Logo (Light)",
    swatch: ["#1b9474", "#52b89a", "#c69f42", "#edf5f2"],
    canvasLight: "#edf5f2",
    canvasDark: "#0b1512",
    accent: "#1b9474",
    accentDeep: "#136e56",
    accentSoft: "#d8efe7",
    gold: "#c69f42",
    featureBg: "#165a48",
    featureInk: "#f4fbf8",
    tilesLight: ["#c3e7dc", "#dcf2ea", "#f3e8c6", "#e7dfd0"],
    tilesDark: ["#12342b", "#173d33", "#2b281b", "#1e2a26"],
    chartBar: "rgba(27, 148, 116, 0.24)",
    chartBarActive: "#1b9474",
    donut: ["#1b9474", "#52b89a", "#c69f42", "#79c7b2", "#a8d8ca"],
  },
  sage: {
    label: "Soft Botanical",
    swatch: ["#2c8c6e", "#6ec2a6", "#b89a4a", "#eff4f1"],
    canvasLight: "#eff4f1",
    canvasDark: "#0e1613",
    accent: "#2c8c6e",
    accentDeep: "#1d6850",
    accentSoft: "#dff0e9",
    gold: "#b89a4a",
    featureBg: "#1f5947",
    featureInk: "#f5faf7",
    tilesLight: ["#cce7dc", "#e1f1ea", "#efe6cb", "#e4e7e2"],
    tilesDark: ["#163329", "#1d3d32", "#2b281d", "#202824"],
    chartBar: "rgba(44, 140, 110, 0.22)",
    chartBarActive: "#2c8c6e",
    donut: ["#2c8c6e", "#6ec2a6", "#b89a4a", "#94cdb9", "#c2dfd4"],
  },
  ocean: {
    label: "Gulf Teal",
    swatch: ["#187e85", "#5bb3b8", "#c49e47", "#edf5f6"],
    canvasLight: "#edf5f6",
    canvasDark: "#0a1517",
    accent: "#187e85",
    accentDeep: "#105e64",
    accentSoft: "#d7eef0",
    gold: "#c49e47",
    featureBg: "#125056",
    featureInk: "#f2fafb",
    tilesLight: ["#c4e6e9", "#d9f0f2", "#f2e7c9", "#dfe7ea"],
    tilesDark: ["#103136", "#153b40", "#2a271c", "#1c282b"],
    chartBar: "rgba(24, 126, 133, 0.23)",
    chartBarActive: "#187e85",
    donut: ["#187e85", "#5bb3b8", "#c49e47", "#87c9cd", "#b2dde0"],
  },
  mono: {
    label: "Pearl Slate",
    swatch: ["#1d352e", "#5b736b", "#b69548", "#f3f6f5"],
    canvasLight: "#f3f6f5",
    canvasDark: "#101514",
    accent: "#1d352e",
    accentDeep: "#12241f",
    accentSoft: "#e2eae7",
    gold: "#b69548",
    featureBg: "#1a2f29",
    featureInk: "#f7faf9",
    tilesLight: ["#dde6e3", "#e8efed", "#efe7d2", "#e6e8e7"],
    tilesDark: ["#1a2421", "#222e2a", "#2b271d", "#212625"],
    chartBar: "rgba(29, 53, 46, 0.22)",
    chartBarActive: "#1d352e",
    donut: ["#1d352e", "#5b736b", "#b69548", "#88a098", "#bac9c4"],
  },
};

type NavView =
  | "overview"
  | "cases"
  | "desk"
  | "banks"
  | "closings"
  | "commissions"
  | "eligibility"
  | "settings";

interface NavDef {
  id: NavView;
  label: string;
  icon: LucideIcon;
  badge?: string;
  osHref?: string;
  description?: string;
}

const NAV_ITEMS: NavDef[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "cases", label: "Mortgage Cases", icon: Kanban },
  {
    id: "desk",
    label: "Proposal Studio",
    icon: Calculator,
    osHref: "/os/workspace?tab=proposal",
    description: "Compare UAE banks, mask bank names for clients, and issue letterhead proposals.",
  },
  {
    id: "banks",
    label: "UAE Bank Matrix",
    icon: Landmark,
    osHref: "/os/workspace?tab=banks",
    description: "Live 2026 UAE fixed/variable rates, EIBOR spreads, LTV caps, and DSA schedules.",
  },
  {
    id: "closings",
    label: "FOL & Closings",
    icon: FileCheck2,
    osHref: "/os/workspace?tab=closings",
    description: "Track DLD Trustee dates, liability clearance, and Final Offer Letter execution.",
  },
  {
    id: "commissions",
    label: "Bank DSA & VAT",
    icon: Wallet,
    osHref: "/os/workspace?tab=commissions",
    description: "Expected Bank DSA payouts, 5% UAE VAT invoices, and referral commission splits.",
  },
  {
    id: "eligibility",
    label: "CBUAE Eligibility",
    icon: ShieldCheck,
    osHref: "/os/workspace?tab=eligibility",
    description: "50% DBR cap, +2% stress test, and UAE National / Expat / Non-Resident LTV engine.",
  },
  { id: "settings", label: "Desk Settings", icon: Settings },
];

/* ── Utility UI primitives ──────────────────────────────────────────────── */
function Odometer({
  value,
  format,
}: {
  value: number;
  format: (n: number) => string;
}) {
  const reduced = useReducedMotion();
  const mv = useMotionValue(value);
  const [text, setText] = useState(() => format(value));
  const rounded = useTransform(mv, (v) => format(v));

  useMotionValueEvent(rounded, "change", (latest) => setText(latest));

  useEffect(() => {
    if (reduced) {
      mv.set(value);
      setText(format(value));
      return;
    }
    const ctrl = animate(mv, value, { duration: 0.7, ease: EXPO });
    return () => ctrl.stop();
  }, [value, reduced, mv, format]);

  return <span className="tabular-nums">{text}</span>;
}

function PillTabs<T extends string>({
  items,
  value,
  onChange,
  accent,
  isDark,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  accent: string;
  isDark: boolean;
}) {
  const layoutId = useId();
  return (
    <div
      className="inline-flex items-center rounded-full p-1 gap-0.5"
      style={{
        background: isDark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.72)",
        border: isDark ? "1px solid rgba(255,255,255,0.1)" : "1px solid rgba(27,148,116,0.14)",
        backdropFilter: "blur(12px)",
      }}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className="relative px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer"
            style={{
              color: active ? "#ffffff" : isDark ? "#c8dcd4" : "#2d4c42",
            }}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ duration: 0.32, ease: EXPO }}
                className="absolute inset-0 rounded-full"
                style={{
                  background: accent,
                  boxShadow: "0 4px 12px rgba(27,148,116,0.24)",
                }}
              />
            )}
            <span className="relative z-10">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function GlassPane({
  children,
  className = "",
  style,
  isDark,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  isDark: boolean;
}) {
  return (
    <div
      className={`rounded-[24px] transition-all ${className}`}
      style={{
        background: isDark
          ? "linear-gradient(155deg, rgba(22,38,33,0.82), rgba(14,25,21,0.78))"
          : "linear-gradient(155deg, rgba(255,255,255,0.86), rgba(247,252,250,0.68))",
        border: isDark
          ? "1px solid rgba(163,218,199,0.14)"
          : "1px solid rgba(255,255,255,0.92)",
        boxShadow: isDark
          ? "0 18px 40px -22px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.08)"
          : "0 14px 34px -18px rgba(17,76,60,0.14), 0 1px 0 rgba(27,148,116,0.08), inset 0 1px 0 rgba(255,255,255,0.95)",
        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/* ── Origination Score Gauge ────────────────────────────────────────────── */
function OriginationGauge({
  score,
  delta,
  accent,
  gold,
  isDark,
}: {
  score: number;
  delta: string;
  accent: string;
  gold: string;
  isDark: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 68;
  const cx = 92;
  const cy = 88;
  const circ = Math.PI * r;
  const dashOffset = circ * (1 - clamped / 100);

  return (
    <div className="flex flex-col items-center justify-center">
      <svg viewBox="0 0 184 108" className="w-full max-w-[210px] overflow-visible">
        <defs>
          <linearGradient id="bwCorbelGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={accent} />
            <stop offset="68%" stopColor="#52b89a" />
            <stop offset="100%" stopColor={gold} />
          </linearGradient>
        </defs>
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={isDark ? "rgba(255,255,255,0.1)" : "rgba(27,148,116,0.14)"}
          strokeWidth={14}
          strokeLinecap="round"
        />
        <motion.path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="url(#bwCorbelGaugeGrad)"
          strokeWidth={14}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.9, ease: EXPO }}
        />
        <text
          x={cx}
          y={cy - 18}
          textAnchor="middle"
          className="font-bold tabular-nums"
          style={{ fontSize: 32, fill: isDark ? "#f2faf7" : "#112a22" }}
        >
          {Math.round(clamped)}
        </text>
        <text
          x={cx}
          y={cy - 1}
          textAnchor="middle"
          style={{ fontSize: 10.5, fontWeight: 600, fill: isDark ? "#8eb8a9" : "#4d6b61" }}
        >
          CBUAE Readiness / 100
        </text>
      </svg>
      <div className="mt-1 flex items-center gap-2 text-xs">
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold"
          style={{
            background: isDark ? "rgba(82,184,154,0.16)" : "rgba(27,148,116,0.12)",
            color: isDark ? "#7de0c2" : "#136e56",
          }}
        >
          <ArrowUp className="h-3 w-3" /> {delta}
        </span>
        <span style={{ color: isDark ? "#8ea89f" : "#557168" }}>Target 90+</span>
      </div>
    </div>
  );
}

/* ── Monthly Disbursals Bar Chart with Travelling Lens ──────────────────── */
function MonthlyDisbursalChart({
  valuesM,
  tokens,
  isDark,
}: {
  valuesM: number[];
  tokens: PaletteTokens;
  isDark: boolean;
}) {
  const [focusIdx, setFocusIdx] = useState(8);
  const maxVal = Math.max(...valuesM, 1);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.12em]" style={{ color: isDark ? "#8bb4a6" : "#4b6b61" }}>
            {MONTHS[focusIdx]} 2026 Disbursed Loan Volume
          </div>
          <div className="text-2xl font-extrabold tabular-nums" style={{ color: isDark ? "#f3fbf8" : "#112a22" }}>
            AED {valuesM[focusIdx].toFixed(1)}M
          </div>
        </div>
        <span
          className="rounded-full px-3 py-1 text-[11px] font-semibold"
          style={{
            background: isDark ? "rgba(255,255,255,0.07)" : tokens.accentSoft,
            color: isDark ? "#8be3c6" : tokens.accentDeep,
          }}
        >
          Avg AED {(valuesM.reduce((a, b) => a + b, 0) / valuesM.length).toFixed(1)}M / mo
        </span>
      </div>

      <div className="grid grid-cols-12 gap-1.5 sm:gap-2 items-end h-[156px] pt-4">
        {valuesM.map((val, idx) => {
          const active = idx === focusIdx;
          const heightPct = Math.max(14, Math.round((val / maxVal) * 100));
          return (
            <button
              key={MONTHS[idx]}
              type="button"
              onMouseEnter={() => setFocusIdx(idx)}
              onFocus={() => setFocusIdx(idx)}
              onClick={() => setFocusIdx(idx)}
              className="group relative flex flex-col items-center justify-end h-full gap-1.5 cursor-pointer"
              aria-label={`${MONTHS[idx]}: AED ${val.toFixed(1)} million`}
            >
              {active && (
                <motion.span
                  layoutId="corbelBarLens"
                  transition={{ duration: 0.28, ease: EXPO }}
                  className="absolute -inset-x-1 inset-y-0 rounded-2xl pointer-events-none"
                  style={{
                    background: isDark ? "rgba(82,184,154,0.12)" : "rgba(27,148,116,0.09)",
                    border: isDark ? "1px solid rgba(82,184,154,0.28)" : "1px solid rgba(27,148,116,0.22)",
                  }}
                />
              )}
              <motion.div
                initial={{ height: 0 }}
                animate={{ height: `${heightPct}%` }}
                transition={{ duration: 0.55, delay: idx * 0.02, ease: EXPO }}
                className="relative z-10 w-full max-w-[26px] rounded-t-xl rounded-b-md"
                style={{
                  background: active
                    ? `linear-gradient(180deg, ${tokens.chartBarActive}, ${tokens.accentDeep})`
                    : tokens.chartBar,
                  boxShadow: active ? "0 8px 16px -6px rgba(27,148,116,0.45)" : "none",
                }}
              />
              <span
                className="relative z-10 text-[10px] font-semibold"
                style={{
                  color: active
                    ? isDark
                      ? "#8be3c6"
                      : tokens.accentDeep
                    : isDark
                      ? "#7e9a90"
                      : "#5a756c",
                }}
              >
                {MONTHS[idx]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── Borrower Enquiries Heatmap (Dubai GST) ─────────────────────────────── */
function EnquiryHeatmap({
  grid,
  accent,
  isDark,
}: {
  grid: number[][];
  accent: string;
  isDark: boolean;
}) {
  const [hovered, setHovered] = useState<{ d: number; s: number; v: number } | null>(null);
  const max = Math.max(...grid.flat(), 1);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span style={{ color: isDark ? "#8fb3a6" : "#4b6960" }}>
          {hovered
            ? `${DAYS[hovered.d]} · ${SLOTS[hovered.s]} GST: ${hovered.v} enquiries`
            : "Hover a time slot (Dubai GST)"}
        </span>
        <div className="flex items-center gap-1">
          <span className="text-[10px]" style={{ color: isDark ? "#7e9a90" : "#5a756c" }}>Low</span>
          {[0.15, 0.38, 0.65, 0.92].map((op) => (
            <span
              key={op}
              className="h-2.5 w-2.5 rounded-[4px]"
              style={{ background: accent, opacity: op }}
            />
          ))}
          <span className="text-[10px]" style={{ color: isDark ? "#7e9a90" : "#5a756c" }}>Peak</span>
        </div>
      </div>

      <div className="grid gap-1.5">
        <div className="grid grid-cols-[34px_repeat(6,1fr)] gap-1.5 text-[10px] font-semibold" style={{ color: isDark ? "#7e9a90" : "#5a756c" }}>
          <span />
          {SLOTS.map((s) => (
            <span key={s} className="text-center truncate">{s.split(" ")[0]}</span>
          ))}
        </div>
        {grid.map((row, d) => (
          <div key={DAYS[d]} className="grid grid-cols-[34px_repeat(6,1fr)] gap-1.5 items-center">
            <span className="text-[10px] font-semibold" style={{ color: isDark ? "#8faea3" : "#4d6960" }}>
              {DAYS[d]}
            </span>
            {row.map((v, s) => {
              const intensity = Math.max(0.12, v / max);
              return (
                <button
                  key={`${d}-${s}`}
                  type="button"
                  onMouseEnter={() => setHovered({ d, s, v })}
                  onMouseLeave={() => setHovered(null)}
                  className="h-6 rounded-lg transition-transform hover:scale-105 cursor-pointer"
                  style={{
                    background: accent,
                    opacity: intensity,
                    boxShadow: hovered?.d === d && hovered?.s === s ? "0 0 0 2px #ffffff" : "none",
                  }}
                  aria-label={`${DAYS[d]} ${SLOTS[s]}: ${v} enquiries`}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Emirate Allocation Donut ───────────────────────────────────────────── */
function EmirateDonut({
  slices,
  colors,
  isDark,
}: {
  slices: { label: string; value: number; amountM: number }[];
  colors: string[];
  isDark: boolean;
}) {
  const [active, setActive] = useState(0);
  const total = slices.reduce((sum, s) => sum + s.value, 0) || 1;
  const r = 52;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-[148px_1fr] gap-4 items-center">
      <div className="relative mx-auto h-[144px] w-[144px]">
        <svg viewBox="0 0 144 144" className="h-full w-full -rotate-90">
          {slices.map((s, idx) => {
            const frac = s.value / total;
            const len = frac * circ;
            const dashOffset = -offset;
            offset += len;
            return (
              <circle
                key={s.label}
                cx={72}
                cy={72}
                r={r}
                fill="none"
                stroke={colors[idx % colors.length]}
                strokeWidth={active === idx ? 18 : 13}
                strokeDasharray={`${Math.max(2, len - 3)} ${circ}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                className="transition-all duration-300 cursor-pointer"
                onMouseEnter={() => setActive(idx)}
                onClick={() => setActive(idx)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-xl font-extrabold tabular-nums" style={{ color: isDark ? "#f2faf7" : "#112a22" }}>
            {slices[active]?.value ?? 0}%
          </span>
          <span className="text-[10px] font-semibold px-2 truncate max-w-[100px]" style={{ color: isDark ? "#8fb3a6" : "#4b6b61" }}>
            {slices[active]?.label}
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        {slices.map((s, idx) => {
          const isCur = active === idx;
          return (
            <button
              key={s.label}
              type="button"
              onMouseEnter={() => setActive(idx)}
              onClick={() => setActive(idx)}
              className="w-full flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition-colors cursor-pointer"
              style={{
                background: isCur
                  ? isDark
                    ? "rgba(82,184,154,0.14)"
                    : "rgba(27,148,116,0.09)"
                  : "transparent",
              }}
            >
              <span className="flex items-center gap-2 font-semibold" style={{ color: isDark ? "#e2f2ec" : "#163329" }}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: colors[idx % colors.length] }} />
                {s.label}
              </span>
              <span className="font-mono text-[11px]" style={{ color: isDark ? "#97bab0" : "#4f6e64" }}>
                AED {s.amountM.toFixed(1)}M ({s.value}%)
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── Main Corbel MortgageUAE Dashboard Component ────────────────────────── */
export function CorbelSalesDashboard({
  storeName = "Betterway Mortgages UAE",
  ownerName = "Warda Fatima",
  palette: initialPalette = "betterway",
  theme: initialTheme = "light",
  liveCases,
  liveMetrics,
  onAdvanceCase,
  onNavigate,
  className = "",
}: CorbelDashboardProps) {
  const [palette, setPalette] = useState<CorbelPalette>(initialPalette);
  const [theme, setTheme] = useState<CorbelTheme>(initialTheme);
  const [view, setView] = useState<NavView>("overview");
  const [scope, setScope] = useState<Scope>("all");
  const [cases, setCases] = useState<MortgageCaseItem[]>(
    liveCases && liveCases.length > 0 ? liveCases : SEED_CASES,
  );
  const [stageFilter, setStageFilter] = useState<MortgageCaseStage | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [hideBankNames, setHideBankNames] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [settingsTab, setSettingsTab] = useState<"profile" | "appearance" | "desk" | "team">("appearance");
  const [brokerageDisplay, setBrokerageDisplay] = useState(storeName);
  const [deskPhone, setDeskPhone] = useState("+971 58 286 0088");
  const [defaultEibor, setDefaultEibor] = useState("4.35");
  const [maxDbrCap, setMaxDbrCap] = useState("50");
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPalette(initialPalette);
  }, [initialPalette]);

  useEffect(() => {
    setTheme(initialTheme);
  }, [initialTheme]);

  useEffect(() => {
    if (liveCases && liveCases.length > 0) {
      setCases(liveCases);
    }
  }, [liveCases]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const tokens = PALETTES[palette] ?? PALETTES.betterway;
  const isDark = theme === "dark";

  const scopeData = useMemo(() => {
    const base = SCOPE_DATA[scope];
    if (scope === "all" && liveMetrics && liveMetrics.loanBookAed > 0) {
      return {
        ...base,
        loanBookAed: liveMetrics.loanBookAed,
        expectedDsaAed: liveMetrics.expectedDsaAed,
        disbursedCases: liveMetrics.disbursedCount,
        approvalRatePct: liveMetrics.approvalRatePct,
        originationScore: liveMetrics.originationScore,
      };
    }
    return base;
  }, [scope, liveMetrics]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (scope !== "all" && c.channel !== scope) return false;
      if (stageFilter !== "all" && c.stage !== stageFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        c.clientName.toLowerCase().includes(q) ||
        c.ref.toLowerCase().includes(q) ||
        c.emirate.toLowerCase().includes(q) ||
        (!hideBankNames && c.bankName.toLowerCase().includes(q)) ||
        c.advisor.toLowerCase().includes(q)
      );
    });
  }, [cases, scope, stageFilter, searchQuery, hideBankNames]);

  const selectedCase = useMemo(
    () => cases.find((c) => c.id === selectedCaseId) ?? null,
    [cases, selectedCaseId],
  );

  const bankLabel = useCallback(
    (name: string, idx = 0) => {
      if (!hideBankNames) return name;
      return `UAE Partner Bank ${String.fromCharCode(65 + (idx % 6))}`;
    },
    [hideBankNames],
  );

  const advanceCaseStage = useCallback(
    async (c: MortgageCaseItem) => {
      const idx = STAGE_FLOW.indexOf(c.stage);
      const nextStage: MortgageCaseStage =
        c.stage === "hold"
          ? "enquiry"
          : idx >= 0 && idx < STAGE_FLOW.length - 1
            ? STAGE_FLOW[idx + 1]
            : c.stage;
      if (nextStage === c.stage) return;
      setCases((prev) =>
        prev.map((row) => (row.id === c.id ? { ...row, stage: nextStage, minutesAgo: 1 } : row)),
      );
      if (onAdvanceCase) {
        await onAdvanceCase(c.id, nextStage);
      }
      showToast(`${c.ref} moved to ${STAGE_META[nextStage].label}`);
    },
    [onAdvanceCase, showToast],
  );

  const exportCasesCsv = useCallback(() => {
    const esc = (v: string | number) => {
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      "Case Ref",
      "Client",
      "Emirate / Community",
      "Loan Amount (AED)",
      "LTV %",
      "DBR %",
      "Partner Bank",
      "Rate",
      "Expected DSA (AED)",
      "Stage",
      "Advisor",
    ];
    const rows = filteredCases.map((c, idx) =>
      [
        c.ref,
        c.clientName,
        c.emirate,
        c.loanAmountAed,
        c.ltvPct,
        c.dbrPct,
        bankLabel(c.bankName, idx),
        c.rateLabel,
        c.expectedDsaAed,
        STAGE_META[c.stage].label,
        c.advisor,
      ]
        .map(esc)
        .join(","),
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Betterway_MortgageUAE_Pipeline_${hideBankNames ? "ClientSafe" : "Internal"}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(hideBankNames ? "Exported CSV with bank names hidden" : "Exported UAE Mortgage pipeline CSV");
  }, [filteredCases, bankLabel, hideBankNames, showToast]);

  const handleSaveSettings = (e: FormEvent) => {
    e.preventDefault();
    showToast("Betterway MortgageUAE desk settings saved");
  };

  const kpiTiles = [
    {
      label: "Loan Book Volume",
      value: scopeData.loanBookAed,
      format: aedCompact,
      delta: scopeData.loanDelta,
      sub: "Active UAE Mortgage Book",
      bg: isDark ? tokens.tilesDark[0] : tokens.tilesLight[0],
    },
    {
      label: "Expected Bank DSA",
      value: scopeData.expectedDsaAed,
      format: aed,
      delta: scopeData.dsaDelta,
      sub: "AED 0 Client Broker Fee",
      bg: isDark ? tokens.tilesDark[1] : tokens.tilesLight[1],
    },
    {
      label: "Cases Disbursed",
      value: scopeData.disbursedCases,
      format: num,
      delta: scopeData.disbursedDelta,
      sub: "DLD & Abu Dhabi Closings",
      bg: isDark ? tokens.tilesDark[2] : tokens.tilesLight[2],
    },
    {
      label: "Pre-Approval Rate",
      value: scopeData.approvalRatePct,
      format: (n: number) => pct(n, 1),
      delta: scopeData.approvalDelta,
      sub: "CBUAE 50% DBR Compliant",
      bg: isDark ? tokens.tilesDark[3] : tokens.tilesLight[3],
    },
  ];

  const activeNavDef = NAV_ITEMS.find((n) => n.id === view) ?? NAV_ITEMS[0];

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`relative w-full rounded-[28px] overflow-hidden transition-colors duration-300 ${className}`}
        style={{
          background: isDark
            ? `radial-gradient(900px 420px at 8% -5%, rgba(27,148,116,0.22), transparent 60%), radial-gradient(680px 360px at 95% 0%, rgba(198,159,66,0.14), transparent 55%), ${tokens.canvasDark}`
            : `radial-gradient(960px 460px at 6% -6%, rgba(82,184,154,0.22), transparent 58%), radial-gradient(720px 380px at 94% -4%, rgba(198,159,66,0.16), transparent 54%), ${tokens.canvasLight}`,
          color: isDark ? "#edf7f3" : "#112a22",
          border: isDark
            ? "1px solid rgba(163,218,199,0.14)"
            : "1px solid rgba(255,255,255,0.92)",
          boxShadow: isDark
            ? "0 24px 64px -26px rgba(0,0,0,0.75)"
            : "0 24px 60px -28px rgba(17,76,60,0.16)",
        }}
      >
        {/* Top Glass Navigation Header */}
        <header
          className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b"
          style={{
            borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(27,148,116,0.12)",
            background: isDark ? "rgba(12,24,20,0.68)" : "rgba(255,255,255,0.62)",
            backdropFilter: "blur(16px)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="h-9 w-9 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                background: isDark ? "rgba(255,255,255,0.08)" : "#ffffff",
                border: `1px solid ${isDark ? "rgba(82,184,154,0.25)" : "rgba(27,148,116,0.18)"}`,
                boxShadow: "0 6px 16px -8px rgba(27,148,116,0.3)",
              }}
            >
              <img src="/brand/betterway-icon.svg" alt="Betterway" className="h-6 w-6 object-contain" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-sm sm:text-[15px] tracking-tight truncate">
                  {brokerageDisplay}
                </span>
                <span
                  className="hidden sm:inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em]"
                  style={{
                    background: isDark ? "rgba(82,184,154,0.16)" : tokens.accentSoft,
                    color: isDark ? "#8ce0c4" : tokens.accentDeep,
                  }}
                >
                  MortgageUAE
                </span>
              </div>
              <div className="text-[11px] truncate" style={{ color: isDark ? "#8eb3a7" : "#4b6b61" }}>
                CBUAE Advisory Desk · 3M EIBOR {defaultEibor}% · AED 0 Client Fee
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <PillTabs
              items={SCOPES}
              value={scope}
              onChange={setScope}
              accent={tokens.accent}
              isDark={isDark}
            />

            <button
              type="button"
              onClick={() => setHideBankNames((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer"
              style={{
                background: hideBankNames
                  ? tokens.accent
                  : isDark
                    ? "rgba(255,255,255,0.07)"
                    : "rgba(255,255,255,0.8)",
                color: hideBankNames ? "#ffffff" : isDark ? "#cbe0d8" : "#22463b",
                border: isDark
                  ? "1px solid rgba(255,255,255,0.12)"
                  : "1px solid rgba(27,148,116,0.16)",
              }}
              title="Toggle client-safe mode to mask UAE bank names"
            >
              {hideBankNames ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">{hideBankNames ? "Banks Hidden" : "Hide Banks"}</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              className="h-8 w-8 rounded-full flex items-center justify-center transition-colors cursor-pointer"
              style={{
                background: isDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.8)",
                border: isDark ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(27,148,116,0.14)",
              }}
              aria-label="Toggle light or dark glass theme"
            >
              {isDark ? <Sun className="h-4 w-4 text-[#e9d7a3]" /> : <Moon className="h-4 w-4 text-[#165a48]" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNoticeOpen((o) => !o)}
                className="relative h-8 w-8 rounded-full flex items-center justify-center transition-colors cursor-pointer"
                style={{
                  background: isDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.8)",
                  border: isDark ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(27,148,116,0.14)",
                }}
                aria-label="Mortgage desk notifications"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full" style={{ background: tokens.gold }} />
              </button>

              <AnimatePresence>
                {noticeOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ duration: 0.2, ease: EXPO }}
                    className="absolute right-0 mt-2 w-72 rounded-2xl p-3 z-40"
                    style={{
                      background: isDark ? "#132620" : "#ffffff",
                      border: isDark ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(27,148,116,0.16)",
                      boxShadow: "0 20px 44px -18px rgba(10,36,28,0.32)",
                    }}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold">UAE Mortgage Alerts</span>
                      <button type="button" onClick={() => setNoticeOpen(false)} className="text-xs opacity-60 cursor-pointer">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="rounded-xl p-2" style={{ background: isDark ? "rgba(255,255,255,0.05)" : "#f2f9f6" }}>
                        <div className="font-semibold">FOL Signed · BW-2026-9041</div>
                        <div className="text-[11px] opacity-75">DLD Trustee booking ready for Dubai Hills villa.</div>
                      </div>
                      <div className="rounded-xl p-2" style={{ background: isDark ? "rgba(255,255,255,0.05)" : "#faf6ea" }}>
                        <div className="font-semibold">EIBOR Morning Rate Watch</div>
                        <div className="text-[11px] opacity-75">3M EIBOR at {defaultEibor}% · Fixed 3Y from 3.94%.</div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div
              className="h-8 px-2.5 rounded-full flex items-center gap-2 text-xs font-bold"
              style={{
                background: tokens.featureBg,
                color: tokens.featureInk,
              }}
            >
              <span>{initialsOf(ownerName)}</span>
              <span className="hidden lg:inline font-semibold">{ownerName.split(" ")[0]}</span>
            </div>
          </div>
        </header>

        {/* Main Corbel Layout: Left Vertical Dock + Active View */}
        <div className="grid grid-cols-1 lg:grid-cols-[216px_1fr] min-h-[600px]">
          {/* Left Navigation Dock */}
          <aside
            className="flex lg:flex-col gap-1 p-3 overflow-x-auto lg:overflow-visible border-b lg:border-b-0 lg:border-r"
            style={{
              borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(27,148,116,0.11)",
              background: isDark ? "rgba(11,22,18,0.46)" : "rgba(255,255,255,0.42)",
            }}
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className="shrink-0 flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold transition-all cursor-pointer text-left"
                  style={{
                    background: active
                      ? tokens.accent
                      : "transparent",
                    color: active
                      ? "#ffffff"
                      : isDark
                        ? "#bfd6cd"
                        : "#27493e",
                    boxShadow: active ? "0 10px 22px -10px rgba(27,148,116,0.6)" : "none",
                  }}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === "cases" && (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        background: active
                          ? "rgba(255,255,255,0.22)"
                          : isDark
                            ? "rgba(82,184,154,0.16)"
                            : tokens.accentSoft,
                        color: active ? "#ffffff" : isDark ? "#8ae0c4" : tokens.accentDeep,
                      }}
                    >
                      {cases.length}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="hidden lg:block mt-auto pt-3">
              <div
                className="rounded-2xl p-3.5 text-xs space-y-2"
                style={{
                  background: `linear-gradient(150deg, ${tokens.featureBg}, ${tokens.accentDeep})`,
                  color: tokens.featureInk,
                  boxShadow: "0 14px 28px -14px rgba(17,76,60,0.45)",
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#e9d7a3]">
                    UAE Desk Status
                  </span>
                  <span className="h-2 w-2 rounded-full bg-[#7de0c2]" />
                </div>
                <div className="font-bold text-sm leading-snug">
                  AED 0 Client Fee Advisory
                </div>
                <p className="text-[11px] opacity-80 leading-relaxed m-0">
                  All proposals, FOL sheets &amp; eligibility packs enforce Betterway corporate letterhead &amp; bank-privacy toggles.
                </p>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate("/os/workspace")}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-[11px] font-bold text-white transition-colors cursor-pointer"
                  >
                    Open Mortgage Desk <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </aside>

          {/* Content Stage */}
          <main className="p-4 sm:p-6 space-y-5 min-w-0">
            <AnimatePresence mode="wait">
              {view === "overview" && (
                <motion.div
                  key="overview"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: EXPO }}
                  className="space-y-5"
                >
                  {/* Top Action Bar */}
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: tokens.accent }}>
                        Betterway Mortgages · UAE Executive Overview
                      </div>
                      <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight m-0">
                        Mortgage Origination &amp; DSA Pulse
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={exportCasesCsv}
                        className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold cursor-pointer transition-all"
                        style={{
                          background: isDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.85)",
                          border: isDark ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(27,148,116,0.16)",
                        }}
                      >
                        <Download className="h-3.5 w-3.5" /> Export Pipeline CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => setView("cases")}
                        className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white cursor-pointer"
                        style={{
                          background: `linear-gradient(135deg, ${tokens.accent}, ${tokens.accentDeep})`,
                          boxShadow: "0 10px 22px -10px rgba(27,148,116,0.55)",
                        }}
                      >
                        <Kanban className="h-3.5 w-3.5" /> Open Cases Queue
                      </button>
                    </div>
                  </div>

                  {/* 4 Corbel Tinted Logo KPI Tiles */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                    {kpiTiles.map((tile, i) => (
                      <motion.div
                        key={tile.label}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35, delay: i * 0.04, ease: EXPO }}
                        className="rounded-[22px] p-4 flex flex-col justify-between gap-3"
                        style={{
                          background: tile.bg,
                          border: isDark
                            ? "1px solid rgba(255,255,255,0.09)"
                            : "1px solid rgba(255,255,255,0.8)",
                          boxShadow: isDark
                            ? "0 12px 24px -16px rgba(0,0,0,0.6)"
                            : "0 12px 26px -16px rgba(17,76,60,0.16), inset 0 1px 0 rgba(255,255,255,0.7)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-[0.1em]" style={{ color: isDark ? "#b4d5c9" : "#24473c" }}>
                            {tile.label}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              background: isDark ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.75)",
                              color: isDark ? "#8fe2c6" : tokens.accentDeep,
                            }}
                          >
                            {tile.delta}
                          </span>
                        </div>
                        <div>
                          <div className="text-2xl font-extrabold tracking-tight" style={{ color: isDark ? "#f4fbf8" : "#0e2921" }}>
                            <Odometer value={tile.value} format={tile.format} />
                          </div>
                          <div className="text-[11px] mt-0.5 font-medium" style={{ color: isDark ? "#8eb3a6" : "#406156" }}>
                            {tile.sub}
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </div>

                  {/* Row 2: Monthly AED Disbursals + Origination Score Gauge */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                    <GlassPane isDark={isDark} className="xl:col-span-8 p-5">
                      <MonthlyDisbursalChart valuesM={scopeData.monthlyM} tokens={tokens} isDark={isDark} />
                    </GlassPane>

                    <GlassPane isDark={isDark} className="xl:col-span-4 p-5 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-xs font-bold">Origination Score</div>
                          <div className="text-[11px]" style={{ color: isDark ? "#8bb0a3" : "#516e64" }}>
                            CBUAE DBR + Valuation Velocity
                          </div>
                        </div>
                        <ShieldCheck className="h-4 w-4" style={{ color: tokens.accent }} />
                      </div>
                      <div className="py-2">
                        <OriginationGauge
                          score={scopeData.originationScore}
                          delta={scopeData.scoreDelta}
                          accent={tokens.accent}
                          gold={tokens.gold}
                          isDark={isDark}
                        />
                      </div>
                      <div
                        className="rounded-2xl px-3 py-2 text-[11px] flex items-center justify-between"
                        style={{
                          background: isDark ? "rgba(255,255,255,0.05)" : "rgba(27,148,116,0.07)",
                        }}
                      >
                        <span>Avg Pre-Approval TAT</span>
                        <span className="font-bold" style={{ color: isDark ? "#8ae0c4" : tokens.accentDeep }}>
                          3.2 UAE Working Days
                        </span>
                      </div>
                    </GlassPane>
                  </div>

                  {/* Row 3: Borrower Enquiries Heatmap + UAE Emirate Donut */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                    <GlassPane isDark={isDark} className="xl:col-span-7 p-5">
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <div className="text-sm font-bold">UAE Borrower Enquiry Cadence</div>
                          <div className="text-[11px]" style={{ color: isDark ? "#8bb0a3" : "#516e64" }}>
                            Inbound pre-approval &amp; buyout leads by Dubai GST window
                          </div>
                        </div>
                        <Clock className="h-4 w-4" style={{ color: tokens.accent }} />
                      </div>
                      <EnquiryHeatmap grid={scopeData.heatmap} accent={tokens.accent} isDark={isDark} />
                    </GlassPane>

                    <GlassPane isDark={isDark} className="xl:col-span-5 p-5">
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <div className="text-sm font-bold">Loan Book by Emirate</div>
                          <div className="text-[11px]" style={{ color: isDark ? "#8bb0a3" : "#516e64" }}>
                            Disbursed &amp; FOL-signed UAE mortgage share
                          </div>
                        </div>
                        <Building2 className="h-4 w-4" style={{ color: tokens.gold }} />
                      </div>
                      <EmirateDonut slices={scopeData.emirates} colors={tokens.donut} isDark={isDark} />
                    </GlassPane>
                  </div>
                </motion.div>
              )}

              {view === "cases" && (
                <motion.div
                  key="cases"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: EXPO }}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: tokens.accent }}>
                        MortgageUAE Live Fulfilment Queue
                      </div>
                      <h2 className="text-xl font-extrabold m-0">Active UAE Mortgage Cases</h2>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <div
                        className="flex items-center gap-2 rounded-full px-3 py-1.5 text-xs"
                        style={{
                          background: isDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.86)",
                          border: isDark ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(27,148,116,0.16)",
                        }}
                      >
                        <Search className="h-3.5 w-3.5 opacity-60" />
                        <input
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search borrower, ref, emirate..."
                          className="bg-transparent outline-none text-xs w-44"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={exportCasesCsv}
                        className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                        style={{
                          background: tokens.accent,
                          color: "#ffffff",
                        }}
                      >
                        <Download className="h-3.5 w-3.5" /> CSV
                      </button>
                    </div>
                  </div>

                  {/* Stage filter pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {(["all", "enquiry", "pre_approved", "valuation", "fol_signed", "disbursed", "hold"] as const).map(
                      (st) => {
                        const active = stageFilter === st;
                        const label = st === "all" ? `All (${cases.length})` : STAGE_META[st].short;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStageFilter(st)}
                            className="rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer"
                            style={{
                              background: active
                                ? tokens.accent
                                : isDark
                                  ? "rgba(255,255,255,0.06)"
                                  : "rgba(255,255,255,0.75)",
                              color: active ? "#ffffff" : isDark ? "#c1d8cf" : "#25493d",
                              border: isDark
                                ? "1px solid rgba(255,255,255,0.1)"
                                : "1px solid rgba(27,148,116,0.14)",
                            }}
                          >
                            {label}
                          </button>
                        );
                      },
                    )}
                  </div>

                  {/* Cases Table */}
                  <GlassPane isDark={isDark} className="overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr
                            className="border-b text-[10px] font-bold uppercase tracking-[0.11em]"
                            style={{
                              borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(27,148,116,0.12)",
                              color: isDark ? "#8eb3a6" : "#4b6b61",
                            }}
                          >
                            <th className="py-3 px-4">Case &amp; Borrower</th>
                            <th className="py-3 px-3">Emirate &amp; Asset</th>
                            <th className="py-3 px-3">Loan (AED)</th>
                            <th className="py-3 px-3">Partner Bank</th>
                            <th className="py-3 px-3">Stage</th>
                            <th className="py-3 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCases.map((c, idx) => {
                            const st = STAGE_META[c.stage];
                            return (
                              <tr
                                key={c.id}
                                onClick={() => setSelectedCaseId(c.id)}
                                className="border-b transition-colors cursor-pointer hover:bg-black/[0.02]"
                                style={{
                                  borderColor: isDark ? "rgba(255,255,255,0.06)" : "rgba(27,148,116,0.08)",
                                }}
                              >
                                <td className="py-3 px-4">
                                  <div className="font-bold">{c.clientName}</div>
                                  <div className="text-[11px] opacity-70 font-mono">
                                    {c.ref} · {relTime(c.minutesAgo)}
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-semibold">{c.emirate}</div>
                                  <div className="text-[11px] opacity-70">{c.propertyType}</div>
                                </td>
                                <td className="py-3 px-3 font-mono">
                                  <div className="font-bold">{aedCompact(c.loanAmountAed)}</div>
                                  <div className="text-[10px] opacity-70">
                                    LTV {c.ltvPct}% · DBR {c.dbrPct}%
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-semibold">{bankLabel(c.bankName, idx)}</div>
                                  <div className="text-[11px] opacity-70">{c.rateLabel}</div>
                                </td>
                                <td className="py-3 px-3">
                                  <span
                                    className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                                    style={{
                                      background: st.badgeBg,
                                      color: isDark ? "#a4eed5" : st.badgeInk,
                                    }}
                                  >
                                    {st.label}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedCaseId(c.id);
                                    }}
                                    className="rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer"
                                    style={{
                                      background: isDark ? "rgba(255,255,255,0.09)" : tokens.accentSoft,
                                      color: isDark ? "#8fe2c6" : tokens.accentDeep,
                                    }}
                                  >
                                    Inspect
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                          {filteredCases.length === 0 && (
                            <tr>
                              <td colSpan={6} className="py-10 text-center opacity-70">
                                No UAE mortgage cases match this filter.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </GlassPane>
                </motion.div>
              )}

              {view === "settings" && (
                <motion.div
                  key="settings"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: EXPO }}
                  className="space-y-4"
                >
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: tokens.accent }}>
                      MortgageUAE Workspace Controls
                    </div>
                    <h2 className="text-xl font-extrabold m-0">Desk &amp; Appearance Settings</h2>
                  </div>

                  <PillTabs
                    items={[
                      { id: "appearance", label: "Logo Palette & Glass" },
                      { id: "profile", label: "Brokerage Profile" },
                      { id: "desk", label: "CBUAE & EIBOR Rules" },
                      { id: "team", label: "Advisory Team" },
                    ]}
                    value={settingsTab}
                    onChange={setSettingsTab}
                    accent={tokens.accent}
                    isDark={isDark}
                  />

                  <GlassPane isDark={isDark} className="p-5">
                    {settingsTab === "appearance" && (
                      <div className="space-y-5">
                        <div>
                          <div className="text-sm font-bold mb-1">Betterway Logo Colour Palette</div>
                          <p className="text-xs opacity-75 m-0">
                            Switch live between lighter Betterway emerald-gold tones and partner glass themes.
                          </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          {(Object.keys(PALETTES) as CorbelPalette[]).map((key) => {
                            const p = PALETTES[key];
                            const active = palette === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => {
                                  setPalette(key);
                                  showToast(`Switched palette to ${p.label}`);
                                }}
                                className="rounded-2xl p-3.5 text-left transition-all cursor-pointer"
                                style={{
                                  background: isDark ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.75)",
                                  border: active
                                    ? `2px solid ${p.accent}`
                                    : isDark
                                      ? "1px solid rgba(255,255,255,0.1)"
                                      : "1px solid rgba(27,148,116,0.14)",
                                }}
                              >
                                <div className="flex items-center gap-1.5 mb-2.5">
                                  {p.swatch.map((hex) => (
                                    <span
                                      key={hex}
                                      className="h-5 w-5 rounded-full border border-black/10"
                                      style={{ background: hex }}
                                    />
                                  ))}
                                </div>
                                <div className="text-xs font-bold">{p.label}</div>
                                <div className="text-[10px] opacity-70">{active ? "Active palette" : "Click to preview"}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {settingsTab === "profile" && (
                      <form onSubmit={handleSaveSettings} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                        <label className="space-y-1">
                          <span className="font-bold">UAE Brokerage Display Name</span>
                          <input
                            value={brokerageDisplay}
                            onChange={(e) => setBrokerageDisplay(e.target.value)}
                            className="w-full rounded-xl px-3 py-2 border border-black/10 bg-white/70 text-[#112a22]"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold">Advisory Desk WhatsApp / Phone</span>
                          <input
                            value={deskPhone}
                            onChange={(e) => setDeskPhone(e.target.value)}
                            className="w-full rounded-xl px-3 py-2 border border-black/10 bg-white/70 text-[#112a22]"
                          />
                        </label>
                        <div className="sm:col-span-2">
                          <button
                            type="submit"
                            className="rounded-full px-4 py-2 text-xs font-bold text-white cursor-pointer"
                            style={{ background: tokens.accent }}
                          >
                            Save Brokerage Profile
                          </button>
                        </div>
                      </form>
                    )}

                    {settingsTab === "desk" && (
                      <form onSubmit={handleSaveSettings} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                        <label className="space-y-1">
                          <span className="font-bold">Reference 3M EIBOR (%)</span>
                          <input
                            value={defaultEibor}
                            onChange={(e) => setDefaultEibor(e.target.value)}
                            className="w-full rounded-xl px-3 py-2 border border-black/10 bg-white/70 text-[#112a22] font-mono"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold">CBUAE Statutory DBR Cap (%)</span>
                          <input
                            value={maxDbrCap}
                            onChange={(e) => setMaxDbrCap(e.target.value)}
                            className="w-full rounded-xl px-3 py-2 border border-black/10 bg-white/70 text-[#112a22] font-mono"
                          />
                        </label>
                        <div className="sm:col-span-2 flex items-center justify-between rounded-2xl p-3 bg-black/[0.03]">
                          <div>
                            <div className="font-bold">Default Client-Safe Bank Masking</div>
                            <div className="opacity-70">Hide UAE bank names across proposals &amp; exports before client review</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setHideBankNames((v) => !v)}
                            className="rounded-full px-3 py-1 text-xs font-bold text-white cursor-pointer"
                            style={{ background: hideBankNames ? tokens.accent : "#647a72" }}
                          >
                            {hideBankNames ? "Enabled" : "Off"}
                          </button>
                        </div>
                        <div className="sm:col-span-2">
                          <button
                            type="submit"
                            className="rounded-full px-4 py-2 text-xs font-bold text-white cursor-pointer"
                            style={{ background: tokens.accent }}
                          >
                            Save Desk Parameters
                          </button>
                        </div>
                      </form>
                    )}

                    {settingsTab === "team" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        {[
                          { name: "Warda Fatima", role: "Owner & Managing Partner", desk: "Dubai & Abu Dhabi Prime" },
                          { name: "Shabib", role: "Director & Senior Advisor", desk: "Private Banking & Buyouts" },
                          { name: "Operations & Processing", role: "Valuation & FOL Desk", desk: "DLD Trustee & Bank Packs" },
                          { name: "Compliance & DSA Finance", role: "UAE VAT & CBUAE Audit", desk: "Invoice & DSA Settlement" },
                        ].map((m) => (
                          <div
                            key={m.name}
                            className="rounded-2xl p-3.5 flex items-center gap-3"
                            style={{ background: isDark ? "rgba(255,255,255,0.05)" : "rgba(27,148,116,0.07)" }}
                          >
                            <div
                              className="h-9 w-9 rounded-full flex items-center justify-center font-bold text-white shrink-0"
                              style={{ background: tokens.accent }}
                            >
                              {initialsOf(m.name)}
                            </div>
                            <div>
                              <div className="font-bold">{m.name}</div>
                              <div className="text-[11px] opacity-75">{m.role} · {m.desk}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </GlassPane>
                </motion.div>
              )}

              {view !== "overview" && view !== "cases" && view !== "settings" && (
                <motion.div
                  key={view}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25, ease: EXPO }}
                >
                  <GlassPane isDark={isDark} className="p-6 sm:p-8 flex flex-col items-start gap-4">
                    <div
                      className="h-12 w-12 rounded-2xl flex items-center justify-center text-white"
                      style={{ background: `linear-gradient(135deg, ${tokens.accent}, ${tokens.accentDeep})` }}
                    >
                      <activeNavDef.icon className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: tokens.accent }}>
                        Betterway MortgageUAE Module
                      </div>
                      <h3 className="text-xl font-extrabold m-0 mt-1">{activeNavDef.label}</h3>
                      <p className="text-sm opacity-80 mt-2 max-w-xl m-0">{activeNavDef.description}</p>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {activeNavDef.osHref && onNavigate && (
                        <button
                          type="button"
                          onClick={() => onNavigate(activeNavDef.osHref!)}
                          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold text-white cursor-pointer"
                          style={{ background: tokens.accent }}
                        >
                          Launch {activeNavDef.label} <ArrowRight className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setView("overview")}
                        className="rounded-full px-4 py-2.5 text-xs font-semibold cursor-pointer"
                        style={{
                          background: isDark ? "rgba(255,255,255,0.08)" : "rgba(27,148,116,0.1)",
                          color: isDark ? "#e5f5ef" : tokens.accentDeep,
                        }}
                      >
                        Back to Overview
                      </button>
                    </div>
                  </GlassPane>
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </div>

        {/* Slide-Over Mortgage Case Fulfilment Sheet */}
        <AnimatePresence>
          {selectedCase && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectedCaseId(null)}
                className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm"
              />
              <motion.aside
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ duration: 0.34, ease: IN_OUT }}
                className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-md p-5 sm:p-6 overflow-y-auto flex flex-col gap-5"
                style={{
                  background: isDark ? "#0e1d18" : "#f7fcf9",
                  color: isDark ? "#edf7f3" : "#112a22",
                  borderLeft: isDark ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(27,148,116,0.16)",
                  boxShadow: "-24px 0 60px rgba(10,36,28,0.28)",
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono font-bold uppercase tracking-[0.12em]" style={{ color: tokens.accent }}>
                      {selectedCase.ref} · {selectedCase.residency}
                    </div>
                    <h3 className="text-lg font-extrabold m-0 mt-0.5">{selectedCase.clientName}</h3>
                    <div className="text-xs opacity-75">{selectedCase.emirate} · {selectedCase.propertyType}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCaseId(null)}
                    className="h-8 w-8 rounded-full flex items-center justify-center bg-black/5 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* 5-step UAE Mortgage Milestone Progress */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-[0.1em] opacity-70">
                    UAE Mortgage Fulfilment Track
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {STAGE_FLOW.map((st, idx) => {
                      const currentIdx = STAGE_FLOW.indexOf(selectedCase.stage);
                      const done = currentIdx >= idx;
                      return (
                        <div key={st} className="space-y-1">
                          <div
                            className="h-2 rounded-full transition-colors"
                            style={{
                              background: done
                                ? tokens.accent
                                : isDark
                                  ? "rgba(255,255,255,0.1)"
                                  : "rgba(27,148,116,0.14)",
                            }}
                          />
                          <div className="text-[9.5px] font-semibold truncate opacity-80">{STAGE_META[st].short}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Financial Snapshot */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  {[
                    ["Loan Facility", aed(selectedCase.loanAmountAed)],
                    ["Property Value", aed(selectedCase.propertyValueAed)],
                    ["LTV / DBR", `${selectedCase.ltvPct}% LTV · ${selectedCase.dbrPct}% DBR`],
                    ["Expected Bank DSA", aed(selectedCase.expectedDsaAed)],
                    ["Partner Bank", bankLabel(selectedCase.bankName, 0)],
                    ["Quoted Pricing", selectedCase.rateLabel],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      className="rounded-2xl p-3"
                      style={{
                        background: isDark ? "rgba(255,255,255,0.06)" : "#ffffff",
                        border: isDark ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(27,148,116,0.12)",
                      }}
                    >
                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] opacity-65">{k}</div>
                      <div className="font-bold mt-1">{v}</div>
                    </div>
                  ))}
                </div>

                {selectedCase.notes && (
                  <div
                    className="rounded-2xl p-3.5 text-xs leading-relaxed"
                    style={{
                      background: isDark ? "rgba(255,255,255,0.05)" : tokens.accentSoft,
                    }}
                  >
                    <div className="text-[10px] font-bold uppercase tracking-[0.1em] mb-1 opacity-75">
                      Underwriting &amp; Processing Notes
                    </div>
                    {selectedCase.notes}
                  </div>
                )}

                <div className="mt-auto pt-3 flex flex-col gap-2">
                  {STAGE_META[selectedCase.stage].nextAction && (
                    <button
                      type="button"
                      onClick={() => void advanceCaseStage(selectedCase)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-full py-2.5 text-xs font-bold text-white cursor-pointer"
                      style={{ background: tokens.accent }}
                    >
                      <Check className="h-4 w-4" /> {STAGE_META[selectedCase.stage].nextAction}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setHideBankNames((v) => !v)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-full py-2 text-xs font-semibold cursor-pointer"
                    style={{
                      background: isDark ? "rgba(255,255,255,0.08)" : "#ffffff",
                      border: isDark ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(27,148,116,0.18)",
                    }}
                  >
                    {hideBankNames ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    {hideBankNames ? "Reveal Partner Bank Name" : "Hide Bank Name (Client Safe)"}
                  </button>
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        {/* Subtle Glass Toast */}
        <AnimatePresence>
          {toastMsg && (
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="fixed bottom-5 right-5 z-50 rounded-full px-4 py-2 text-xs font-bold text-white shadow-xl"
              style={{ background: tokens.featureBg }}
            >
              {toastMsg}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

export default CorbelSalesDashboard;
