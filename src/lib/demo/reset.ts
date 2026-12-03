/**
 * DEMO MODE ONLY — wipes the demo Supabase project's data and refills it with
 * the mock data set. Only ever called when IS_DEMO is true, and the demo
 * build points at the separate demo Supabase project, never at production.
 */

import { supabase } from "@/lib/supabaseClient";
import { IS_DEMO } from "@/lib/isDemo";
import { buildSeed, SEED_TABLES } from "./seed";

export async function resetDemoData(): Promise<void> {
  if (!IS_DEMO) throw new Error("resetDemoData is only available in the demo build");
  const seed = buildSeed();

  // Delete in reverse dependency order, then insert in order.
  for (const table of [...SEED_TABLES].reverse()) {
    const { error } = await supabase.from(table).delete().neq("id", "");
    if (error) throw error;
  }
  for (const table of SEED_TABLES) {
    const { error } = await supabase.from(table).insert(seed[table]);
    if (error) throw error;
  }
}
