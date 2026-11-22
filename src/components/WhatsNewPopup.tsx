import * as React from "react";
import { CalendarPlus, RefreshCw, Sparkles, UserPlus, Users, X } from "lucide-react";
import { Button } from "./ui/Button";
import { STATUS_LABEL } from "@/lib/he";
import { isEmpty, type WhatsNew } from "@/lib/whatsNew";

interface Props {
  data: WhatsNew;
  onClose: () => void;
  onOpen: (id: string) => void;
}

const MAX_ITEMS = 3;

function sinceLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" });
  return sameDay ? `מאז ${time}` : `מאז ${d.toLocaleDateString("he-IL", { day: "numeric", month: "numeric" })} ${time}`;
}

interface Item {
  key: string;
  label: string;
  sub?: string;
  onClick?: () => void;
}

function Section({ icon, title, items }: { icon: React.ReactNode; title: string; items: Item[] }) {
  const [expanded, setExpanded] = React.useState(false);
  if (items.length === 0) return null;
  const shown = expanded ? items : items.slice(0, MAX_ITEMS);
  return (
    <div className="px-4 py-2.5">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground mb-1">
        {icon}
        {title} ({items.length})
      </div>
      <ul className="space-y-0.5">
        {shown.map((it) => (
          <li key={it.key}>
            {it.onClick ? (
              <button
                type="button"
                onClick={it.onClick}
                className="w-full text-right text-sm py-1 px-1.5 -mx-1.5 rounded hover:bg-muted/60 transition-colors truncate"
              >
                <span className="font-medium">{it.label}</span>
                {it.sub && <span className="text-muted-foreground"> · {it.sub}</span>}
              </button>
            ) : (
              <div className="text-sm py-1 truncate">
                <span className="font-medium">{it.label}</span>
                {it.sub && <span className="text-muted-foreground"> · {it.sub}</span>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {items.length > MAX_ITEMS && !expanded && (
        <button type="button" onClick={() => setExpanded(true)} className="text-xs text-accent mt-0.5">
          ועוד {items.length - MAX_ITEMS}...
        </button>
      )}
    </div>
  );
}

export function WhatsNewPopup({ data, onClose, onOpen }: Props) {
  const open = (id: string) => () => {
    onOpen(id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl bg-background border border-border shadow-xl overflow-hidden flex flex-col max-h-[80dvh]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between gap-3 bg-accent/10 px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Sparkles size={18} className="text-accent shrink-0" />
            <div className="leading-tight">
              <div className="font-semibold text-sm">מה חדש</div>
              <div className="text-[11px] text-muted-foreground">{sinceLabel(data.since)}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground p-1 rounded"
            aria-label="סגור"
          >
            <X size={16} />
          </button>
        </div>

        <div className="divide-y divide-border overflow-y-auto">
          {isEmpty(data) && (
            <p className="px-4 py-6 text-sm text-muted-foreground text-center">אין עדכונים חדשים.</p>
          )}
          <Section
            icon={<CalendarPlus size={13} />}
            title="דיונים חדשים"
            items={data.newDiscussions.map((d) => ({ key: d.id, label: d.name, onClick: open(d.id) }))}
          />
          <Section
            icon={<UserPlus size={13} />}
            title="משתתפים חדשים"
            items={data.newParticipants.map((p) => ({ key: p.id, label: p.name, sub: p.role }))}
          />
          <Section
            icon={<Users size={13} />}
            title="שינוי משתתפים"
            items={data.participantsChanged.map((d) => ({ key: d.id, label: d.name, onClick: open(d.id) }))}
          />
          <Section
            icon={<RefreshCw size={13} />}
            title="שינוי סטטוס"
            items={data.statusChanged.map((s) => ({
              key: s.discussion.id,
              label: s.discussion.name,
              sub: STATUS_LABEL[s.to] ?? s.to,
              onClick: open(s.discussion.id),
            }))}
          />
        </div>

        <div className="px-4 py-3 border-t border-border">
          <Button variant="ghost" className="w-full" onClick={onClose}>
            הבנתי, סגור
          </Button>
          <p className="text-[10px] text-muted-foreground text-center mt-1">
            אפשר לכבות או להציג שוב בהגדרות (🔔)
          </p>
        </div>
      </div>
    </div>
  );
}
