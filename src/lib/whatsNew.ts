/**
 * "What's new since your last visit" — per device (localStorage).
 *
 * On each app entry we compare the current data with a snapshot from the
 * previous visit (time + known participant ids) and list what other people
 * changed: new discussions, new participants, participant changes and
 * status changes. The baseline of the last shown summary is kept so the user
 * can re-open it from settings after dismissing it by accident.
 */
import { useSyncExternalStore } from "react";
import type { Discussion, DiscussionStatus, Participant } from "@/types";

const STORAGE_KEY = "mazpen_whats_new";

interface Baseline {
  /** ISO time of the visit the changes are counted from. */
  since: string;
  knownParticipantIds: string[];
}

interface Stored {
  enabled: boolean;
  /** Snapshot of the latest visit — the baseline for the next one. */
  current?: Baseline;
  /** Baseline of the last summary shown — used by "show again". */
  lastShown?: Baseline;
}

function load(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: true };
    return { enabled: true, ...(JSON.parse(raw) as Partial<Stored>) };
  } catch {
    return { enabled: true };
  }
}

let stored: Stored = load();
const listeners = new Set<() => void>();

function save(next: Stored) {
  stored = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // localStorage unavailable — the popup just won't remember visits
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useWhatsNewSettings() {
  const snap = useSyncExternalStore(subscribe, () => stored, () => stored);
  return {
    enabled: snap.enabled,
    canShowAgain: !!snap.lastShown,
    setEnabled: (v: boolean) => save({ ...stored, enabled: v }),
  };
}

export interface StatusChange {
  discussion: Discussion;
  to: DiscussionStatus;
}

export interface WhatsNew {
  since: string;
  newDiscussions: Discussion[];
  newParticipants: Participant[];
  participantsChanged: Discussion[];
  statusChanged: StatusChange[];
}

export function isEmpty(w: WhatsNew): boolean {
  return (
    w.newDiscussions.length === 0 &&
    w.newParticipants.length === 0 &&
    w.participantsChanged.length === 0 &&
    w.statusChanged.length === 0
  );
}

interface Me {
  userId: string | null;
  name: string;
}

function compute(base: Baseline, discussions: Discussion[], participants: Participant[], me: Me): WhatsNew {
  const since = base.since;
  const notMe = (by?: string, byUserId?: unknown) =>
    !(me.userId && byUserId === me.userId) && !(me.name && by === me.name);

  const newDiscussions: Discussion[] = [];
  const participantsChanged: Discussion[] = [];
  const statusChanged: StatusChange[] = [];

  for (const d of discussions) {
    if (d.createdAt > since) {
      const created = d.history.find((h) => h.kind === "created");
      if (notMe(created?.by) && notMe(created?.meta?.approvedBy as string | undefined)) newDiscussions.push(d);
      continue; // a new discussion's later edits are already covered by "new"
    }
    const recent = d.history.filter((h) => h.at > since && notMe(h.by, h.meta?.byUserId));
    if (recent.some((h) => h.meta?.participantsChanged)) participantsChanged.push(d);
    const lastStatus = [...recent].reverse().find((h) => h.kind === "status_changed");
    if (lastStatus) statusChanged.push({ discussion: d, to: (lastStatus.meta?.to as DiscussionStatus) ?? d.status });
  }

  const known = new Set(base.knownParticipantIds);
  const newParticipants = participants.filter((p) => !known.has(p.id));

  const byNewest = (a: Discussion, b: Discussion) => (a.updatedAt < b.updatedAt ? 1 : -1);
  newDiscussions.sort(byNewest);
  participantsChanged.sort(byNewest);
  statusChanged.sort((a, b) => byNewest(a.discussion, b.discussion));

  return { since, newDiscussions, newParticipants, participantsChanged, statusChanged };
}

/**
 * Called on app entry. Advances the visit snapshot and returns what changed
 * since the previous visit, or null when the popup should not show
 * (disabled, first visit on this device, or nothing new).
 */
export function checkOnEntry(discussions: Discussion[], participants: Participant[], me: Me): WhatsNew | null {
  const now: Baseline = { since: new Date().toISOString(), knownParticipantIds: participants.map((p) => p.id) };
  const prev = stored.current;
  if (!prev) {
    save({ ...stored, current: now }); // first visit: nothing to compare with yet
    return null;
  }
  const result = compute(prev, discussions, participants, me);
  const empty = isEmpty(result);
  save({ ...stored, current: now, lastShown: empty ? stored.lastShown : prev });
  return stored.enabled && !empty ? result : null;
}

/** Re-computes the last summary shown (for "show again" in settings). */
export function lastSummary(discussions: Discussion[], participants: Participant[], me: Me): WhatsNew | null {
  return stored.lastShown ? compute(stored.lastShown, discussions, participants, me) : null;
}
