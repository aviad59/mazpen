/**
 * Topic classification for the statistics page.
 *
 * Discussions have no explicit "topic" field, so the topic is inferred from the
 * discussion name (and a couple of flags). Rules are checked in order — the first
 * match wins — so put the more specific rules first. Anything that matches nothing
 * lands in "אחר". To add / tweak a topic, edit TOPIC_RULES below.
 */
import type { Discussion } from "@/types";

export interface TopicRule {
  key: string;
  label: string;
  /** Tailwind classes for the bar colour. */
  color: string;
  match: (name: string, d: Discussion) => boolean;
}

/** Unify all quote / geresh / gershayim variants to a plain `"`, collapse spaces. */
export function normalizeName(name: string): string {
  return name
    .replace(/[״"”“'׳’`]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** Starts with `prefix` as a whole word (optionally with abbreviation quotes). */
function startsWord(name: string, ...prefixes: string[]): boolean {
  return prefixes.some((p) => {
    if (!name.startsWith(p)) return false;
    const next = name.charAt(p.length);
    return next === "" || next === " " || next === "-" || next === "—" || next === ":";
  });
}

function has(name: string, ...words: string[]): boolean {
  return words.some((w) => name.includes(w));
}

export const OTHER_TOPIC = { key: "other", label: "אחר", color: "bg-slate-400" };

export const TOPIC_RULES: TopicRule[] = [
  {
    key: "pa",
    label: 'פ"א',
    color: "bg-sky-500",
    match: (n) => startsWord(n, 'פ"א', "פא"),
  },
  {
    key: "pe",
    label: 'פ"ע',
    color: "bg-indigo-500",
    match: (n) => startsWord(n, 'פ"ע', "פע") || has(n, "פגישת עבודה"),
  },
  {
    key: "info_factory",
    label: "מפעל מידע מבצעי",
    color: "bg-emerald-500",
    match: (n) => has(n, "מפעל מידע", 'ממ"מ', "מפעל"),
  },
  {
    key: "situation",
    label: "הערכת מצב",
    color: "bg-rose-500",
    match: (n) => has(n, "הערכת מצב", 'הע"מ', "תמונת מצב"),
  },
  {
    key: "debrief",
    label: "תחקיר",
    color: "bg-orange-500",
    match: (n) => has(n, "תחקיר", "הפקת לקחים", "לקחים"),
  },
  {
    key: "large_event",
    label: "כנס / אירוע גדול",
    color: "bg-fuchsia-500",
    match: (n, d) => !!d.largeEvent || has(n, "כנס", "טקס", "אירוע"),
  },
  {
    key: "intel",
    label: "מודיעין",
    color: "bg-violet-500",
    match: (n) => has(n, "מודיעין", 'מד"ס'),
  },
  {
    key: "doctrine",
    label: "תורה ונהלים",
    color: "bg-teal-500",
    match: (n) => has(n, "תורה", "נוהל", "נהלי", "נהלים", 'פק"ל', "תו\"ל"),
  },
  {
    key: "planning",
    label: "תכנון והיערכות",
    color: "bg-amber-500",
    match: (n) => has(n, "תכנון", "תוכנית", "תכנית", "היערכות", "הכנה", "תרגיל", 'תר"ש', "שנת עבודה"),
  },
  {
    key: "status",
    label: "סטטוס ועדכונים",
    color: "bg-cyan-500",
    match: (n) => has(n, "סטטוס", "עדכון", "סנכרון", "סיכום פרויקט", "מעקב"),
  },
  {
    key: "resources",
    label: "תקציב, לוגיסטיקה ורכש",
    color: "bg-lime-600",
    match: (n) => has(n, "תקציב", "לוגיסט", "ספקים", "רכש", "אמצעי"),
  },
  {
    key: "people",
    label: "כוח אדם והדרכה",
    color: "bg-pink-500",
    match: (n) => has(n, "משוב", "היכרות", "ראיון", "שיחת", "הדרכ", "הסמכ", 'כ"א', "כוח אדם"),
  },
  {
    key: "forum",
    label: "ישיבות צוות ופורומים",
    color: "bg-blue-400",
    match: (n) => has(n, "ישיבת", "ישיבה", "פורום", "צוות"),
  },
];

export function classifyTopic(d: Discussion): { key: string; label: string; color: string } {
  const n = normalizeName(d.name);
  for (const r of TOPIC_RULES) {
    if (r.match(n, d)) return r;
  }
  return OTHER_TOPIC;
}
