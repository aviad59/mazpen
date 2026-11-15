/**
 * "Participants changed" alerts.
 *
 * When a user changes a discussion's participants, the history event is
 * tagged with `meta.participantsChanged` and the changer's user id. Every
 * OTHER user sees that discussion highlighted in red until they open it.
 *
 * "Seen" state is per device (localStorage) and keyed by the history event id,
 * so it does not depend on clocks being in sync between devices.
 */
import { useSyncExternalStore } from "react";
import { supabase } from "./supabaseClient";
import type { Discussion, HistoryEvent } from "@/types";

const STORAGE_KEY = "mazpen_participants_change_seen";

let currentUserId: string | null = null;
supabase.auth.onAuthStateChange((_event, session) => {
  const next = session?.user?.id ?? null;
  if (next !== currentUserId) {
    currentUserId = next;
    emit();
  }
});

export function getCurrentUserId(): string | null {
  return currentUserId;
}

function loadSeen(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

let seen: Record<string, string> = loadSeen();
let version = 0;
const listeners = new Set<() => void>();

function emit() {
  version++;
  listeners.forEach((l) => l());
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seen));
  } catch {
    // localStorage unavailable -- the highlight just won't persist
  }
}

/** True when the participant sets differ (order-insensitive). */
export function participantsDiffer(
  before: Pick<Discussion, "participantIds" | "extraParticipants" | "optionalParticipantIds">,
  after: Partial<Pick<Discussion, "participantIds" | "extraParticipants" | "optionalParticipantIds">>
): boolean {
  const same = (a: string[] = [], b: string[] = []) => {
    if (a.length !== b.length) return false;
    const s = new Set(a);
    return b.every((x) => s.has(x));
  };
  if (after.participantIds !== undefined && !same(before.participantIds, after.participantIds)) return true;
  if ("extraParticipants" in after && !same(before.extraParticipants, after.extraParticipants)) return true;
  if ("optionalParticipantIds" in after && !same(before.optionalParticipantIds, after.optionalParticipantIds)) return true;
  return false;
}

function lastParticipantsChange(d: Discussion): HistoryEvent | undefined {
  for (let i = d.history.length - 1; i >= 0; i--) {
    if (d.history[i].meta?.participantsChanged) return d.history[i];
  }
  return undefined;
}

/** Should this discussion be shown in red for the current user? */
export function hasUnseenParticipantsChange(d: Discussion): boolean {
  const evt = lastParticipantsChange(d);
  if (!evt) return false;
  if (currentUserId && evt.meta?.byUserId === currentUserId) return false; // my own change
  return seen[d.id] !== evt.id;
}

/** Clears the red highlight for this discussion (called when it is opened). */
export function markParticipantsChangeSeen(d: Discussion) {
  const evt = lastParticipantsChange(d);
  if (!evt || seen[d.id] === evt.id) return;
  seen = { ...seen, [d.id]: evt.id };
  persist();
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Re-renders the caller whenever seen state or the signed-in user changes. */
export function useParticipantChangeAlerts() {
  useSyncExternalStore(subscribe, () => version, () => version);
  return { hasUnseenParticipantsChange, markParticipantsChangeSeen };
}
