import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Heart,
  Headphones,
  Loader2,
  Radio,
  Smile,
  Sparkles,
  Video,
  VideoOff,
  Volume2,
} from "lucide-react";
import type { AvatarMood } from "../types/studio";
import {
  STUDIO_BACKDROP_IMAGE,
  TEACHER_PORTRAIT_IMAGE,
} from "../data/studioCatalog";

export interface AvatarStreamSessionInfo {
  connected: boolean;
  provider: "tavus" | "heygen" | "custom_webrtc" | "portrait_stage";
  sessionId: string | null;
}

interface AvatarProviderConfig {
  configured: boolean;
  provider: "tavus" | "heygen" | "custom_webrtc" | "portrait_stage";
  providerLabel: string;
  supportsSpeakTask: boolean;
}

interface TeacherStageAvatarProps {
  avatarMood: AvatarMood;
  isSpeaking: boolean;
  isListening: boolean;
  compact?: boolean;
  onStreamSessionChange?: (session: AvatarStreamSessionInfo) => void;
}

const MOOD_META: Record<
  AvatarMood,
  { label: string; accentClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  warm_welcoming: {
    label: "Warm & Welcoming",
    accentClass: "text-[#E7C678]",
    Icon: Heart,
  },
  attentive_listening: {
    label: "Attentive Listening",
    accentClass: "text-[#9ED9C8]",
    Icon: Headphones,
  },
  gentle_explaining: {
    label: "Gentle Explaining",
    accentClass: "text-[#E7C678]",
    Icon: BookOpen,
  },
  serious_reflection: {
    label: "Serious Reflection",
    accentClass: "text-[#D9B66C]",
    Icon: Sparkles,
  },
  encouraging_smile: {
    label: "Encouraging Smile",
    accentClass: "text-[#A7DFB9]",
    Icon: Smile,
  },
};

export const TeacherStageAvatar: React.FC<TeacherStageAvatarProps> = ({
  avatarMood,
  isSpeaking,
  isListening,
  compact = false,
  onStreamSessionChange,
}) => {
  const [portraitSrc, setPortraitSrc] = useState(TEACHER_PORTRAIT_IMAGE);
  const [config, setConfig] = useState<AvatarProviderConfig | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [activeIframeUrl, setActiveIframeUrl] = useState<string | null>(null);
  const [hasWebRtcTrack, setHasWebRtcTrack] = useState(false);

  const webrtcVideoRef = useRef<HTMLVideoElement | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const activeSessionRef = useRef<AvatarStreamSessionInfo>({
    connected: false,
    provider: "portrait_stage",
    sessionId: null,
  });

  useEffect(() => {
    let mounted = true;
    fetch("/api/avatar/config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AvatarProviderConfig | null) => {
        if (mounted && data) {
          setConfig(data);
        }
      })
      .catch(() => {
        // Stay gracefully on portrait stage if config check fails
      });
    return () => {
      mounted = false;
    };
  }, []);

  const disconnectStream = useCallback(async () => {
    const prev = activeSessionRef.current;
    if (peerRef.current) {
      peerRef.current.close();
      peerRef.current = null;
    }
    if (webrtcVideoRef.current) {
      webrtcVideoRef.current.srcObject = null;
    }
    setActiveIframeUrl(null);
    setHasWebRtcTrack(false);

    const resetSession: AvatarStreamSessionInfo = {
      connected: false,
      provider: "portrait_stage",
      sessionId: null,
    };
    activeSessionRef.current = resetSession;
    onStreamSessionChange?.(resetSession);

    if (prev.connected && prev.sessionId) {
      await fetch("/api/avatar/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: prev.provider,
          sessionId: prev.sessionId,
        }),
      }).catch(() => {});
    }
  }, [onStreamSessionChange]);

  useEffect(() => {
    return () => {
      void disconnectStream();
    };
  }, [disconnectStream]);

  const connectLiveAvatarStream = async () => {
    if (!config?.configured || isConnecting) return;
    setStreamError(null);
    setIsConnecting(true);

    try {
      const res = await fetch("/api/avatar/session", { method: "POST" });
      const data = (await res.json()) as {
        configured?: boolean;
        provider?: "tavus" | "heygen" | "custom_webrtc" | "portrait_stage";
        sessionId?: string | null;
        streamUrl?: string | null;
        sdp?: RTCSessionDescriptionInit | null;
        iceServers?: RTCIceServer[];
        error?: string;
      };

      if (!res.ok || data.error) {
        throw new Error(data.error || "Unable to connect streaming avatar.");
      }

      if (data.provider === "tavus" && data.streamUrl) {
        setActiveIframeUrl(data.streamUrl);
        const next: AvatarStreamSessionInfo = {
          connected: true,
          provider: "tavus",
          sessionId: data.sessionId ?? null,
        };
        activeSessionRef.current = next;
        onStreamSessionChange?.(next);
        return;
      }

      if (data.provider === "custom_webrtc" && data.streamUrl) {
        setActiveIframeUrl(data.streamUrl);
        const next: AvatarStreamSessionInfo = {
          connected: true,
          provider: "custom_webrtc",
          sessionId: data.sessionId ?? "custom-stream",
        };
        activeSessionRef.current = next;
        onStreamSessionChange?.(next);
        return;
      }

      if (data.provider === "heygen" && data.sdp && data.sessionId) {
        const pc = new RTCPeerConnection({
          iceServers: data.iceServers ?? [],
        });
        peerRef.current = pc;

        pc.ontrack = (event) => {
          if (event.streams[0] && webrtcVideoRef.current) {
            webrtcVideoRef.current.srcObject = event.streams[0];
            setHasWebRtcTrack(true);
          }
        };

        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        const startRes = await fetch("/api/avatar/heygen/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: data.sessionId,
            sdp: pc.localDescription,
          }),
        });
        if (!startRes.ok) {
          throw new Error("HeyGen WebRTC handshake failed.");
        }

        const next: AvatarStreamSessionInfo = {
          connected: true,
          provider: "heygen",
          sessionId: data.sessionId,
        };
        activeSessionRef.current = next;
        onStreamSessionChange?.(next);
        return;
      }

      throw new Error("Live avatar session did not return a playable stream.");
    } catch (err) {
      setStreamError(
        err instanceof Error ? err.message : "Could not open live stream."
      );
      await disconnectStream();
    } finally {
      setIsConnecting(false);
    }
  };

  const moodMeta = MOOD_META[avatarMood] ?? MOOD_META.warm_welcoming;
  const MoodIcon = moodMeta.Icon;
  const isLiveStreamActive = Boolean(activeIframeUrl || hasWebRtcTrack);

  return (
    <div
      className={`relative w-full overflow-hidden bg-[#091A16] border-b border-white/10 transition-[height] duration-300 ${
        compact ? "h-[245px] sm:h-[275px]" : "h-[335px] sm:h-[385px]"
      }`}
    >
      {/* Photorealistic Human Teacher Portrait Layer (with smooth subtle breathing motion) */}
      <img
        src={portraitSrc}
        alt="Ustad Noor — Personal Quran Teacher"
        referrerPolicy="no-referrer"
        onError={() => {
          if (portraitSrc !== STUDIO_BACKDROP_IMAGE) {
            setPortraitSrc(STUDIO_BACKDROP_IMAGE);
          }
        }}
        className={`absolute inset-0 w-full h-full object-cover object-[center_20%] ustad-portrait-motion transition-all duration-700 ${
          isLiveStreamActive ? "opacity-0 pointer-events-none" : "opacity-100"
        } ${isSpeaking ? "brightness-[1.06] contrast-[1.02]" : "brightness-100"}`}
      />

      {/* WebRTC / Streaming Human Avatar Integration Slot (Tavus / HeyGen / Custom WebRTC) */}
      <video
        ref={webrtcVideoRef}
        autoPlay
        playsInline
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
          hasWebRtcTrack ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      />
      {activeIframeUrl && (
        <iframe
          src={activeIframeUrl}
          title="Live Streaming Human Teacher Avatar"
          allow="camera; microphone; autoplay; fullscreen"
          className="absolute inset-0 w-full h-full border-0 z-10"
        />
      )}

      {/* Subtle Warm Speaking Glow & Edge Contrast Scrim */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
          isSpeaking ? "opacity-100" : "opacity-0"
        }`}
        style={{
          boxShadow: "inset 0 0 60px rgba(231, 198, 120, 0.22)",
        }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#081210]/88 via-transparent to-[#081210]/40" />

      {/* Top-Left Identity & Mood Indicator */}
      <div className="relative z-20 flex items-center justify-between gap-3 px-4 pt-3 pointer-events-none">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#081210]/82 border border-white/15 text-xs text-[#F4F0E6]">
          <span className="font-semibold text-[#E7C678]">Ustad Noor</span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <MoodIcon className={`w-3.5 h-3.5 ${moodMeta.accentClass}`} />
          <span className="text-[#EAE5D9]">{moodMeta.label}</span>
        </div>
      </div>

      {/* Bottom Stage Status Bar & Real-Time WebRTC Avatar Slot Control */}
      <div className="absolute bottom-3 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2">
        {/* Speaking / Listening Status Indicator */}
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#081210]/85 border border-white/15 text-xs">
          {isSpeaking ? (
            <>
              <Volume2 className="w-3.5 h-3.5 text-[#E7C678]" />
              <span className="font-medium text-[#E7C678]">
                Ustad Noor Speaking
              </span>
              <span
                className="inline-flex items-end gap-0.5 h-3 ml-1"
                aria-hidden="true"
              >
                <span className="w-0.5 h-full bg-[#E7C678] rounded-full voice-bar" />
                <span
                  className="w-0.5 h-full bg-[#E7C678] rounded-full voice-bar"
                  style={{ animationDelay: "0.2s" }}
                />
                <span
                  className="w-0.5 h-full bg-[#E7C678] rounded-full voice-bar"
                  style={{ animationDelay: "0.4s" }}
                />
              </span>
            </>
          ) : isListening ? (
            <>
              <Headphones className="w-3.5 h-3.5 text-[#9ED9C8]" />
              <span className="font-medium text-[#9ED9C8]">
                Listening to Student
              </span>
            </>
          ) : (
            <span className="text-[#D6D1C4]">
              {isLiveStreamActive
                ? config?.providerLabel || "Live Streaming Avatar"
                : "Realistic Portrait Stage"}
            </span>
          )}
        </div>

        {/* WebRTC / Streaming Avatar Integration Slot Control */}
        <div className="flex items-center gap-2">
          {config?.configured ? (
            <button
              type="button"
              onClick={() =>
                isLiveStreamActive
                  ? void disconnectStream()
                  : void connectLiveAvatarStream()
              }
              disabled={isConnecting}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                isLiveStreamActive
                  ? "bg-red-600/90 hover:bg-red-700 text-white border-red-400/40"
                  : "bg-[#0F3D34]/95 hover:bg-[#145246] text-[#F4F0E6] border-[#E7C678]/40"
              }`}
            >
              {isConnecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isLiveStreamActive ? (
                <VideoOff className="w-3.5 h-3.5" />
              ) : (
                <Video className="w-3.5 h-3.5 text-[#E7C678]" />
              )}
              <span>
                {isConnecting
                  ? "Connecting..."
                  : isLiveStreamActive
                  ? "End Avatar Stream"
                  : `Connect ${
                      config.provider === "tavus"
                        ? "Tavus Live"
                        : config.provider === "heygen"
                        ? "HeyGen Live"
                        : "WebRTC Avatar"
                    }`}
              </span>
            </button>
          ) : (
            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#081210]/80 border border-white/12 text-[11px] text-[#C8C3B5]"
              title="Ready for Tavus, HeyGen, or custom WebRTC stream configuration in environment secrets"
            >
              <Radio className="w-3 h-3 text-[#E7C678]" />
              <span>WebRTC Slot Ready (Tavus / HeyGen)</span>
            </div>
          )}
        </div>
      </div>

      {streamError && (
        <div className="absolute top-12 left-4 right-4 z-30 px-3 py-2 rounded-lg bg-red-950/90 border border-red-400/30 text-xs text-red-100">
          {streamError}
        </div>
      )}
    </div>
  );
};
