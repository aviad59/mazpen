/**
 * Topic classification for the statistics page.
 *
 * Discussions have no "topic" field. The topic comes from, in order:
 *  1. a manual choice made on the stats page (stored in `topic_settings.overrides`);
 *  2. a "sure" keyword of some topic in the name;
 *  3. a "guess" keyword of some topic in the name;
 *  4. otherwise "אחר".
 * Topics (name + keywords) are editable on the stats page and shared through the
 * `topic_settings` table; DEFAULT_TOPICS is used until someone saves their own.
 *
 * Keyword syntax: plain text = the name contains it; a leading `^` = the name starts
 * with it as a whole word (e.g. `^פ"א`). Quote variants (״ ׳ ' ”) are treated alike.
 */
import type { Discussion } from "@/types";

export type Confidence = "manual" | "sure" | "guess" | "none";

export interface TopicDef {
  key: string;
  label: string;
  /** Unambiguous keywords. */
  sure: string[];
  /** Loose keywords — matches are flagged as a guess. */
  guess: string[];
  /** Discussions marked "אירוע גדול" belong here for sure. */
  matchLargeEvent?: boolean;
}

export interface TopicConfig {
  topics: TopicDef[];
  /** discussionId → topic key ("other" = deliberately אחר). */
  overrides: Record<string, string>;
}

export interface TopicMatch {
  key: string;
  label: string;
  confidence: Confidence;
}

export const OTHER_KEY = "other";
export const OTHER_LABEL = "אחר";

export const DEFAULT_TOPICS: TopicDef[] = [
  { key: "pa", label: 'פ"א', sure: ['^פ"א', "^פא"], guess: [] },
  { key: "pe", label: 'פ"ע', sure: ['^פ"ע', "^פע", "פגישת עבודה"], guess: [] },
  { key: "info_factory", label: "מפעל מידע מבצעי", sure: ["מפעל מידע", 'ממ"מ'], guess: ["מפעל"] },
  { key: "situation", label: "הערכת מצב", sure: ["הערכת מצב", 'הע"מ'], guess: ["תמונת מצב"] },
  { key: "debrief", label: "תחקיר", sure: ["תחקיר"], guess: ["לקחים"] },
  { key: "large_event", label: "כנס / אירוע גדול", sure: [], guess: ["כנס", "טקס", "אירוע"], matchLargeEvent: true },
  { key: "intel", label: "מודיעין", sure: [], guess: ["מודיעין", 'מד"ס'] },
  { key: "doctrine", label: "תורה ונהלים", sure: [], guess: ["תורה", "נוהל", "נהלי", "נהלים", 'פק"ל', 'תו"ל'] },
  {
    key: "planning",
    label: "תכנון והיערכות",
    sure: [],
    guess: ["תכנון", "תוכנית", "תכנית", "היערכות", "הכנה", "תרגיל", 'תר"ש', "שנת עבודה"],
  },
  { key: "status", label: "סטטוס ועדכונים", sure: [], guess: ["סטטוס", "עדכון", "סנכרון", "סיכום פרויקט", "מעקב"] },
  { key: "resources", label: "תקציב, לוגיסטיקה ורכש", sure: [], guess: ["תקציב", "לוגיסט", "ספקים", "רכש", "אמצעי"] },
  {
    key: "people",
    label: "כוח אדם והדרכה",
    sure: [],
    guess: ["משוב", "היכרות", "ראיון", "שיחת", "הדרכ", "הסמכ", 'כ"א', "כוח אדם"],
  },
  { key: "forum", label: "ישיבות צוות ופורומים", sure: [], guess: ["ישיבת", "ישיבה", "פורום", "צוות"] },
];

export const DEFAULT_CONFIG: TopicConfig = { topics: DEFAULT_TOPICS, overrides: {} };

/** Unify all quote / geresh / gershayim variants to a plain `"`, collapse spaces. */
export function normalizeName(name: string): string {
  return name
    .replace(/[״"”“'׳’`]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function keywordMatches(name: string, raw: string): boolean {
  const kw = normalizeName(raw);
  if (!kw) return false;
  if (kw.startsWith("^")) {
    const p = kw.slice(1).trim();
    if (!p || !name.startsWith(p)) return false;
    const next = name.charAt(p.length);
    return next === "" || next === " " || next === "-" || next === "—" || next === ":";
  }
  return name.includes(kw);
}

export function topicLabel(config: TopicConfig, key: string): string {
  if (key === OTHER_KEY) return OTHER_LABEL;
  return config.topics.find((t) => t.key === key)?.label ?? OTHER_LABEL;
}

/** Topic from the name alone (ignores manual choices) — a `sure` match anywhere beats a guess. */
export function autoTopic(d: Discussion, topics: TopicDef[]): TopicMatch {
  const n = normalizeName(d.name);
  for (const t of topics) {
    if ((t.matchLargeEvent && d.largeEvent) || t.sure.some((k) => keywordMatches(n, k)))
      return { key: t.key, label: t.label, confidence: "sure" };
  }
  for (const t of topics) {
    if (t.guess.some((k) => keywordMatches(n, k))) return { key: t.key, label: t.label, confidence: "guess" };
  }
  return { key: OTHER_KEY, label: OTHER_LABEL, confidence: "none" };
}

export function classifyTopic(d: Discussion, config: TopicConfig): TopicMatch {
  const o = config.overrides[d.id];
  if (o && (o === OTHER_KEY || config.topics.some((t) => t.key === o))) {
    return { key: o, label: topicLabel(config, o), confidence: "manual" };
  }
  return autoTopic(d, config.topics);
}

/** Accept whatever is stored, falling back to defaults for anything malformed. */
export function sanitizeConfig(raw: unknown): TopicConfig {
  const r = (raw ?? {}) as Partial<TopicConfig>;
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const topics = Array.isArray(r.topics)
    ? r.topics
        .filter((t): t is TopicDef => !!t && typeof t.key === "string" && typeof t.label === "string")
        .map((t) => ({ key: t.key, label: t.label, sure: strs(t.sure), guess: strs(t.guess), matchLargeEvent: !!t.matchLargeEvent }))
    : DEFAULT_TOPICS;
  const overrides: Record<string, string> = {};
  if (r.overrides && typeof r.overrides === "object") {
    for (const [k, v] of Object.entries(r.overrides)) if (typeof v === "string") overrides[k] = v;
  }
  return { topics, overrides };
}
