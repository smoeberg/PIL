import { describe, expect, it } from "vitest";
import {
  formatFromMimeType,
  formatRecordedSeconds,
  mediaRecorderSupport,
} from "../app/media-recorder";

describe("media-recorder", () => {
  it("udleder lydformatet fra MediaRecorders mimeType og fjerner codec-parametre", () => {
    expect(formatFromMimeType("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(formatFromMimeType("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(formatFromMimeType("audio/ogg")).toBe("audio/ogg");
  });

  it("falder tilbage til audio/webm ved ukendt eller manglende mimeType", () => {
    expect(formatFromMimeType(null)).toBe("audio/webm");
    expect(formatFromMimeType(undefined)).toBe("audio/webm");
    expect(formatFromMimeType("")).toBe("audio/webm");
    expect(formatFromMimeType("video/webm;codecs=vp8")).toBe("audio/webm");
  });

  it("fortæller, at miljøer uden MediaRecorder ikke understøtter optagelse", () => {
    expect(mediaRecorderSupport(false, true, true)).toEqual({
      supported: false,
      reason: "Ingen browserkontekst.",
    });
    expect(mediaRecorderSupport(true, false, true).supported).toBe(false);
    expect(mediaRecorderSupport(true, true, false).supported).toBe(false);
    expect(mediaRecorderSupport(true, true, true)).toEqual({ supported: true, reason: null });
  });

  it("formaterer optagelsesuret som minutter og sekunder", () => {
    expect(formatRecordedSeconds(0)).toBe("0:00");
    expect(formatRecordedSeconds(8)).toBe("0:08");
    expect(formatRecordedSeconds(67)).toBe("1:07");
    expect(formatRecordedSeconds(3600)).toBe("60:00");
    expect(formatRecordedSeconds(-5)).toBe("0:00");
  });
});
