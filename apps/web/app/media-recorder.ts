/**
 * Hjælpefunktioner til mikrofonoptagelse i browseren via MediaRecorder.
 * Rene funktioner, så de kan testes uden en rigtig browser.
 */

export type RecorderSupport = {
  supported: boolean;
  reason: string | null;
};

export function mediaRecorderSupport(
  hasWindow: boolean,
  hasMediaRecorder: boolean,
  hasGetUserMedia: boolean,
): RecorderSupport {
  if (!hasWindow) return { supported: false, reason: "Ingen browserkontekst." };
  if (!hasMediaRecorder || !hasGetUserMedia) {
    return { supported: false, reason: "Din browser understøtter ikke optagelse – upload en fil i stedet." };
  }
  return { supported: true, reason: null };
}

export function isRecordingSupported(): boolean {
  if (typeof window === "undefined") return false;
  return mediaRecorderSupport(
    true,
    typeof window.MediaRecorder !== "undefined",
    typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function",
  ).supported;
}

/** "audio/webm;codecs=opus" → "audio/webm" – formatet, som API'et gemmer. */
export function formatFromMimeType(mimeType: string | null | undefined, fallback = "audio/webm"): string {
  const base = mimeType?.split(";")[0]?.trim() ?? "";
  return base.startsWith("audio/") ? base : fallback;
}

/** Sekunder → "2:07" (eller "0:08") til optagelsesuret. */
export function formatRecordedSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
