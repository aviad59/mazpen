import * as React from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Sheet } from "./ui/Sheet";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { useTopicStore, saveTopics } from "@/store/useTopicStore";
import { DEFAULT_TOPICS, type TopicDef } from "@/lib/topics";
import { uid } from "@/lib/utils";

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Editable copy of a topic: keywords are kept as the raw comma-separated text while typing. */
interface Draft {
  key: string;
  label: string;
  sure: string;
  guess: string;
  matchLargeEvent?: boolean;
}

const toDraft = (t: TopicDef): Draft => ({
  key: t.key,
  label: t.label,
  sure: t.sure.join(", "),
  guess: t.guess.join(", "),
  matchLargeEvent: t.matchLargeEvent,
});

const splitKeywords = (s: string) =>
  s
    .split(/[,،\n]/)
    .map((k) => k.trim())
    .filter(Boolean);

export function TopicsSheet({ open, onClose }: Props) {
  const { config } = useTopicStore();
  const [drafts, setDrafts] = React.useState<Draft[]>([]);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) setDrafts(config.topics.map(toDraft));
    // Only reset when the sheet opens, not on every background refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const patch = (i: number, p: Partial<Draft>) => setDrafts((ds) => ds.map((d, j) => (j === i ? { ...d, ...p } : d)));
  const move = (i: number, dir: -1 | 1) =>
    setDrafts((ds) => {
      const j = i + dir;
      if (j < 0 || j >= ds.length) return ds;
      const next = [...ds];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  async function handleSave() {
    const topics: TopicDef[] = drafts
      .filter((d) => d.label.trim())
      .map((d) => ({
        key: d.key,
        label: d.label.trim(),
        sure: splitKeywords(d.sure),
        guess: splitKeywords(d.guess),
        matchLargeEvent: d.matchLargeEvent,
      }));
    const removed = config.topics.filter((t) => !topics.some((n) => n.key === t.key));
    const manualLost = Object.values(config.overrides).filter((k) => removed.some((r) => r.key === k)).length;
    if (manualLost > 0 && !confirm(`${manualLost} דיונים שובצו ידנית לנושאים שנמחקו — הם יחזרו לזיהוי אוטומטי. להמשיך?`)) return;
    setSaving(true);
    try {
      await saveTopics(topics);
      onClose();
    } catch (e) {
      alert("שמירת הנושאים נכשלה: " + ((e as Error)?.message ?? e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="ניהול נושאים"
      size="full"
      footer={
        <div className="flex items-center gap-2 w-full">
          <Button onClick={handleSave} disabled={saving} className="flex-1">
            {saving ? "שומר..." : "שמירה"}
          </Button>
          <Button variant="outline" onClick={onClose}>
            ביטול
          </Button>
        </div>
      }
    >
      <div className="space-y-3 pb-2">
        <p className="text-xs text-muted-foreground leading-relaxed">
          הנושא של כל דיון נקבע לפי מילות מפתח בשם שלו. מילים <b>בטוחות</b> משייכות את הדיון לנושא; מילים{" "}
          <b>לניחוש</b> משייכות אותו אבל הוא יופיע גם ב„לא בטוח בנושא". מפרידים מילים בפסיק. <b>^</b> בתחילת מילה =
          השם מתחיל בה (למשל <span dir="rtl">^פ"א</span>). הסדר קובע: הנושא הראשון שמתאים מנצח.
        </p>

        {drafts.map((d, i) => (
          <div key={d.key} className="rounded-2xl border border-border bg-card p-3 space-y-2">
            <div className="flex items-center gap-1">
              <Input
                value={d.label}
                onChange={(e) => patch(i, { label: e.target.value })}
                placeholder="שם הנושא"
                className="h-9 font-medium"
              />
              <button
                type="button"
                onClick={() => move(i, -1)}
                disabled={i === 0}
                className="rounded-lg p-2 hover:bg-muted disabled:opacity-30"
                aria-label="הזז למעלה"
              >
                <ArrowUp size={16} />
              </button>
              <button
                type="button"
                onClick={() => move(i, 1)}
                disabled={i === drafts.length - 1}
                className="rounded-lg p-2 hover:bg-muted disabled:opacity-30"
                aria-label="הזז למטה"
              >
                <ArrowDown size={16} />
              </button>
              <button
                type="button"
                onClick={() => setDrafts((ds) => ds.filter((_, j) => j !== i))}
                className="rounded-lg p-2 hover:bg-muted text-destructive"
                aria-label="מחק נושא"
              >
                <Trash2 size={16} />
              </button>
            </div>
            <label className="block">
              <span className="text-[11px] text-muted-foreground">מילים בטוחות</span>
              <Input value={d.sure} onChange={(e) => patch(i, { sure: e.target.value })} className="h-9" placeholder="למשל: מפעל מידע, ממ״מ" />
            </label>
            <label className="block">
              <span className="text-[11px] text-muted-foreground">מילים לניחוש</span>
              <Input value={d.guess} onChange={(e) => patch(i, { guess: e.target.value })} className="h-9" placeholder="למשל: מפעל" />
            </label>
            {d.matchLargeEvent && (
              <p className="text-[11px] text-muted-foreground">כולל אוטומטית כל דיון שסומן „אירוע גדול".</p>
            )}
          </div>
        ))}

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDrafts((ds) => [...ds, { key: uid("topic-"), label: "", sure: "", guess: "" }])}
          >
            <Plus size={14} /> נושא חדש
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (confirm("להחזיר את רשימת הנושאים לברירת המחדל? (השיבוצים הידניים נשמרים)"))
                setDrafts(DEFAULT_TOPICS.map(toDraft));
            }}
          >
            <RotateCcw size={14} /> ברירת מחדל
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
