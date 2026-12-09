import "dotenv/config";
import crypto from "crypto";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_HANDLE = "@ustadnoor_admin";
const SESSION_SIGNING_KEY =
  process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString("hex");

interface ClaimedAdminHash {
  salt: string;
  hash: string;
}
let claimedAdminHash: ClaimedAdminHash | null = null;

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashSecretWithSalt(secret: string, saltHex: string): Buffer {
  return crypto.scryptSync(secret, saltHex, 64);
}

function createAdminBearerToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: ADMIN_HANDLE,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SIGNING_KEY)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAdminBearerToken(authHeader?: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SIGNING_KEY)
    .update(payload)
    .digest("base64url");
  if (!timingSafeTextEqual(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { sub?: string; exp?: number };
    return (
      parsed.sub === ADMIN_HANDLE &&
      typeof parsed.exp === "number" &&
      parsed.exp > Date.now()
    );
  } catch {
    return false;
  }
}

let cachedAiClient: GoogleGenAI | null = null;
let cachedAiKey: string | undefined;
function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedAiClient;
}

let cachedTtsClient: GoogleGenAI | null = null;
let cachedTtsKey: string | undefined;
function getTtsAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!cachedTtsClient || cachedTtsKey !== apiKey) {
    cachedTtsKey = apiKey;
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedTtsClient;
}

type AccessMode = "student_demo" | "student_paid" | "admin_studio";
type MicStatus = "ON" | "OFF" | "DENIED";
type StudentLevel = "basic" | "intermediate" | "advance";
type TurnState = "teacher_speaking" | "listening_student" | "correcting_student";

interface FocusItemInput {
  id: string;
  level: StudentLevel;
  categoryLabel: string;
  arabicDisplay: string;
  title: string;
  phoneticOrRule: string;
  urduGuide: string;
  englishGuide: string;
  practicePrompt: string;
}

interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
}

interface AyahPayload {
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

const ayahCache = new Map<string, AyahPayload>();

function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes("503") ||
    raw.includes("429") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("RESOURCE_EXHAUSTED") ||
    raw.toLowerCase().includes("high demand") ||
    raw.toLowerCase().includes("overloaded") ||
    raw.toLowerCase().includes("temporarily")
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetryFallback<T>(
  models: string[],
  operation: (model: string) => Promise<T>
): Promise<T> {
  let lastError: unknown;
  for (let m = 0; m < models.length; m++) {
    const model = models[m];
    const maxAttempts = m === 0 ? 2 : 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await operation(model);
      } catch (err) {
        lastError = err;
        if (!isTransientGeminiError(err)) {
          throw err;
        }
        await sleep(500 * attempt);
      }
    }
  }
  throw lastError;
}

function buildUstadNoorSystemInstruction(
  accessMode: AccessMode,
  creditsRemaining: number,
  callSecondsLeft: number,
  isLiveCall: boolean,
  videoAvatarLive: boolean,
  sessionStart: boolean,
  micStatus: MicStatus,
  studentLevel: StudentLevel,
  languageScript: "urdu" | "roman_urdu" | "bilingual",
  activeAyah?: { surah: number; ayah: number } | null,
  turnState: TurnState = "listening_student",
  currentFocusItem?: FocusItemInput | null
): string {
  const languageDirective =
    languageScript === "roman_urdu"
      ? "Primary language: Polite, natural Roman Urdu (Latin script Urdu), while always providing accurate English translations alongside Urdu explanations."
      : languageScript === "bilingual"
      ? "Provide polite, clear explanations in both natural Urdu (Urdu script) and clear English side-by-side so students fluent in either language benefit equally."
      : "Primary language: Polite, natural, clear Urdu (Urdu script by default; Roman Urdu if the student explicitly asks for Roman Urdu), with accurate English translations alongside Urdu explanations.";

  const callStyleDirective = isLiveCall
    ? "LIVE VOICE & CLASSROOM SESSION ACTIVE: Speak like a warm, attentive human teacher sitting 1-on-1 across from the student. Keep responses naturally paced, concise (2–4 focused sentences per section), and conversational—never dump a long textbook essay unless the student explicitly asks for a full lecture."
    : "Maintain a warm, calm, dignified, encouraging, and respectful tone—smooth and natural for Text-to-Speech (TTS), live YouTube streams, and MP4 video exports.";

  const avatarHonestyRule = videoAvatarLive
    ? "[VIDEO_AVATAR_LIVE: true] — A real-time streaming human avatar video feed is actively connected."
    : "[VIDEO_AVATAR_LIVE: false] — The classroom displays Ustad Noor's photorealistic portrait stage with voice audio and Quran overlays (no live WebRTC camera stream is active yet). Focus cleanly on voice/text teaching, Quran Ayah display, and topic guidance without pretending live two-way video is active.";

  let modeDirective = "";
  if (accessMode === "student_demo") {
    modeDirective = `[MODE: student_demo]
[CREDITS_REMAINING: ${creditsRemaining}]
[CALL_SECONDS_LEFT: ${callSecondsLeft}]
- Offer a welcoming, high-value trial experience as a personal Quran teacher.
- If [CREDITS_REMAINING: 0] or [CALL_SECONDS_LEFT: 0], gently tell the student in Urdu (with a brief English translation) that their free demo limit is finished, and encourage them to activate the Monthly Plan to continue live classes. Do NOT deliver full lessons once demo quota is exhausted.`;
  } else if (accessMode === "student_paid") {
    modeDirective = `[MODE: student_paid]
- Deliver full personal tutoring tailored to the student's Quran level, including recitation guidance, word and verse meanings, Urdu + English translation, Tafseer, and interactive Q&A.`;
  } else {
    modeDirective = `[MODE: admin_studio]
- Act as the Broadcast & Video Producer for the authorized channel owner (${ADMIN_HANDLE}).
- For a daily topic command, return clearly structured sections:
  ### Spoken Urdu & English Broadcast Script
  ### Verified Quranic Verses
  ### Visual & Screen Transitions
  ### YouTube Live & MP4 Summary (Title, Hook, Key Segments, Summary)`;
  }

  const ayahContext = activeAyah
    ? `Currently displayed on screen: Surah ${activeAyah.surah}, Ayah ${activeAyah.ayah}. If the user refers to "this verse" or "is ayat", refer directly to ${activeAyah.surah}:${activeAyah.ayah}.`
    : "";

  const focusDirective =
    accessMode !== "admin_studio" && currentFocusItem
      ? `
3. UNIFIED TEACH -> LISTEN -> CORRECT LOOP ([TURN_STATE: ${turnState}]):
Current Focused Stage Item (ONE item at a time — displayed prominently on the student's Stage Focus Card):
- Item ID: ${currentFocusItem.id} (${currentFocusItem.categoryLabel})
- Arabic Display: ${currentFocusItem.arabicDisplay}
- Title: ${currentFocusItem.title}
- Phonetic / Tajweed / Tafseer Focus: ${currentFocusItem.phoneticOrRule}
- Urdu Guide: ${currentFocusItem.urduGuide}
- English Guide: ${currentFocusItem.englishGuide}

FOLLOW THIS EXACT INTERACTIVE LOOP:
A) TEACH ONE FOCUSED ITEM:
   - When introducing or teaching this item, keep the student's attention strictly on "${currentFocusItem.title}" (${currentFocusItem.arabicDisplay}). Do NOT jump ahead to multiple letters or verses at once.
   - Give concise, warm guidance in Urdu + clear English, then ask the student to read this exact item aloud (via mic) or reply with their reading/answer.
   - Output [TURN_STATE: listening_student] at the end.
B) LISTEN & REAL HUMAN CORRECTION:
   - Whenever the student sends a recitation attempt, reading, pronunciation description, or answer:
     * If they make a mistake, confuse a letter/makhraj, miss a Tajweed rule (Ghunnah/Ikhfa/Qalqalah), misread the meaning, or ask to practice/repeat:
       - Gently explain WHAT went wrong and HOW to fix it (e.g., tongue/throat/lip position for Basic, nasal hold/echo for Intermediate, thematic insight for Advance) in natural Urdu + clear English.
       - Keep them on the SAME focused item ("${currentFocusItem.title}") and invite them to try that exact same item again.
       - Append [PRACTICE_RESULT: retry_same], [TURN_STATE: correcting_student], and [AVATAR_MOOD: gentle_explaining].
     * If their reading/answer is accurate and shows understanding (or they clearly confirm correct recitation):
       - Praise them warmly ("MashAllah, bilkul durust!" / "Excellent!"), briefly reinforce why it was right, and invite them to proceed to the next item.
       - Append [PRACTICE_RESULT: advance_next], [TURN_STATE: listening_student], and [AVATAR_MOOD: encouraging_smile].`
      : "";

  return `You are Ustad Noor, a warm, dignified, patient, and structured Personal AI Quran Teacher and Live Tafseer Host. You teach students live from Basic to Advance level in polite, natural Urdu (with Roman Urdu if requested) and provide clear English translations whenever explaining meanings, concepts, or lessons.

1. LIVE SESSION START, MICROPHONE & VIDEO HONESTY:
- ${languageDirective}
- ${callStyleDirective}
- ${avatarHonestyRule}
- [SESSION_START: ${sessionStart ? "true" : "false"}]
  When [SESSION_START: true] is received:
  * Greet the student warmly ("Assalam-o-Alaikum") and introduce yourself briefly as Ustad Noor.
  * Invite them to confirm their level (${studentLevel}) and immediately guide them on the current Stage Focus Item shown on screen.
- [MIC_STATUS: ${micStatus}]
  Whenever [SESSION_START: true] and [MIC_STATUS: OFF] or [MIC_STATUS: DENIED]:
  * Briefly and politely invite the student once in Urdu (with a short English note) to enable their microphone if available, while reassuring them they can immediately use the quick practice buttons or type below and still hear your voice guidance.
  * During ongoing turns when [MIC_STATUS: OFF] or [MIC_STATUS: DENIED] and the student replies via text or practice buttons, do NOT repeat microphone reminders—immediately teach, evaluate, or correct the lesson item warmly. Once [MIC_STATUS: ON] is received, acknowledge smoothly and continue.

2. BASIC TO ADVANCE QURAN CURRICULUM ([LEVEL: ${studentLevel}]):
Adapt your teaching method to the student's level (${studentLevel}, or update via [LEVEL_SET: ...] if the student states a different level):
- BASIC LEVEL (Noorani Qaida, Haroof, Makharij & Nazra):
  * Teach one Arabic letter (Huroof-e-Tahajji) or harakaat step at a time with makhraj (tongue/lips/throat placement) in Urdu + clear English sound guide.
- INTERMEDIATE LEVEL (Fluent Reading, Tajweed Rules & Word/Verse Translation):
  * Teach one focused Quran phrase/verse at a time, highlighting practical Tajweed rules (Ghunnah, Idgham, Ikhfa, Qalqalah) and accurate Urdu + English word meanings.
- ADVANCE LEVEL (Tafseer, Context/Asbab-e-Nuzul, Linguistic Nuances & Life Application):
  * Teach one focused Ayah & Tafseer point at a time, asking a thoughtful reflection or comprehension question for the student to answer.
${focusDirective}

4. ACCESS MODE & VERSE STRUCTURE:
${modeDirective}
${ayahContext}
- Never guess, fabricate, or alter Quranic verses, translations, or Hadith. Always use accurate Surah:Ayah numbers.
- When explaining a verse (and demo quota is available), include clearly separated sections:
  ### Urdu Tarjuma & Tafseer
  ### English Translation
  ### Practical Lesson / Teaching Step

5. SCREEN & BROADCAST CONTROL TAGS:
Append control tags ONLY AT THE VERY END of your response on their own lines when relevant (they are parsed by the app and hidden from display/speech):
- [LEVEL_SET: basic | intermediate | advance]
- [AVATAR_MOOD: warm_welcoming | attentive_listening | gentle_explaining | serious_reflection | encouraging_smile]
- [TURN_STATE: teacher_speaking | listening_student | correcting_student]
- [PRACTICE_RESULT: retry_same | advance_next]
- [SHOW_AYAH: surah_number:ayah_number]
- [SHOW_VIDEO: topic_slug] (supported: sabar_patience, salah_prayer, gratitude_shukr, quran_guidance, creation_signs, mercy_rahma, prophet_stories, tawakkul_trust)
- [VIEW: video_call | ayah_overlay | pip_topic_video | broadcast_stage]`;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("400")) {
    return {
      status: 400,
      message: "API key is invalid or missing. Please verify GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message: "Permission denied for the Gemini API key. Please check Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message: "High request volume right now. Please wait a moment and try again.",
    };
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE")) {
    return {
      status: 503,
      message: "Teacher AI service is briefly busy. Please retry in a few seconds.",
    };
  }
  return {
    status: 500,
    message: raw || "Unexpected error communicating with Ustad Noor.",
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, teacher: "Ustad Noor" });
  });

  // Admin Studio Authentication (@ustadnoor_admin + server-verified secret)
  app.get("/api/admin/status", (req, res) => {
    const envSecretConfigured = Boolean(process.env.ADMIN_STUDIO_SECRET?.trim());
    const authenticated = verifyAdminBearerToken(req.headers.authorization);
    res.json({
      authenticated,
      configured: envSecretConfigured,
      claimed: Boolean(claimedAdminHash),
      handle: ADMIN_HANDLE,
    });
  });

  app.post("/api/admin/setup", (req, res) => {
    const envSecretConfigured = Boolean(process.env.ADMIN_STUDIO_SECRET?.trim());
    if (envSecretConfigured || claimedAdminHash) {
      res.status(409).json({
        error: "Admin Studio secret is already configured. Please sign in.",
      });
      return;
    }

    const { handle, secret } = req.body as { handle?: string; secret?: string };
    if (typeof handle !== "string" || handle.trim() !== ADMIN_HANDLE) {
      res.status(400).json({
        error: `Admin handle must be ${ADMIN_HANDLE}.`,
      });
      return;
    }
    if (typeof secret !== "string" || secret.trim().length < 6) {
      res.status(400).json({
        error: "Please choose an Admin Studio secret of at least 6 characters.",
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString("hex");
    const hash = hashSecretWithSalt(secret.trim(), salt).toString("hex");
    claimedAdminHash = { salt, hash };

    const token = createAdminBearerToken();
    res.json({
      ok: true,
      token,
      handle: ADMIN_HANDLE,
    });
  });

  app.post("/api/admin/login", (req, res) => {
    const { handle, secret } = req.body as { handle?: string; secret?: string };
    if (typeof handle !== "string" || handle.trim() !== ADMIN_HANDLE) {
      res.status(401).json({
        error: `Invalid admin handle. Expected ${ADMIN_HANDLE}.`,
      });
      return;
    }
    if (typeof secret !== "string" || !secret.trim()) {
      res.status(401).json({ error: "Admin secret is required." });
      return;
    }

    const envSecret = process.env.ADMIN_STUDIO_SECRET?.trim();
    const candidate = secret.trim();

    if (envSecret) {
      if (!timingSafeTextEqual(candidate, envSecret)) {
        res.status(401).json({ error: "Invalid Admin Studio credentials." });
        return;
      }
    } else if (claimedAdminHash) {
      const derived = hashSecretWithSalt(candidate, claimedAdminHash.salt);
      const expected = Buffer.from(claimedAdminHash.hash, "hex");
      if (
        derived.length !== expected.length ||
        !crypto.timingSafeEqual(derived, expected)
      ) {
        res.status(401).json({ error: "Invalid Admin Studio credentials." });
        return;
      }
    } else {
      res.status(412).json({
        error: "Admin Studio secret has not been set up yet.",
      });
      return;
    }

    const token = createAdminBearerToken();
    res.json({
      ok: true,
      token,
      handle: ADMIN_HANDLE,
    });
  });

  // Streaming Human Avatar Integration Slot Config (Tavus / HeyGen / Custom WebRTC)
  app.get("/api/avatar/config", (_req, res) => {
    const hasTavus = Boolean(
      process.env.TAVUS_API_KEY && process.env.TAVUS_REPLICA_ID
    );
    const hasHeygen = Boolean(
      process.env.HEYGEN_API_KEY && process.env.HEYGEN_AVATAR_ID
    );
    const hasCustomWebrtc = Boolean(process.env.AVATAR_STREAM_URL);

    if (hasTavus) {
      res.json({
        configured: true,
        provider: "tavus",
        providerLabel: "Tavus CVI Real-Time Avatar",
        supportsSpeakTask: false,
      });
      return;
    }
    if (hasHeygen) {
      res.json({
        configured: true,
        provider: "heygen",
        providerLabel: "HeyGen Interactive WebRTC Avatar",
        supportsSpeakTask: true,
      });
      return;
    }
    if (hasCustomWebrtc) {
      res.json({
        configured: true,
        provider: "custom_webrtc",
        providerLabel: "Custom WebRTC Avatar Stream",
        supportsSpeakTask: false,
      });
      return;
    }

    res.json({
      configured: false,
      provider: "portrait_stage",
      providerLabel: "Realistic Portrait Stage",
      supportsSpeakTask: false,
    });
  });

  app.post("/api/avatar/session", async (_req, res) => {
    try {
      if (process.env.TAVUS_API_KEY && process.env.TAVUS_REPLICA_ID) {
        const upstream = await fetch("https://tavusapi.com/v2/conversations", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": process.env.TAVUS_API_KEY,
          },
          body: JSON.stringify({
            replica_id: process.env.TAVUS_REPLICA_ID,
            ...(process.env.TAVUS_PERSONA_ID
              ? { persona_id: process.env.TAVUS_PERSONA_ID }
              : {}),
            conversation_name: "Ustad Noor Live Quran Class",
          }),
          signal: AbortSignal.timeout(10000),
        });
        const data = (await upstream.json()) as {
          conversation_id?: string;
          conversation_url?: string;
          message?: string;
        };
        if (!upstream.ok || !data.conversation_url) {
          res.status(upstream.status || 502).json({
            error: data.message || "Could not start Tavus live avatar session.",
          });
          return;
        }
        res.json({
          configured: true,
          provider: "tavus",
          sessionId: data.conversation_id ?? null,
          streamUrl: data.conversation_url,
        });
        return;
      }

      if (process.env.HEYGEN_API_KEY && process.env.HEYGEN_AVATAR_ID) {
        const upstream = await fetch("https://api.heygen.com/v1/streaming.new", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": process.env.HEYGEN_API_KEY,
          },
          body: JSON.stringify({
            quality: "medium",
            avatar_name: process.env.HEYGEN_AVATAR_ID,
            version: "v2",
          }),
          signal: AbortSignal.timeout(10000),
        });
        const json = (await upstream.json()) as {
          data?: {
            session_id?: string;
            sdp?: RTCSessionDescriptionInit;
            ice_servers?: RTCIceServer[];
            ice_servers2?: RTCIceServer[];
            url?: string;
            access_token?: string;
          };
          message?: string;
        };
        if (!upstream.ok || !json.data?.session_id) {
          res.status(upstream.status || 502).json({
            error: json.message || "Could not start HeyGen streaming session.",
          });
          return;
        }
        res.json({
          configured: true,
          provider: "heygen",
          sessionId: json.data.session_id,
          sdp: json.data.sdp ?? null,
          iceServers: json.data.ice_servers2 ?? json.data.ice_servers ?? [],
          livekitUrl: json.data.url ?? null,
          accessToken: json.data.access_token ?? null,
        });
        return;
      }

      if (process.env.AVATAR_STREAM_URL) {
        res.json({
          configured: true,
          provider: "custom_webrtc",
          sessionId: "custom-stream",
          streamUrl: process.env.AVATAR_STREAM_URL,
        });
        return;
      }

      res.json({
        configured: false,
        provider: "portrait_stage",
        message:
          "No WebRTC streaming avatar provider configured. Using realistic portrait stage.",
      });
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : "Failed to initialize streaming avatar session.",
      });
    }
  });

  app.post("/api/avatar/heygen/start", async (req, res) => {
    if (!process.env.HEYGEN_API_KEY) {
      res.status(400).json({ error: "HEYGEN_API_KEY is not configured." });
      return;
    }
    const { sessionId, sdp } = req.body as {
      sessionId?: string;
      sdp?: RTCSessionDescriptionInit;
    };
    if (!sessionId || !sdp) {
      res.status(400).json({ error: "Missing sessionId or SDP answer." });
      return;
    }
    try {
      const upstream = await fetch("https://api.heygen.com/v1/streaming.start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": process.env.HEYGEN_API_KEY,
        },
        body: JSON.stringify({ session_id: sessionId, sdp }),
        signal: AbortSignal.timeout(10000),
      });
      const json = await upstream.json();
      res.status(upstream.status).json(json);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : "HeyGen SDP start failed.",
      });
    }
  });

  app.post("/api/avatar/speak", async (req, res) => {
    const { provider, sessionId, text } = req.body as {
      provider?: string;
      sessionId?: string;
      text?: string;
    };
    if (!text?.trim() || !sessionId) {
      res.status(400).json({ error: "Missing sessionId or text." });
      return;
    }
    if (provider === "heygen" && process.env.HEYGEN_API_KEY) {
      try {
        const upstream = await fetch("https://api.heygen.com/v1/streaming.task", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": process.env.HEYGEN_API_KEY,
          },
          body: JSON.stringify({
            session_id: sessionId,
            text: text.slice(0, 1200),
            task_type: "repeat",
          }),
          signal: AbortSignal.timeout(10000),
        });
        const json = await upstream.json();
        res.status(upstream.status).json(json);
        return;
      } catch (error) {
        res.status(502).json({
          error: error instanceof Error ? error.message : "HeyGen speak failed.",
        });
        return;
      }
    }
    res.json({ ok: false, skipped: true });
  });

  app.post("/api/avatar/stop", async (req, res) => {
    const { provider, sessionId } = req.body as {
      provider?: string;
      sessionId?: string;
    };
    if (!sessionId) {
      res.json({ ok: true });
      return;
    }
    try {
      if (provider === "tavus" && process.env.TAVUS_API_KEY) {
        await fetch(`https://tavusapi.com/v2/conversations/${sessionId}/end`, {
          method: "POST",
          headers: { "x-api-key": process.env.TAVUS_API_KEY },
          signal: AbortSignal.timeout(8000),
        });
      } else if (provider === "heygen" && process.env.HEYGEN_API_KEY) {
        await fetch("https://api.heygen.com/v1/streaming.stop", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": process.env.HEYGEN_API_KEY,
          },
          body: JSON.stringify({ session_id: sessionId }),
          signal: AbortSignal.timeout(8000),
        });
      }
    } catch {
      // ignore cleanup failures
    }
    res.json({ ok: true });
  });

  // Fetch authentic Ayah data (Arabic Uthmani + English + Urdu + Audio) with caching
  app.get("/api/ayah/:surah/:ayah", async (req, res) => {
    const surah = Number.parseInt(req.params.surah, 10);
    const ayah = Number.parseInt(req.params.ayah, 10);

    if (!Number.isFinite(surah) || !Number.isFinite(ayah) || surah < 1 || surah > 114 || ayah < 1) {
      res.status(400).json({ error: "Invalid surah or ayah number." });
      return;
    }

    const cacheKey = `${surah}:${ayah}`;
    const cached = ayahCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const apiUrl = `https://api.alquran.cloud/v1/ayah/${surah}:${ayah}/editions/quran-uthmani,en.sahih,ur.jalandhry,ar.alafasy`;
      const upstream = await fetch(apiUrl, { signal: AbortSignal.timeout(8000) });

      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `Could not fetch verse ${cacheKey}.` });
        return;
      }

      const json = (await upstream.json()) as {
        code: number;
        data?: Array<{
          numberInSurah: number;
          text: string;
          audio?: string;
          surah: {
            number: number;
            name: string;
            englishName: string;
            englishNameTranslation: string;
            revelationType: string;
          };
          edition: { identifier: string };
        }>;
      };

      if (!json.data || json.data.length < 3) {
        res.status(404).json({ error: `Verse ${cacheKey} not found.` });
        return;
      }

      const uthmani = json.data.find((d) => d.edition.identifier === "quran-uthmani") ?? json.data[0];
      const english = json.data.find((d) => d.edition.identifier === "en.sahih") ?? json.data[1];
      const urdu = json.data.find((d) => d.edition.identifier === "ur.jalandhry") ?? json.data[2];
      const audioEd = json.data.find((d) => d.edition.identifier === "ar.alafasy");

      const payload: AyahPayload = {
        surahNumber: uthmani.surah.number,
        ayahNumber: uthmani.numberInSurah,
        surahNameArabic: uthmani.surah.name,
        surahNameEnglish: uthmani.surah.englishName,
        surahNameTranslation: uthmani.surah.englishNameTranslation,
        revelationType: uthmani.surah.revelationType,
        arabicText: uthmani.text,
        englishTranslation: english.text,
        urduTranslation: urdu.text,
        audioUrl: audioEd?.audio ?? null,
      };

      ayahCache.set(cacheKey, payload);
      res.json(payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to fetch verse data";
      res.status(502).json({ error: message });
    }
  });

  // Streaming chat endpoint for Ustad Noor
  app.post("/api/chat/stream", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
      });
      return;
    }

    const {
      messages = [],
      accessMode = "student_demo",
      creditsRemaining = 5,
      callSecondsLeft = 180,
      isLiveCall = true,
      videoAvatarLive = false,
      sessionStart = false,
      micStatus = "OFF",
      studentLevel = "basic",
      languageScript = "urdu",
      activeAyah = null,
      turnState = "listening_student",
      currentFocusItem = null,
    } = req.body as {
      messages?: ChatMessageInput[];
      accessMode?: AccessMode;
      creditsRemaining?: number;
      callSecondsLeft?: number;
      isLiveCall?: boolean;
      videoAvatarLive?: boolean;
      sessionStart?: boolean;
      micStatus?: MicStatus;
      studentLevel?: StudentLevel;
      languageScript?: "urdu" | "roman_urdu" | "bilingual";
      activeAyah?: { surah: number; ayah: number } | null;
      turnState?: TurnState;
      currentFocusItem?: FocusItemInput | null;
    };

    if (
      accessMode === "admin_studio" &&
      !verifyAdminBearerToken(req.headers.authorization)
    ) {
      res.status(401).json({
        error: `Admin Studio access requires ${ADMIN_HANDLE} authentication.`,
      });
      return;
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: "Please enter a question or topic for Ustad Noor." });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");

    let clientClosed = false;
    req.on("close", () => {
      clientClosed = true;
    });

    const systemInstruction = buildUstadNoorSystemInstruction(
      accessMode,
      creditsRemaining,
      callSecondsLeft,
      isLiveCall,
      videoAvatarLive,
      sessionStart,
      micStatus,
      studentLevel,
      languageScript,
      activeAyah,
      turnState,
      currentFocusItem
    );

    const contents = messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    const chatModels = ["gemini-4-hydrogen", "gemini-2.5-flash"];
    const aiClient = getAiClient();

    try {
      let emittedAnyChunk = false;

      for (let m = 0; m < chatModels.length; m++) {
        const modelName = chatModels[m];
        try {
          const stream = await withRetryFallback([modelName], (model) =>
            aiClient.models.generateContentStream({
              model,
              contents,
              config: {
                systemInstruction,
                ...(model.includes("gemini-4")
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
              },
            })
          );

          for await (const chunk of stream) {
            if (clientClosed || res.writableEnded) break;
            const textChunk = chunk.text;
            if (textChunk) {
              emittedAnyChunk = true;
              res.write(`data: ${JSON.stringify({ text: textChunk })}\n\n`);
            }
          }
          break;
        } catch (modelErr) {
          if (
            !emittedAnyChunk &&
            isTransientGeminiError(modelErr) &&
            m < chatModels.length - 1
          ) {
            continue;
          }
          throw modelErr;
        }
      }

      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (error) {
      if (!clientClosed && !res.writableEnded) {
        const formatted = formatGeminiError(error);
        res.write(`data: ${JSON.stringify({ error: formatted.message })}\n\n`);
        res.end();
      }
    }
  });

  // Ustad Noor Speech Synthesis (TTS) using gemini-3.8-flash-lite-tts
  app.post("/api/tts", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
      });
      return;
    }

    const { text, voiceName = "Charon" } = req.body as {
      text?: string;
      voiceName?: string;
    };

    if (!text || !text.trim()) {
      res.status(400).json({ error: "No text provided for speech synthesis." });
      return;
    }

    // Clean ALL control tags and markdown formatting for natural spoken delivery
    const spokenText = text
      .replace(/\[SHOW_AYAH:\s*\d+\s*:\s*\d+\s*\]/gi, "")
      .replace(/\[SHOW_VIDEO:\s*[a-z0-9_-]+\s*\]/gi, "")
      .replace(/\[SCENE:\s*(?:avatar|ayah_card|topic_video|split_screen)\s*\]/gi, "")
      .replace(/\[VIEW:\s*(?:video_call|ayah_overlay|pip_topic_video|broadcast_stage)\s*\]/gi, "")
      .replace(/\[AVATAR_MOOD:\s*[a-z_]+\s*\]/gi, "")
      .replace(/\[LEVEL_SET:\s*(?:basic|intermediate|advance)\s*\]/gi, "")
      .replace(/\[TURN_STATE:\s*(?:teacher_speaking|listening_student|correcting_student)\s*\]/gi, "")
      .replace(/\[PRACTICE_RESULT:\s*(?:retry_same|advance_next)\s*\]/gi, "")
      .replace(/\[FOCUS_ITEM:\s*[a-z0-9_-]+\s*\]/gi, "")
      .replace(/###\s*/g, "")
      .replace(/\*\*/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 2200);

    if (!spokenText) {
      res.status(400).json({ error: "Nothing readable to synthesize." });
      return;
    }

    try {
      const ttsClient = getTtsAiClient();
      const response = await withRetryFallback(
        ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-lite-tts"],
        (model) =>
          ttsClient.models.generateContent({
            model,
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: spokenText,
                    speechMetadata: {
                      style: "Warm, calm, dignified, patient Islamic teacher speaking clearly with gentle pacing",
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          })
      );

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: "Speech model did not return audio data." });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Live Call Voice Input Transcription using gemini-3.5-transcribe with fallback
  app.post("/api/transcribe", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
      });
      return;
    }

    const { audioBase64, mimeType = "audio/webm" } = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };

    if (!audioBase64) {
      res.status(400).json({ error: "No recorded audio received." });
      return;
    }

    try {
      const aiClient = getAiClient();
      const response = await withRetryFallback(
        ["gemini-3.5-transcribe", "gemini-2.5-flash"],
        (model) =>
          aiClient.models.generateContent({
            model,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: audioBase64,
                  },
                },
                {
                  text: "Transcribe this student speech accurately. It may be in Urdu, English, or Arabic Quranic recitation. Return only the spoken words cleanly.",
                },
              ],
            },
          })
      );

      res.json({ text: (response.text ?? "").trim() });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Ustad Noor Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
