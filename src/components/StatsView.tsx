import * as React from "react";
import { BarChart3, ChevronDown, HelpCircle, Settings2 } from "lucide-react";
import { Chip } from "./ui/Chip";
import { EmptyState } from "./ui/EmptyState";
import { DiscussionCard } from "./DiscussionCard";
import { SectionHeader } from "./SectionHeader";
import { useStore } from "@/store/useStore";
import { TopicsSheet } from "./TopicsSheet";
import { autoTopic, classifyTopic, OTHER_KEY, OTHER_LABEL, type TopicConfig, type TopicMatch } from "@/lib/topics";
import { loadTopicSettings, setDiscussionTopic, useTopicStore } from "@/store/useTopicStore";
import { byCreatedDesc, cn } from "@/lib/utils";
import type { Discussion, DiscussionStatus } from "@/types";

type Scope = "all" | "active" | "done" | "cancelled";
type Metric = "count" | "time";

const ACTIVE: DiscussionStatus[] = ["new", "coordinated", "waiting_summary", "waiting_approval"];
const DONE: DiscussionStatus[] = ["occurred", "distributed"];
const HAPPENED: DiscussionStatus[] = ["occurred", "distributed", "waiting_summary", "waiting_approval"];

const SCOPES: { key: Scope; label: string }[] = [
  { key: "all", label: "הכל" },
  { key: "active", label: "פעילים" },
  { key: "done", label: "הסתיימו" },
  { key: "cancelled", label: "בוטלו" },
];

const METRICS: { key: Metric; label: string }[] = [
  { key: "count", label: "לפי מספר דיונים" },
  { key: "time", label: "לפי זמן" },
];

/** Validated categorical palette (CVD-checked), fixed order. Light / dark steps. */
const SERIES_LIGHT = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"];
const SERIES_DARK = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef"];
const REST_LIGHT = "#a3a3a3";
const REST_DARK = "#6b6b6b";
const REST_KEY = "__rest";

function inScope(d: Discussion, scope: Scope): boolean {
  switch (scope) {
    case "all":
      return d.status !== "cancelled";
    case "active":
      return ACTIVE.includes(d.status);
    case "done":
      return DONE.includes(d.status);
    case "cancelled":
      return d.status === "cancelled";
  }
}

/** Times the discussion took place: closed cycles of a recurring discussion + the current one if it happened. */
function occurrences(d: Discussion): number {
  return (d.cycles?.length ?? 0) + (HAPPENED.includes(d.status) ? 1 : 0);
}

/** Minutes the discussion takes up: its duration × times it happened (at least once — planned time counts too). */
function minutesOf(d: Discussion): number {
  return (d.durationMinutes ?? 0) * Math.max(1, occurrences(d));
}

export function formatMinutes(m: number): string {
  if (m < 60) return `${m} ד׳`;
  const h = m / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} ש׳`;
}

function useIsDark(): boolean {
  const get = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  const [dark, setDark] = React.useState(get);
  React.useEffect(() => {
    const obs = new MutationObserver(() => setDark(get()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

interface TopicRow {
  key: string;
  label: string;
  items: Discussion[];
  minutes: number;
  noDuration: number;
  guessed: number;
  active: number;
  done: number;
  occurrences: number;
}

interface Props {
  onOpenDiscussion: (id: string) => void;
}

export function StatsView({ onOpenDiscussion }: Props) {
  const { discussions, lookupParticipant } = useStore();
  const [scope, setScope] = React.useState<Scope>("all");
  const [metric, setMetric] = React.useState<Metric>("count");
  const [openKey, setOpenKey] = React.useState<string | null>(null);
  const [hoverKey, setHoverKey] = React.useState<string | null>(null);
  const dark = useIsDark();
  const { config, status: topicStatus } = useTopicStore();
  const [topicsOpen, setTopicsOpen] = React.useState(false);
  const canEdit = topicStatus === "ready";

  React.useEffect(() => {
    loadTopicSettings();
  }, []);

  // Colour follows the topic, not its rank in the current view: slots are given once, to the
  // 7 biggest topics across all non-cancelled discussions, so filters never repaint a topic.
  const colorOf = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of discussions) {
      if (d.status === "cancelled") continue;
      const k = classifyTopic(d, config).key;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const ranked = [...counts.entries()]
      .filter(([k]) => k !== "other")
      .sort((a, b) => b[1] - a[1])
      .slice(0, SERIES_LIGHT.length)
      .map(([k]) => k);
    const series = dark ? SERIES_DARK : SERIES_LIGHT;
    const rest = dark ? REST_DARK : REST_LIGHT;
    const map = new Map(ranked.map((k, i) => [k, series[i]]));
    return (key: string) => map.get(key) ?? rest;
  }, [discussions, dark, config]);

  const scoped = React.useMemo(() => discussions.filter((d) => inScope(d, scope)), [discussions, scope]);

  const valueOf = React.useCallback(
    (r: TopicRow) => (metric === "count" ? r.items.length : r.minutes),
    [metric]
  );

  const rows = React.useMemo(() => {
    const map = new Map<string, TopicRow>();
    for (const d of scoped) {
      const t = classifyTopic(d, config);
      let row = map.get(t.key);
      if (!row) {
        row = { key: t.key, label: t.label, items: [], minutes: 0, noDuration: 0, guessed: 0, active: 0, done: 0, occurrences: 0 };
        map.set(t.key, row);
      }
      row.items.push(d);
      row.minutes += minutesOf(d);
      if (!d.durationMinutes) row.noDuration++;
      if (t.confidence === "guess") row.guessed++;
      if (ACTIVE.includes(d.status)) row.active++;
      if (DONE.includes(d.status)) row.done++;
      row.occurrences += occurrences(d);
    }
    const list = [...map.values()];
    list.forEach((r) => r.items.sort(byCreatedDesc));
    // Biggest first; "אחר" always last.
    return list.sort((a, b) => {
      if (a.key === "other") return 1;
      if (b.key === "other") return -1;
      return valueOf(b) - valueOf(a);
    });
  }, [scoped, valueOf, config]);

  const total = rows.reduce((s, r) => s + valueOf(r), 0);
  const max = Math.max(1, ...rows.map(valueOf));
  const noDurationTotal = rows.reduce((s, r) => s + r.noDuration, 0);
  const fmt = (v: number) => (metric === "count" ? String(v) : formatMinutes(v));

  // Pie slices: topics that own a colour slot, everything else folded into one "שאר הנושאים" slice.
  const slices = React.useMemo(() => {
    const rest = dark ? REST_DARK : REST_LIGHT;
    const out: { key: string; label: string; value: number; color: string }[] = [];
    let restValue = 0;
    for (const r of rows) {
      const v = valueOf(r);
      if (v <= 0) continue;
      const c = colorOf(r.key);
      if (c === rest) restValue += v;
      else out.push({ key: r.key, label: r.label, value: v, color: c });
    }
    out.sort((a, b) => b.value - a.value);
    if (restValue > 0) out.push({ key: REST_KEY, label: "שאר הנושאים", value: restValue, color: rest });
    return out;
  }, [rows, valueOf, colorOf, dark]);

  // Discussions whose topic is a guess or wasn't recognised at all — shown so they can be checked.
  const uncertain = React.useMemo(
    () =>
      scoped
        .map((d) => ({ d, t: classifyTopic(d, config) }))
        .filter((x) => x.t.confidence === "guess" || x.t.confidence === "none")
        .sort((a, b) =>
          a.t.confidence === b.t.confidence ? a.t.label.localeCompare(b.t.label, "he") : a.t.confidence === "none" ? -1 : 1
        ),
    [scoped, config]
  );
  const [uncertainOpen, setUncertainOpen] = React.useState(false);

  const notCancelled = discussions.filter((d) => d.status !== "cancelled");
  const activeCount = notCancelled.filter((d) => ACTIVE.includes(d.status)).length;
  const totalMinutes = notCancelled.reduce((s, d) => s + minutesOf(d), 0);

  return (
    <div className="px-3 pb-24 lg:h-full lg:overflow-y-auto lg:max-w-3xl lg:mx-auto">
      <SectionHeader
        title="סטטיסטיקה"
        hint="כמה דיונים — וכמה זמן — יש מכל נושא"
        trailing={
          <button
            type="button"
            onClick={() => setTopicsOpen(true)}
            disabled={!canEdit}
            className="mt-0.5 inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50 no-tap-highlight"
          >
            <Settings2 size={14} /> ניהול נושאים
          </button>
        }
      />

      {topicStatus === "missing_table" && (
        <p className="mb-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          שינוי נושאים עדיין לא זמין — צריך להריץ פעם אחת את הקובץ supabase/topics.sql ב-Supabase. עד אז מוצגים
          הנושאים המובנים.
        </p>
      )}
      {topicStatus === "error" && (
        <p className="mb-3 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          טעינת הגדרות הנושאים נכשלה — מוצגים הנושאים המובנים.
        </p>
      )}

      <div className="grid grid-cols-3 gap-2 mb-3">
        <Tile label="סה״כ דיונים" value={String(notCancelled.length)} />
        <Tile label="פעילים" value={String(activeCount)} />
        <Tile label="סה״כ זמן" value={formatMinutes(totalMinutes)} />
      </div>

      <div className="flex flex-wrap gap-1.5 mb-2">
        {METRICS.map((m) => (
          <Chip key={m.key} size="sm" active={metric === m.key} onClick={() => setMetric(m.key)}>
            {m.label}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {SCOPES.map((s) => (
          <Chip key={s.key} size="sm" active={scope === s.key} onClick={() => setScope(s.key)}>
            {s.label}
          </Chip>
        ))}
      </div>

      {total === 0 ? (
        <EmptyState
          icon={<BarChart3 size={36} />}
          title={metric === "time" && scoped.length > 0 ? "לדיונים האלה לא הוגדר משך" : "אין דיונים להצגה"}
          hint="נסה לבחור סינון אחר"
        />
      ) : (
        <>
          <div className="rounded-2xl border border-border bg-card p-3 mb-3">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <Donut
                slices={slices}
                total={total}
                format={fmt}
                hoverKey={hoverKey}
                onHover={setHoverKey}
                centerLabel={metric === "count" ? "דיונים" : "זמן"}
              />
              <ul className="w-full sm:flex-1 space-y-1">
                {slices.map((s) => (
                  <li
                    key={s.key}
                    onMouseEnter={() => setHoverKey(s.key)}
                    onMouseLeave={() => setHoverKey(null)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-2 py-1 text-sm",
                      hoverKey === s.key && "bg-muted"
                    )}
                  >
                    <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: s.color }} />
                    <span className="flex-1 min-w-0 truncate">{s.label}</span>
                    <span className="font-semibold tabular-nums">{fmt(s.value)}</span>
                    <span className="w-10 text-end text-xs text-muted-foreground tabular-nums">
                      {Math.round((s.value / total) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            {metric === "time" && (
              <p className="mt-2 text-[11px] text-muted-foreground">
                זמן = משך הדיון × מספר הפעמים שהתקיים (דיון שעוד לא התקיים נספר פעם אחת).
                {noDurationTotal > 0 && ` ${noDurationTotal} דיונים ללא משך לא נספרו.`}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-card divide-y divide-border">
            {rows.map((r) => {
              const open = openKey === r.key;
              const v = valueOf(r);
              const pct = Math.round((v / total) * 100);
              return (
                <div key={r.key}>
                  <button
                    type="button"
                    onClick={() => setOpenKey(open ? null : r.key)}
                    className="w-full text-start px-3 py-2.5 no-tap-highlight hover:bg-muted/50"
                    aria-expanded={open}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: colorOf(r.key) }} />
                      <span className="flex-1 min-w-0 truncate text-sm font-medium">{r.label}</span>
                      <span className="text-sm font-bold tabular-nums">{fmt(v)}</span>
                      <span className="w-10 text-end text-xs text-muted-foreground tabular-nums">{pct}%</span>
                      <ChevronDown
                        size={14}
                        className={cn("shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")}
                      />
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${(v / max) * 100}%`, background: colorOf(r.key) }}
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {r.guessed > 0 && (
                        <span className="text-amber-600 dark:text-amber-400">{r.guessed} בניחוש · </span>
                      )}
                      {metric === "time"
                        ? `${r.items.length} דיונים${r.noDuration ? ` · ${r.noDuration} ללא משך` : ""}`
                        : scope === "all"
                          ? `${r.active} פעילים · ${r.done} הסתיימו${
                              r.occurrences > r.done ? ` · ${r.occurrences} מופעים (כולל חוזרים)` : ""
                            }`
                          : `סה״כ זמן ${formatMinutes(r.minutes)}`}
                    </p>
                  </button>
                  {open && (
                    <div className="px-2 pb-2 space-y-2">
                      {r.items.map((d) => (
                        <div key={d.id}>
                          <DiscussionCard
                            discussion={d}
                            lookupParticipant={lookupParticipant}
                            onOpen={onOpenDiscussion}
                            compact
                          />
                          <div className="flex justify-end pt-1">
                            <TopicPicker discussion={d} config={config} disabled={!canEdit} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {uncertain.length > 0 && (
            <div className="mt-3 rounded-2xl border border-amber-500/40 bg-card">
              <button
                type="button"
                onClick={() => setUncertainOpen((o) => !o)}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-start no-tap-highlight"
                aria-expanded={uncertainOpen}
              >
                <HelpCircle size={16} className="shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="flex-1 text-sm font-medium">
                  לא בטוח בנושא
                  <span className="ms-1.5 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    {uncertain.length}
                  </span>
                </span>
                <ChevronDown
                  size={14}
                  className={cn("shrink-0 text-muted-foreground transition-transform", !uncertainOpen && "-rotate-90")}
                />
              </button>
              {uncertainOpen && (
                <>
                <p className="border-t border-border px-3 pt-2 text-[11px] text-muted-foreground">
                  לחיצה על התגית מאפשרת לבחור לאיזה נושא הדיון שייך. לחיצה על השם פותחת את הדיון.
                </p>
                <ul className="divide-y divide-border border-t border-border">
                  {uncertain.map(({ d }) => (
                    <li key={d.id} className="flex items-center gap-2 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onOpenDiscussion(d.id)}
                        className="flex-1 min-w-0 truncate text-start text-sm hover:underline no-tap-highlight"
                        title="פתח דיון"
                      >
                        {d.name}
                      </button>
                      <TopicPicker discussion={d} config={config} disabled={!canEdit} />
                    </li>
                  ))}
                </ul>
                </>
              )}
            </div>
          )}
        </>
      )}

      <TopicsSheet open={topicsOpen} onClose={() => setTopicsOpen(false)} />

      <p className="mt-3 px-1 text-[11px] text-muted-foreground">
        הנושא נקבע אוטומטית לפי שם הדיון. דיונים שהנושא שלהם הוא ניחוש או שלא זוהו מרוכזים ב„לא בטוח בנושא" — שם, או בתוך כל נושא, אפשר לבחור נושא ידנית (✓).
      </p>
    </div>
  );
}

/**
 * Badge-styled native <select> to put a discussion under a topic by hand.
 * Shows the current topic and how it was decided (manual / guess / not recognised).
 */
function TopicPicker({ discussion, config, disabled }: { discussion: Discussion; config: TopicConfig; disabled?: boolean }) {
  const t: TopicMatch = classifyTopic(discussion, config);
  const auto = autoTopic(discussion, config.topics);
  const [busy, setBusy] = React.useState(false);
  const AUTO = "__auto";

  async function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const v = e.target.value;
    setBusy(true);
    try {
      await setDiscussionTopic(discussion.id, v === AUTO ? null : v);
    } catch (err) {
      alert("שמירת הנושא נכשלה: " + ((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  }

  const text =
    t.confidence === "none" ? "לא זוהה" : t.confidence === "guess" ? `ניחוש: ${t.label}` : t.confidence === "manual" ? `✓ ${t.label}` : t.label;

  return (
    <label
      className={cn(
        "relative shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium max-w-[11rem]",
        t.confidence === "none" && "bg-muted text-muted-foreground",
        t.confidence === "guess" && "bg-amber-500/15 text-amber-700 dark:text-amber-300",
        (t.confidence === "manual" || t.confidence === "sure") && "bg-primary/10 text-primary",
        disabled ? "opacity-60" : "cursor-pointer",
        busy && "opacity-50"
      )}
      title={disabled ? "שינוי נושא לא זמין" : "בחר נושא"}
    >
      <span className="truncate">{text}</span>
      {!disabled && <ChevronDown size={11} className="shrink-0" />}
      <select
        value={t.confidence === "manual" ? t.key : AUTO}
        onChange={onChange}
        disabled={disabled || busy}
        className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-default"
        aria-label={`נושא עבור ${discussion.name}`}
      >
        <option value={AUTO}>{`אוטומטי (${auto.confidence === "none" ? "לא זוהה" : auto.label})`}</option>
        {config.topics.map((tp) => (
          <option key={tp.key} value={tp.key}>
            {tp.label}
          </option>
        ))}
        <option value={OTHER_KEY}>{OTHER_LABEL}</option>
      </select>
    </label>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-3 py-2.5 text-center">
      <div className="text-xl font-bold tabular-nums">{value}</div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
    </div>
  );
}

function Donut({
  slices,
  total,
  format,
  hoverKey,
  onHover,
  centerLabel,
}: {
  slices: { key: string; label: string; value: number; color: string }[];
  total: number;
  format: (v: number) => string;
  hoverKey: string | null;
  onHover: (k: string | null) => void;
  centerLabel: string;
}) {
  const size = 180;
  const c = size / 2;
  const rOuter = 86;
  const rInner = 54;
  const hovered = slices.find((s) => s.key === hoverKey) ?? null;

  let angle = -Math.PI / 2; // start at 12 o'clock
  const paths = slices.map((s) => {
    const sweep = (s.value / total) * Math.PI * 2;
    const a0 = angle;
    const a1 = angle + sweep;
    angle = a1;
    return { ...s, d: arcPath(c, c, rOuter, rInner, a0, a1) };
  });

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="התפלגות לפי נושא">
        {paths.map((p) => (
          <path
            key={p.key}
            d={p.d}
            fill={p.color}
            fillRule="evenodd"
            className="stroke-card transition-opacity cursor-pointer"
            strokeWidth={2}
            opacity={hoverKey && hoverKey !== p.key ? 0.35 : 1}
            onMouseEnter={() => onHover(p.key)}
            onMouseLeave={() => onHover(null)}
            onClick={() => onHover(hoverKey === p.key ? null : p.key)}
          >
            <title>{`${p.label}: ${format(p.value)} (${Math.round((p.value / total) * 100)}%)`}</title>
          </path>
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-10">
        {hovered ? (
          <>
            <span className="text-[11px] text-muted-foreground leading-tight line-clamp-2">{hovered.label}</span>
            <span className="text-lg font-bold tabular-nums">{format(hovered.value)}</span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {Math.round((hovered.value / total) * 100)}%
            </span>
          </>
        ) : (
          <>
            <span className="text-lg font-bold tabular-nums">{format(total)}</span>
            <span className="text-[11px] text-muted-foreground">{centerLabel}</span>
          </>
        )}
      </div>
    </div>
  );
}

/** SVG path for a donut segment between angles a0 → a1 (radians). Handles a full circle. */
function arcPath(cx: number, cy: number, ro: number, ri: number, a0: number, a1: number): string {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    // Full ring: two half-arcs for each radius.
    return [
      `M ${cx + ro} ${cy}`,
      `A ${ro} ${ro} 0 1 1 ${cx - ro} ${cy}`,
      `A ${ro} ${ro} 0 1 1 ${cx + ro} ${cy}`,
      `M ${cx + ri} ${cy}`,
      `A ${ri} ${ri} 0 1 0 ${cx - ri} ${cy}`,
      `A ${ri} ${ri} 0 1 0 ${cx + ri} ${cy}`,
      "Z",
    ].join(" ");
  }
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p = (r: number, a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
  return [
    `M ${p(ro, a0)}`,
    `A ${ro} ${ro} 0 ${large} 1 ${p(ro, a1)}`,
    `L ${p(ri, a1)}`,
    `A ${ri} ${ri} 0 ${large} 0 ${p(ri, a0)}`,
    "Z",
  ].join(" ");
}
