import * as React from "react";
import {
  Building2,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  Clock,
  FileStack,
  Link,
  MessageSquare,
  Send,
  Share2,
  Sparkles,
  Star,
  Timer,
  Trash2,
  Undo2,
  Users,
  XCircle,
} from "lucide-react";
import { Sheet } from "./ui/Sheet";
import { Button } from "./ui/Button";
import { Input, Label } from "./ui/Input";
import { Card } from "./ui/Card";
import { Badge } from "./ui/Badge";
import { Avatar } from "./ui/Avatar";
import { ActivityTimeline } from "./ActivityTimeline";
import { StatusBadge } from "./StatusBadge";
import { DiscussionEditForm, type EditState } from "./DiscussionEditForm";
import { useStore } from "@/store/useStore";
import { HOME_UNIT, isPEDiscussion, OTHER_REVIEW_LABEL, RECURRENCE_LABEL, STATUS_LABEL, T, WINDOW_LABEL } from "@/lib/he";
import { RefreshCw, X } from "lucide-react";
import { describeChanges } from "@/lib/historyDiff";
import { markParticipantsChangeSeen } from "@/lib/participantChangeAlerts";
import { cn } from "@/lib/utils";
import type { Discussion, DiscussionCycle, DiscussionStatus } from "@/types";

interface Props {
  open: boolean;
  discussion: Discussion | null;
  onClose: () => void;
  isBashiUser?: boolean;
}

/** Dynamic next actions based on status + requiresSummary flag. */
function getNextActions(d: Discussion): { label: string; to: DiscussionStatus }[] {
  switch (d.status) {
    case "new":
      return [{ label: T.markCoordinated, to: "coordinated" }];
    case "coordinated":
      if (d.requiresSummary) {
        return [{ label: "הדיון התקיים — ממתין לסיכום", to: "waiting_summary" }];
      }
      return [{ label: T.markOccurred, to: "occurred" }];
    case "waiting_summary":
      // e.g. a פ"ע that got here before the no-summary rule was enforced
      if (!d.requiresSummary) return [{ label: T.markOccurred, to: "occurred" }];
      return [{ label: "סיכום הושלם — הפצה", to: "distributed" }];
    case "waiting_approval":
      return [{ label: T.approveSummary, to: "distributed" }];
    default:
      return [];
  }
}

const PREV_STATUS: Record<DiscussionStatus, DiscussionStatus | null> = {
  new: null,
  coordinated: "new",
  occurred: "coordinated",
  waiting_summary: "coordinated",
  waiting_approval: "waiting_summary",
  distributed: "waiting_summary",
  cancelled: "new",
};

const EMPTY_EDIT: EditState = {
  name: "",
  notes: "",
  dateWindow: "unspecified",
  participantIds: [],
  extraParticipants: [],
  optionalParticipantIds: [],
  nonBlockingParticipantIds: [],
  leaderId: "",
  requiresSummary: true,
  requiresSubstrate: true,
  recurrence: "none",
  durationMinutes: undefined,
  drivingTimePreference: false,
  largeEvent: false,
  requiresBashiReview: false,
  requiresOtherReview: false,
};

export function DiscussionDetail({ open, discussion, onClose, isBashiUser }: Props) {
  const { lookupParticipant, updateDiscussion, changeStatus, endRecurrence, setDateWindow, removeDiscussion, addNote } = useStore();

  const [editing, setEditing] = React.useState(false);
  const [edit, setEdit] = React.useState<EditState>(EMPTY_EDIT);
  const [note, setNote] = React.useState("");
  const [copied, setCopied] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);

  // Reset only when a *different* discussion is opened. The `discussion` object
  // itself is replaced on every realtime refresh / token refresh / reload, and
  // resetting on that kicked the user out of edit mode mid-edit.
  const discussionId = discussion?.id;
  React.useEffect(() => {
    setEditing(false);
    setNote("");
  }, [discussionId]);

  function startEditing() {
    if (!discussion) return;
    setEdit({
      name: discussion.name,
      notes: discussion.notes ?? "",
      dateWindow: discussion.dateWindow,
      participantIds: discussion.participantIds,
      extraParticipants: discussion.extraParticipants ?? [],
      optionalParticipantIds: discussion.optionalParticipantIds ?? [],
      nonBlockingParticipantIds: discussion.nonBlockingParticipantIds ?? [],
      leaderId: discussion.leaderId ?? "",
      requiresSummary: discussion.requiresSummary,
      requiresSubstrate: discussion.requiresSubstrate,
      recurrence: discussion.recurrence,
      durationMinutes: discussion.durationMinutes,
      drivingTimePreference: discussion.drivingTimePreference ?? false,
      largeEvent: discussion.largeEvent ?? false,
      requiresBashiReview: discussion.requiresBashiReview ?? false,
      requiresOtherReview: discussion.requiresOtherReview ?? false,
    });
    setEditing(true);
  }

  // Opening the discussion clears its red "participants changed" highlight
  // (also when a new change arrives while it is already open).
  React.useEffect(() => {
    if (open && discussion) markParticipantsChangeSeen(discussion);
  }, [open, discussion]);

  if (!discussion) return null;
  const d = discussion;
  const nextActions = getNextActions(d);
  const prevStatus = PREV_STATUS[d.status];
  const canCancel = d.status !== "cancelled" && d.status !== "distributed";

  const editIsPE = isPEDiscussion(edit.name);
  const editHasParticipants = edit.participantIds.length > 0 || edit.extraParticipants.length > 0;
  const editIsValid =
    edit.name.trim().length > 0 &&
    editHasParticipants &&
    !!edit.durationMinutes && !isNaN(edit.durationMinutes) && edit.durationMinutes > 0 &&
    (editIsPE || (
      !!edit.leaderId &&
      (edit.participantIds.includes(edit.leaderId) || edit.extraParticipants.includes(edit.leaderId))
    ));

  async function persistEdits() {
    if (!d || !editIsValid) return;
    const patch: Partial<Discussion> = {
      name: edit.name.trim(),
      notes: edit.notes.trim() || undefined,
      participantIds: edit.participantIds,
      extraParticipants: edit.extraParticipants.length ? edit.extraParticipants : undefined,
      optionalParticipantIds: edit.optionalParticipantIds.length ? edit.optionalParticipantIds : undefined,
      nonBlockingParticipantIds: edit.nonBlockingParticipantIds.length ? edit.nonBlockingParticipantIds : undefined,
      leaderId: editIsPE ? undefined : edit.leaderId,
      requiresSummary: editIsPE || edit.largeEvent ? false : edit.requiresSummary,
      requiresSubstrate: edit.requiresSubstrate,
      recurrence: edit.recurrence,
      durationMinutes: edit.durationMinutes,
      drivingTimePreference: edit.drivingTimePreference,
      largeEvent: edit.largeEvent,
      // Bashi auto-clears the flag whenever they save any edit
      requiresBashiReview: isBashiUser ? false : edit.requiresBashiReview,
      // Only בשי keeps (or sets) it; anyone else saving clears it.
      requiresOtherReview: isBashiUser ? edit.requiresOtherReview : false,
    };
    if (edit.dateWindow !== d.dateWindow) {
      await setDateWindow(d.id, edit.dateWindow);
    }
    const changes = describeChanges(d, patch, lookupParticipant);
    if (changes.length > 0) {
      await updateDiscussion(d.id, patch, { kind: "edited", text: changes.join("\n") });
    } else {
      await updateDiscussion(d.id, patch);
    }
    setEditing(false);
  }

  async function handleAddNote() {
    if (!note.trim()) return;
    await addNote(d.id, note);
    setNote("");
  }

  async function handleDelete() {
    if (!confirm("למחוק את הדיון לצמיתות?")) return;
    await removeDiscussion(d.id);
    onClose();
  }

  const canEndRecurrence = d.recurrence !== "none" && d.status !== "cancelled";

  async function handleEndRecurrence() {
    const closesNow = d.status === "new" && (d.cycles?.length ?? 0) > 0;
    const msg = closesNow
      ? "לסיים את הדיון המחזורי? המחזור הבא לא ייפתח והדיון יעבור לארכיון."
      : "לסיים את הדיון המחזורי? המחזור הנוכחי יהיה האחרון — בסיומו הדיון יעבור לארכיון.";
    if (!confirm(msg)) return;
    await endRecurrence(d.id);
  }

  async function handleCancel() {
    if (!confirm("לסמן את הדיון כבוטל?")) return;
    await changeStatus(d.id, "cancelled");
  }

  /** Toggle רשות / לא מעכב for one participant straight from the view (no edit mode). */
  async function toggleParticipantFlag(kind: "optional" | "nonBlocking", id: string) {
    const current =
      kind === "optional"
        ? d.optionalParticipantIds ??
          d.participantIds.filter((pid) => lookupParticipant(pid)?.optional)
        : d.nonBlockingParticipantIds ?? [];
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    const patch: Partial<Discussion> =
      kind === "optional"
        ? { optionalParticipantIds: next.length ? next : undefined }
        : { nonBlockingParticipantIds: next.length ? next : undefined };
    const changes = describeChanges(d, patch, lookupParticipant);
    await updateDiscussion(d.id, patch, changes.length ? { kind: "edited", text: changes.join("\n") } : undefined);
  }

  async function toggleImportant() {
    await updateDiscussion(d.id, { important: !d.important });
  }

  function discussionShareUrl() {
    return `${window.location.origin}/api/share?id=${encodeURIComponent(d.id)}&name=${encodeURIComponent(d.name)}`;
  }

  async function handleCopyLink() {
    const url = discussionShareUrl();
    const text = `${d.name}\n${url}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  async function handleShare() {
    const shareUrl = discussionShareUrl();
    if (navigator.share) {
      try {
        await navigator.share({ title: d.name, url: shareUrl });
        return;
      } catch {
        // User cancelled or share failed — fall through to clipboard
      }
    }
    await handleCopyLink();
  }

  const footer = !editing ? (
    <div className="flex gap-2">
      <Button variant="outline" size="md" onClick={startEditing} className="flex-1">{T.edit}</Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={toggleImportant}
        title={d.important ? "הסר חשוב" : "סמן כחשוב"}
        className={cn(d.important && "text-amber-500")}
      >
        <Star size={16} className={cn(d.important && "fill-current")} />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={handleCopyLink}
        title={copiedLink ? "הועתק!" : "העתק קישור"}
        className={cn(copiedLink && "text-green-500")}
      >
        {copiedLink ? <CheckCircle2 size={16} /> : <Link size={16} />}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={handleShare}
        title="שתף"
        className={cn(copied && "text-green-500")}
      >
        {copied ? <CheckCircle2 size={16} /> : <Share2 size={16} />}
      </Button>

      <Button variant="ghost" size="icon" onClick={handleDelete} title={T.delete} className="text-destructive">
        <Trash2 size={16} />
      </Button>
    </div>
  ) : (
    <div className="flex gap-2">
      <Button variant="ghost" size="md" onClick={() => setEditing(false)} className="flex-1">{T.cancel}</Button>
      <Button size="md" onClick={persistEdits} disabled={!editIsValid} className="flex-[2]">{T.save}</Button>
    </div>
  );

  const leader = d.leaderId ? lookupParticipant(d.leaderId) : undefined;
  const leaderName = d.leaderId ? (leader?.name ?? d.leaderId) : undefined;
  const externalUnitsList = Array.from(
    new Set(d.participantIds.map((id) => lookupParticipant(id)?.unit).filter((u): u is string => !!u && u !== HOME_UNIT))
  );

  return (
    <Sheet open={open} onClose={onClose} size="full" draggable title={<span className="truncate">{editing ? "עריכת דיון" : d.name}</span>} footer={footer}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={d.status} />
          {d.largeEvent && <Badge tone="accent">{T.largeEvent}</Badge>}
          {d.requiresOtherReview && (
            <button
              type="button"
              title="לחיצה מבטלת את הסימון"
              onClick={() => updateDiscussion(d.id, { requiresOtherReview: false }, { kind: "edited", text: `"${OTHER_REVIEW_LABEL}" בוטל` })}
            >
              <Badge tone="warning" className="gap-1">{OTHER_REVIEW_LABEL}<X size={10} /></Badge>
            </button>
          )}
          {d.requiresSummary && <Badge tone="muted">דורש סיכום + הפצה</Badge>}
          {d.requiresSubstrate && <Badge tone="muted"><FileStack size={10} />דורש מצע</Badge>}
          {d.recurrence !== "none" && <Badge tone="accent">{RECURRENCE_LABEL[d.recurrence]}</Badge>}
          {d.recurrence !== "none" && <Badge tone="muted">מחזור {(d.cycles?.length ?? 0) + 1}</Badge>}
        </div>

        <Card className="p-4">
          <div className={cn("flex items-center gap-2 text-sm font-medium", d.dateWindow === "this_week" ? "text-accent" : "text-foreground")}>
            <CalendarRange size={16} />
            <span>{WINDOW_LABEL[d.dateWindow]}</span>
          </div>
          {d.durationMinutes && (
            <div className="mt-2 flex items-center gap-2 text-sm">
              <Timer size={14} className="text-muted-foreground" />
              <span className="text-muted-foreground">משך:</span>
              <span className="font-medium">{d.durationMinutes} דקות</span>
            </div>
          )}
          {leaderName && (
            <div className="mt-2 flex items-center gap-2 text-sm">
              <Sparkles size={14} className="text-muted-foreground" />
              <span className="text-muted-foreground">מוביל:</span>
              <span className="font-medium">{leaderName}</span>
            </div>
          )}
          {externalUnitsList.length > 0 && (
            <div className="mt-2 flex items-start gap-2 text-sm">
              <Building2 size={14} className="text-warning mt-[2px]" />
              <div className="leading-snug">
                <span className="text-muted-foreground">{T.externalUnits}:</span>{" "}
                <span className="font-medium">{externalUnitsList.join(" · ")}</span>
              </div>
            </div>
          )}
          <div className="mt-2 flex items-center gap-2 text-sm">
            <Clock size={14} className="text-muted-foreground" />
            <span className="text-muted-foreground">נוצר:</span>
            <span className="font-medium">
              {new Date(d.createdAt).toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric" })}
            </span>
          </div>
        </Card>

        {!editing && (nextActions.length > 0 || prevStatus || canCancel || canEndRecurrence) && (
          <div>
            <Label>פעולות מהירות</Label>
            <div className="flex flex-wrap gap-2">
              {nextActions.map((a) => (
                <Button
                  key={a.to}
                  size="sm"
                  variant={a.to === "distributed" || a.to === "occurred" ? "primary" : "outline"}
                  onClick={() => {
                    changeStatus(d.id, a.to);
                    if (isBashiUser && d.requiresBashiReview) updateDiscussion(d.id, { requiresBashiReview: false });
                  }}
                >
                  <CheckCircle2 size={14} />{a.label}
                  {a.to !== "distributed" && a.to !== "occurred" && <ChevronLeft size={14} />}
                </Button>
              ))}
              {prevStatus && (
                <Button size="sm" variant="ghost" onClick={() => {
                  changeStatus(d.id, prevStatus);
                  if (isBashiUser && d.requiresBashiReview) updateDiscussion(d.id, { requiresBashiReview: false });
                }}>
                  <Undo2 size={14} />
                  {d.status === "cancelled" ? "שחזור הדיון" : <>חזרה ל{STATUS_LABEL[prevStatus]}</>}
                </Button>
              )}
              {canCancel && (
                <Button size="sm" variant="ghost" className="text-destructive" onClick={handleCancel}>
                  <XCircle size={14} />ביטול הדיון
                </Button>
              )}
              {canEndRecurrence && (
                <Button size="sm" variant="ghost" onClick={handleEndRecurrence}>
                  <RefreshCw size={14} />סיום דיון מחזורי
                </Button>
              )}
            </div>
          </div>
        )}

        {!editing && (
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold flex items-center gap-1.5"><Users size={14} /> {T.participants}</h3>
              <span className="text-xs text-muted-foreground">{d.participantIds.length + (d.extraParticipants?.length ?? 0)}</span>
            </div>
            {d.participantIds.length === 0 && !d.extraParticipants?.length ? (
              <p className="text-xs text-muted-foreground">אין משתתפים.</p>
            ) : (
              <ul className="space-y-2">
                {d.participantIds.map((id) => {
                  const p = lookupParticipant(id);
                  if (!p) return null;
                  const isExternal = !!p.unit && p.unit !== HOME_UNIT;
                  return (
                    <li key={id} className="flex items-center gap-2">
                      <Avatar name={p.name} size="sm" />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate flex items-center gap-1.5">
                          <span className="truncate">{p.name}</span>
                          {p.id === d.leaderId && <Badge tone="accent">מוביל</Badge>}
                          {isExternal && <Badge tone="warning">חיצוני</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">{[p.role, p.unit].filter(Boolean).join(" · ")}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {(() => {
                          const isOpt = d.optionalParticipantIds?.includes(p.id) ?? !!p.optional;
                          const isNB = !!d.nonBlockingParticipantIds?.includes(p.id);
                          const pill = "rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors select-none";
                          return (
                            <>
                              <button
                                type="button"
                                aria-pressed={isOpt}
                                title={isOpt ? "בטל רשות" : "סמן כרשות — יכול לבחור אם להגיע"}
                                onClick={() => void toggleParticipantFlag("optional", p.id)}
                                className={cn(pill, isOpt
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-dashed border-border text-muted-foreground hover:bg-muted")}
                              >
                                רשות
                              </button>
                              <button
                                type="button"
                                aria-pressed={isNB}
                                title={isNB ? "בטל — היעדרותו מחייבת תיאום מחדש" : "לא מעכב — אם לא יגיע, הדיון מתקיים בלי לתאם מחדש"}
                                onClick={() => void toggleParticipantFlag("nonBlocking", p.id)}
                                className={cn(pill, isNB
                                  ? "border-emerald-600 bg-emerald-600 text-white"
                                  : "border-dashed border-border text-muted-foreground hover:bg-muted")}
                              >
                                לא מעכב
                              </button>
                            </>
                          );
                        })()}
                      </div>
                    </li>
                  );
                })}
                {d.extraParticipants?.map((name, i) => (
                  <li key={`extra-${i}`} className="flex items-center gap-2">
                    <Avatar name={name} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate flex items-center gap-1.5">
                        <span className="truncate">{name}</span>
                        {name === d.leaderId && <Badge tone="accent">מוביל</Badge>}
                        <Badge tone="muted">זמני</Badge>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {!editing && d.notes && (
          <Card className="p-4">
            <h3 className="text-sm font-semibold flex items-center gap-1.5 mb-2"><MessageSquare size={14} /> {T.notes}</h3>
            <p className="text-sm text-foreground/80 whitespace-pre-wrap">{d.notes}</p>
          </Card>
        )}

        {!editing && (
          <Card className="p-4">
            <Label>הוסף לשדה ההערות</Label>
            <div className="flex gap-2">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={T.addNote}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddNote(); } }} />
              <Button size="md" onClick={handleAddNote} disabled={!note.trim()}><Send size={16} /></Button>
            </div>
          </Card>
        )}

        {!editing && d.cycles && d.cycles.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-muted-foreground px-1 mb-2">מחזורים קודמים ({d.cycles.length})</h3>
            <div className="space-y-2">
              {[...d.cycles].reverse().map((cycle) => (
                <PastCycleCard key={cycle.id} cycle={cycle} />
              ))}
            </div>
          </div>
        )}

        {!editing && (
          <Card className="p-4">
            <h3 className="text-sm font-semibold flex items-center gap-1.5 mb-3"><Clock size={14} /> {T.history}</h3>
            <ActivityTimeline history={d.history} />
          </Card>
        )}

        {editing && (
          <DiscussionEditForm discussion={d} state={edit} onChange={(patch) => setEdit((s) => ({ ...s, ...patch }))} isBashiUser={isBashiUser} />
        )}
      </div>
    </Sheet>
  );
}

function PastCycleCard({ cycle }: { cycle: DiscussionCycle }) {
  const [expanded, setExpanded] = React.useState(false);
  return (
    <Card className="overflow-hidden">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2 p-3 text-right hover:bg-muted/30 transition-colors"
      >
        <RefreshCw size={13} className="text-muted-foreground shrink-0" />
        <span className="text-xs text-muted-foreground shrink-0">מחזור {cycle.number}</span>
        <div className="flex-1" />
        <StatusBadge status={cycle.status} />
        <span className="text-xs text-muted-foreground">{WINDOW_LABEL[cycle.dateWindow]}</span>
        <ChevronLeft size={14} className={cn("text-muted-foreground transition-transform shrink-0", expanded && "-rotate-90")} />
      </button>
      {expanded && (
        <div className="border-t border-border p-3 space-y-3">
          {cycle.summary && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">סיכום</p>
              <p className="text-sm whitespace-pre-wrap">{cycle.summary}</p>
            </div>
          )}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">היסטוריה</p>
            <ActivityTimeline history={cycle.history} />
          </div>
        </div>
      )}
    </Card>
  );
}
