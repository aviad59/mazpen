import { useSyncExternalStore } from "react";
import type { DiscussionRequest } from "@/types";
import { listRequests, putRequest, deleteRequest } from "@/lib/requestsDb";
import { supabase } from "@/lib/supabaseClient";
import { uid } from "@/lib/utils";

interface RequestState {
  requests: DiscussionRequest[];
  loading: boolean;
  error: string | null;
}

let state: RequestState = { requests: [], loading: false, error: null };
const listeners = new Set<() => void>();

function setState(next: Partial<RequestState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

let loadPromise: Promise<void> | null = null;

export async function loadRequestData() {
  if (loadPromise) return loadPromise;
  setState({ loading: true, error: null });
  loadPromise = listRequests()
    .then((requests) => setState({ requests, loading: false }))
    .catch((e) => {
      setState({ loading: false, error: String(e) });
      loadPromise = null;
    });
  return loadPromise;
}

export async function refreshRequests() {
  listRequests()
    .then((requests) => setState({ requests }))
    .catch(() => {});
}

export async function approveRequest(id: string): Promise<void> {
  const r = state.requests.find((x) => x.id === id);
  if (!r) return;
  const updated: DiscussionRequest = { ...r, status: "approved", updatedAt: new Date().toISOString() };
  await putRequest(updated);
  setState({ requests: state.requests.map((x) => (x.id === id ? updated : x)) });
}

export async function rejectRequest(id: string): Promise<void> {
  const r = state.requests.find((x) => x.id === id);
  if (!r) return;
  const updated: DiscussionRequest = { ...r, status: "rejected", updatedAt: new Date().toISOString() };
  await putRequest(updated);
  setState({ requests: state.requests.map((x) => (x.id === id ? updated : x)) });
}

export async function updateRequest(id: string, patch: Partial<Pick<DiscussionRequest, "title" | "notes" | "participantIds" | "optionalParticipantIds" | "nonBlockingParticipantIds" | "extraParticipants" | "requesterName" | "durationMinutes">>): Promise<void> {
  const r = state.requests.find((x) => x.id === id);
  if (!r) return;
  const updated: DiscussionRequest = { ...r, ...patch, updatedAt: new Date().toISOString() };
  await putRequest(updated);
  setState({ requests: state.requests.map((x) => (x.id === id ? updated : x)) });
}

export async function removeRequest(id: string): Promise<void> {
  await deleteRequest(id);
  setState({ requests: state.requests.filter((x) => x.id !== id) });
}

/** Trimmed, de-duplicated names; undefined when there are none. */
function cleanNames(names: string[] | undefined): string[] | undefined {
  const out = [...new Set((names ?? []).map((n) => n.trim()).filter(Boolean))];
  return out.length ? out : undefined;
}

export async function submitDiscussionRequest(input: {
  title: string;
  requesterName: string;
  notes?: string;
  participantIds: string[];
  optionalParticipantIds?: string[];
  nonBlockingParticipantIds?: string[];
  extraParticipants?: string[];
  durationMinutes?: number;
  /** Public form: give the request a secret so the requester can edit it later. */
  withEditToken?: boolean;
}): Promise<{ id: string; editToken?: string }> {
  const now = new Date().toISOString();
  const r: DiscussionRequest = {
    id: uid("req-"),
    title: input.title.trim(),
    requesterName: input.requesterName.trim(),
    notes: input.notes?.trim() || undefined,
    participantIds: input.participantIds,
    optionalParticipantIds: input.optionalParticipantIds?.length ? input.optionalParticipantIds : undefined,
    nonBlockingParticipantIds: input.nonBlockingParticipantIds?.length ? input.nonBlockingParticipantIds : undefined,
    extraParticipants: cleanNames(input.extraParticipants),
    durationMinutes: input.durationMinutes,
    editToken: input.withEditToken ? crypto.randomUUID() + crypto.randomUUID() : undefined,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
  await putRequest(r);

  // Push "new request" to the team. The function reads the request from the
  // database itself and notifies at most once per request, so this call can't
  // be used to send arbitrary text. Non-critical: never block the form.
  await supabase.functions
    .invoke("notify-new-request", { body: { requestId: r.id } })
    .catch(() => { /* non-critical */ });

  return { id: r.id, editToken: r.editToken };
}

supabase
  .channel("discussion_requests_changes")
  .on("postgres_changes", { event: "*", schema: "public", table: "discussion_requests" }, () => {
    void refreshRequests();
  })
  .subscribe();

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot() {
  return state;
}

export function useRequestStore() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
