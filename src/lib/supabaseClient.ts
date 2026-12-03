import { createClient } from "@supabase/supabase-js";
import { IS_DEMO } from "./isDemo";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

/** Production Supabase project ref. A demo build must never talk to it. */
const PROD_PROJECT_REF = "jclzockxzooqonfxfznq";

if (IS_DEMO && SUPABASE_URL?.includes(PROD_PROJECT_REF)) {
  const msg =
    "Demo build is configured with the PRODUCTION Supabase project. " +
    "Set VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY to the demo project.";
  document.body.innerHTML = `<pre dir="ltr" style="padding:24px;color:#b91c1c;white-space:pre-wrap">${msg}</pre>`;
  throw new Error(msg);
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});
