/**
 * Topic classification for the statistics page.
 *
 * Discussions have no explicit "topic" field, so the topic is inferred from the
 * discussion name (and a couple of flags). Rules are checked in order — the first
 * match wins — so put the more specific rules first. Anything that matches nothing
 * lands in "אחר". To add / tweak a topic, edit TOPIC_RULES below.
 *
 * Each rule has `sure` patterns (unambiguous — e.g. the name starts with פ"א) and
 * `guess` patterns (a loose keyword that usually means this topic). Guessed matches
 * are listed separately on the stats page so they can be checked.
 */
import type { Discussion } from "@/types";

export type Confidence = "sure" | "guess" | "none";

export interface TopicRule {
  key: string;
  label: string;
  sure?: (name: string, d: Discussion) => boolean;
  guess?: (name: string, d: Discussion) => boolean;
}

export interface TopicMatch {
  key: string;
  label: string;
  confidence: Confidence;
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

export const OTHER_TOPIC = { key: "other", label: "אחר" };

export const TOPIC_RULES: TopicRule[] = [
  {
    key: "pa",
    label: 'פ"א',
    sure: (n) => startsWord(n, 'פ"א', "פא"),
  },
  {
    key: "pe",
    label: 'פ"ע',
    sure: (n) => startsWord(n, 'פ"ע', "פע") || has(n, "פגישת עבודה"),
  },
  {
    key: "info_factory",
    label: "מפעל מידע מבצעי",
    sure: (n) => has(n, "מפעל מידע", 'ממ"מ'),
    guess: (n) => has(n, "מפעל"),
  },
  {
    key: "situation",
    label: "הערכת מצב",
    sure: (n) => has(n, "הערכת מצב", 'הע"מ'),
    guess: (n) => has(n, "תמונת מצב"),
  },
  {
    key: "debrief",
    label: "תחקיר",
    sure: (n) => has(n, "תחקיר"),
    guess: (n) => has(n, "לקחים"),
  },
  {
    key: "large_event",
    label: "כנס / אירוע גדול",
    sure: (_n, d) => !!d.largeEvent,
    guess: (n) => has(n, "כנס", "טקס", "אירוע"),
  },
  {
    key: "intel",
    label: "מודיעין",
    guess: (n) => has(n, "מודיעין", 'מד"ס'),
  },
  {
    key: "doctrine",
    label: "תורה ונהלים",
    guess: (n) => has(n, "תורה", "נוהל", "נהלי", "נהלים", 'פק"ל', 'תו"ל'),
  },
  {
    key: "planning",
    label: "תכנון והיערכות",
    guess: (n) => has(n, "תכנון", "תוכנית", "תכנית", "היערכות", "הכנה", "תרגיל", 'תר"ש', "שנת עבודה"),
  },
  {
    key: "status",
    label: "סטטוס ועדכונים",
    guess: (n) => has(n, "סטטוס", "עדכון", "סנכרון", "סיכום פרויקט", "מעקב"),
  },
  {
    key: "resources",
    label: "תקציב, לוגיסטיקה ורכש",
    guess: (n) => has(n, "תקציב", "לוגיסט", "ספקים", "רכש", "אמצעי"),
  },
  {
    key: "people",
    label: "כוח אדם והדרכה",
    guess: (n) => has(n, "משוב", "היכרות", "ראיון", "שיחת", "הדרכ", "הסמכ", 'כ"א', "כוח אדם"),
  },
  {
    key: "forum",
    label: "ישיבות צוות ופורומים",
    guess: (n) => has(n, "ישיבת", "ישיבה", "פורום", "צוות"),
  },
];

/**
 * A `sure` match anywhere beats a guess, so e.g. "תחקיר ... מודיעין" is a sure תחקיר
 * even though a looser rule might have matched it first.
 */
export function classifyTopic(d: Discussion): TopicMatch {
  const n = normalizeName(d.name);
  for (const r of TOPIC_RULES) {
    if (r.sure?.(n, d)) return { key: r.key, label: r.label, confidence: "sure" };
  }
  for (const r of TOPIC_RULES) {
    if (r.guess?.(n, d)) return { key: r.key, label: r.label, confidence: "guess" };
  }
  return { ...OTHER_TOPIC, confidence: "none" };
}
