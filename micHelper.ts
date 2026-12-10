import type { MicIssue, MicStatus } from "../types/studio";

export function checkMicEnvironmentSupport(): MicIssue | null {
  if (typeof navigator === "undefined") return null;
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
    return {
      kind: "unsupported",
      english:
        "Microphone capture is unavailable in this browser or context (HTTPS is required). You can still type below and listen to Ustad Noor's voice responses.",
      urdu:
        "اس براؤزر یا ونڈو میں مائیکروفون دستیاب نہیں ہے۔ آپ نیچے ٹائپ کر کے مشق کر سکتے ہیں اور استاد نور کی آواز سن سکتے ہیں۔",
    };
  }
  return null;
}

export function classifyMicError(err: unknown): {
  status: MicStatus;
  issue: MicIssue;
} {
  const domName = err instanceof DOMException ? err.name : err instanceof Error ? err.name : "";
  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  const lowerMsg = rawMessage.toLowerCase();

  let inIframe = false;
  try {
    inIframe = typeof window !== "undefined" && window.self !== window.top;
  } catch {
    inIframe = true;
  }

  // 1. Explicit iframe / sandbox / Permissions-Policy restriction
  if (
    domName === "SecurityError" ||
    lowerMsg.includes("permissions policy") ||
    lowerMsg.includes("feature policy") ||
    lowerMsg.includes("sandbox") ||
    lowerMsg.includes("not allowed in this document") ||
    lowerMsg.includes("disallowed by")
  ) {
    return {
      status: "DENIED",
      issue: {
        kind: "sandbox_restricted",
        english:
          "This preview frame restricts microphone access. Open the app in a full browser tab for voice input, or continue right now using text practice and Ustad Noor's voice playback.",
        urdu:
          "یہ پری ویو فریم مائیکروفون کی اجازت محدود کرتا ہے۔ آواز سے بات کرنے کے لیے ایپ کو نئے براؤزر ٹیب میں کھولیں، یا نیچے ٹائپ کر کے مشق اور استاد نور کی آواز جاری رکھیں۔",
      },
    };
  }

  // 2. Browser permission blocked / dismissed
  if (domName === "NotAllowedError" || domName === "PermissionDeniedError") {
    if (inIframe) {
      return {
        status: "DENIED",
        issue: {
          kind: "permission_denied",
          english:
            "Microphone permission was blocked by the browser or preview frame. Allow microphone access in your browser bar (or open in a full tab)—text input and Ustad Noor's voice playback still work.",
          urdu:
            "براؤزر یا پری ویو فریم نے مائیکروفون کی اجازت روک دی ہے۔ براؤزر بار سے اجازت دیں یا نئے ٹیب میں کھولیں — ٹائپنگ اور استاد نور کی آواز بدستور کام کر رہے ہیں۔",
        },
      };
    }

    return {
      status: "DENIED",
      issue: {
        kind: "permission_denied",
        english:
          "Browser microphone permission is blocked. Click the lock or microphone icon in your address bar to allow access, or continue testing via text input and voice playback.",
        urdu:
          "براؤزر میں مائیکروفون کی اجازت بند ہے۔ ایڈریس بار کے لاک یا مائیک آئیکون پر کلک کر کے اجازت دیں، یا نیچے ٹائپ کر کے مشق اور استاد نور کی آواز سننا جاری رکھیں۔",
      },
    };
  }

  // 3. No microphone hardware / audio input device detected
  if (domName === "NotFoundError" || domName === "DevicesNotFoundError") {
    return {
      status: "OFF",
      issue: {
        kind: "not_found",
        english:
          "No microphone device was detected. Connect a microphone or headset to speak, or type below—text practice and Ustad Noor's voice replies remain active.",
        urdu:
          "آپ کے آلے پر کوئی مائیکروفون نہیں ملا۔ بولنے کے لیے مائیک یا ہیڈسیٹ منسلک کریں، یا نیچے ٹائپ کر کے مشق کریں—استاد نور کی آواز اور جوابات جاری ہیں۔",
      },
    };
  }

  // 4. Hardware busy / OS-level read error
  if (
    domName === "NotReadableError" ||
    domName === "TrackStartError" ||
    domName === "AbortError"
  ) {
    return {
      status: "OFF",
      issue: {
        kind: "not_readable",
        english:
          "Your microphone could not be read because another app or browser tab may be using it. Close other mic apps and retry, or continue with text input and voice playback.",
        urdu:
          "مائیکروفون اس وقت کسی دوسری ایپ یا ٹیب میں استعمال ہو رہا ہے یا پڑھا نہیں جا سکا۔ دوسری ایپ بند کر کے دوبارہ کوشش کریں، یا نیچے ٹائپ کر کے مشق جاری رکھیں۔",
      },
    };
  }

  // 5. Fallback
  return {
    status: "OFF",
    issue: {
      kind: "unknown",
      english:
        "Microphone access is currently unavailable. You can type your reading or question below and continue listening to Ustad Noor's voice replies.",
      urdu:
        "اس وقت مائیکروفون دستیاب نہیں ہے۔ آپ نیچے ٹائپ کر کے اپنی قراءت یا سوال بھیج سکتے ہیں اور استاد نور کی آواز سن سکتے ہیں۔",
    },
  };
}
