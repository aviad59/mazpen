import { supabase } from "./supabaseClient";
import type { DiscussionRequest, RequestStatus } from "@/types";

interface RequestRow {
  id: string;
  title: string;
  requester_name: string;
  notes: string | null;
  participant_ids: string[];
  optional_participant_ids?: string[] | null;
  non_blocking_participant_ids?: string[] | null;
  /** Missing on databases that haven't run the migration yet. */
  extra_participants?: string[] | null;
  duration_minutes: number | null;
  /** Never read back; sent only on insert from the public form. */
  edit_token?: string;
  status: RequestStatus;
  created_at: string;
  updated_at: string;
}

function fromRow(r: RequestRow): DiscussionRequest {
  return {
    id: r.id,
    title: r.title,
    requesterName: r.requester_name,
    notes: r.notes ?? undefined,
    participantIds: r.participant_ids ?? [],
    optionalParticipantIds: r.optional_participant_ids ?? undefined,
    nonBlockingParticipantIds: r.non_blocking_participant_ids ?? undefined,
    extraParticipants: r.extra_participants?.length ? r.extra_participants : undefined,
    durationMinutes: r.duration_minutes ?? undefined,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function toRow(r: DiscussionRequest): RequestRow {
  const row: RequestRow = {
    id: r.id,
    title: r.title,
    requester_name: r.requesterName,
    notes: r.notes ?? null,
    participant_ids: r.participantIds,
    duration_minutes: r.durationMinutes ?? null,
    status: r.status,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
  };
  // Sent only when set, so the public form keeps working on a database that
  // doesn't have these columns yet.
  if (r.optionalParticipantIds !== undefined) row.optional_participant_ids = r.optionalParticipantIds;
  if (r.nonBlockingParticipantIds !== undefined) row.non_blocking_participant_ids = r.nonBlockingParticipantIds;
  // Only send the column when it's set (an empty array clears it), so requests
  // without temporary participants keep working before the migration is run.
  if (r.extraParticipants !== undefined) row.extra_participants = r.extraParticipants;
  if (r.editToken !== undefined) row.edit_token = r.editToken;
  return row;
}

export async function listRequests(): Promise<DiscussionRequest[]> {
  const { data, error } = await supabase
    .from("discussion_requests")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as RequestRow[]).map(fromRow);
}

export async function putRequest(r: DiscussionRequest): Promise<void> {
  const { error } = await supabase.from("discussion_requests").upsert(toRow(r));
  if (error) throw error;
}

export async function deleteRequest(id: string): Promise<void> {
  const { error } = await supabase.from("discussion_requests").delete().eq("id", id);
  if (error) throw error;
}

export async function listParticipantsPublic(): Promise<{ id: string; name: string; role: string | null; unit: string | null }[]> {
  const { data, error } = await supabase
    .from("participants")
    .select("id, name, role, unit")
    .order("name");
  if (error) throw error;
  return data as { id: string; name: string; role: string | null; unit: string | null }[];
}

// ---- Requester self-edit (public form) -------------------------------------
// Anon can't select or update discussion_requests; these go through
// security-definer functions that check the request's edit token
// (supabase/request_editing.sql).

export interface EditableRequest {
  id: string;
  title: string;
  requesterName: string;
  notes?: string;
  participantIds: string[];
  extraParticipants: string[];
  durationMinutes?: number;
  status: RequestStatus;
  createdAt: string;
}

export async function getRequestForEdit(id: string, token: string): Promise<EditableRequest | null> {
  const { data, error } = await supabase.rpc("get_request_for_edit", { p_id: id, p_token: token });
  if (error) throw error;
  const r = (data as RequestRow[] | null)?.[0];
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    requesterName: r.requester_name,
    notes: r.notes ?? undefined,
    participantIds: r.participant_ids ?? [],
    extraParticipants: r.extra_participants ?? [],
    durationMinutes: r.duration_minutes ?? undefined,
    status: r.status,
    createdAt: r.created_at,
  };
}

export async function updateRequestByToken(
  id: string,
  token: string,
  fields: { title: string; requesterName: string; notes?: string; participantIds: string[]; extraParticipants: string[]; durationMinutes?: number }
): Promise<void> {
  const { error } = await supabase.rpc("update_request_by_token", {
    p_id: id,
    p_token: token,
    p_title: fields.title,
    p_requester_name: fields.requesterName,
    p_notes: fields.notes ?? null,
    p_participant_ids: fields.participantIds,
    p_extra_participants: fields.extraParticipants,
    p_duration_minutes: fields.durationMinutes ?? null,
  });
  if (error) throw error;
}
