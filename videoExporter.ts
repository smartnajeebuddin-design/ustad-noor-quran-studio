import type { AyahData, TopicScene } from "../types/studio";

export interface ExportBroadcastVideoOptions {
  ayah: AyahData | null;
  topic: TopicScene;
  spokenScript: string;
  audioBase64?: string | null;
  onProgress?: (label: string) => void;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export async function exportBroadcastVideo({
  ayah,
  topic,
  spokenScript,
  audioBase64,
  onProgress,
}: ExportBroadcastVideoOptions): Promise<{ blob: Blob; extension: string }> {
  onProgress?.("Preparing 1280×720 broadcast canvas...");

  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is not available in this browser.");
  }

  const bgImage = await loadImage(topic.imagePath);

  const canvasStream = canvas.captureStream(30);
  let audioCtx: AudioContext | null = null;
  let audioElement: HTMLAudioElement | null = null;
  let durationMs = 6000;

  if (audioBase64) {
    onProgress?.("Attaching Ustad Noor voiceover audio...");
    audioCtx = new AudioContext();
    audioElement = new Audio(`data:audio/wav;base64,${audioBase64}`);
    await new Promise<void>((resolve) => {
      if (!audioElement) return resolve();
      audioElement.onloadedmetadata = () => {
        if (audioElement && Number.isFinite(audioElement.duration)) {
          durationMs = Math.min(25000, Math.max(4000, audioElement.duration * 1000));
        }
        resolve();
      };
      audioElement.onerror = () => resolve();
    });

    const source = audioCtx.createMediaElementSource(audioElement);
    const dest = audioCtx.createMediaStreamDestination();
    source.connect(dest);
    source.connect(audioCtx.destination);
    dest.stream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
  }

  const candidateMimes = [
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  const supportedMime =
    typeof MediaRecorder !== "undefined"
      ? candidateMimes.find((m) => MediaRecorder.isTypeSupported(m))
      : undefined;

  const recorder = supportedMime
    ? new MediaRecorder(canvasStream, {
        mimeType: supportedMime,
        videoBitsPerSecond: 3_500_000,
      })
    : new MediaRecorder(canvasStream, {
        videoBitsPerSecond: 3_500_000,
      });
  const effectiveMime = recorder.mimeType || supportedMime || "video/webm";
  const extension = effectiveMime.includes("mp4") ? "mp4" : "webm";

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const renderFrame = (progress: number) => {
    ctx.fillStyle = "#0B1613";
    ctx.fillRect(0, 0, 1280, 720);

    if (bgImage) {
      const scale = 1 + progress * 0.04;
      const w = 1280 * scale;
      const h = 720 * scale;
      const x = (1280 - w) / 2;
      const y = (720 - h) / 2;
      ctx.globalAlpha = 0.35;
      ctx.drawImage(bgImage, x, y, w, h);
      ctx.globalAlpha = 1;
    }

    const grad = ctx.createLinearGradient(0, 0, 0, 720);
    grad.addColorStop(0, "rgba(11, 22, 19, 0.85)");
    grad.addColorStop(0.5, "rgba(11, 22, 19, 0.72)");
    grad.addColorStop(1, "rgba(9, 18, 16, 0.94)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 720);

    // Top Studio Header Bar
    ctx.fillStyle = "#E7C678";
    ctx.font = "600 18px sans-serif";
    ctx.fillText("USTAD NOOR · DAILY TAFSEER BROADCAST", 64, 62);

    ctx.fillStyle = "#D6D1C4";
    ctx.font = "500 18px sans-serif";
    const rightHeader = ayah
      ? `${ayah.surahNameEnglish} (${ayah.surahNumber}:${ayah.ayahNumber})`
      : topic.titleEnglish;
    const textWidth = ctx.measureText(rightHeader).width;
    ctx.fillText(rightHeader, 1216 - textWidth, 62);

    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(64, 84);
    ctx.lineTo(1216, 84);
    ctx.stroke();

    // Topic Title
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "600 34px Georgia, serif";
    ctx.fillText(topic.titleEnglish, 64, 144);

    if (ayah) {
      // Arabic verse right-aligned
      ctx.save();
      ctx.direction = "rtl";
      ctx.textAlign = "right";
      ctx.fillStyle = "#E7C678";
      ctx.font = "600 40px serif";
      const arabicLines = wrapLines(ctx, ayah.arabicText, 1140, 3);
      arabicLines.forEach((line, idx) => {
        ctx.fillText(line, 1216, 235 + idx * 62);
      });
      ctx.restore();

      // English translation
      ctx.fillStyle = "#F4F0E6";
      ctx.font = "400 24px sans-serif";
      const enLines = wrapLines(ctx, ayah.englishTranslation, 1140, 3);
      enLines.forEach((line, idx) => {
        ctx.fillText(line, 64, 465 + idx * 34);
      });
    } else {
      ctx.fillStyle = "#F4F0E6";
      ctx.font = "400 24px sans-serif";
      const scriptLines = wrapLines(ctx, spokenScript, 1140, 5);
      scriptLines.forEach((line, idx) => {
        ctx.fillText(line, 64, 240 + idx * 38);
      });
    }

    // Bottom progress bar
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(64, 652, 1152, 4);
    ctx.fillStyle = "#E7C678";
    ctx.fillRect(64, 652, 1152 * progress, 4);
  };

  onProgress?.("Rendering broadcast frames...");
  recorder.start(250);
  if (audioElement) {
    await audioElement.play().catch(() => {});
  }

  const startTime = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = performance.now() - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      renderFrame(progress);
      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(tick);
  });

  if (audioElement) {
    audioElement.pause();
  }
  if (audioCtx) {
    await audioCtx.close().catch(() => {});
  }

  const blob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: effectiveMime }));
    };
    recorder.stop();
  });

  return { blob, extension };
}
