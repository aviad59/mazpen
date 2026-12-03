/**
 * DEMO MODE ONLY — an in-browser stand-in for the Supabase data API.
 *
 * Wraps the real Supabase client so that:
 *   - `auth.*` stays real (Google login),
 *   - `from("allowed_emails")` stays real (same allowlist as production),
 *   - every other `from(table)` is served from IndexedDB with mock data,
 *   - `functions.invoke` is a no-op (no pushes / edge functions are called),
 *   - `channel(...)` is a local fake realtime (same tab + other tabs).
 *
 * Nothing written in the demo ever reaches the real database, and nothing
 * from the real database (besides the allowlist check) is ever read.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { buildSeed } from "./seed";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

/** Tables that are forwarded to the real backend. Keep this list minimal. */
const REAL_TABLES = new Set(["allowed_emails"]);

const DB_NAME = "mazpen-demo";
const STORE = "tables";
const SEEDED_KEY = "__seeded__";

// ----- IndexedDB persistence ------------------------------------------------

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbReadAll(): Promise<Map<string, unknown>> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const out = new Map<string, unknown>();
    const tx = db.transaction(STORE, "readonly");
    const cursorReq = tx.objectStore(STORE).openCursor();
    cursorReq.onsuccess = () => {
      const c = cursorReq.result;
      if (c) {
        out.set(String(c.key), c.value);
        c.continue();
      }
    };
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbWrite(entries: [string, unknown][], clearFirst = false): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    if (clearFirst) store.clear();
    for (const [k, v] of entries) store.put(v, k);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ----- in-memory state ------------------------------------------------------

let tables: Tables = {};
let ready: Promise<void> | null = null;

function ensureReady(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      try {
        const all = await idbReadAll();
        if (all.get(SEEDED_KEY)) {
          all.delete(SEEDED_KEY);
          tables = Object.fromEntries(all) as Tables;
          return;
        }
      } catch (e) {
        console.warn("[demo] IndexedDB unavailable — demo data will not persist", e);
      }
      tables = buildSeed();
      await persistAll().catch(() => {});
    })();
  }
  return ready;
}

function persistAll(): Promise<void> {
  return idbWrite([...Object.entries(tables), [SEEDED_KEY, true]], true);
}

function persistTable(name: string): Promise<void> {
  return idbWrite([[name, tables[name] ?? []]]).catch((e) => console.warn("[demo] persist failed", e));
}

/** Wipes the demo data and restores the original mock data set. */
export async function resetDemoData(): Promise<void> {
  await ensureReady();
  tables = buildSeed();
  await persistAll();
  for (const t of Object.keys(tables)) notifyTable(t, true);
}

// ----- fake realtime ---------------------------------------------------------

type Listener = { table?: string; cb: (payload: unknown) => void };
const listeners = new Set<Listener>();
let bc: BroadcastChannel | null = null;

function fire(table: string) {
  for (const l of listeners) {
    if (!l.table || l.table === table) {
      try {
        l.cb({ table, eventType: "*" });
      } catch {
        /* ignore */
      }
    }
  }
}

/** Fire local listeners; tell other tabs (call only after the IDB write committed). */
function notifyTable(table: string, broadcast = true) {
  setTimeout(() => fire(table), 0);
  if (broadcast) bc?.postMessage({ table });
}

// Another tab changed something: reload that table from IndexedDB, then fire.
// Initialised lazily from createDemoClient so this module has no top-level
// side effects (keeps it tree-shakeable out of the production build).
function initBroadcast() {
  if (bc || typeof BroadcastChannel === "undefined") return;
  bc = new BroadcastChannel("mazpen-demo");
  bc.onmessage = async (ev: MessageEvent<{ table: string }>) => {
    try {
      const all = await idbReadAll();
      const rows = all.get(ev.data.table);
      if (Array.isArray(rows)) tables[ev.data.table] = rows as Row[];
    } catch {
      /* ignore */
    }
    fire(ev.data.table);
  };
}

function fakeChannel() {
  const mine: Listener[] = [];
  const ch = {
    on(_type: string, filter: { table?: string }, cb: (payload: unknown) => void) {
      const l = { table: filter?.table, cb };
      mine.push(l);
      return ch;
    },
    subscribe() {
      mine.forEach((l) => listeners.add(l));
      return ch;
    },
    unsubscribe() {
      mine.forEach((l) => listeners.delete(l));
      return Promise.resolve("ok");
    },
  };
  return ch;
}

// ----- fake PostgREST query builder ----------------------------------------

type Filter = { col: string; op: "eq" | "neq"; val: unknown };

function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

class MockQuery implements PromiseLike<{ data: unknown; error: null }> {
  private op: "select" | "upsert" | "insert" | "update" | "delete" = "select";
  private columns: string[] | null = null;
  private filters: Filter[] = [];
  private orderBy: { col: string; asc: boolean } | null = null;
  private max: number | null = null;
  private single = false;
  private payload: Row[] = [];
  private conflict = "id";

  constructor(private table: string) {}

  select(cols = "*") {
    if (this.op === "select") {
      const list = cols.split(",").map((c) => c.trim()).filter(Boolean);
      this.columns = list.includes("*") ? null : list;
    }
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    if (opts?.onConflict) this.conflict = opts.onConflict;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.op = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.payload = [patch];
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, val: unknown) {
    this.filters.push({ col, op: "eq", val });
    return this;
  }
  neq(col: string, val: unknown) {
    this.filters.push({ col, op: "neq", val });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, asc: opts?.ascending ?? true };
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }

  private matches(r: Row): boolean {
    return this.filters.every((f) => (f.op === "eq" ? r[f.col] === f.val : r[f.col] !== f.val));
  }

  private async exec(): Promise<{ data: unknown; error: null }> {
    await ensureReady();
    const rows = (tables[this.table] ??= []);

    if (this.op === "select") {
      let out = rows.filter((r) => this.matches(r));
      if (this.orderBy) {
        const { col, asc } = this.orderBy;
        out = [...out].sort((a, b) => {
          const av = a[col] as string | number;
          const bv = b[col] as string | number;
          const c = av < bv ? -1 : av > bv ? 1 : 0;
          return asc ? c : -c;
        });
      }
      if (this.max != null) out = out.slice(0, this.max);
      const cols = this.columns;
      const projected = out.map((r) =>
        cols ? Object.fromEntries(cols.map((c) => [c, r[c] ?? null])) : r
      );
      const data = clone(projected);
      if (this.single) return { data: data[0] ?? null, error: null };
      return { data, error: null };
    }

    if (this.op === "upsert" || this.op === "insert") {
      for (const p of this.payload) {
        const row = clone(p);
        const key = this.conflict;
        const idx = key in row ? rows.findIndex((r) => r[key] === row[key]) : -1;
        if (idx >= 0) rows[idx] = { ...rows[idx], ...row };
        else rows.push(row);
      }
    } else if (this.op === "update") {
      const patch = clone(this.payload[0]);
      tables[this.table] = rows.map((r) => (this.matches(r) ? { ...r, ...patch } : r));
    } else if (this.op === "delete") {
      tables[this.table] = rows.filter((r) => !this.matches(r));
    }

    const table = this.table;
    setTimeout(() => fire(table), 0);
    void persistTable(table).then(() => bc?.postMessage({ table }));
    return { data: null, error: null };
  }

  then<A = { data: unknown; error: null }, B = never>(
    onfulfilled?: ((v: { data: unknown; error: null }) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): Promise<A | B> {
    return this.exec().then(onfulfilled, onrejected);
  }
}

// ----- the wrapped client ---------------------------------------------------

export function createDemoClient(real: SupabaseClient): SupabaseClient {
  initBroadcast();
  void ensureReady();

  const fakeFunctions = {
    invoke: async (name: string) => {
      console.info(`[demo] edge function "${name}" skipped`);
      return { data: null, error: null };
    },
  };

  return new Proxy(real, {
    get(target, prop, receiver) {
      if (prop === "from") {
        return (table: string) =>
          REAL_TABLES.has(table) ? target.from(table) : new MockQuery(table);
      }
      if (prop === "channel") return () => fakeChannel();
      if (prop === "removeChannel" || prop === "removeAllChannels") return async () => "ok";
      if (prop === "functions") return fakeFunctions;
      if (prop === "rpc" || prop === "storage" || prop === "schema") {
        throw new Error(`[demo] supabase.${String(prop)} is not available in demo mode`);
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}
