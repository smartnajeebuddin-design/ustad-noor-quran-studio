import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Phone,
  PhoneOff,
  PictureInPicture2,
  Play,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  AccessMode,
  AvatarMood,
  AyahData,
  AyahRef,
  CallViewLayout,
  CurriculumLesson,
  FocusLearningItem,
  MicIssue,
  MicStatus,
  StudentLevel,
  TopicScene,
  TurnState,
} from "../types/studio";
import { CURRICULUM_LESSONS, STUDIO_BACKDROP_IMAGE } from "../data/studioCatalog";
import {
  TeacherStageAvatar,
  type AvatarStreamSessionInfo,
} from "./TeacherStageAvatar";
import { StageFocusCard } from "./StageFocusCard";
import { playAudioExclusive, stopAllStudioAudio } from "../utils/audioPlayer";
import { usePacedText } from "../utils/usePacedText";
import { containsUrduOrArabicScript } from "../utils/tagParser";

interface BroadcastStageProps {
  activeAyah: AyahData | null;
  ayahLoading: boolean;
  ayahError: string | null;
  activeTopic: TopicScene;
  viewLayout: CallViewLayout;
  onViewLayoutChange: (view: CallViewLayout) => void;
  avatarMood: AvatarMood;
  isUstadSpeaking: boolean;
  isCallActive: boolean;
  micStatus: MicStatus;
  micIssue?: MicIssue | null;
  studentLevel: StudentLevel;
  callSecondsLeft: number;
  callElapsedSeconds: number;
  isRecordingVoice: boolean;
  isTranscribingVoice: boolean;
  autoSpeak: boolean;
  onAvatarStreamChange?: (session: AvatarStreamSessionInfo) => void;
  onToggleCall: () => void;
  onToggleMicStatus: () => void;
  onToggleMicRecord: () => void;
  onToggleAutoSpeak: () => void;
  onSelectAyah: (ref: AyahRef) => void;
  onSelectQuickLesson: (lesson: CurriculumLesson) => void;
  onBookmarkAyah: (ayah: AyahData) => void;
  accessMode: AccessMode;
  latestCaption: string;
  shouldPaceCaption?: boolean;
  currentFocusItem: FocusLearningItem;
  focusItemIndex: number;
  totalFocusItems: number;
  turnState: TurnState;
  isStreaming: boolean;
  onEnableMic: () => void;
  onTeachFocusItem: (item: FocusLearningItem) => void;
  onSubmitPracticeAttempt: (attemptText: string) => void;
  onNextStepAndTeach: () => void;
  onStepFocusItem: (delta: number) => void;
  onOpenSubscriptionModal?: () => void;
  onExportBroadcastVideo?: () => void;
  onDownloadScriptPackage?: () => void;
  isExportingVideo?: boolean;
  exportStatus?: string | null;
}

const MOOD_LABELS: Record<AvatarMood, string> = {
  warm_welcoming: "Warm & Welcoming",
  attentive_listening: "Attentive Listening",
  gentle_explaining: "Gentle Explaining",
  serious_reflection: "Deep Reflection",
  encouraging_smile: "Encouraging",
};

function formatTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const BroadcastStage: React.FC<BroadcastStageProps> = ({
  activeAyah,
  ayahLoading,
  ayahError,
  activeTopic,
  viewLayout,
  onViewLayoutChange,
  avatarMood,
  isUstadSpeaking,
  isCallActive,
  micStatus,
  micIssue = null,
  studentLevel,
  callSecondsLeft,
  callElapsedSeconds,
  isRecordingVoice,
  isTranscribingVoice,
  autoSpeak,
  onAvatarStreamChange,
  onToggleCall,
  onToggleMicStatus,
  onToggleMicRecord,
  onToggleAutoSpeak,
  onSelectAyah,
  onSelectQuickLesson,
  onBookmarkAyah,
  accessMode,
  latestCaption,
  shouldPaceCaption = false,
  currentFocusItem,
  focusItemIndex,
  totalFocusItems,
  turnState,
  isStreaming,
  onEnableMic,
  onTeachFocusItem,
  onSubmitPracticeAttempt,
  onNextStepAndTeach,
  onStepFocusItem,
  onOpenSubscriptionModal,
  onExportBroadcastVideo,
  onDownloadScriptPackage,
  isExportingVideo = false,
  exportStatus = null,
}) => {
  const selfVideoRef = useRef<HTMLVideoElement | null>(null);
  const selfStreamRef = useRef<MediaStream | null>(null);

  const [isPlayingRecitation, setIsPlayingRecitation] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const pacedCaption = usePacedText(
    latestCaption,
    accessMode !== "admin_studio" && (isStreaming || shouldPaceCaption)
  );
  const captionIsUrdu = containsUrduOrArabicScript(pacedCaption || latestCaption);

  useEffect(() => {
    setImgError(false);
  }, [activeTopic.imagePath, viewLayout]);

  useEffect(() => {
    if (isPlayingRecitation) {
      stopAllStudioAudio();
      setIsPlayingRecitation(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAyah?.surahNumber, activeAyah?.ayahNumber]);

  useEffect(() => {
    return () => {
      if (selfStreamRef.current) {
        selfStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const toggleStudentCamera = async () => {
    setCameraError(null);
    if (isCameraOn) {
      if (selfStreamRef.current) {
        selfStreamRef.current.getTracks().forEach((t) => t.stop());
        selfStreamRef.current = null;
      }
      if (selfVideoRef.current) {
        selfVideoRef.current.srcObject = null;
      }
      setIsCameraOn(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      selfStreamRef.current = stream;
      setIsCameraOn(true);
      window.setTimeout(() => {
        if (selfVideoRef.current) {
          selfVideoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setCameraError("Camera access unavailable in this browser.");
    }
  };

  const toggleRecitation = () => {
    if (!activeAyah?.audioUrl) return;
    if (isPlayingRecitation) {
      stopAllStudioAudio();
      setIsPlayingRecitation(false);
      return;
    }

    void playAudioExclusive({
      src: activeAyah.audioUrl,
      kind: "tilawat",
      ownerKey: `${activeAyah.surahNumber}:${activeAyah.ayahNumber}`,
      onStart: () => setIsPlayingRecitation(true),
      onEnd: () => setIsPlayingRecitation(false),
    });
  };

  const handleStepAyah = (delta: number) => {
    if (!activeAyah) return;
    const nextAyah = Math.max(1, activeAyah.ayahNumber + delta);
    onSelectAyah({ surah: activeAyah.surahNumber, ayah: nextAyah });
  };

  const backgroundSrc =
    viewLayout === "video_call"
      ? STUDIO_BACKDROP_IMAGE
      : imgError
      ? STUDIO_BACKDROP_IMAGE
      : activeTopic.imagePath;

  const displayTimer =
    accessMode === "student_demo"
      ? `Demo Session ${formatTime(callSecondsLeft)}`
      : isCallActive
      ? `Voice Session ${formatTime(callElapsedSeconds)}`
      : "Voice Classroom Ready";

  const levelDisplay =
    studentLevel === "basic"
      ? "Basic · Qaida"
      : studentLevel === "intermediate"
      ? "Intermediate · Tajweed"
      : "Advance · Tafseer";

  const lessonsForLevel = CURRICULUM_LESSONS[studentLevel];

  return (
    <section className="flex flex-col gap-6">
      {/* Stage Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium text-[#4A5754]">
          <span>
            {accessMode === "admin_studio"
              ? "Live Broadcast & MP4 Stage"
              : "Voice & Visual Classroom"}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular text-[#141D1B]">
            {displayTimer}
          </span>
          <span aria-hidden="true">·</span>
          <span>{levelDisplay}</span>
          <span aria-hidden="true">·</span>
          <span>
            Mic: {micStatus === "ON" ? "On" : micStatus === "DENIED" ? "Blocked" : "Off"}
          </span>
        </div>

        {/* 4-Layout Switcher ([VIEW: video_call | ayah_overlay | pip_topic_video | broadcast_stage]) */}
        <div
          className="inline-flex items-center gap-1 p-1 bg-[#EFECE4] rounded-lg overflow-x-auto max-w-full"
          role="group"
          aria-label="Video call and broadcast layout"
        >
          <button
            type="button"
            onClick={() => onViewLayoutChange("video_call")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewLayout === "video_call"
                ? "bg-white text-[#141D1B] shadow-xs"
                : "text-[#4A5754] hover:text-[#141D1B]"
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>Teacher Stage</span>
          </button>
          <button
            type="button"
            onClick={() => onViewLayoutChange("ayah_overlay")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewLayout === "ayah_overlay"
                ? "bg-white text-[#141D1B] shadow-xs"
                : "text-[#4A5754] hover:text-[#141D1B]"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Ayah Overlay</span>
          </button>
          <button
            type="button"
            onClick={() => onViewLayoutChange("pip_topic_video")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewLayout === "pip_topic_video"
                ? "bg-white text-[#141D1B] shadow-xs"
                : "text-[#4A5754] hover:text-[#141D1B]"
            }`}
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
            <span>Topic PiP</span>
          </button>
          <button
            type="button"
            onClick={() => onViewLayoutChange("broadcast_stage")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewLayout === "broadcast_stage"
                ? "bg-white text-[#141D1B] shadow-xs"
                : "text-[#4A5754] hover:text-[#141D1B]"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Broadcast</span>
          </button>
        </div>
      </div>

      {/* Main Studio Monitor with Top Realistic Human Teacher Stage */}
      <div className="relative overflow-hidden rounded-2xl bg-[#0D1B18] text-[#F9F7F2] border border-[#141D1B]/15 shadow-sm">
        <div className="relative flex flex-col">
          {/* Top Call Status Strip */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 px-6 py-3 bg-[#081210] border-b border-white/10">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#D6D1C4]">
              <span className="font-medium text-[#E7C678]">
                {viewLayout === "video_call"
                  ? "Ustad Noor · Live Teacher Stage"
                  : activeTopic.titleEnglish}
              </span>
              {activeAyah && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{activeAyah.surahNameEnglish}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    {activeAyah.surahNumber}:{activeAyah.ayahNumber}
                  </span>
                </>
              )}
              {isUstadSpeaking && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#E7C678] font-medium">
                    Ustad Noor Speaking
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeAyah && (
                <>
                  <button
                    type="button"
                    onClick={() => handleStepAyah(-1)}
                    disabled={activeAyah.ayahNumber <= 1 || ayahLoading}
                    aria-label="Previous Ayah"
                    className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepAyah(1)}
                    disabled={ayahLoading}
                    aria-label="Next Ayah"
                    className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onBookmarkAyah(activeAyah)}
                    aria-label="Save Ayah to Notes"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>Save Ayah</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Active Live Classroom Stage vs Admin Broadcast Stage */}
          {accessMode !== "admin_studio" ? (
            <>
              {/* Dedicated 1-on-1 Classroom Header: Teacher Stage + Paced Spoken Guidance */}
              <div className="relative grid grid-cols-1 md:grid-cols-12 bg-[#091512] border-b border-white/10">
                <div className="md:col-span-6 relative">
                  <TeacherStageAvatar
                    avatarMood={avatarMood}
                    isSpeaking={isUstadSpeaking}
                    isListening={
                      isRecordingVoice || avatarMood === "attentive_listening"
                    }
                    compact
                    onStreamSessionChange={onAvatarStreamChange}
                  />
                  {isCameraOn && (
                    <div className="absolute top-3 right-3 z-20 w-28 h-20 rounded-xl overflow-hidden border border-white/25 bg-black shadow-md">
                      <video
                        ref={selfVideoRef}
                        autoPlay
                        muted
                        playsInline
                        className="w-full h-full object-cover scale-x-[-1]"
                      />
                      <span className="absolute bottom-1 left-2 text-[10px] font-medium text-white/90">
                        You
                      </span>
                    </div>
                  )}
                </div>

                {/* Live Paced Teacher Response Panel (prevents text wall dump) */}
                <div className="md:col-span-6 px-5 py-4 flex flex-col justify-between gap-3 bg-[#0A1A16] border-t md:border-t-0 md:border-l border-white/10 max-h-[275px]">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#E7C678]">
                      {isUstadSpeaking
                        ? "Ustad Noor Speaking Live"
                        : isStreaming
                        ? "Ustad Noor Responding..."
                        : `Live Classroom · ${MOOD_LABELS[avatarMood]}`}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#9ED9C8]">
                      {isCallActive ? "1-on-1 Session Active" : "Classroom Ready"}
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto studio-scroll pr-1">
                    <p
                      dir={captionIsUrdu ? "rtl" : "ltr"}
                      className={`paced-fade-in text-[#F4F0E6] whitespace-pre-line ${
                        captionIsUrdu
                          ? "font-urdu text-[15px] text-right leading-[2.2]"
                          : "text-sm leading-relaxed text-left"
                      }`}
                    >
                      {(pacedCaption ||
                        "Assalamu Alaikum wa Rahmatullahi wa Barakatuh. Click Teach This Item or Start Live Session to begin your guided Quran lesson.")
                        .replace(/###\s*/g, "")
                        .replace(/\*\*/g, "")
                        .slice(0, 420)}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] text-[#C8C3B5]">
                    <span>
                      {turnState === "correcting_student"
                        ? "Practice the highlighted item again"
                        : turnState === "teacher_speaking"
                        ? "Listen and follow on the focus card"
                        : "Your turn — read aloud or reply below"}
                    </span>
                    {activeAyah && (
                      <button
                        type="button"
                        onClick={() =>
                          onViewLayoutChange(
                            viewLayout === "ayah_overlay"
                              ? "video_call"
                              : "ayah_overlay"
                          )
                        }
                        className="text-[#E7C678] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        {viewLayout === "ayah_overlay"
                          ? "Hide Ayah"
                          : `Show Ayah ${activeAyah.surahNumber}:${activeAyah.ayahNumber}`}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Prominent Animated Arabic / Qaida Stage Focus Card */}
              <div className="relative z-10 px-4 sm:px-6 pt-4 pb-2 bg-[#091210]">
                <StageFocusCard
                  item={currentFocusItem}
                  itemIndex={focusItemIndex}
                  totalItems={totalFocusItems}
                  turnState={turnState}
                  micStatus={micStatus}
                  micIssue={micIssue}
                  isStreaming={isStreaming}
                  isRecordingVoice={isRecordingVoice}
                  isTranscribingVoice={isTranscribingVoice}
                  onEnableMic={onEnableMic}
                  onToggleMicRecord={onToggleMicRecord}
                  onTeachCurrentItem={onTeachFocusItem}
                  onSubmitPracticeAttempt={onSubmitPracticeAttempt}
                  onNextStepAndTeach={onNextStepAndTeach}
                  onStepItem={onStepFocusItem}
                />
              </div>
            </>
          ) : (
            /* Admin Broadcast Stage Mode */
            <div className="relative">
              <TeacherStageAvatar
                avatarMood={avatarMood}
                isSpeaking={isUstadSpeaking}
                isListening={
                  isRecordingVoice || avatarMood === "attentive_listening"
                }
                compact={viewLayout !== "video_call"}
                onStreamSessionChange={onAvatarStreamChange}
              />

              {isCameraOn && (
                <div className="absolute top-3 right-4 z-20 w-32 h-22 rounded-xl overflow-hidden border border-white/25 bg-black shadow-md">
                  <video
                    ref={selfVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                  <span className="absolute bottom-1 left-2 text-[10px] font-medium text-white/90">
                    Host Camera
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Lower Content Viewport (Shown for Broadcast mode or when Ayah/Topic Overlay is active) */}
          {(accessMode === "admin_studio" || viewLayout !== "video_call") && (
          <div className="relative overflow-hidden flex-1 flex flex-col justify-center px-6 sm:px-8 py-5">
            {viewLayout !== "video_call" && (
              <>
                {!imgError ? (
                  <img
                    src={backgroundSrc}
                    alt={activeTopic.titleEnglish}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                      viewLayout === "ayah_overlay"
                        ? "opacity-20"
                        : viewLayout === "pip_topic_video"
                        ? "opacity-45"
                        : "opacity-30"
                    }`}
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[#0F3D34] via-[#0D1B18] to-[#1A2925]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#091210]/96 via-[#091210]/80 to-[#091210]/85" />
              </>
            )}

            <div className="relative z-10 flex flex-col justify-center">
              {viewLayout === "video_call" ? (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#E7C678]">
                      Ustad Noor · {MOOD_LABELS[avatarMood]}
                    </span>
                    {activeAyah && (
                      <button
                        type="button"
                        onClick={() => onViewLayoutChange("ayah_overlay")}
                        className="text-xs text-[#D6D1C4] hover:text-white underline cursor-pointer"
                      >
                        Open Ayah {activeAyah.surahNumber}:{activeAyah.ayahNumber} Overlay
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-[#F4F0E6] leading-relaxed line-clamp-3">
                    {latestCaption ||
                      "Broadcast mode ready. Enter a daily topic to generate a YouTube Live & MP4 script."}
                  </p>
                </div>
              ) : viewLayout === "pip_topic_video" ? (
              <div className="flex flex-col gap-4 max-w-2xl">
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs font-medium text-[#E7C678]">
                    Topic Visual Clip · {activeTopic.slug.replace(/_/g, " ")}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                    {activeTopic.titleEnglish}
                  </h2>
                  <p
                    className="font-urdu text-lg text-[#EAE5D9] text-right"
                    dir="rtl"
                  >
                    {activeTopic.titleUrdu}
                  </p>
                </div>

                <div className="pt-3 border-t border-white/15 flex flex-col gap-2">
                  <p
                    className="font-urdu text-base text-[#F2EEE4] text-right"
                    dir="rtl"
                  >
                    {activeTopic.urduReflection}
                  </p>
                  <ul className="flex flex-col gap-1.5 text-sm text-[#D6D1C4]">
                    {activeTopic.keyPoints.map((pt, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="font-mono-tabular text-xs text-[#E7C678] mt-0.5">
                          0{idx + 1}.
                        </span>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectAyah(activeTopic.suggestedAyah);
                      onViewLayoutChange("ayah_overlay");
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E7C678] text-[#141D1B] text-xs font-semibold hover:bg-[#DFBA62] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>
                      Display Ayah ({activeTopic.suggestedAyah.surah}:
                      {activeTopic.suggestedAyah.ayah})
                    </span>
                  </button>
                </div>
              </div>
            ) : ayahLoading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3 text-[#D6D1C4]">
                <Loader2 className="w-6 h-6 animate-spin text-[#E7C678]" />
                <p className="text-sm">
                  Loading authentic Quranic script and translations...
                </p>
              </div>
            ) : ayahError ? (
              <div className="py-8 text-center text-sm text-amber-200">
                <p>{ayahError}</p>
              </div>
            ) : activeAyah ? (
              <div className="flex flex-col gap-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <span className="font-arabic text-xl text-[#E7C678]" dir="rtl">
                    {activeAyah.surahNameArabic}
                  </span>

                  {activeAyah.audioUrl && (
                    <button
                      type="button"
                      onClick={toggleRecitation}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E7C678] text-[#141D1B] text-xs font-semibold hover:bg-[#DFBA62] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isPlayingRecitation ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause Recitation</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>Play Tilawat</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <p
                  key={`ayah-${activeAyah.surahNumber}-${activeAyah.ayahNumber}`}
                  className="font-calligraphy arabic-calligraphy-animate text-2xl sm:text-3xl lg:text-[2.15rem] text-[#FCF8EE] text-right leading-[2.35]"
                  dir="rtl"
                >
                  {activeAyah.arabicText}
                  <span className="inline-block mx-2 text-lg text-[#E7C678] font-mono-tabular">
                    ﴿{activeAyah.ayahNumber}﴾
                  </span>
                </p>

                <div className="grid grid-cols-1 gap-3.5 pt-4 border-t border-white/15">
                  <div>
                    <p className="text-xs font-medium text-[#E7C678] mb-1">
                      Urdu Translation
                    </p>
                    <p
                      className="font-urdu text-base sm:text-lg text-[#F4F0E6] text-right"
                      dir="rtl"
                    >
                      {activeAyah.urduTranslation}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#E7C678] mb-1">
                      English Translation
                    </p>
                    <p className="text-sm sm:text-base text-[#E2DFD7] leading-relaxed">
                      {activeAyah.englishTranslation}
                    </p>
                  </div>
                </div>
              </div>
            ) : null}
            </div>
          </div>
          )}

          {/* Skype/Zoom Live Call Action Dock */}
          <div className="relative z-10 px-6 py-3.5 bg-[#08100E]/92 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleCall}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isCallActive
                    ? "bg-red-600 hover:bg-red-700 text-white"
                    : "bg-[#0F3D34] hover:bg-[#145246] text-white border border-[#E7C678]/40"
                }`}
              >
                {isCallActive ? (
                  <>
                    <PhoneOff className="w-3.5 h-3.5" />
                    <span>End Session</span>
                  </>
                ) : (
                  <>
                    <Phone className="w-3.5 h-3.5" />
                    <span>Start Live Session</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleMicStatus}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  micStatus === "ON"
                    ? "bg-white/15 hover:bg-white/25 text-white"
                    : micStatus === "DENIED"
                    ? "bg-amber-600/80 hover:bg-amber-600 text-white"
                    : "bg-white/10 hover:bg-white/20 text-[#D6D1C4]"
                }`}
              >
                {micStatus === "ON" ? (
                  <>
                    <Mic className="w-3.5 h-3.5 text-[#E7C678]" />
                    <span>Mic On</span>
                  </>
                ) : (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    <span>{micStatus === "DENIED" ? "Mic Blocked" : "Mic Off"}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleMicRecord}
                disabled={isTranscribingVoice}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isRecordingVoice
                    ? "bg-[#E7C678] text-[#141D1B] font-semibold"
                    : "bg-white/10 hover:bg-white/20 text-white"
                }`}
              >
                {isTranscribingVoice ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Transcribing...</span>
                  </>
                ) : isRecordingVoice ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    <span>Stop &amp; Send Voice</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Speak to Ustad Noor</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={toggleStudentCamera}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                {isCameraOn ? (
                  <>
                    <VideoOff className="w-3.5 h-3.5" />
                    <span>Cam Off</span>
                  </>
                ) : (
                  <>
                    <Video className="w-3.5 h-3.5" />
                    <span>Cam On</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleAutoSpeak}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                {autoSpeak ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#E7C678]" />
                    <span>Voice Auto-Reply On</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>Voice Muted</span>
                  </>
                )}
              </button>
            </div>

            {accessMode === "student_demo" && onOpenSubscriptionModal && (
              <button
                type="button"
                onClick={onOpenSubscriptionModal}
                className="px-3.5 py-2 rounded-lg bg-[#E7C678] hover:bg-[#DFBA62] text-xs font-semibold text-[#141D1B] transition-colors whitespace-nowrap cursor-pointer"
              >
                Monthly Plan
              </button>
            )}

            {accessMode === "admin_studio" && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onDownloadScriptPackage}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Script (.md)</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingVideo}
                  onClick={onExportBroadcastVideo}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#E7C678] hover:bg-[#DFBA62] disabled:opacity-50 text-xs font-semibold text-[#141D1B] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isExportingVideo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Film className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isExportingVideo ? "Rendering..." : "Export Video"}
                  </span>
                </button>
              </div>
            )}
          </div>

          {(cameraError || exportStatus) && (
            <div className="relative z-10 px-6 py-2 bg-[#060C0A] border-t border-white/10 text-xs text-[#D6D1C4]">
              {cameraError || exportStatus}
            </div>
          )}
        </div>
      </div>

      {/* Curriculum Lessons for Selected Level */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#141D1B]">
            {accessMode === "admin_studio"
              ? "Daily Broadcast Topic Presets"
              : `${levelDisplay} Curriculum`}
          </h3>
          <span className="text-xs text-[#5A6764]">
            Select any lesson to load its Ayah, visual scene, and step-by-step guidance
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {lessonsForLevel.map((lesson) => {
            const isSelected =
              activeAyah?.surahNumber === lesson.ayah.surah &&
              activeAyah?.ayahNumber === lesson.ayah.ayah;
            return (
              <button
                key={lesson.label}
                type="button"
                onClick={() => onSelectQuickLesson(lesson)}
                className={`text-left px-4 py-3 rounded-xl border transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#0F3D34] text-white border-[#0F3D34]"
                    : "bg-white text-[#141D1B] border-[#141D1B]/10 hover:border-[#0F3D34]/40 hover:bg-[#F5F2EB]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium truncate">
                    {lesson.label}
                  </span>
                  <span
                    className={`font-mono-tabular text-xs shrink-0 ${
                      isSelected ? "text-[#E7C678]" : "text-[#5A6764]"
                    }`}
                  >
                    {lesson.ayah.surah}:{lesson.ayah.ayah}
                  </span>
                </div>
                <p
                  className={`text-xs mt-1 truncate ${
                    isSelected ? "text-[#D6D1C4]" : "text-[#5A6764]"
                  }`}
                >
                  {lesson.subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
