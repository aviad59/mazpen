import { createClient } from "@supabase/supabase-js";
import { IS_DEMO } from "./isDemo";
import { createDemoClient } from "./demo/mockClient";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

const realClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

/**
 * In demo mode only auth + the allowlist check reach the real backend;
 * all data lives in IndexedDB (see lib/demo/mockClient.ts).
 */
export const supabase = IS_DEMO ? createDemoClient(realClient) : realClient;
