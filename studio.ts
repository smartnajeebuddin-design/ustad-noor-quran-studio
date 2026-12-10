export type AccessMode = "student_demo" | "student_paid" | "admin_studio";

export type MicStatus = "ON" | "OFF" | "DENIED";

export type MicErrorKind =
  | "permission_denied"
  | "not_found"
  | "not_readable"
  | "sandbox_restricted"
  | "unsupported"
  | "unknown";

export interface MicIssue {
  kind: MicErrorKind;
  english: string;
  urdu: string;
}

export type StudentLevel = "basic" | "intermediate" | "advance";

export type TurnState =
  | "teacher_speaking"
  | "listening_student"
  | "correcting_student";

export type PracticeResult = "retry_same" | "advance_next";

export type CallViewLayout =
  | "video_call"
  | "ayah_overlay"
  | "pip_topic_video"
  | "broadcast_stage";

export type AvatarMood =
  | "warm_welcoming"
  | "attentive_listening"
  | "gentle_explaining"
  | "serious_reflection"
  | "encouraging_smile";

export type LanguageScript = "urdu" | "roman_urdu" | "bilingual";

export type ActiveTab = "studio" | "broadcast" | "index" | "notes";

export interface AyahRef {
  surah: number;
  ayah: number;
}

export interface AyahData {
  surahNumber: number;
  ayahNumber: number;
  surahNameArabic: string;
  surahNameEnglish: string;
  surahNameTranslation: string;
  revelationType: string;
  arabicText: string;
  englishTranslation: string;
  urduTranslation: string;
  audioUrl: string | null;
}

export interface TopicScene {
  slug: string;
  titleEnglish: string;
  titleUrdu: string;
  subtitle: string;
  imagePath: string;
  suggestedAyah: AyahRef;
  keyPoints: string[];
  urduReflection: string;
}

export interface CurriculumLesson {
  label: string;
  subtitle: string;
  prompt: string;
  ayah: AyahRef;
  videoSlug: string;
}

export interface FocusLearningItem {
  id: string;
  level: StudentLevel;
  categoryLabel: string;
  arabicDisplay: string;
  title: string;
  phoneticOrRule: string;
  urduGuide: string;
  englishGuide: string;
  practicePrompt: string;
  ayahRef: AyahRef | null;
  videoSlug: string;
}

export interface ParsedSection {
  heading: string | null;
  body: string;
  isUrduScript: boolean;
}

export interface ParsedMessage {
  cleanText: string;
  sections: ParsedSection[];
  ayahRefs: AyahRef[];
  videoSlugs: string[];
  viewLayout: CallViewLayout | null;
  avatarMood: AvatarMood | null;
  levelSet: StudentLevel | null;
  turnState: TurnState | null;
  practiceResult: PracticeResult | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  isStreaming?: boolean;
}

export interface SavedNote {
  id: string;
  title: string;
  content: string;
  ayahRef: AyahRef | null;
  videoSlug: string | null;
  createdAt: number;
}

export interface SurahSummary {
  number: number;
  nameArabic: string;
  nameEnglish: string;
  meaning: string;
  ayahCount: number;
}
