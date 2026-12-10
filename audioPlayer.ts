// Centralized serialized audio & TTS playback manager.
// Guarantees at most one active Audio playback at a time, serializes state
// transitions, and silently ignores AbortError / play()-pause() interruptions
// so transient cancellation never triggers UI error banners.

export type AudioTrackKind = "tts_live" | "tts_message" | "tilawat";

interface ActivePlayback {
  id: number;
  kind: AudioTrackKind;
  ownerKey?: string;
  audio: HTMLAudioElement;
  abortController: AbortController;
  onEnded?: () => void;
}

let nextPlaybackId = 1;
let activePlayback: ActivePlayback | null = null;
let pendingFetchController: AbortController | null = null;
let operationQueue: Promise<void> = Promise.resolve();

export function isPlayInterruptionError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === "AbortError") {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes("interrupted by a call to pause") ||
    lower.includes("interrupted by a new load request") ||
    lower.includes("aborterror") ||
    lower.includes("the play() request was interrupted")
  );
}

export function stopAllStudioAudio(): void {
  // Bump generation immediately so any in-flight play/fetch aborts cleanly
  nextPlaybackId += 1;

  if (pendingFetchController) {
    pendingFetchController.abort();
    pendingFetchController = null;
  }

  if (activePlayback) {
    const prev = activePlayback;
    activePlayback = null;
    prev.abortController.abort();
    prev.audio.onended = null;
    prev.audio.onerror = null;
    try {
      prev.audio.pause();
    } catch {
      // Ignore browser pause errors on detached elements
    }
    try {
      prev.onEnded?.();
    } catch {
      // Ignore listener cleanup errors
    }
  }
}

export function getActivePlaybackInfo(): {
  kind: AudioTrackKind;
  ownerKey?: string;
} | null {
  if (!activePlayback) return null;
  return {
    kind: activePlayback.kind,
    ownerKey: activePlayback.ownerKey,
  };
}

export interface PlayAudioOptions {
  src: string;
  kind: AudioTrackKind;
  ownerKey?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

export function playAudioExclusive(options: PlayAudioOptions): Promise<boolean> {
  const myId = ++nextPlaybackId;

  const task = operationQueue.then(async () => {
    if (myId !== nextPlaybackId) {
      return false;
    }

    // Safely stop prior playback before starting the new element
    if (pendingFetchController) {
      pendingFetchController.abort();
      pendingFetchController = null;
    }

    if (activePlayback) {
      const prev = activePlayback;
      activePlayback = null;
      prev.abortController.abort();
      prev.audio.onended = null;
      prev.audio.onerror = null;
      try {
        prev.audio.pause();
      } catch {
        // Ignore pause error
      }
      try {
        prev.onEnded?.();
      } catch {
        // Ignore callback error
      }
    }

    if (myId !== nextPlaybackId) {
      return false;
    }

    const audio = new Audio(options.src);
    const abortController = new AbortController();

    const cleanupIfCurrent = () => {
      if (activePlayback?.id === myId) {
        activePlayback = null;
      }
      audio.onended = null;
      audio.onerror = null;
      options.onEnd?.();
    };

    audio.onended = cleanupIfCurrent;
    audio.onerror = () => {
      if (myId !== nextPlaybackId) return;
      cleanupIfCurrent();
    };

    activePlayback = {
      id: myId,
      kind: options.kind,
      ownerKey: options.ownerKey,
      audio,
      abortController,
      onEnded: options.onEnd,
    };

    try {
      options.onStart?.();
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        await playPromise;
      }
      if (myId !== nextPlaybackId) {
        try {
          audio.pause();
        } catch {
          // ignore
        }
        return false;
      }
      return true;
    } catch (err) {
      if (myId !== nextPlaybackId || isPlayInterruptionError(err)) {
        // Expected cancellation/interruption — clean up quietly without error banner
        if (activePlayback?.id === myId) {
          activePlayback = null;
        }
        audio.onended = null;
        audio.onerror = null;
        options.onEnd?.();
        return false;
      }

      if (
        err instanceof DOMException &&
        err.name === "NotAllowedError"
      ) {
        // Browser autoplay blocked before gesture — finish cleanly without error banner
        cleanupIfCurrent();
        return false;
      }

      cleanupIfCurrent();
      options.onError?.(
        err instanceof Error ? err.message : "Audio playback could not start."
      );
      return false;
    }
  });

  operationQueue = task.then(
    () => undefined,
    () => undefined
  );

  return task;
}

export interface SpeakTtsOptions {
  text: string;
  voiceName?: string;
  kind: AudioTrackKind;
  ownerKey?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

export async function speakTtsExclusive(
  options: SpeakTtsOptions
): Promise<boolean> {
  if (!options.text.trim()) return false;

  // Cancel any prior playback & pending TTS fetch immediately
  stopAllStudioAudio();
  const myRequestToken = nextPlaybackId;

  const controller = new AbortController();
  pendingFetchController = controller;

  try {
    const response = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        text: options.text,
        voiceName: options.voiceName ?? "Charon",
      }),
    });

    if (myRequestToken !== nextPlaybackId) {
      return false;
    }

    const data = (await response.json()) as {
      audioBase64?: string;
      mimeType?: string;
      error?: string;
    };

    if (!response.ok || !data.audioBase64) {
      throw new Error(data.error || "Could not synthesize speech.");
    }

    if (myRequestToken !== nextPlaybackId) {
      return false;
    }

    return await playAudioExclusive({
      src: `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`,
      kind: options.kind,
      ownerKey: options.ownerKey,
      onStart: options.onStart,
      onEnd: options.onEnd,
      onError: options.onError,
    });
  } catch (err) {
    if (
      myRequestToken !== nextPlaybackId ||
      isPlayInterruptionError(err) ||
      (err instanceof Error && err.name === "AbortError")
    ) {
      options.onEnd?.();
      return false;
    }
    options.onEnd?.();
    options.onError?.(
      err instanceof Error ? err.message : "Could not synthesize speech."
    );
    return false;
  } finally {
    if (pendingFetchController === controller) {
      pendingFetchController = null;
    }
  }
}
