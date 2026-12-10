import type {
  AvatarMood,
  AyahRef,
  CallViewLayout,
  ParsedMessage,
  ParsedSection,
  PracticeResult,
  StudentLevel,
  TurnState,
} from "../types/studio";

const AYAH_TAG_REGEX = /\[SHOW_AYAH:\s*(\d{1,3})\s*:\s*(\d{1,3})\s*\]/gi;
const VIDEO_TAG_REGEX = /\[SHOW_VIDEO:\s*([a-z0-9_-]+)\s*\]/gi;
const VIEW_TAG_REGEX =
  /\[VIEW:\s*(video_call|ayah_overlay|pip_topic_video|broadcast_stage)\s*\]/gi;
const SCENE_LEGACY_REGEX =
  /\[SCENE:\s*(avatar|ayah_card|topic_video|split_screen)\s*\]/gi;
const MOOD_TAG_REGEX =
  /\[AVATAR_MOOD:\s*(warm_welcoming|attentive_listening|gentle_explaining|serious_reflection|encouraging_smile)\s*\]/gi;
const LEVEL_SET_REGEX = /\[LEVEL_SET:\s*(basic|intermediate|advance)\s*\]/gi;
const TURN_STATE_REGEX =
  /\[TURN_STATE:\s*(teacher_speaking|listening_student|correcting_student)\s*\]/gi;
const PRACTICE_RESULT_REGEX =
  /\[PRACTICE_RESULT:\s*(retry_same|advance_next)\s*\]/gi;
const FOCUS_ITEM_REGEX = /\[FOCUS_ITEM:\s*([a-z0-9_-]+)\s*\]/gi;

// Detects whether text predominantly uses Arabic/Urdu script characters
export function containsUrduOrArabicScript(text: string): boolean {
  const rtlMatches = text.match(
    /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g
  );
  if (!rtlMatches) return false;
  const latinMatches = text.match(/[A-Za-z]/g);
  return rtlMatches.length >= (latinMatches ? latinMatches.length * 0.35 : 3);
}

const LEGACY_SCENE_TO_VIEW: Record<string, CallViewLayout> = {
  avatar: "video_call",
  ayah_card: "ayah_overlay",
  topic_video: "pip_topic_video",
  split_screen: "broadcast_stage",
};

export function parseUstadNoorResponse(rawText: string): ParsedMessage {
  const ayahRefs: AyahRef[] = [];
  const videoSlugs: string[] = [];
  let viewLayout: CallViewLayout | null = null;
  let avatarMood: AvatarMood | null = null;
  let levelSet: StudentLevel | null = null;
  let turnState: TurnState | null = null;
  let practiceResult: PracticeResult | null = null;

  let match: RegExpExecArray | null;
  const ayahRegex = new RegExp(AYAH_TAG_REGEX);
  while ((match = ayahRegex.exec(rawText)) !== null) {
    const surah = Number.parseInt(match[1], 10);
    const ayah = Number.parseInt(match[2], 10);
    if (surah >= 1 && surah <= 114 && ayah >= 1) {
      if (!ayahRefs.some((r) => r.surah === surah && r.ayah === ayah)) {
        ayahRefs.push({ surah, ayah });
      }
    }
  }

  const videoRegex = new RegExp(VIDEO_TAG_REGEX);
  while ((match = videoRegex.exec(rawText)) !== null) {
    const slug = match[1].toLowerCase().trim();
    if (slug && !videoSlugs.includes(slug)) {
      videoSlugs.push(slug);
    }
  }

  const viewRegex = new RegExp(VIEW_TAG_REGEX);
  while ((match = viewRegex.exec(rawText)) !== null) {
    viewLayout = match[1].toLowerCase().trim() as CallViewLayout;
  }

  if (!viewLayout) {
    const legacyRegex = new RegExp(SCENE_LEGACY_REGEX);
    while ((match = legacyRegex.exec(rawText)) !== null) {
      viewLayout = LEGACY_SCENE_TO_VIEW[match[1].toLowerCase().trim()] ?? null;
    }
  }

  const moodRegex = new RegExp(MOOD_TAG_REGEX);
  while ((match = moodRegex.exec(rawText)) !== null) {
    avatarMood = match[1].toLowerCase().trim() as AvatarMood;
  }

  const levelRegex = new RegExp(LEVEL_SET_REGEX);
  while ((match = levelRegex.exec(rawText)) !== null) {
    levelSet = match[1].toLowerCase().trim() as StudentLevel;
  }

  const turnRegex = new RegExp(TURN_STATE_REGEX);
  while ((match = turnRegex.exec(rawText)) !== null) {
    turnState = match[1].toLowerCase().trim() as TurnState;
  }

  const practiceRegex = new RegExp(PRACTICE_RESULT_REGEX);
  while ((match = practiceRegex.exec(rawText)) !== null) {
    practiceResult = match[1].toLowerCase().trim() as PracticeResult;
  }

  // Strip ALL display & control tags from visible prose
  const cleanText = rawText
    .replace(AYAH_TAG_REGEX, "")
    .replace(VIDEO_TAG_REGEX, "")
    .replace(VIEW_TAG_REGEX, "")
    .replace(SCENE_LEGACY_REGEX, "")
    .replace(MOOD_TAG_REGEX, "")
    .replace(LEVEL_SET_REGEX, "")
    .replace(TURN_STATE_REGEX, "")
    .replace(PRACTICE_RESULT_REGEX, "")
    .replace(FOCUS_ITEM_REGEX, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const lines = cleanText.split("\n");
  const sections: ParsedSection[] = [];
  let currentHeading: string | null = null;
  let currentLines: string[] = [];

  const flushSection = () => {
    const body = currentLines.join("\n").trim();
    if (body || currentHeading) {
      sections.push({
        heading: currentHeading,
        body,
        isUrduScript: containsUrduOrArabicScript(body),
      });
    }
    currentLines = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{2,3}\s+(.+)$/);
    if (headingMatch) {
      flushSection();
      currentHeading = headingMatch[1].replace(/\*\*/g, "").trim();
    } else {
      currentLines.push(line);
    }
  }
  flushSection();

  return {
    cleanText,
    sections,
    ayahRefs,
    videoSlugs,
    viewLayout,
    avatarMood,
    levelSet,
    turnState,
    practiceResult,
  };
}
