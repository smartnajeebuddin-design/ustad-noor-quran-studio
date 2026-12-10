import React, { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
} from "lucide-react";
import type {
  FocusLearningItem,
  MicIssue,
  MicStatus,
  TurnState,
} from "../types/studio";

interface StageFocusCardProps {
  item: FocusLearningItem;
  itemIndex: number;
  totalItems: number;
  turnState: TurnState;
  micStatus: MicStatus;
  micIssue?: MicIssue | null;
  isStreaming: boolean;
  isRecordingVoice: boolean;
  isTranscribingVoice: boolean;
  onEnableMic: () => void;
  onToggleMicRecord: () => void;
  onTeachCurrentItem: (item: FocusLearningItem) => void;
  onSubmitPracticeAttempt: (attemptText: string) => void;
  onNextStepAndTeach: () => void;
  onStepItem: (delta: number) => void;
}

const TURN_STATE_DISPLAY: Record<
  TurnState,
  { label: string; urduHint: string; accentClass: string; icon: React.ReactNode }
> = {
  teacher_speaking: {
    label: "Teacher Speaking · Listen Carefully",
    urduHint: "استاد نور سمجھا رہے ہیں، توجہ سے سنیں",
    accentClass: "text-[#E7C678]",
    icon: <Volume2 className="w-3.5 h-3.5 text-[#E7C678]" />,
  },
  listening_student: {
    label: "Your Turn · Read Aloud or Reply",
    urduHint: "اب آپ پڑھ کر سنائیں یا جواب دیں",
    accentClass: "text-emerald-300",
    icon: <Mic className="w-3.5 h-3.5 text-emerald-300" />,
  },
  correcting_student: {
    label: "Gentle Correction · Practice Same Item",
    urduHint: "اسی سبق کی دوبارہ درست مشق کریں",
    accentClass: "text-amber-300",
    icon: <Sparkles className="w-3.5 h-3.5 text-amber-300" />,
  },
};

export const StageFocusCard: React.FC<StageFocusCardProps> = ({
  item,
  itemIndex,
  totalItems,
  turnState,
  micStatus,
  micIssue = null,
  isStreaming,
  isRecordingVoice,
  isTranscribingVoice,
  onEnableMic,
  onToggleMicRecord,
  onTeachCurrentItem,
  onSubmitPracticeAttempt,
  onNextStepAndTeach,
  onStepItem,
}) => {
  const [practiceText, setPracticeText] = useState("");
  const turnMeta = TURN_STATE_DISPLAY[turnState];
  const isBasic = item.level === "basic";

  const handlePracticeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = practiceText.trim();
    if (!trimmed || isStreaming) return;
    onSubmitPracticeAttempt(trimmed);
    setPracticeText("");
  };

  const handleQuickRepeat = () => {
    if (isStreaming) return;
    onSubmitPracticeAttempt(
      `Ustad Noor, please repeat "${item.title}" (${item.arabicDisplay}) slowly and clearly so I can practice reading aloud.`
    );
  };

  const handleQuickCheckPronunciation = () => {
    if (isStreaming) return;
    if (item.level === "basic") {
      onSubmitPracticeAttempt(
        `I just read "${item.title}" (${item.arabicDisplay}) aloud. Please check my pronunciation and makhraj, tell me how to keep it accurate, or quiz me before moving on.`
      );
    } else if (item.level === "intermediate") {
      onSubmitPracticeAttempt(
        `I just recited "${item.title}" (${item.arabicDisplay}) aloud. Please check my Tajweed rule (${item.phoneticOrRule}) and ask me a quick meaning check.`
      );
    } else {
      onSubmitPracticeAttempt(
        `I reviewed "${item.title}" (${item.arabicDisplay}). Please check my understanding with a short Tafseer reflection question.`
      );
    }
  };

  return (
    <div
      key={item.id}
      className="focus-card-enter rounded-xl bg-[#0D211D]/95 border border-[#E7C678]/30 px-5 py-4 flex flex-col gap-3.5 text-[#F9F7F2]"
    >
      {/* Top Turn State + Step Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-white/10">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
          {turnMeta.icon}
          <span className={turnMeta.accentClass}>{turnMeta.label}</span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <span className="font-urdu text-[13px] text-[#D6D1C4]" dir="rtl">
            {turnMeta.urduHint}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs font-mono-tabular text-[#D6D1C4] mr-1">
            {itemIndex + 1}/{totalItems}
          </span>
          <button
            type="button"
            onClick={() => onStepItem(-1)}
            disabled={itemIndex <= 0 || isStreaming}
            aria-label="Previous focus item"
            className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onStepItem(1)}
            disabled={itemIndex >= totalItems - 1 || isStreaming}
            aria-label="Next focus item"
            className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white transition-colors cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Microphone ON / OFF / DENIED & Exact Diagnostic Prompt Banner */}
      {(micIssue || micStatus === "OFF" || micStatus === "DENIED") && (
        <div className="rounded-lg bg-[#1B1810] border border-amber-400/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-100 flex-1 min-w-[220px]">
            <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="flex flex-col gap-1">
              <span className="font-medium leading-relaxed">
                {micIssue
                  ? micIssue.english
                  : micStatus === "DENIED"
                  ? "Microphone permission is blocked in your browser — allow mic access or use text input below."
                  : "Microphone is off — enable it to read aloud, or type below to practice with voice replies."}
              </span>
              <span
                className="font-urdu text-[13px] text-amber-200/95 text-right leading-[2.1]"
                dir="rtl"
              >
                {micIssue
                  ? micIssue.urdu
                  : "پڑھ کر سنانے کے لیے براہِ کرم مائیکروفون آن کریں، یا نیچے ٹائپ کر کے مشق کریں۔"}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onEnableMic}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E7C678] hover:bg-[#DFBA62] text-[#141D1B] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>{micIssue ? "Retry Mic" : "Enable Microphone"}</span>
          </button>
        </div>
      )}

      {/* Single Focused Learning Item */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <div
          className={`md:col-span-5 flex flex-col items-center justify-center rounded-xl bg-gradient-to-b from-[#0A1E19] to-[#06120F] border border-[#E7C678]/25 px-5 ${
            isBasic ? "py-6" : "py-5"
          }`}
        >
          <span className="text-[11px] font-medium text-[#E7C678] tracking-wide mb-2">
            {item.categoryLabel}
          </span>
          <p
            key={`calligraphy-${item.id}`}
            dir="rtl"
            className={`font-calligraphy arabic-calligraphy-animate text-[#FCF8EE] text-center select-all ${
              isBasic
                ? "text-7xl sm:text-8xl leading-[1.45] py-2"
                : "text-2xl sm:text-[1.7rem] leading-[2.3]"
            }`}
          >
            {item.arabicDisplay}
          </p>
        </div>

        <div className="md:col-span-7 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-white">
              {item.title}
            </h3>
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => onTeachCurrentItem(item)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E7C678] hover:bg-[#DFBA62] disabled:opacity-50 text-[#141D1B] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Teach This Item</span>
            </button>
          </div>

          <p className="text-xs font-medium text-[#E7C678]">
            {item.phoneticOrRule}
          </p>

          <p
            className="font-urdu text-[15px] text-[#F4F0E6] text-right"
            dir="rtl"
          >
            {item.urduGuide}
          </p>
          <p className="text-xs text-[#D6D1C4] leading-relaxed">
            {item.englishGuide}
          </p>
        </div>
      </div>

      {/* Quick One-Click Practice / Reply Actions */}
      <div className="pt-2.5 border-t border-white/10 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isStreaming}
            onClick={handleQuickRepeat}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-45 text-xs font-medium text-[#F4F0E6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#E7C678]" />
            <span>Repeat / Read Aloud</span>
          </button>

          <button
            type="button"
            disabled={isStreaming}
            onClick={handleQuickCheckPronunciation}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F3D34] hover:bg-[#145246] disabled:opacity-45 border border-[#E7C678]/35 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
            <span>I Read It — Check My Pronunciation</span>
          </button>

          <button
            type="button"
            disabled={isStreaming}
            onClick={onNextStepAndTeach}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E7C678] hover:bg-[#DFBA62] disabled:opacity-45 text-xs font-semibold text-[#141D1B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Next Step</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Practice Submission Bar (Voice + Text Reply) */}
        <form
          onSubmit={handlePracticeSubmit}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2"
        >
          <button
            type="button"
            onClick={onToggleMicRecord}
            disabled={isTranscribingVoice || isStreaming}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              isRecordingVoice
                ? "bg-red-600 hover:bg-red-700 text-white"
                : "bg-white/15 hover:bg-white/25 text-white"
            }`}
          >
            {isTranscribingVoice ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Checking voice...</span>
              </>
            ) : isRecordingVoice ? (
              <>
                <MicOff className="w-3.5 h-3.5" />
                <span>Stop &amp; Check</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5 text-[#E7C678]" />
                <span>Mic Recite</span>
              </>
            )}
          </button>

          <input
            type="text"
            value={practiceText}
            onChange={(e) => setPracticeText(e.target.value)}
            placeholder={
              isBasic
                ? "Type how you read this letter or ask Ustad Noor to check..."
                : item.level === "intermediate"
                ? "Type the word meaning or Tajweed rule..."
                : "Type your reflection or Tafseer answer..."
            }
            className="flex-1 min-w-[180px] rounded-lg bg-[#081512] border border-white/15 px-3 py-2 text-xs text-white placeholder:text-[#8FA09B] focus:outline-none focus:border-[#E7C678]"
          />

          <button
            type="submit"
            disabled={!practiceText.trim() || isStreaming}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F3D34] hover:bg-[#145246] disabled:opacity-45 border border-white/15 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Check</span>
          </button>
        </form>
      </div>
    </div>
  );
};
