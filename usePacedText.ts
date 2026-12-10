import { useEffect, useRef, useState } from "react";

/**
 * Smoothly reveals streaming or freshly-delivered text word-by-word so the
 * active teaching session reads like a calm, paced 1-on-1 teacher rather
 * than dumping a sudden block of text.
 */
export function usePacedText(
  targetText: string,
  active: boolean,
  wordsPerTick = 2,
  intervalMs = 42
): string {
  const [visibleCount, setVisibleCount] = useState<number>(() =>
    active ? 0 : targetText.length
  );
  const prevTextRef = useRef<string>(targetText);

  useEffect(() => {
    // If target text shrunk or changed to a new message (not an append), reset cleanly
    if (prevTextRef.current && !targetText.startsWith(prevTextRef.current)) {
      setVisibleCount(active ? 0 : targetText.length);
    }
    prevTextRef.current = targetText;
  }, [targetText, active]);

  useEffect(() => {
    if (!active) {
      setVisibleCount(targetText.length);
      return;
    }

    if (visibleCount >= targetText.length) {
      return;
    }

    const timer = window.setTimeout(() => {
      setVisibleCount((prev) => {
        if (prev >= targetText.length) return prev;
        // Advance to the end of the next N words/spaces
        let idx = prev;
        let wordsSeen = 0;
        while (idx < targetText.length && wordsSeen < wordsPerTick) {
          idx += 1;
          const ch = targetText[idx - 1];
          if (ch === " " || ch === "\n") {
            wordsSeen += 1;
          }
        }
        return Math.min(targetText.length, Math.max(prev + 4, idx));
      });
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [active, intervalMs, targetText, visibleCount, wordsPerTick]);

  if (!active || visibleCount >= targetText.length) {
    return targetText;
  }
  return targetText.slice(0, visibleCount);
}
