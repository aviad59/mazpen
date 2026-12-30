/**
 * Global app store — a tiny custom store built on useSyncExternalStore.
 * Persists to Supabase via @/lib/db.
 */

import { useSyncExternalStore, useCallback, useMemo } from "react";
import type {
  DateWindow,
  Discussion,
  DiscussionCycle,
  DiscussionStatus,
  HistoryEvent,
  HistoryKind,
  Participant,
  ParticipantGroup,
} from "@/types";
import {
  clearAllData,
  deleteDiscussion as dbDelete,
  deleteGroupById,
  deleteParticipantById,
  listDiscussions,
  listGroups,
  listParticipants,
  putDiscussion as dbPut,
  putGroup as dbPutGroup,
  putParticipant as dbPutParticipant,
} from "@/lib/db";
import { isBackendConfigured } from "@/lib/repo";
import { supabase } from "@/lib/supabaseClient";
import { WINDOW_LABEL, isPEDiscussion, isBashiName, OTHER_REVIEW_LABEL } from "@/lib/he";
import { uid, scheduledWeekForWindow } from "@/lib/utils";
import { getNotificationSettings } from "@/lib/notificationSettings";
import { scheduleNotification, cancelNotification } from "@/lib/notificationQueue";
import { getCurrentUserId, participantsDiffer } from "@/lib/participantChangeAlerts";

/** Set by App.tsx whenever the auth user changes. Used to stamp HistoryEvents. */
let currentUserName = "";
export function setCurrentUserName(name: string) {
  currentUserName = name;
}

// ----- session "new discussion" tracking -----------------------------------
// On first load we compare the fetched IDs against what was stored in
// localStorage from the previous session. Any ID that was not known then is
// considered "new" and highlighted for the user until they close/refresh.

const STORAGE_KEY = "mazpen_known_discussion_ids";
let newDiscussionIds = new Set<string>();
let sessionInitialized = false;

function initSessionTracking(ids: string[]) {
  if (sessionInitialized) return;
  sessionInitialized = true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const known = new Set<string>(JSON.parse(raw) as string[]);
      for (const id of ids) {
        if (!known.has(id)) newDiscussionIds.add(id);
      }
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // localStorage unavailable -- skip silently
  }
}

export function isNewDiscussion(id: string): boolean {
  return newDiscussionIds.has(id);
}

interface State {
  loaded: boolean;
  error: string | null;
  discussions: Discussion[];
  participants: Participant[];
  groups: ParticipantGroup[];
}

let state: State = {
  loaded: false,
  error: null,
  discussions: [],
  participants: [],
  groups: [],
};
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function setState(updater: (prev: State) => State) {
  state = updater(state);
  emit();
}

let loadSeq = 0;

async function load() {
  const seq = ++loadSeq;
  if (!isBackendConfigured) {
    setState(() => ({
      loaded: false,
      error:
        "Supabase לא הוגדר. הוסף VITE_SUPABASE_URL ו-VITE_SUPABASE_ANON_KEY לקובץ .env והפעל מחדש.",
      discussions: [],
      participants: [],
      groups: [],
    }));
    return;
  }
  try {
    const [discussions, participants] = await Promise.all([
      listDiscussions(),
      listParticipants(),
    ]);
    const groups = await listGroups().catch(() => []);
    if (seq !== loadSeq) return; // a newer load() supersedes this one
    initSessionTracking(discussions.map((d) => d.id));
    setState(() => ({ loaded: true, error: null, discussions, participants, groups }));
  } catch (e) {
    if (seq !== loadSeq) return;
    setState((p) => ({ ...p, loaded: false, error: formatError(e) }));
  }
}

function formatError(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  if (e && typeof e === "object") {
    const obj = e as Record<string, unknown>;
    const parts = [obj.message, obj.details, obj.hint, obj.code]
      .filter((v): v is string => typeof v === "string" && v.length > 0);
    if (parts.length > 0) return parts.join(" · ");
    try { return JSON.stringify(e); } catch { /* fall through */ }
  }
  return String(e);
}

void load();

// Re-fetch whenever auth state is established so the JWT is in place.
// INITIAL_SESSION covers returning users whose session is restored from
// localStorage; SIGNED_IN covers fresh logins; TOKEN_REFRESHED covers
// expired-token renewals.
supabase.auth.onAuthStateChange((event, session) => {
  if (
    (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") &&
    session
  ) {
    void load();
  }
});

async function refreshDiscussions() {
  try {
    const discussions = await listDiscussions();
    setState((p) => ({ ...p, discussions }));
  } catch {
    // silent — the stale data stays
  }
}

supabase
  .channel("discussions_changes")
  .on("postgres_changes", { event: "*", schema: "public", table: "discussions" }, () => {
    void refreshDiscussions();
  })
  .subscribe();

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot() {
  return state;
}

// ----- actions ---------------------------------------------------------

function buildEvent(kind: HistoryKind, text: string, meta?: Record<string, unknown>): HistoryEvent {
  return { id: uid("h-"), kind, at: new Date().toISOString(), by: currentUserName || undefined, text, meta };
}

async function upsert(discussion: Discussion, event?: HistoryEvent) {
  // "דורש מעבר ע'" stays until it is toggled off or anyone other than בשי changes the discussion.
  const clearsOtherReview = !!discussion.requiresOtherReview && !isBashiName(currentUserName);
  const history = event ? [...discussion.history, event] : discussion.history;
  const next: Discussion = {
    ...discussion,
    requiresOtherReview: clearsOtherReview ? false : discussion.requiresOtherReview,
    history: clearsOtherReview ? [...history, buildEvent("edited", `"${OTHER_REVIEW_LABEL}" בוטל`)] : history,
    updatedAt: new Date().toISOString(),
  };
  await dbPut(next);
  setState((p) => {
    const exists = p.discussions.some((d) => d.id === next.id);
    return {
      ...p,
      discussions: exists
        ? p.discussions.map((d) => (d.id === next.id ? next : d))
        : [...p.discussions, next],
    };
  });
}

export type CreateDiscussionInput = {
  name: string;
  leaderId?: string;
  participantIds: string[];
  extraParticipants?: string[];
  optionalParticipantIds?: string[];
  nonBlockingParticipantIds?: string[];
  dateWindow?: DateWindow;
  requiresSummary?: boolean;
  requiresSubstrate?: boolean;
  recurrence?: Discussion["recurrence"];
  durationMinutes?: number;
  notes?: string;
  drivingTimePreference?: boolean;
  largeEvent?: boolean;
  requiresBashiReview?: boolean;
  important?: boolean;
  /** Discussion born from a request: credit the requester as creator, not the approver. */
  fromRequest?: { requesterName: string; editedBeforeApproval: boolean };
};

async function createDiscussion(input: CreateDiscussionInput): Promise<Discussion> {
  const isPE = isPEDiscussion(input.name);
  if (!isPE && input.participantIds.length > 0 && !input.leaderId) throw new Error("חובה לבחור מוביל לדיון");
  if (input.leaderId && !input.participantIds.includes(input.leaderId) && !input.extraParticipants?.includes(input.leaderId)) throw new Error("המוביל חייב להיות אחד מהמשתתפים");
  const nowIso = new Date().toISOString();
  const resolvedWindow = input.dateWindow ?? "this_week";
  const d: Discussion = {
    id: uid("disc-"),
    name: input.name.trim(),
    status: "new",
    dateWindow: resolvedWindow,
    scheduledWeek: scheduledWeekForWindow(resolvedWindow),
    participantIds: input.participantIds,
    extraParticipants: input.extraParticipants,
    optionalParticipantIds: input.optionalParticipantIds,
    nonBlockingParticipantIds: input.nonBlockingParticipantIds,
    leaderId: input.leaderId,
    requiresSummary: input.largeEvent ? false : input.requiresSummary ?? true,
    requiresSubstrate: input.requiresSubstrate ?? true,
    recurrence: input.recurrence ?? "none",
    durationMinutes: input.durationMinutes,
    notes: input.notes,
    drivingTimePreference: input.drivingTimePreference ?? false,
    largeEvent: input.largeEvent ?? false,
    requiresBashiReview: input.requiresBashiReview ?? false,
    // Everything בשי creates is flagged for review by the other side.
    requiresOtherReview: isBashiName(currentUserName),
    important: input.important ?? false,
    history: input.fromRequest
      ? [
          {
            id: uid("h-"),
            kind: "created",
            at: nowIso,
            text: "הדיון נוצר מבקשה",
            by: input.fromRequest.requesterName,
            meta: { approvedBy: currentUserName || undefined },
          },
          // The approver shows up only if they changed the request before approving.
          ...(input.fromRequest.editedBeforeApproval
            ? [{ id: uid("h-"), kind: "edited" as const, at: nowIso, text: "הבקשה נערכה לפני האישור", by: currentUserName || undefined }]
            : []),
        ]
      : [{ id: uid("h-"), kind: "created", at: nowIso, text: "הדיון נוצר", by: currentUserName || undefined }],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await dbPut(d);
  setState((p) => ({ ...p, discussions: [...p.discussions, d] }));

  // Notify other users via Edge Function — debounced, so creating and then
  // immediately deleting a discussion never sends a push.
  if (getNotificationSettings().notifyNewDiscussion) {
    scheduleNotification(`discussion:${d.id}`, () => {
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (!user) return;
        supabase.functions.invoke("notify-discussion", {
          body: { discussionName: d.name, creatorUserId: user.id },
        }).catch(() => { /* non-critical */ });
      });
    });
  }

  return d;
}

async function updateDiscussion(
  id: string,
  patch: Partial<Discussion>,
  reason?: { kind: HistoryKind; text: string; meta?: Record<string, unknown> }
) {
  const current = state.discussions.find((d) => d.id === id);
  if (!current) return;
  const resolvedPatch =
    patch.dateWindow !== undefined && patch.scheduledWeek === undefined
      ? { ...patch, scheduledWeek: scheduledWeekForWindow(patch.dateWindow) }
      : patch;
  const merged: Discussion = { ...current, ...resolvedPatch };

  // Participant changes are tagged so other users see the discussion in red
  // (see lib/participantChangeAlerts) and get a push notification.
  const participantsChanged = participantsDiffer(current, resolvedPatch);
  const tag = participantsChanged ? { participantsChanged: true, byUserId: getCurrentUserId() ?? undefined } : undefined;
  const evt = reason
    ? buildEvent(reason.kind, reason.text, { ...reason.meta, ...tag })
    : participantsChanged
      ? buildEvent("participants_changed", "רשימת המשתתפים עודכנה", tag)
      : undefined;
  await upsert(merged, evt);

  if (participantsChanged && getNotificationSettings().notifyParticipantsChange) {
    const changeText = describeParticipantChange(current, merged);
    // Debounced per discussion: several quick edits send one push.
    scheduleNotification(`participants:${id}`, () => {
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (!user) return;
        supabase.functions.invoke("notify-participants-change", {
          body: { discussionId: id, discussionName: merged.name, changeText },
        }).catch(() => { /* non-critical */ });
      });
    });
  }
}

/** Short Hebrew summary for the push, e.g. "נוספו: דנה · הוסרו: יוסי". */
function describeParticipantChange(before: Discussion, after: Discussion): string {
  const nameOf = (pid: string) => state.participants.find((p) => p.id === pid)?.name ?? pid;
  const beforeAll = [...before.participantIds.map(nameOf), ...(before.extraParticipants ?? [])];
  const afterAll = [...after.participantIds.map(nameOf), ...(after.extraParticipants ?? [])];
  const added = afterAll.filter((n) => !beforeAll.includes(n));
  const removed = beforeAll.filter((n) => !afterAll.includes(n));
  const parts: string[] = [];
  if (added.length) parts.push(`נוספו: ${added.join(", ")}`);
  if (removed.length) parts.push(`הוסרו: ${removed.join(", ")}`);
  return parts.join(" · ") || "רשימת המשתתפים עודכנה";
}

/**
 * Ends a recurring discussion. If the next cycle hasn't started yet (status "new"
 * after a completed cycle), the series closes now: the last completed cycle is
 * restored as the discussion's final state, so it lands in the archive with its
 * real status. Otherwise the cycle in progress simply becomes the last one.
 */
async function endRecurrence(id: string) {
  const current = state.discussions.find((d) => d.id === id);
  if (!current || current.recurrence === "none") return;
  const ended = buildEvent("edited", "הדיון המחזורי הסתיים");
  const cycles = current.cycles ?? [];
  const last = cycles[cycles.length - 1];
  if (current.status === "new" && last) {
    const next: Discussion = {
      ...current,
      recurrence: "none",
      status: last.status,
      dateWindow: last.dateWindow,
      scheduledWeek: last.scheduledWeek,
      summary: last.summary,
      cycles: cycles.slice(0, -1),
      history: [...last.history, ended],
      updatedAt: new Date().toISOString(),
    };
    await dbPut(next);
    setState((p) => ({ ...p, discussions: p.discussions.map((d) => (d.id === id ? next : d)) }));
    return;
  }
  await upsert({ ...current, recurrence: "none" }, ended);
}

async function changeStatus(id: string, to: DiscussionStatus, by?: string) {
  const current = state.discussions.find((d) => d.id === id);
  if (!current) return;

  const isCycleTerminal =
    current.recurrence !== "none" &&
    (to === "distributed" || (to === "occurred" && !current.requiresSummary));

  if (isCycleTerminal) {
    // Archive the current cycle and open a fresh one
    const nowIso = new Date().toISOString();
    const cycleNumber = (current.cycles?.length ?? 0) + 1;
    const completedCycle: DiscussionCycle = {
      id: uid("cyc-"),
      number: cycleNumber,
      status: to,
      dateWindow: current.dateWindow,
      scheduledWeek: current.scheduledWeek,
      summary: current.summary,
      history: [
        ...current.history,
        buildEvent("status_changed", `סטטוס: ${statusLabelFor(current.status)} ← ${statusLabelFor(to)}`, { from: current.status, to, by }),
      ],
      createdAt: current.createdAt,
      closedAt: nowIso,
    };
    const nextNumber = cycleNumber + 1;
    const next: Discussion = {
      ...current,
      status: "new",
      dateWindow: "this_week",
      scheduledWeek: scheduledWeekForWindow("this_week"),
      summary: undefined,
      cycles: [...(current.cycles ?? []), completedCycle],
      history: [{ id: uid("h-"), kind: "created", at: nowIso, text: `מחזור ${nextNumber} נפתח`, by: currentUserName || undefined }],
      updatedAt: nowIso,
    };
    await dbPut(next);
    setState((p) => ({
      ...p,
      discussions: p.discussions.map((d) => (d.id === next.id ? next : d)),
    }));
  } else {
    await upsert(
      { ...current, status: to },
      buildEvent("status_changed", `סטטוס: ${statusLabelFor(current.status)} ← ${statusLabelFor(to)}`, { from: current.status, to, by })
    );
  }

  if (getNotificationSettings().notifyStatusChange) {
    scheduleNotification(`status:${id}`, () => {
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (!user) return;
        supabase.functions.invoke("notify-status-change", {
          body: { discussionName: current.name, statusLabel: statusLabelFor(to), creatorUserId: user.id },
        }).catch(() => { /* non-critical */ });
      });
    });
  }
}

async function setDateWindow(id: string, w: DateWindow) {
  const current = state.discussions.find((d) => d.id === id);
  if (!current) return;
  if (current.dateWindow === w) return;
  await upsert(
    { ...current, dateWindow: w, scheduledWeek: scheduledWeekForWindow(w) },
    buildEvent("window_changed", `מסגרת זמן: ${WINDOW_LABEL[current.dateWindow]} ← ${WINDOW_LABEL[w]}`, { from: current.dateWindow, to: w })
  );
}

async function removeDiscussion(id: string) {
  cancelNotification(`discussion:${id}`);
  cancelNotification(`status:${id}`);
  cancelNotification(`participants:${id}`);
  await dbDelete(id);
  setState((p) => ({ ...p, discussions: p.discussions.filter((d) => d.id !== id) }));
}

async function addParticipant(p: Omit<Participant, "id">): Promise<Participant> {
  const full: Participant = { ...p, id: uid("p-") };
  await dbPutParticipant(full);
  setState((s) => ({ ...s, participants: [...s.participants, full] }));

  // Notify other users — debounced, same as discussions.
  scheduleNotification(`participant:${full.id}`, () => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      supabase.functions.invoke("notify-participant", {
        body: { participantName: full.name, creatorUserId: user.id },
      }).catch(() => { /* non-critical */ });
    });
  });

  return full;
}

async function updateParticipant(p: Participant): Promise<void> {
  await dbPutParticipant(p);
  setState((s) => ({ ...s, participants: s.participants.map((x) => (x.id === p.id ? p : x)) }));
}

async function removeParticipant(id: string): Promise<void> {
  cancelNotification(`participant:${id}`);
  await deleteParticipantById(id);
  setState((s) => ({ ...s, participants: s.participants.filter((x) => x.id !== id) }));
}

async function addGroup(g: Omit<ParticipantGroup, "id">): Promise<ParticipantGroup> {
  const full: ParticipantGroup = { ...g, id: uid("grp-") };
  await dbPutGroup(full);
  setState((s) => ({ ...s, groups: [...s.groups, full] }));
  return full;
}

async function updateGroup(g: ParticipantGroup): Promise<void> {
  await dbPutGroup(g);
  setState((s) => ({ ...s, groups: s.groups.map((x) => (x.id === g.id ? g : x)) }));
}

async function removeGroup(id: string): Promise<void> {
  await deleteGroupById(id);
  setState((s) => ({ ...s, groups: s.groups.filter((x) => x.id !== id) }));
}

async function addNote(id: string, text: string) {
  const current = state.discussions.find((d) => d.id === id);
  if (!current || !text.trim()) return;
  const trimmed = text.trim();
  const newNotes = current.notes ? `${current.notes}
${trimmed}` : trimmed;
  await upsert({ ...current, notes: newNotes });
}

async function clearAll() {
  await clearAllData();
  await load();
}

function statusLabelFor(s: DiscussionStatus): string {
  const labels: Record<DiscussionStatus, string> = {
    new: "חדש",
    coordinated: "תואם",
    occurred: "התקיים",
    waiting_summary: "מחכה לסיכום",
    waiting_approval: "האם אושר סיכום",
    distributed: "הופץ",
    cancelled: "בוטל",
  };
  return labels[s] ?? s;
}

// ----- public hook -----------------------------------------------------

export function useStore() {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const participantsById = useMemo(() => {
    const m = new Map<string, Participant>();
    snap.participants.forEach((p) => m.set(p.id, p));
    return m;
  }, [snap.participants]);

  const lookupParticipant = useCallback(
    (id: string) => participantsById.get(id),
    [participantsById]
  );

  return {
    loaded: snap.loaded,
    error: snap.error,
    discussions: snap.discussions,
    participants: snap.participants,
    groups: snap.groups,
    lookupParticipant,
    isNewDiscussion,
    createDiscussion,
    updateDiscussion,
    changeStatus,
    endRecurrence,
    setDateWindow,
    removeDiscussion,
    addParticipant,
    updateParticipant,
    removeParticipant,
    addGroup,
    updateGroup,
    removeGroup,
    addNote,
    clearAll,
    reload: load,
  };
}
