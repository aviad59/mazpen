/**
 * DEMO MODE ONLY — fictional mock data. All names, roles, phones and topics
 * are invented. Rows are in database (snake_case) shape, because they are
 * served through the mock Supabase client and mapped by the regular repos.
 *
 * Dates are relative to "now", so the dashboard always looks current.
 */

import type { DateWindow, DiscussionStatus, HistoryEvent, Recurrence } from "@/types";
import { scheduledWeekForWindow } from "@/lib/utils";

type Row = Record<string, unknown>;

function daysAgo(n: number, hour = 10): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, (n * 7) % 60, 0, 0);
  return d.toISOString();
}

// ----- participants ---------------------------------------------------------

const P: [id: string, name: string, role: string, unit: string, opts?: { external?: boolean; optional?: boolean; aliases?: string[] }][] = [
  ["p01", "אורי לבנון", 'אל"ם · ראש מצפן', "מצפן", { aliases: ["אורי"] }],
  ["p02", "נועה ברקת", 'סא"ל · סגנית ראש מצפן', "מצפן"],
  ["p03", "יואב שטרן", 'רס"ן · ראש ענף תכנון', "מצפן"],
  ["p04", "מיכל אדרי", 'רס"ן · ראש ענף מודיעין', "מצפן"],
  ["p05", "עידו פרלמן", 'סרן · קצין תכנון', "מצפן"],
  ["p06", "שירה גולן", 'סרן · קצינת מבצעים', "מצפן"],
  ["p07", "דניאל רוזן", 'סגן · קצין מודיעין', "מצפן"],
  ["p08", "תמר אלמוג", 'סמ"ר · מזכירת לשכה', "מצפן", { aliases: ["תמרי"] }],
  ["p09", "אביב כהן", 'רס"ל · מנהל מערכות', "מצפן", { optional: true }],
  ["p10", "גל שפירא", 'סרן · קצינת קשר', "מצפן"],
  ["p11", "רון מזרחי", 'תא"ל · ראש אגף', "אגף התכנון", { external: true }],
  ["p12", "הדס וולך", 'סא"ל · רמ"ח תורה', "אגף התכנון", { external: true }],
  ["p13", "איתי בן דוד", 'רס"ן · ע. רמ"ח', "אגף התכנון", { external: true }],
  ["p14", "ליאור חדד", 'סא"ל · מפקד יחידה', "יחידת שחר", { external: true }],
  ["p15", "ענבל קורן", 'רס"ן · קצינת אג"ם', "יחידת שחר", { external: true }],
  ["p16", "אסף ניר", 'אל"ם · ראש מטה', "פיקוד המרכז", { external: true }],
  ["p17", "יעל טל", 'רס"ן · קצינת מבצעים', "פיקוד המרכז", { external: true }],
  ["p18", "עומר דהן", 'סרן · קצין תיאום', "פיקוד המרכז", { external: true, optional: true }],
  ["p19", "קרן אוחיון", 'סא"ל · ראש תחום לוגיסטיקה', "אגף הלוגיסטיקה", { external: true }],
  ["p20", "בועז רגב", 'רס"ן · קצין תקציבים', "אגף הלוגיסטיקה", { external: true }],
  ["p21", "שני לוי", "יועצת משפטית", "הייעוץ המשפטי", { external: true }],
  ["p22", "נדב אשכנזי", "מהנדס מערכות", "חברת מערכות ע.ת", { external: true, aliases: ["Nadav"] }],
  ["p23", "מאיה פלד", 'סגן · קצינת הדרכה', "מצפן"],
  ["p24", "תומר עזרא", 'רס"ן · ראש ענף טכנולוגיה', "מצפן"],
];

function participants(): Row[] {
  return P.map(([id, name, role, unit, o], i) => ({
    id: `demo-${id}`,
    name,
    role,
    unit,
    phone: `05${i % 5}-${String(1000000 + i * 137531).slice(0, 7)}`,
    aliases: o?.aliases ?? [],
    external: !!o?.external,
    optional: !!o?.optional,
  }));
}

const pid = (n: number) => `demo-p${String(n).padStart(2, "0")}`;

function groups(): Row[] {
  return [
    { id: "demo-g1", name: "פורום ראשי ענפים", participant_ids: [1, 2, 3, 4, 24].map(pid) },
    { id: "demo-g2", name: "צוות תכנון", participant_ids: [3, 5, 6, 23].map(pid) },
    { id: "demo-g3", name: "צוות מודיעין", participant_ids: [4, 7].map(pid) },
    { id: "demo-g4", name: "נציגי פיקוד המרכז", participant_ids: [16, 17, 18].map(pid) },
    { id: "demo-g5", name: "לשכה", participant_ids: [1, 2, 8].map(pid) },
  ];
}

// ----- discussions ------------------------------------------------------------

interface D {
  name: string;
  status: DiscussionStatus;
  window: DateWindow;
  parts: number[];
  leader?: number;
  optional?: number[];
  extra?: string[];
  summary?: boolean;
  substrate?: boolean;
  recurrence?: Recurrence;
  duration?: number;
  notes?: string;
  summaryText?: string;
  important?: boolean;
  bashi?: boolean;
  driving?: boolean;
  large?: boolean;
  age: number; // created N days ago
  participantsChangedDaysAgo?: number;
}

const DISCUSSIONS: D[] = [
  // --- this week ---
  { name: "הערכת מצב שבועית", status: "coordinated", window: "this_week", parts: [1, 2, 3, 4, 24], leader: 1, recurrence: "weekly", duration: 90, age: 40, important: true, notes: "חדר הישיבות הגדול, להכין מצגת עדכון מכל ענף." },
  { name: "סנכרון מול פיקוד המרכז", status: "new", window: "this_week", parts: [2, 6, 16, 17], optional: [18], leader: 2, duration: 60, age: 5, participantsChangedDaysAgo: 1 },
  { name: 'פ"ע תרגיל אביב', status: "coordinated", window: "this_week", parts: [3, 5, 6, 14, 15], substrate: true, duration: 120, age: 12, notes: "מצע יופץ עד יום שלישי." },
  { name: "סקירת תקציב רבעונית", status: "new", window: "this_week", parts: [1, 19, 20, 8], leader: 1, duration: 60, age: 3, bashi: true },
  { name: "פגישת היכרות — מערכת שליטה חדשה", status: "coordinated", window: "this_week", parts: [24, 9, 22], leader: 24, duration: 45, age: 9, driving: true },
  // --- next week ---
  { name: "דיון תורה — עדכון נהלי עבודה", status: "new", window: "next_week", parts: [2, 3, 12, 13, 21], leader: 12, duration: 90, age: 6 },
  { name: "סטטוס פרויקט מפות דיגיטליות", status: "coordinated", window: "next_week", parts: [24, 7, 22], leader: 24, recurrence: "biweekly", duration: 45, age: 30 },
  { name: 'פ"א ממשקי עבודה עם יחידת שחר', status: "new", window: "next_week", parts: [3, 14, 15], substrate: true, duration: 60, age: 2 },
  { name: "כנס מפקדים שנתי — דברי פתיחה", status: "new", window: "next_week", parts: [1, 2, 3, 4], leader: 1, duration: 10, age: 3, large: true, notes: "מגיעים רק לפתיחה." },
  { name: "הכנה לביקור ראש האגף", status: "new", window: "next_week", parts: [1, 2, 8, 11], leader: 1, duration: 30, age: 1, important: true },
  // --- later / in a month ---
  { name: "תכנון שנת עבודה", status: "new", window: "later", parts: [1, 2, 3, 4, 24, 23], leader: 1, duration: 180, age: 14, notes: "לשריין חצי יום, מחוץ לבסיס." },
  { name: "דיון הדרכות והסמכות", status: "new", window: "later", parts: [23, 6, 10], leader: 23, duration: 60, age: 8 },
  { name: "בחינת ספקים — אמצעי קשר", status: "new", window: "in_a_month", parts: [10, 24, 19, 21], leader: 10, duration: 90, age: 4 },
  // --- unspecified ---
  { name: "שיחת משוב חצי־שנתית", status: "new", window: "unspecified", parts: [1, 3], leader: 1, duration: 45, age: 7 },
  { name: "רעיונות לשיפור תהליך הסיכומים", status: "new", window: "unspecified", parts: [8, 5, 6], leader: 8, age: 11, extra: ["נציג מחלקת מחשוב"] },
  // --- post-meeting ---
  { name: "תחקיר תרגיל חורף", status: "waiting_summary", window: "this_week", parts: [1, 3, 5, 6, 14], leader: 3, summary: true, duration: 120, age: 21 },
  { name: "דיון היערכות לוגיסטית", status: "waiting_summary", window: "this_week", parts: [2, 19, 20], leader: 2, summary: true, duration: 60, age: 16 },
  { name: "עדכון תמונת מודיעין", status: "waiting_approval", window: "this_week", parts: [4, 7, 1], leader: 4, summary: true, duration: 60, age: 13, summaryText: "1. הוצגה תמונת המצב העדכנית.\n2. הוחלט להגדיל את תדירות העדכונים לפעמיים בשבוע.\n3. אחריות: מיכל — הפצת תוצר שבועי." },
  { name: "סיכום פרויקט אוטומציה", status: "distributed", window: "this_week", parts: [24, 9, 5], leader: 24, summary: true, duration: 45, age: 25, summaryText: "הפרויקט הושלם. הועבר לתחזוקה שוטפת ע״י אביב." },
  { name: "ישיבת צוות תכנון", status: "occurred", window: "this_week", parts: [3, 5, 6, 23], leader: 3, recurrence: "weekly", duration: 60, age: 35 },
  // --- cancelled ---
  { name: "דיון חירום — תקלת תקשורת", status: "cancelled", window: "this_week", parts: [10, 24, 9], leader: 10, duration: 30, age: 4, notes: "בוטל — התקלה טופלה." },
];

const STATUS_HE: Record<DiscussionStatus, string> = {
  new: "חדש",
  coordinated: "תואם",
  occurred: "התקיים",
  waiting_summary: "מחכה לסיכום",
  waiting_approval: "האם אושר סיכום",
  distributed: "הופץ",
  cancelled: "בוטל",
};

function history(d: D, i: number): HistoryEvent[] {
  const by = ["תמר אלמוג", "נועה ברקת", "אורי לבנון"][i % 3];
  const ev: HistoryEvent[] = [
    { id: `demo-h${i}-0`, kind: "created", at: daysAgo(d.age), by, text: "הדיון נוצר" },
  ];
  if (d.status !== "new") {
    ev.push({
      id: `demo-h${i}-1`,
      kind: "status_changed",
      at: daysAgo(Math.max(0, d.age - 2), 14),
      by,
      text: `הסטטוס שונה ל"${STATUS_HE[d.status]}"`,
    });
  }
  if (d.participantsChangedDaysAgo !== undefined) {
    ev.push({
      id: `demo-h${i}-2`,
      kind: "participants_changed",
      at: daysAgo(d.participantsChangedDaysAgo, 16),
      by: "שירה גולן",
      text: "עודכנה רשימת המשתתפים",
      meta: { participantsChanged: true, byUserId: "demo-u3" },
    });
  }
  return ev;
}

function discussions(): Row[] {
  return DISCUSSIONS.map((d, i) => {
    const h = history(d, i);
    return {
      id: `demo-d${String(i + 1).padStart(2, "0")}`,
      name: d.name,
      status: d.status,
      date_window: d.window,
      scheduled_week: scheduledWeekForWindow(d.window) ?? null,
      participant_ids: d.parts.map(pid),
      extra_participants: d.extra ?? null,
      optional_participant_ids: d.optional ? d.optional.map(pid) : null,
      leader_id: d.leader ? pid(d.leader) : null,
      requires_summary: d.summary ?? false,
      requires_substrate: d.substrate ?? false,
      requires_bashi_review: d.bashi ?? false,
      recurrence: d.recurrence ?? "none",
      duration_minutes: d.duration ?? null,
      notes: d.notes ?? null,
      summary: d.summaryText ?? null,
      driving_time_preference: d.driving ?? false,
      large_event: d.large ?? false,
      important: d.important ?? false,
      cycles: [],
      history: h,
      created_at: daysAgo(d.age),
      updated_at: h[h.length - 1].at,
    };
  });
}

// ----- tasks / requests -------------------------------------------

function tasks(): Row[] {
  // responsible_id must be a real signed-in user (profiles → auth.users), so
  // seeded tasks start unassigned.
  const t: [title: string, desc: string | null, done: boolean, age: number][] = [
    ["להפיץ מצע לפ\"ע תרגיל אביב", "לשלוח לכל המשתתפים עד יום שלישי בצהריים", false, 3],
    ["לשריין חדר לתכנון שנת עבודה", null, false, 5],
    ["לעדכן את רשימת אנשי הקשר של פיקוד המרכז", null, false, 2],
    ["להכין מצגת לביקור ראש האגף", "שקפי פתיחה + תמונת מצב ענפים", false, 1],
    ["לכתוב סיכום תחקיר תרגיל חורף", null, false, 6],
    ["לתאם מועד עם נציג חברת המערכות", null, true, 9],
    ["להזמין כיבוד להערכת המצב", null, true, 12],
    ["לסגור הרשאות למערכת המפות", "בדיקה מול ענף טכנולוגיה", false, 4],
    ["לאסוף משובים מההדרכה האחרונה", null, false, 8],
  ];
  return t.map(([title, description, done, age], i) => ({
    id: `demo-t${i + 1}`,
    title,
    description,
    responsible_id: null,
    done,
    created_at: daysAgo(age),
    updated_at: daysAgo(Math.max(0, age - 1)),
  }));
}

function requests(): Row[] {
  const r: [title: string, who: string, notes: string | null, parts: number[], dur: number | null, status: string, age: number][] = [
    ["עדכון נוהל כניסה לבסיס", "ענבל קורן", "רצוי לפני סוף החודש", [3, 15, 21], 45, "pending", 1],
    ["הצגת מערכת ניטור חדשה", "נדב אשכנזי", null, [24, 9, 22], 60, "pending", 2],
    ["דיון שיבוץ כוח אדם", "קרן אוחיון", "דחוף יחסית", [2, 19], 30, "pending", 0],
    ["סקירת אמצעי הדרכה", "מאיה פלד", null, [23, 6], 45, "approved", 10],
    ["ישיבת היכרות עם צוות חדש", "עומר דהן", null, [17, 18], null, "rejected", 15],
  ];
  return r.map(([title, requester_name, notes, parts, duration_minutes, status, age], i) => ({
    id: `demo-r${i + 1}`,
    title,
    requester_name,
    notes,
    participant_ids: parts.map(pid),
    duration_minutes,
    status,
    created_at: daysAgo(age, 9 + i),
    updated_at: daysAgo(age, 9 + i),
  }));
}

/** Tables the demo seed owns (wiped + refilled on reset). Order matters for inserts. */
export const SEED_TABLES = ["participants", "participant_groups", "discussions", "tasks", "discussion_requests"] as const;

export function buildSeed(): Record<(typeof SEED_TABLES)[number], Row[]> {
  return {
    participants: participants(),
    participant_groups: groups(),
    discussions: discussions(),
    tasks: tasks(),
    discussion_requests: requests(),
  };
}
