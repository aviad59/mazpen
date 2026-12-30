import * as React from "react";
import { BarChart3, ChevronDown } from "lucide-react";
import { Chip } from "./ui/Chip";
import { EmptyState } from "./ui/EmptyState";
import { DiscussionCard } from "./DiscussionCard";
import { SectionHeader } from "./SectionHeader";
import { useStore } from "@/store/useStore";
import { classifyTopic } from "@/lib/topics";
import { byCreatedDesc, cn } from "@/lib/utils";
import type { Discussion, DiscussionStatus } from "@/types";

type Scope = "all" | "active" | "done" | "cancelled";

const ACTIVE: DiscussionStatus[] = ["new", "coordinated", "waiting_summary", "waiting_approval"];
const DONE: DiscussionStatus[] = ["occurred", "distributed"];

const SCOPES: { key: Scope; label: string }[] = [
  { key: "all", label: "הכל" },
  { key: "active", label: "פעילים" },
  { key: "done", label: "הסתיימו" },
  { key: "cancelled", label: "בוטלו" },
];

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
  const past = d.cycles?.length ?? 0;
  return past + (DONE.includes(d.status) || d.status === "waiting_summary" || d.status === "waiting_approval" ? 1 : 0);
}

interface TopicRow {
  key: string;
  label: string;
  color: string;
  items: Discussion[];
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
  const [openKey, setOpenKey] = React.useState<string | null>(null);

  const scoped = React.useMemo(() => discussions.filter((d) => inScope(d, scope)), [discussions, scope]);

  const rows = React.useMemo(() => {
    const map = new Map<string, TopicRow>();
    for (const d of scoped) {
      const t = classifyTopic(d);
      let row = map.get(t.key);
      if (!row) {
        row = { ...t, items: [], active: 0, done: 0, occurrences: 0 };
        map.set(t.key, row);
      }
      row.items.push(d);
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
      return b.items.length - a.items.length;
    });
  }, [scoped]);

  const total = scoped.length;
  const max = Math.max(1, ...rows.map((r) => r.items.length));
  const notCancelled = discussions.filter((d) => d.status !== "cancelled");
  const activeCount = notCancelled.filter((d) => ACTIVE.includes(d.status)).length;
  const doneCount = notCancelled.filter((d) => DONE.includes(d.status)).length;

  return (
    <div className="px-3 pb-24 lg:h-full lg:overflow-y-auto lg:max-w-3xl lg:mx-auto">
      <SectionHeader title="סטטיסטיקה" hint="כמה דיונים יש מכל נושא" />

      <div className="grid grid-cols-3 gap-2 mb-3">
        <Tile label="סה״כ דיונים" value={notCancelled.length} />
        <Tile label="פעילים" value={activeCount} />
        <Tile label="הסתיימו" value={doneCount} />
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        {SCOPES.map((s) => (
          <Chip key={s.key} size="sm" active={scope === s.key} onClick={() => setScope(s.key)}>
            {s.label}
          </Chip>
        ))}
      </div>

      {total === 0 ? (
        <EmptyState icon={<BarChart3 size={36} />} title="אין דיונים להצגה" hint="נסה לבחור סינון אחר" />
      ) : (
        <div className="rounded-2xl border border-border bg-card divide-y divide-border">
          {rows.map((r) => {
            const open = openKey === r.key;
            const pct = Math.round((r.items.length / total) * 100);
            return (
              <div key={r.key}>
                <button
                  type="button"
                  onClick={() => setOpenKey(open ? null : r.key)}
                  className="w-full text-start px-3 py-2.5 no-tap-highlight hover:bg-muted/50"
                  aria-expanded={open}
                >
                  <div className="flex items-center gap-2">
                    <span className={cn("h-2.5 w-2.5 rounded-full shrink-0", r.color)} />
                    <span className="flex-1 min-w-0 truncate text-sm font-medium">{r.label}</span>
                    <span className="text-sm font-bold tabular-nums">{r.items.length}</span>
                    <span className="w-10 text-end text-xs text-muted-foreground tabular-nums">{pct}%</span>
                    <ChevronDown
                      size={14}
                      className={cn("shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")}
                    />
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn("h-full rounded-full", r.color)}
                      style={{ width: `${(r.items.length / max) * 100}%` }}
                    />
                  </div>
                  {scope === "all" && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {r.active} פעילים · {r.done} הסתיימו
                      {r.occurrences > r.done && ` · ${r.occurrences} מופעים (כולל חוזרים)`}
                    </p>
                  )}
                </button>
                {open && (
                  <div className="px-2 pb-2 space-y-2">
                    {r.items.map((d) => (
                      <DiscussionCard
                        key={d.id}
                        discussion={d}
                        lookupParticipant={lookupParticipant}
                        onOpen={onOpenDiscussion}
                        compact
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-3 px-1 text-[11px] text-muted-foreground">
        הנושא נקבע אוטומטית לפי שם הדיון. דיון שלא זוהה מופיע תחת „אחר".
      </p>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-3 py-2.5 text-center">
      <div className="text-xl font-bold tabular-nums">{value}</div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
    </div>
  );
}
