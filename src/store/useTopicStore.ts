/**
 * Shared topic settings (topic list + manual per-discussion choices) for the stats page.
 * Stored as one row (`id = 'default'`) of `topic_settings` — see supabase/topics.sql.
 * If that table doesn't exist yet, the built-in defaults are used read-only.
 */
import { useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabaseClient";
import { DEFAULT_CONFIG, OTHER_KEY, sanitizeConfig, type TopicConfig, type TopicDef } from "@/lib/topics";

const ROW_ID = "default";

type Status = "idle" | "loading" | "ready" | "missing_table" | "error";

interface TopicState {
  config: TopicConfig;
  status: Status;
  error: string | null;
}

let state: TopicState = { config: DEFAULT_CONFIG, status: "idle", error: null };
const listeners = new Set<() => void>();

function setState(next: Partial<TopicState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function isMissingTable(e: { code?: string; message?: string }): boolean {
  return (
    e.code === "42P01" ||
    e.code === "PGRST205" ||
    /does not exist|could not find the table/i.test(e.message ?? "")
  );
}

async function fetchConfig(): Promise<TopicConfig> {
  const { data, error } = await supabase.from("topic_settings").select("data").eq("id", ROW_ID).maybeSingle();
  if (error) throw error;
  return data ? sanitizeConfig(data.data) : DEFAULT_CONFIG;
}

export async function loadTopicSettings() {
  if (state.status === "loading") return;
  setState({ status: "loading", error: null });
  try {
    setState({ config: await fetchConfig(), status: "ready" });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (isMissingTable(err)) setState({ status: "missing_table", config: DEFAULT_CONFIG });
    else setState({ status: "error", error: err.message ?? String(e) });
  }
}

/** Read the latest row, apply `mutate`, write it back — so concurrent users don't wipe each other's picks. */
async function update(mutate: (c: TopicConfig) => TopicConfig) {
  if (state.status === "missing_table") throw new Error("טבלת topic_settings לא קיימת — יש להריץ את supabase/topics.sql");
  const prev = state.config;
  setState({ config: mutate(prev) }); // optimistic
  try {
    const latest = mutate(await fetchConfig());
    const { error } = await supabase
      .from("topic_settings")
      .upsert({ id: ROW_ID, data: latest, updated_at: new Date().toISOString() });
    if (error) throw error;
    setState({ config: latest, status: "ready" });
  } catch (e) {
    setState({ config: prev });
    throw e;
  }
}

/** Put a discussion under `topicKey`; `null` returns it to automatic detection. */
export function setDiscussionTopic(discussionId: string, topicKey: string | null) {
  return update((c) => {
    const overrides = { ...c.overrides };
    if (topicKey === null) delete overrides[discussionId];
    else overrides[discussionId] = topicKey;
    return { ...c, overrides };
  });
}

/** Replace the topic list. Manual choices pointing at a removed topic go back to automatic. */
export function saveTopics(topics: TopicDef[]) {
  return update((c) => {
    const keys = new Set(topics.map((t) => t.key));
    const overrides = Object.fromEntries(
      Object.entries(c.overrides).filter(([, k]) => k === OTHER_KEY || keys.has(k))
    );
    return { topics, overrides };
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useTopicStore() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
