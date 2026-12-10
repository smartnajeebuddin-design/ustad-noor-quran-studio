import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Bookmark,
  CheckCircle2,
  Film,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  RotateCcw,
  Send,
  Smile,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import type {
  AccessMode,
  AvatarMood,
  AyahRef,
  CallViewLayout,
  ChatMessage,
  LanguageScript,
  StudentLevel,
} from "../types/studio";
import { parseUstadNoorResponse } from "../utils/tagParser";
import { speakTtsExclusive, stopAllStudioAudio } from "../utils/audioPlayer";
import { usePacedText } from "../utils/usePacedText";

interface TeacherConsoleProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  error: string | null;
  accessMode: AccessMode;
  isAdminAuthenticated: boolean;
  studentLevel: StudentLevel;
  creditsRemaining: number;
  callSecondsLeft: number;
  languageScript: LanguageScript;
  onAccessModeChange: (mode: AccessMode) => void;
  onStudentLevelChange: (level: StudentLevel) => void;
  onLanguageChange: (lang: LanguageScript) => void;
  onOpenSubscriptionModal: () => void;
  onActivateSubscription: () => void;
  onResetDemoQuota: () => void;
  onSendMessage: (text: string) => void;
  onActivateAyah: (ref: AyahRef) => void;
  onActivateVideo: (slug: string) => void;
  onActivateView: (view: CallViewLayout) => void;
  onActivateMood: (mood: AvatarMood) => void;
  onAudioPlayStart?: () => void;
  onAudioPlayEnd?: () => void;
  onSaveNote: (
    message: ChatMessage,
    ayahRef: AyahRef | null,
    videoSlug: string | null
  ) => void;
}

const LEVEL_PROMPTS: Record<StudentLevel, string[]> = {
  basic: [
    "Basic Qaida aur Huroof-e-Tahajji shuru karein",
    "Zabar, Zer, Pesh aur Makharij sikhayein",
    "Surah Al-Fatihah aahista parhna sikhayein",
  ],
  intermediate: [
    "Ghunnah aur Idgham ke tajweed rules samjhayein",
    "Is ayat ka lafzi tarjuma aur tajweed check karein",
    "Explain in Roman Urdu please",
  ],
  advance: [
    "Is ayat ki gehri tafseer aur pas-e-manzar samjhayein",
    "Asbab-e-Nuzul aur daily life application batayein",
    "Explain linguistic nuances in Urdu & English",
  ],
};

const ADMIN_PROMPTS = [
  "Produce today's YouTube Tafseer episode on Sabar (2:153)",
  "Create a daily broadcast script on Quran as Guidance (2:2)",
  "Prepare an MP4 video package on Allah's Mercy (39:53)",
];

const LEVEL_LABELS: Record<StudentLevel, string> = {
  basic: "Basic · Qaida",
  intermediate: "Intermediate · Tajweed",
  advance: "Advance · Tafseer",
};

const VIEW_LABELS: Record<CallViewLayout, string> = {
  video_call: "Video Call",
  ayah_overlay: "Ayah Overlay",
  pip_topic_video: "Topic PiP",
  broadcast_stage: "Broadcast Stage",
};

const MOOD_LABELS: Record<AvatarMood, string> = {
  warm_welcoming: "Warm Welcoming",
  attentive_listening: "Attentive Listening",
  gentle_explaining: "Gentle Explaining",
  serious_reflection: "Serious Reflection",
  encouraging_smile: "Encouraging Smile",
};

function formatSeconds(s: number): string {
  const m = Math.floor(Math.max(0, s) / 60);
  const rem = Math.max(0, s) % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

export const TeacherConsole: React.FC<TeacherConsoleProps> = ({
  messages,
  isStreaming,
  error,
  accessMode,
  isAdminAuthenticated,
  studentLevel,
  creditsRemaining,
  callSecondsLeft,
  languageScript,
  onAccessModeChange,
  onStudentLevelChange,
  onLanguageChange,
  onOpenSubscriptionModal,
  onActivateSubscription,
  onResetDemoQuota,
  onSendMessage,
  onActivateAyah,
  onActivateVideo,
  onActivateView,
  onActivateMood,
  onAudioPlayStart,
  onAudioPlayEnd,
  onSaveNote,
}) => {
  const [input, setInput] = useState("");
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const onAudioPlayStartRef = useRef(onAudioPlayStart);
  const onAudioPlayEndRef = useRef(onAudioPlayEnd);

  useEffect(() => {
    onAudioPlayStartRef.current = onAudioPlayStart;
    onAudioPlayEndRef.current = onAudioPlayEnd;
  }, [onAudioPlayStart, onAudioPlayEnd]);

  const lastMessage = messages[messages.length - 1];
  const latestAssistantId =
    lastMessage?.role === "assistant" ? lastMessage.id : null;
  const rawLatestAssistant =
    lastMessage?.role === "assistant" ? lastMessage.content : "";
  const pacedLatestContent = usePacedText(
    rawLatestAssistant,
    Boolean(latestAssistantId && isStreaming),
    3,
    38
  );

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isStreaming]);

  useEffect(() => {
    return () => {
      stopAllStudioAudio();
      onAudioPlayEndRef.current?.();
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    onSendMessage(trimmed);
    setInput("");
  };

  const handlePlayTts = async (message: ChatMessage) => {
    if (playingMessageId === message.id) {
      stopAllStudioAudio();
      setPlayingMessageId(null);
      onAudioPlayEndRef.current?.();
      return;
    }

    setTtsError(null);
    setLoadingTtsId(message.id);

    const started = await speakTtsExclusive({
      text: message.content,
      voiceName: "Charon",
      kind: "tts_message",
      ownerKey: message.id,
      onStart: () => {
        setLoadingTtsId(null);
        setPlayingMessageId(message.id);
        onAudioPlayStartRef.current?.();
      },
      onEnd: () => {
        setPlayingMessageId((curr) => (curr === message.id ? null : curr));
        setLoadingTtsId((curr) => (curr === message.id ? null : curr));
        onAudioPlayEndRef.current?.();
      },
      onError: (msg) => {
        setLoadingTtsId((curr) => (curr === message.id ? null : curr));
        setPlayingMessageId((curr) => (curr === message.id ? null : curr));
        setTtsError(msg);
      },
    });

    if (!started) {
      setLoadingTtsId((curr) => (curr === message.id ? null : curr));
    }
  };

  const demoExhausted =
    accessMode === "student_demo" &&
    (creditsRemaining === 0 || callSecondsLeft === 0);

  const promptsToShow =
    accessMode === "admin_studio"
      ? ADMIN_PROMPTS
      : LEVEL_PROMPTS[studentLevel];

  return (
    <aside className="flex flex-col h-[710px] lg:h-[780px] bg-white rounded-2xl border border-[#141D1B]/10 overflow-hidden">
      {/* Console Header & 3-Tier Access Controls */}
      <div className="px-5 py-4 border-b border-[#141D1B]/10 bg-[#FAF8F4] flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#141D1B]">
              Ustad Noor
            </h2>
            <p className="text-xs text-[#5A6764]">
              {accessMode === "admin_studio"
                ? "Broadcast & Video Producer"
                : accessMode === "student_paid"
                ? "Monthly Subscriber · Unlimited Live Calls"
                : "Free Demo Call · Personal Quran Teacher"}
            </p>
          </div>

          {accessMode === "student_demo" && (
            <div className="flex items-center gap-2 text-xs text-[#141D1B]">
              <span className="font-mono-tabular font-medium">
                {creditsRemaining} credits
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular font-medium">
                {formatSeconds(callSecondsLeft)} call left
              </span>
              <button
                type="button"
                onClick={onOpenSubscriptionModal}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0F3D34] text-white text-[11px] font-medium hover:bg-[#0B2E27] transition-colors cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-[#E7C678]" />
                <span>Monthly Plan</span>
              </button>
              {demoExhausted && (
                <button
                  type="button"
                  onClick={onResetDemoQuota}
                  className="text-[#5A6764] hover:text-[#141D1B] underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          )}

          {accessMode === "student_paid" && (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F3D34]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Unlimited Active</span>
            </div>
          )}
        </div>

        {/* Access Mode Segmented Switcher */}
        <div
          className="grid grid-cols-3 gap-1 p-1 bg-[#EAE6DC] rounded-lg"
          role="group"
          aria-label="Access mode"
        >
          <button
            type="button"
            onClick={() => onAccessModeChange("student_demo")}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
              accessMode === "student_demo"
                ? "bg-white text-[#141D1B] shadow-xs"
                : "text-[#4A5754] hover:text-[#141D1B]"
            }`}
          >
            Student Demo
          </button>
          <button
            type="button"
            onClick={() => onAccessModeChange("student_paid")}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
              accessMode === "student_paid"
                ? "bg-white text-[#141D1B] shadow-xs"
                : "text-[#4A5754] hover:text-[#141D1B]"
            }`}
          >
            Paid Plan
          </button>
          <button
            type="button"
            onClick={() => onAccessModeChange("admin_studio")}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
              accessMode === "admin_studio"
                ? "bg-[#0F3D34] text-white shadow-xs"
                : "text-[#4A5754] hover:text-[#141D1B]"
            }`}
          >
            {!isAdminAuthenticated && <Lock className="w-3 h-3 shrink-0" />}
            <span>Admin Studio</span>
          </button>
        </div>

        {/* Language / Script Selector */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-[#5A6764]">
            Instruction Language
          </span>
          <div
            className="inline-flex items-center gap-1 p-1 bg-[#EAE6DC] rounded-lg"
            role="group"
            aria-label="Language script"
          >
            <button
              type="button"
              onClick={() => onLanguageChange("urdu")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                languageScript === "urdu"
                  ? "bg-white text-[#141D1B] shadow-xs"
                  : "text-[#4A5754] hover:text-[#141D1B]"
              }`}
            >
              اردو Script
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange("roman_urdu")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                languageScript === "roman_urdu"
                  ? "bg-white text-[#141D1B] shadow-xs"
                  : "text-[#4A5754] hover:text-[#141D1B]"
              }`}
            >
              Roman Urdu
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange("bilingual")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                languageScript === "bilingual"
                  ? "bg-white text-[#141D1B] shadow-xs"
                  : "text-[#4A5754] hover:text-[#141D1B]"
              }`}
            >
              Urdu + English
            </button>
          </div>
        </div>

        {/* Quran Curriculum Level Selector */}
        {accessMode !== "admin_studio" && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#5A6764]">
              Student Level
            </span>
            <div
              className="inline-flex items-center gap-1 p-1 bg-[#EAE6DC] rounded-lg"
              role="group"
              aria-label="Quran curriculum level"
            >
              <button
                type="button"
                onClick={() => onStudentLevelChange("basic")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studentLevel === "basic"
                    ? "bg-white text-[#141D1B] shadow-xs"
                    : "text-[#4A5754] hover:text-[#141D1B]"
                }`}
              >
                Basic
              </button>
              <button
                type="button"
                onClick={() => onStudentLevelChange("intermediate")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studentLevel === "intermediate"
                    ? "bg-white text-[#141D1B] shadow-xs"
                    : "text-[#4A5754] hover:text-[#141D1B]"
                }`}
              >
                Intermediate
              </button>
              <button
                type="button"
                onClick={() => onStudentLevelChange("advance")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studentLevel === "advance"
                    ? "bg-white text-[#141D1B] shadow-xs"
                    : "text-[#4A5754] hover:text-[#141D1B]"
                }`}
              >
                Advance
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto studio-scroll px-5 py-5 flex flex-col gap-5">
        {messages.map((msg) => {
          if (msg.role === "user") {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#0F3D34] text-white px-4 py-3 text-sm leading-relaxed">
                  <p>{msg.content}</p>
                </div>
              </div>
            );
          }

          const effectiveContent =
            msg.id === latestAssistantId && isStreaming
              ? pacedLatestContent
              : msg.content;
          const parsed = parseUstadNoorResponse(effectiveContent);
          const primaryAyah = parsed.ayahRefs[0] ?? null;
          const primaryVideo = parsed.videoSlugs[0] ?? null;

          return (
            <div
              key={msg.id}
              className="flex flex-col gap-3 pb-4 border-b border-[#141D1B]/8 last:border-b-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F3D34]">
                  Ustad Noor
                </span>
                {!msg.isStreaming && msg.content.trim().length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePlayTts(msg)}
                      disabled={loadingTtsId === msg.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#4A5754] hover:text-[#141D1B] hover:bg-[#F2EFE8] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {loadingTtsId === msg.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : playingMessageId === msg.id ? (
                        <Square className="w-3 h-3 fill-current" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {playingMessageId === msg.id ? "Stop Voice" : "Listen"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSaveNote(msg, primaryAyah, primaryVideo)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#4A5754] hover:text-[#141D1B] hover:bg-[#F2EFE8] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>Save Note</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Structured Sections */}
              <div className="flex flex-col gap-3.5">
                {parsed.sections.map((section, idx) => (
                  <div key={idx} className="paced-fade-in flex flex-col gap-1.5">
                    {section.heading && (
                      <h4 className="text-xs font-semibold text-[#8C6825] tracking-wide">
                        {section.heading}
                      </h4>
                    )}
                    {section.body && (
                      <div
                        dir={section.isUrduScript ? "rtl" : "ltr"}
                        className={`text-[#141D1B] whitespace-pre-wrap ${
                          section.isUrduScript
                            ? "font-urdu text-[15px] text-right"
                            : "text-sm leading-relaxed text-left"
                        }`}
                      >
                        {section.body.replace(/\*\*/g, "")}
                      </div>
                    )}
                  </div>
                ))}
                {msg.isStreaming && (
                  <span className="text-xs text-[#5A6764]">
                    Ustad Noor is responding...
                  </span>
                )}
              </div>

              {/* Extracted Stage, Level, Practice Result, Mood & View Cues */}
              {(parsed.ayahRefs.length > 0 ||
                parsed.videoSlugs.length > 0 ||
                parsed.viewLayout ||
                parsed.avatarMood ||
                parsed.levelSet ||
                parsed.practiceResult) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {parsed.practiceResult === "retry_same" && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300/60 text-xs font-medium text-amber-900">
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Practice Same Item</span>
                    </span>
                  )}
                  {parsed.practiceResult === "advance_next" && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300/60 text-xs font-medium text-emerald-900">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mastered · Advanced Next</span>
                    </span>
                  )}
                  {parsed.levelSet && (
                    <button
                      type="button"
                      onClick={() => onStudentLevelChange(parsed.levelSet!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F4] border border-[#141D1B]/12 hover:border-[#0F3D34] text-xs font-medium text-[#0F3D34] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                      <span>{LEVEL_LABELS[parsed.levelSet]}</span>
                    </button>
                  )}
                  {parsed.ayahRefs.map((ref) => (
                    <button
                      key={`${ref.surah}:${ref.ayah}`}
                      type="button"
                      onClick={() => onActivateAyah(ref)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F4] border border-[#141D1B]/12 hover:border-[#0F3D34] text-xs font-medium text-[#0F3D34] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>
                        Ayah{" "}
                        <span className="font-mono-tabular">
                          {ref.surah}:{ref.ayah}
                        </span>
                      </span>
                    </button>
                  ))}
                  {parsed.videoSlugs.map((slug) => (
                    <button
                      key={slug}
                      type="button"
                      onClick={() => onActivateVideo(slug)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F4] border border-[#141D1B]/12 hover:border-[#8C6825] text-xs font-medium text-[#8C6825] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Clip: {slug.replace(/_/g, " ")}</span>
                    </button>
                  ))}
                  {parsed.viewLayout && (
                    <button
                      type="button"
                      onClick={() => onActivateView(parsed.viewLayout!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F4] border border-[#141D1B]/12 hover:border-[#141D1B] text-xs font-medium text-[#141D1B] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>View: {VIEW_LABELS[parsed.viewLayout]}</span>
                    </button>
                  )}
                  {parsed.avatarMood && (
                    <button
                      type="button"
                      onClick={() => onActivateMood(parsed.avatarMood!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F4] border border-[#141D1B]/12 hover:border-[#141D1B] text-xs font-medium text-[#4A5754] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Smile className="w-3.5 h-3.5" />
                      <span>{MOOD_LABELS[parsed.avatarMood]}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Monthly Subscription Upgrade Prompt when Demo Quota Exhausted */}
        {demoExhausted && (
          <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#8C6825]/35 flex flex-col gap-3">
            <div>
              <h4 className="text-sm font-semibold text-[#141D1B]">
                Free Demo Limit Reached
              </h4>
              <p className="text-xs text-[#4A5754] mt-1">
                Subscribe to the Monthly Plan for unlimited 1-on-1 live video
                calls with Ustad Noor, tajweed coaching, and saved tafseer notes.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onActivateSubscription}
                className="px-4 py-2 rounded-lg bg-[#0F3D34] text-white text-xs font-medium hover:bg-[#0B2E27] transition-colors whitespace-nowrap cursor-pointer"
              >
                Activate Monthly Plan
              </button>
              <button
                type="button"
                onClick={onResetDemoQuota}
                className="px-3 py-2 rounded-lg text-xs font-medium text-[#4A5754] hover:text-[#141D1B] transition-colors whitespace-nowrap cursor-pointer"
              >
                Reset Trial Quota
              </button>
            </div>
          </div>
        )}

        {(error || ttsError) && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
            {error || ttsError}
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Prompt Composer */}
      <div className="px-5 py-4 border-t border-[#141D1B]/10 bg-[#FAF8F4] flex flex-col gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {promptsToShow.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isStreaming}
              onClick={() => onSendMessage(prompt)}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#141D1B]/10 hover:border-[#0F3D34]/40 text-xs text-[#4A5754] hover:text-[#141D1B] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            rows={2}
            placeholder={
              accessMode === "admin_studio"
                ? "Enter today's YouTube Live or MP4 broadcast topic..."
                : "Type or use Speak on the video call to talk with Ustad Noor..."
            }
            className="flex-1 resize-none rounded-xl bg-white border border-[#141D1B]/15 px-3.5 py-2.5 text-sm text-[#141D1B] placeholder:text-[#7D8885] focus:outline-none focus:border-[#0F3D34]"
          />
          <button
            type="submit"
            disabled={!input.trim() || isStreaming}
            aria-label="Send message to Ustad Noor"
            className="h-11 px-4 rounded-xl bg-[#0F3D34] text-white text-sm font-medium hover:bg-[#0B2E27] disabled:opacity-45 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isStreaming ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>{accessMode === "admin_studio" ? "Produce" : "Send"}</span>
          </button>
        </form>
      </div>
    </aside>
  );
};
