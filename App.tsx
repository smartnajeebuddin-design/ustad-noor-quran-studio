import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BroadcastStage } from "./components/BroadcastStage";
import { TeacherConsole } from "./components/TeacherConsole";
import { SurahIndexView } from "./components/SurahIndexView";
import { SavedNotesView } from "./components/SavedNotesView";
import { SubscriptionModal } from "./components/SubscriptionModal";
import { AdminAuthModal } from "./components/AdminAuthModal";
import {
  FEATURED_AYAHS,
  FOCUS_ITEMS,
  resolveTopicScene,
} from "./data/studioCatalog";
import type {
  AccessMode,
  ActiveTab,
  AvatarMood,
  AyahData,
  AyahRef,
  CallViewLayout,
  ChatMessage,
  CurriculumLesson,
  FocusLearningItem,
  LanguageScript,
  MicIssue,
  MicStatus,
  SavedNote,
  StudentLevel,
  TurnState,
} from "./types/studio";
import { parseUstadNoorResponse } from "./utils/tagParser";
import { exportBroadcastVideo } from "./utils/videoExporter";
import { speakTtsExclusive, stopAllStudioAudio } from "./utils/audioPlayer";
import { checkMicEnvironmentSupport, classifyMicError } from "./utils/micHelper";
import type { AvatarStreamSessionInfo } from "./components/TeacherStageAvatar";

const NOTES_STORAGE_KEY = "ustad_noor_saved_notes_v1";
const CREDITS_STORAGE_KEY = "ustad_noor_demo_credits_v1";
const CALL_SECONDS_STORAGE_KEY = "ustad_noor_demo_call_seconds_v1";
const LEVEL_STORAGE_KEY = "ustad_noor_student_level_v1";

const INITIAL_WELCOME_MESSAGE: ChatMessage = {
  id: "welcome-msg",
  role: "assistant",
  timestamp: Date.now(),
  content: `السلام علیکم ورحمۃ اللہ وبرکاتہ۔ میں استاد نور ہوں، لائیو ویڈیو کلاس اور تفسیر اسٹوڈیو میں خوش آمدید۔ آپ جب چاہیں ویڈیو کال شروع کر کے مجھ سے براہِ راست قرآنِ پاک اور اس کی تفسیر سیکھ سکتے ہیں۔

### Urdu Explanation & Meaning (Tarjuma aur Tafseer)
اے ایمان والو! صبر اور نماز کے ذریعے مدد حاصل کرو، بے شک اللہ صبر کرنے والوں کے ساتھ ہے۔

### English Translation
O you who have believed, seek help through patience and prayer. Indeed, Allah is with the patient.

### Practical Takeaway / Lesson
زندگی کی آزمائشوں میں صبر اور نماز ہمارے دل کو مضبوط رکھتے ہیں اور ہمیں اللہ تعالیٰ کی خاص مدد کا حقدار بناتے ہیں۔

[AVATAR_MOOD: warm_welcoming]
[SHOW_AYAH: 2:153]
[SHOW_VIDEO: sabar_patience]
[VIEW: ayah_overlay]`,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");
  const [accessMode, setAccessMode] = useState<AccessMode>("student_demo");

  const [creditsRemaining, setCreditsRemaining] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(CREDITS_STORAGE_KEY);
      if (saved !== null) {
        const parsed = Number.parseInt(saved, 10);
        if (Number.isFinite(parsed) && parsed >= 0) return parsed;
      }
    } catch {
      // ignore
    }
    return 5;
  });

  const [callSecondsLeft, setCallSecondsLeft] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(CALL_SECONDS_STORAGE_KEY);
      if (saved !== null) {
        const parsed = Number.parseInt(saved, 10);
        if (Number.isFinite(parsed) && parsed >= 0) return parsed;
      }
    } catch {
      // ignore
    }
    return 180;
  });

  const [isCallActive, setIsCallActive] = useState(false);
  const [micStatus, setMicStatus] = useState<MicStatus>("OFF");
  const [micIssue, setMicIssue] = useState<MicIssue | null>(null);
  const [studentLevel, setStudentLevel] = useState<StudentLevel>(() => {
    try {
      const saved = localStorage.getItem(LEVEL_STORAGE_KEY);
      if (saved === "basic" || saved === "intermediate" || saved === "advance") {
        return saved;
      }
    } catch {
      // ignore
    }
    return "basic";
  });
  const [callElapsedSeconds, setCallElapsedSeconds] = useState(0);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isUstadSpeaking, setIsUstadSpeaking] = useState(false);
  const [isConsoleSpeaking, setIsConsoleSpeaking] = useState(false);

  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isTranscribingVoice, setIsTranscribingVoice] = useState(false);
  const [avatarStreamSession, setAvatarStreamSession] =
    useState<AvatarStreamSessionInfo>({
      connected: false,
      provider: "portrait_stage",
      sessionId: null,
    });
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const [shouldPaceCaption, setShouldPaceCaption] = useState(false);

  const [languageScript, setLanguageScript] = useState<LanguageScript>("urdu");
  const [viewLayout, setViewLayout] = useState<CallViewLayout>("ayah_overlay");
  const [avatarMood, setAvatarMood] = useState<AvatarMood>("warm_welcoming");

  const [activeAyahRef, setActiveAyahRef] = useState<AyahRef>({
    surah: 2,
    ayah: 153,
  });
  const [activeAyah, setActiveAyah] = useState<AyahData | null>(
    FEATURED_AYAHS["2:153"]
  );
  const [ayahLoading, setAyahLoading] = useState(false);
  const [ayahError, setAyahError] = useState<string | null>(null);

  const [activeTopicSlug, setActiveTopicSlug] = useState<string>("sabar_patience");
  const activeTopic = useMemo(
    () => resolveTopicScene(activeTopicSlug),
    [activeTopicSlug]
  );

  const [messages, setMessages] = useState<ChatMessage[]>([
    INITIAL_WELCOME_MESSAGE,
  ]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const [savedNotes, setSavedNotes] = useState<SavedNote[]>(() => {
    try {
      const raw = localStorage.getItem(NOTES_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedNote[]) : [];
    } catch {
      return [];
    }
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [turnState, setTurnState] = useState<TurnState>("listening_student");
  const [focusIndices, setFocusIndices] = useState<Record<StudentLevel, number>>({
    basic: 0,
    intermediate: 0,
    advance: 0,
  });
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const [adminAuthModalOpen, setAdminAuthModalOpen] = useState(false);
  const [pendingBroadcastLayout, setPendingBroadcastLayout] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const levelFocusList = FOCUS_ITEMS[studentLevel];
  const activeFocusIndex = focusIndices[studentLevel] ?? 0;
  const currentFocusItem =
    levelFocusList[activeFocusIndex] ?? levelFocusList[0];

  const showToast = useCallback((text: string) => {
    setToastMessage(text);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(savedNotes));
    } catch {
      // ignore
    }
  }, [savedNotes]);

  useEffect(() => {
    try {
      localStorage.setItem(CREDITS_STORAGE_KEY, String(creditsRemaining));
    } catch {
      // ignore
    }
  }, [creditsRemaining]);

  useEffect(() => {
    try {
      localStorage.setItem(CALL_SECONDS_STORAGE_KEY, String(callSecondsLeft));
    } catch {
      // ignore
    }
  }, [callSecondsLeft]);

  useEffect(() => {
    try {
      localStorage.setItem(LEVEL_STORAGE_KEY, studentLevel);
    } catch {
      // ignore
    }
  }, [studentLevel]);

  // Live Call Timer
  useEffect(() => {
    if (!isCallActive) return;
    const interval = window.setInterval(() => {
      setCallElapsedSeconds((prev) => prev + 1);
      if (accessMode === "student_demo") {
        setCallSecondsLeft((prev) => {
          if (prev <= 1) {
            setIsCallActive(false);
            setSubscriptionModalOpen(true);
            showToast("Free demo call time finished. Activate Monthly Plan to continue.");
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [accessMode, isCallActive, showToast]);

  const speakResponseText = useCallback(
    async (rawText: string, keepCorrectingState = false) => {
      if (!rawText.trim()) return;

      const finishSpeech = () => {
        setIsUstadSpeaking(false);
        if (!keepCorrectingState) {
          setTurnState("listening_student");
        }
      };

      if (
        avatarStreamSession.connected &&
        avatarStreamSession.provider === "heygen" &&
        avatarStreamSession.sessionId
      ) {
        try {
          stopAllStudioAudio();
          setIsUstadSpeaking(true);
          const cleanText = parseUstadNoorResponse(rawText).cleanText;
          await fetch("/api/avatar/speak", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              provider: avatarStreamSession.provider,
              sessionId: avatarStreamSession.sessionId,
              text: cleanText,
            }),
          });
          window.setTimeout(finishSpeech, 3500);
          return;
        } catch {
          finishSpeech();
        }
      }

      await speakTtsExclusive({
        text: rawText,
        voiceName: "Charon",
        kind: "tts_live",
        onStart: () => setIsUstadSpeaking(true),
        onEnd: finishSpeech,
        // Keep live classroom resilient: if TTS is interrupted or skipped, finish cleanly without a red banner
        onError: () => finishSpeech(),
      });
    },
    [avatarStreamSession]
  );

  const handleConsoleAudioStart = useCallback(() => {
    setIsUstadSpeaking(false);
    setIsConsoleSpeaking(true);
  }, []);

  const handleConsoleAudioEnd = useCallback(() => {
    setIsConsoleSpeaking(false);
  }, []);

  const loadAyah = useCallback(async (ref: AyahRef) => {
    const key = `${ref.surah}:${ref.ayah}`;
    setActiveAyahRef(ref);
    setAyahError(null);

    if (FEATURED_AYAHS[key]) {
      setActiveAyah(FEATURED_AYAHS[key]);
      return;
    }

    setAyahLoading(true);
    try {
      const res = await fetch(`/api/ayah/${ref.surah}/${ref.ayah}`);
      const data = (await res.json()) as AyahData & { error?: string };
      if (!res.ok || data.error) {
        throw new Error(data.error || `Could not load Ayah ${key}.`);
      }
      setActiveAyah(data);
    } catch (err) {
      setAyahError(
        err instanceof Error ? err.message : `Failed to load Ayah ${key}.`
      );
    } finally {
      setAyahLoading(false);
    }
  }, []);

  const latestAssistantCleanText = useMemo(() => {
    const lastAssistant = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.content.trim().length > 0);
    if (!lastAssistant) return "";
    return parseUstadNoorResponse(lastAssistant.content).cleanText;
  }, [messages]);

  const sendMessageToUstadNoor = useCallback(
    async (
      userText: string,
      overrideAccessMode?: AccessMode,
      overrideAyah?: AyahRef,
      options?: {
        sessionStart?: boolean;
        micStatusOverride?: MicStatus;
        skipCreditDecrement?: boolean;
        forceLiveCall?: boolean;
        hideUserBubble?: boolean;
        focusItemOverride?: FocusLearningItem;
        adminTokenOverride?: string;
      }
    ) => {
      const trimmed = userText.trim();
      if (!trimmed) return;

      const effectiveMode = overrideAccessMode ?? accessMode;
      const effectiveToken = options?.adminTokenOverride ?? adminToken;
      if (effectiveMode === "admin_studio" && !effectiveToken) {
        setAdminAuthModalOpen(true);
        return;
      }

      if (
        effectiveMode === "student_demo" &&
        !options?.skipCreditDecrement &&
        (creditsRemaining <= 0 || callSecondsLeft <= 0)
      ) {
        setSubscriptionModalOpen(true);
        return;
      }

      const creditsForTurn =
        effectiveMode === "student_demo" ? creditsRemaining : 999;
      const secondsForTurn =
        effectiveMode === "student_demo" ? callSecondsLeft : 9999;
      const effectiveMicStatus = options?.micStatusOverride ?? micStatus;
      const isSessionStart = Boolean(options?.sessionStart);
      const liveCallFlag =
        options?.forceLiveCall ?? (isCallActive || effectiveMode !== "admin_studio");
      const itemForTurn = options?.focusItemOverride ?? currentFocusItem;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: trimmed,
        timestamp: Date.now(),
      };

      const assistantId = `assistant-${Date.now()}`;
      const placeholderAssistant: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: Date.now(),
        isStreaming: true,
      };

      const historyPayload = [...messages, userMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages((prev) =>
        options?.hideUserBubble
          ? [...prev, placeholderAssistant]
          : [...prev, userMsg, placeholderAssistant]
      );
      setIsStreaming(true);
      setShouldPaceCaption(true);
      setChatError(null);
      setTurnState("teacher_speaking");
      setAvatarMood(isSessionStart ? "warm_welcoming" : "attentive_listening");

      let accumulated = "";
      let syncedAyahKey = "";
      let syncedVideoSlug = "";
      let syncedView = "";
      let syncedMood = "";
      let syncedLevel = "";

      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (effectiveMode === "admin_studio" && effectiveToken) {
          headers.Authorization = `Bearer ${effectiveToken}`;
        }

        const response = await fetch("/api/chat/stream", {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyPayload,
            accessMode: effectiveMode,
            creditsRemaining: creditsForTurn,
            callSecondsLeft: secondsForTurn,
            isLiveCall: liveCallFlag,
            videoAvatarLive: avatarStreamSession.connected,
            sessionStart: isSessionStart,
            micStatus: effectiveMicStatus,
            studentLevel,
            languageScript,
            activeAyah: overrideAyah ?? activeAyahRef,
            turnState,
            currentFocusItem: itemForTurn,
          }),
        });

        if (response.status === 401) {
          setAdminToken(null);
          setAccessMode("student_demo");
          setAdminAuthModalOpen(true);
          throw new Error("Admin session expired. Please sign in as @ustadnoor_admin.");
        }

        if (!response.ok || !response.body) {
          const errJson = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(
            errJson.error || "Unable to connect to Ustad Noor studio service."
          );
        }

        if (
          !options?.skipCreditDecrement &&
          effectiveMode === "student_demo" &&
          creditsRemaining > 0
        ) {
          const nextCredits = Math.max(0, creditsRemaining - 1);
          setCreditsRemaining(nextCredits);
          if (nextCredits === 0) {
            window.setTimeout(() => setSubscriptionModalOpen(true), 1200);
          }
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const evt of events) {
            const line = evt.trim();
            if (!line.startsWith("data:")) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            const payload = JSON.parse(jsonStr) as {
              text?: string;
              done?: boolean;
              error?: string;
            };

            if (payload.error) {
              throw new Error(payload.error);
            }

            if (payload.text) {
              accumulated += payload.text;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: accumulated } : m
                )
              );

              const parsed = parseUstadNoorResponse(accumulated);

              if (parsed.ayahRefs.length > 0) {
                const primary = parsed.ayahRefs[0];
                const key = `${primary.surah}:${primary.ayah}`;
                if (key !== syncedAyahKey) {
                  syncedAyahKey = key;
                  void loadAyah(primary);
                }
              }

              if (parsed.videoSlugs.length > 0) {
                const slug = parsed.videoSlugs[0];
                if (slug !== syncedVideoSlug) {
                  syncedVideoSlug = slug;
                  setActiveTopicSlug(slug);
                }
              }

              if (parsed.viewLayout && parsed.viewLayout !== syncedView) {
                syncedView = parsed.viewLayout;
                setViewLayout(parsed.viewLayout);
              }

              if (parsed.avatarMood && parsed.avatarMood !== syncedMood) {
                syncedMood = parsed.avatarMood;
                setAvatarMood(parsed.avatarMood);
              }

              if (parsed.levelSet && parsed.levelSet !== syncedLevel) {
                syncedLevel = parsed.levelSet;
                setStudentLevel(parsed.levelSet);
              }
            }
          }
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, isStreaming: false } : m
          )
        );

        const finalParsed = parseUstadNoorResponse(accumulated);
        const isCorrectionTurn =
          finalParsed.practiceResult === "retry_same" ||
          finalParsed.turnState === "correcting_student";

        if (finalParsed.practiceResult === "advance_next") {
          const targetLevel = finalParsed.levelSet ?? studentLevel;
          const itemsForLevel = FOCUS_ITEMS[targetLevel];
          const currentIdx = focusIndices[targetLevel] ?? 0;
          const nextIdx = (currentIdx + 1) % itemsForLevel.length;
          const nextItem = itemsForLevel[nextIdx];
          setFocusIndices((prev) => ({
            ...prev,
            [targetLevel]: nextIdx,
          }));
          if (nextItem?.ayahRef) {
            void loadAyah(nextItem.ayahRef);
          }
          if (nextItem?.videoSlug) {
            setActiveTopicSlug(nextItem.videoSlug);
          }
          showToast(`Advanced to: ${nextItem.title}`);
        } else if (isCorrectionTurn) {
          setTurnState("correcting_student");
        }

        if (liveCallFlag && autoSpeak && accumulated.trim()) {
          void speakResponseText(accumulated, isCorrectionTurn);
        } else if (!isCorrectionTurn) {
          setTurnState("listening_student");
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        const msg =
          err instanceof Error
            ? err.message
            : "Something went wrong while receiving Ustad Noor's response.";
        setChatError(msg);
        setTurnState("listening_student");
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantId && !m.content.trim()))
        );
      } finally {
        setIsStreaming(false);
      }
    },
    [
      accessMode,
      activeAyahRef,
      adminToken,
      autoSpeak,
      avatarStreamSession.connected,
      callSecondsLeft,
      creditsRemaining,
      currentFocusItem,
      focusIndices,
      isCallActive,
      languageScript,
      loadAyah,
      messages,
      micStatus,
      showToast,
      speakResponseText,
      studentLevel,
      turnState,
    ]
  );

  const probeAndEnableMic = useCallback(async (): Promise<{
    status: MicStatus;
    issue: MicIssue | null;
  }> => {
    const envIssue = checkMicEnvironmentSupport();
    if (envIssue) {
      setMicStatus("OFF");
      setMicIssue(envIssue);
      return { status: "OFF", issue: envIssue };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicStatus("ON");
      setMicIssue(null);
      return { status: "ON", issue: null };
    } catch (err) {
      const classified = classifyMicError(err);
      setMicStatus(classified.status);
      setMicIssue(classified.issue);
      return classified;
    }
  }, []);

  const handleToggleCall = async () => {
    if (isCallActive) {
      setIsCallActive(false);
      stopAllStudioAudio();
      setIsUstadSpeaking(false);
      showToast("Video call ended");
      return;
    }

    if (accessMode === "student_demo" && callSecondsLeft <= 0) {
      showToast("Demo call time finished. Activate Monthly Plan or reset trial.");
      return;
    }

    setIsCallActive(true);
    setViewLayout("video_call");
    setAvatarMood("warm_welcoming");
    showToast("Connecting live video call with Ustad Noor...");

    const detected = await probeAndEnableMic();
    void sendMessageToUstadNoor(
      "Assalamu Alaikum Ustad Noor, I just joined the live video session.",
      accessMode,
      activeAyahRef,
      {
        sessionStart: true,
        micStatusOverride: detected.status,
        skipCreditDecrement: true,
        forceLiveCall: true,
        hideUserBubble: true,
      }
    );
  };

  const handleToggleMicStatus = async () => {
    if (micStatus === "ON") {
      setMicStatus("OFF");
      setMicIssue(null);
      if (isRecordingVoice && mediaRecorderRef.current) {
        mediaRecorderRef.current.stop();
        setIsRecordingVoice(false);
      }
      showToast("Microphone muted");
      return;
    }

    const prevStatus = micStatus;
    const result = await probeAndEnableMic();
    if (result.status === "ON") {
      showToast("Microphone is now on");
      if (isCallActive && (prevStatus === "OFF" || prevStatus === "DENIED")) {
        void sendMessageToUstadNoor(
          "My microphone is now turned on and ready.",
          accessMode,
          activeAyahRef,
          {
            micStatusOverride: "ON",
            skipCreditDecrement: true,
            forceLiveCall: true,
            hideUserBubble: true,
          }
        );
      }
    } else if (result.issue) {
      showToast(result.issue.english);
    }
  };

  const handleToggleMicRecord = async () => {
    if (isRecordingVoice && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingVoice(false);
      return;
    }

    const envIssue = checkMicEnvironmentSupport();
    if (envIssue) {
      setMicStatus("OFF");
      setMicIssue(envIssue);
      showToast(envIssue.english);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicStatus("ON");
      setMicIssue(null);
      if (typeof MediaRecorder === "undefined") {
        stream.getTracks().forEach((t) => t.stop());
        showToast("Voice recording is not supported in this browser.");
        return;
      }
      const candidateMimes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const supportedMime = candidateMimes.find((m) =>
        MediaRecorder.isTypeSupported(m)
      );
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      const mimeType = recorder.mimeType || supportedMime || "audio/webm";
      recordedChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        if (blob.size < 256) return;

        setIsTranscribingVoice(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = String(reader.result || "");
              const comma = result.indexOf(",");
              resolve(comma >= 0 ? result.slice(comma + 1) : result);
            };
            reader.onerror = () => reject(new Error("Audio read failed"));
            reader.readAsDataURL(blob);
          });

          const res = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audioBase64: base64, mimeType }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok || !data.text) {
            throw new Error(data.error || "Could not transcribe voice input.");
          }
          void sendMessageToUstadNoor(data.text);
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : "Voice transcription failed."
          );
        } finally {
          setIsTranscribingVoice(false);
        }
      };

      recorder.start();
      setIsRecordingVoice(true);
      setAvatarMood("attentive_listening");
    } catch (err) {
      const classified = classifyMicError(err);
      setMicStatus(classified.status);
      setMicIssue(classified.issue);
      showToast(classified.issue.english);
    }
  };

  const handleSelectQuickLesson = (lesson: CurriculumLesson) => {
    setActiveTopicSlug(lesson.videoSlug);
    void loadAyah(lesson.ayah);
    void sendMessageToUstadNoor(lesson.prompt, accessMode, lesson.ayah);
  };

  const handleTeachFocusItem = (item: FocusLearningItem) => {
    if (item.ayahRef) {
      void loadAyah(item.ayahRef);
    }
    setActiveTopicSlug(item.videoSlug);
    void sendMessageToUstadNoor(item.practicePrompt, accessMode, item.ayahRef ?? activeAyahRef, {
      focusItemOverride: item,
    });
  };

  const handleStepFocusItem = (delta: number) => {
    const list = FOCUS_ITEMS[studentLevel];
    const current = focusIndices[studentLevel] ?? 0;
    const next = Math.max(0, Math.min(list.length - 1, current + delta));
    const nextItem = list[next];
    setFocusIndices((prev) => ({ ...prev, [studentLevel]: next }));
    setTurnState("listening_student");
    if (nextItem?.ayahRef) {
      void loadAyah(nextItem.ayahRef);
    }
    if (nextItem?.videoSlug) {
      setActiveTopicSlug(nextItem.videoSlug);
    }
  };

  const handleNextStepAndTeach = () => {
    const list = FOCUS_ITEMS[studentLevel];
    const current = focusIndices[studentLevel] ?? 0;
    const next = (current + 1) % list.length;
    const nextItem = list[next];
    setFocusIndices((prev) => ({ ...prev, [studentLevel]: next }));
    if (nextItem?.ayahRef) {
      void loadAyah(nextItem.ayahRef);
    }
    if (nextItem?.videoSlug) {
      setActiveTopicSlug(nextItem.videoSlug);
    }
    void sendMessageToUstadNoor(
      `Let's move to the next step: "${nextItem.title}" (${nextItem.arabicDisplay}). Please teach and demonstrate this item now.`,
      accessMode,
      nextItem.ayahRef ?? activeAyahRef,
      {
        focusItemOverride: nextItem,
        forceLiveCall: true,
      }
    );
  };

  const handleAccessModeChange = (mode: AccessMode) => {
    if (mode === "admin_studio" && !adminToken) {
      setPendingBroadcastLayout(false);
      setAdminAuthModalOpen(true);
      return;
    }
    setAccessMode(mode);
  };

  const handleOpenAyahFromIndex = (ref: AyahRef, askTeacher: boolean) => {
    setActiveTab("studio");
    void loadAyah(ref);
    setViewLayout("ayah_overlay");
    if (askTeacher) {
      void sendMessageToUstadNoor(
        `Surah ${ref.surah}, Ayah ${ref.ayah} ka lafzi tarjuma, English translation aur tafseer samjhayein.`,
        accessMode,
        ref
      );
    }
  };

  const handleBookmarkAyah = (ayah: AyahData) => {
    const newNote: SavedNote = {
      id: `note-ayah-${Date.now()}`,
      title: `${ayah.surahNameEnglish} (${ayah.surahNumber}:${ayah.ayahNumber})`,
      content: `${ayah.arabicText}\n\n${ayah.urduTranslation}\n\n${ayah.englishTranslation}`,
      ayahRef: { surah: ayah.surahNumber, ayah: ayah.ayahNumber },
      videoSlug: activeTopicSlug,
      createdAt: Date.now(),
    };
    setSavedNotes((prev) => [newNote, ...prev]);
    showToast(
      `Saved ${ayah.surahNameEnglish} ${ayah.surahNumber}:${ayah.ayahNumber} to Notes`
    );
  };

  const handleSaveMessageNote = (
    msg: ChatMessage,
    ayahRef: AyahRef | null,
    videoSlug: string | null
  ) => {
    const parsed = parseUstadNoorResponse(msg.content);
    const title = ayahRef
      ? `Tafseer Note · Ayah ${ayahRef.surah}:${ayahRef.ayah}`
      : "Ustad Noor Lesson Note";
    const newNote: SavedNote = {
      id: `note-msg-${Date.now()}`,
      title,
      content: parsed.cleanText,
      ayahRef,
      videoSlug,
      createdAt: Date.now(),
    };
    setSavedNotes((prev) => [newNote, ...prev]);
    showToast("Tafseer explanation saved to Notes");
  };

  const handleDeleteNote = (id: string) => {
    setSavedNotes((prev) => prev.filter((n) => n.id !== id));
    showToast("Note removed");
  };

  const handleExportBroadcastVideo = async () => {
    if (isExportingVideo) return;
    setIsExportingVideo(true);
    setExportStatus("Synthesizing Ustad Noor audio...");

    try {
      const scriptText =
        latestAssistantCleanText ||
        activeTopic.urduReflection ||
        "Bismillahir Rahmanir Rahim";

      let audioBase64: string | null = null;
      try {
        const ttsRes = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: scriptText.slice(0, 900),
            voiceName: "Charon",
          }),
        });
        if (ttsRes.ok) {
          const ttsJson = (await ttsRes.json()) as { audioBase64?: string };
          audioBase64 = ttsJson.audioBase64 ?? null;
        }
      } catch {
        // visual-only fallback
      }

      const { blob, extension } = await exportBroadcastVideo({
        ayah: activeAyah,
        topic: activeTopic,
        spokenScript: scriptText,
        audioBase64,
        onProgress: (label) => setExportStatus(label),
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ustad-noor-${activeTopic.slug}.${extension}`;
      a.click();
      URL.revokeObjectURL(url);
      setExportStatus("Export complete");
      showToast(`Broadcast video exported (.${extension})`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not render broadcast video.";
      setExportStatus(msg);
      showToast(msg);
    } finally {
      setIsExportingVideo(false);
    }
  };

  const handleDownloadScriptPackage = () => {
    const ayahHeader = activeAyah
      ? `Surah ${activeAyah.surahNameEnglish} (${activeAyah.surahNumber}:${activeAyah.ayahNumber})`
      : "No active Ayah";

    const packageContent = `# Ustad Noor Daily Broadcast Production Package
Topic Scene: ${activeTopic.titleEnglish} (${activeTopic.slug})
Primary Ayah: ${ayahHeader}
Call/Broadcast Layout: ${viewLayout}
Generated: ${new Date().toISOString()}

---

${latestAssistantCleanText || "No generated script yet."}
`;

    const blob = new Blob([packageContent], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ustad-noor-broadcast-${activeTopic.slug}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Downloaded broadcast script package (.md)");
  };

  const handleResetSession = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    stopAllStudioAudio();
    setIsStreaming(false);
    setShouldPaceCaption(false);
    setIsUstadSpeaking(false);
    setIsConsoleSpeaking(false);
    setChatError(null);
    setTurnState("listening_student");
    setMessages([INITIAL_WELCOME_MESSAGE]);
    setActiveTopicSlug("sabar_patience");
    setViewLayout("ayah_overlay");
    setAvatarMood("warm_welcoming");
    setActiveTab("studio");
    void loadAyah({ surah: 2, ayah: 153 });
  };

  const handleNavClick = (tab: ActiveTab) => {
    if (tab === "broadcast") {
      if (!adminToken) {
        setPendingBroadcastLayout(true);
        setAdminAuthModalOpen(true);
        return;
      }
      setAccessMode("admin_studio");
      setViewLayout("broadcast_stage");
      setActiveTab("studio");
    } else if (tab === "studio") {
      if (accessMode === "admin_studio") {
        setAccessMode("student_demo");
      }
      setActiveTab("studio");
    } else {
      setActiveTab(tab);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F9F7F2] text-[#141D1B]">
      {/* Top Bar Contract: 3 Zones separated by gap-8 */}
      <header className="border-b border-[#141D1B]/10 bg-[#FAF8F4]">
        <div className="max-w-[1400px] mx-auto px-6 py-4 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleNavClick("studio")}
            className="font-display text-xl font-semibold tracking-tight text-[#141D1B] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ustad Noor
          </button>

          {/* Zone 2: 4 clean single-line text nav links */}
          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium"
            aria-label="Primary navigation"
          >
            <button
              type="button"
              onClick={() => handleNavClick("studio")}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "studio" && accessMode !== "admin_studio"
                  ? "border-[#0F3D34] text-[#141D1B]"
                  : "border-transparent text-[#5A6764] hover:text-[#141D1B]"
              }`}
            >
              Live Classroom
            </button>
            <button
              type="button"
              onClick={() => handleNavClick("broadcast")}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "studio" && accessMode === "admin_studio"
                  ? "border-[#0F3D34] text-[#141D1B]"
                  : "border-transparent text-[#5A6764] hover:text-[#141D1B]"
              }`}
            >
              Admin Broadcast
            </button>
            <button
              type="button"
              onClick={() => handleNavClick("index")}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "index"
                  ? "border-[#0F3D34] text-[#141D1B]"
                  : "border-transparent text-[#5A6764] hover:text-[#141D1B]"
              }`}
            >
              Surah Index
            </button>
            <button
              type="button"
              onClick={() => handleNavClick("notes")}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "notes"
                  ? "border-[#0F3D34] text-[#141D1B]"
                  : "border-transparent text-[#5A6764] hover:text-[#141D1B]"
              }`}
            >
              Saved Notes
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleResetSession}
              className="px-4 py-2 rounded-lg bg-[#0F3D34] text-white text-xs font-medium hover:bg-[#0B2E27] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Lesson
            </button>
          </div>
        </div>

        {/* Compact Mobile Navigation Row */}
        <div className="md:hidden px-6 pb-3 flex items-center gap-5 overflow-x-auto text-xs font-medium">
          <button
            type="button"
            onClick={() => handleNavClick("studio")}
            className={`whitespace-nowrap shrink-0 pb-1 border-b-2 ${
              activeTab === "studio" && accessMode !== "admin_studio"
                ? "border-[#0F3D34] text-[#141D1B]"
                : "border-transparent text-[#5A6764]"
            }`}
          >
            Live Classroom
          </button>
          <button
            type="button"
            onClick={() => handleNavClick("broadcast")}
            className={`whitespace-nowrap shrink-0 pb-1 border-b-2 ${
              activeTab === "studio" && accessMode === "admin_studio"
                ? "border-[#0F3D34] text-[#141D1B]"
                : "border-transparent text-[#5A6764]"
            }`}
          >
            Admin Broadcast
          </button>
          <button
            type="button"
            onClick={() => handleNavClick("index")}
            className={`whitespace-nowrap shrink-0 pb-1 border-b-2 ${
              activeTab === "index"
                ? "border-[#0F3D34] text-[#141D1B]"
                : "border-transparent text-[#5A6764]"
            }`}
          >
            Surah Index
          </button>
          <button
            type="button"
            onClick={() => handleNavClick("notes")}
            className={`whitespace-nowrap shrink-0 pb-1 border-b-2 ${
              activeTab === "notes"
                ? "border-[#0F3D34] text-[#141D1B]"
                : "border-transparent text-[#5A6764]"
            }`}
          >
            Saved Notes
          </button>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-[1400px] w-full mx-auto px-6 py-8">
        {activeTab === "studio" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7">
              <BroadcastStage
                activeAyah={activeAyah}
                ayahLoading={ayahLoading}
                ayahError={ayahError}
                activeTopic={activeTopic}
                viewLayout={viewLayout}
                onViewLayoutChange={setViewLayout}
                avatarMood={avatarMood}
                isUstadSpeaking={isUstadSpeaking || isConsoleSpeaking}
                isCallActive={isCallActive}
                micStatus={micStatus}
                micIssue={micIssue}
                studentLevel={studentLevel}
                callSecondsLeft={callSecondsLeft}
                callElapsedSeconds={callElapsedSeconds}
                isRecordingVoice={isRecordingVoice}
                isTranscribingVoice={isTranscribingVoice}
                autoSpeak={autoSpeak}
                onAvatarStreamChange={setAvatarStreamSession}
                onToggleCall={() => void handleToggleCall()}
                onToggleMicStatus={() => void handleToggleMicStatus()}
                onToggleMicRecord={() => void handleToggleMicRecord()}
                onToggleAutoSpeak={() => setAutoSpeak((prev) => !prev)}
                onSelectAyah={(ref) => void loadAyah(ref)}
                onSelectQuickLesson={handleSelectQuickLesson}
                onBookmarkAyah={handleBookmarkAyah}
                accessMode={accessMode}
                latestCaption={latestAssistantCleanText}
                shouldPaceCaption={shouldPaceCaption}
                currentFocusItem={currentFocusItem}
                focusItemIndex={activeFocusIndex}
                totalFocusItems={levelFocusList.length}
                turnState={turnState}
                isStreaming={isStreaming}
                onEnableMic={() => void handleToggleMicStatus()}
                onTeachFocusItem={handleTeachFocusItem}
                onSubmitPracticeAttempt={(attemptText) =>
                  void sendMessageToUstadNoor(attemptText)
                }
                onNextStepAndTeach={handleNextStepAndTeach}
                onStepFocusItem={handleStepFocusItem}
                onOpenSubscriptionModal={() => setSubscriptionModalOpen(true)}
                onExportBroadcastVideo={() => void handleExportBroadcastVideo()}
                onDownloadScriptPackage={handleDownloadScriptPackage}
                isExportingVideo={isExportingVideo}
                exportStatus={exportStatus}
              />
            </div>

            <div className="lg:col-span-5">
              <TeacherConsole
                messages={messages}
                isStreaming={isStreaming}
                error={chatError}
                accessMode={accessMode}
                isAdminAuthenticated={Boolean(adminToken)}
                studentLevel={studentLevel}
                creditsRemaining={creditsRemaining}
                callSecondsLeft={callSecondsLeft}
                languageScript={languageScript}
                onAccessModeChange={handleAccessModeChange}
                onStudentLevelChange={(nextLevel) => {
                  setStudentLevel(nextLevel);
                  setTurnState("listening_student");
                }}
                onLanguageChange={setLanguageScript}
                onOpenSubscriptionModal={() => setSubscriptionModalOpen(true)}
                onActivateSubscription={() => {
                  setAccessMode("student_paid");
                  setSubscriptionModalOpen(false);
                  showToast("Monthly Plan activated");
                }}
                onResetDemoQuota={() => {
                  setCreditsRemaining(5);
                  setCallSecondsLeft(180);
                  setSubscriptionModalOpen(false);
                  showToast("Free trial reset (5 credits, 3:00 call)");
                }}
                onSendMessage={(text) => void sendMessageToUstadNoor(text)}
                onActivateAyah={(ref) => {
                  void loadAyah(ref);
                  if (
                    viewLayout === "pip_topic_video" ||
                    viewLayout === "video_call"
                  ) {
                    setViewLayout("ayah_overlay");
                  }
                }}
                onActivateVideo={(slug) => {
                  setActiveTopicSlug(slug);
                  setViewLayout("pip_topic_video");
                }}
                onActivateView={setViewLayout}
                onActivateMood={setAvatarMood}
                onAudioPlayStart={handleConsoleAudioStart}
                onAudioPlayEnd={handleConsoleAudioEnd}
                onSaveNote={handleSaveMessageNote}
              />
            </div>
          </div>
        )}

        {activeTab === "index" && (
          <SurahIndexView onOpenAyahInStudio={handleOpenAyahFromIndex} />
        )}

        {activeTab === "notes" && (
          <SavedNotesView
            notes={savedNotes}
            onOpenAyah={(ref) => handleOpenAyahFromIndex(ref, false)}
            onDeleteNote={handleDeleteNote}
          />
        )}
      </main>

      {/* Monthly Subscription Modal */}
      <SubscriptionModal
        open={subscriptionModalOpen}
        creditsRemaining={creditsRemaining}
        callSecondsLeft={callSecondsLeft}
        isPaid={accessMode === "student_paid"}
        onClose={() => setSubscriptionModalOpen(false)}
        onActivateMonthlyPlan={() => {
          setAccessMode("student_paid");
          setSubscriptionModalOpen(false);
          showToast("Monthly Plan activated");
        }}
        onResetDemoQuota={() => {
          setCreditsRemaining(5);
          setCallSecondsLeft(180);
          setSubscriptionModalOpen(false);
          showToast("Free trial reset (5 credits, 3:00 call)");
        }}
      />

      {/* Admin Handle (@ustadnoor_admin) & Secret Modal */}
      <AdminAuthModal
        open={adminAuthModalOpen}
        onClose={() => {
          setAdminAuthModalOpen(false);
          setPendingBroadcastLayout(false);
        }}
        onAuthenticated={(token) => {
          setAdminToken(token);
          setAdminAuthModalOpen(false);
          setAccessMode("admin_studio");
          if (pendingBroadcastLayout) {
            setViewLayout("broadcast_stage");
            setActiveTab("studio");
          }
          setPendingBroadcastLayout(false);
          showToast("Signed in as @ustadnoor_admin");
        }}
      />

      {/* Quiet Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#0F3D34] text-white text-xs font-medium shadow-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
