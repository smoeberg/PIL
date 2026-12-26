import { describe, expect, it, vi } from "vitest";
import { AudioUploadSession } from "../lib/audio-upload";
import type { AudioAsset, AudioAssetInput, AudioFileUploadResult } from "../lib/auth";

const input: AudioAssetInput = {
  kind: "STUDENT_RECORDING",
  format: "audio/webm",
  sharingScope: "PRIVATE",
};

const asset: AudioAsset = {
  id: "asset-1",
  status: "DRAFT",
  kind: "STUDENT_RECORDING",
  uploaderId: "student-1",
  assignmentId: null,
  pieceVersionId: null,
  anchor: null,
  format: "audio/webm",
  durationSec: null,
  checksum: null,
  provenance: null,
  rightsStatus: "UNKNOWN",
  sharingScope: "PRIVATE",
  retentionUntil: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  assignment: null,
  pieceVersion: null,
};

describe("AudioUploadSession", () => {
  it("kræver en fil, før der oprettes et asset", async () => {
    const createAsset = vi.fn(async (_input: AudioAssetInput) => asset);
    const uploadFile = vi.fn(async (_assetId: string, _file: Blob): Promise<AudioFileUploadResult> => ({
      id: asset.id,
      checksum: "sha256-test",
      byteSize: 5,
    }));
    const session = new AudioUploadSession({ createAsset, uploadFile });

    await expect(session.save(input, null)).rejects.toMatchObject({ status: 400 });
    await expect(session.save(input, new Blob([]))).rejects.toMatchObject({ status: 400 });
    expect(createAsset).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("genbruger samme asset og fil efter en mislykket upload", async () => {
    const createAsset = vi.fn(async (_input: AudioAssetInput) => asset);
    let attempts = 0;
    const uploadFile = vi.fn(async (_assetId: string, _file: Blob): Promise<AudioFileUploadResult> => {
      attempts += 1;
      if (attempts === 1) throw new Error("network");
      return { id: asset.id, checksum: "sha256-test", byteSize: 5 };
    });
    const session = new AudioUploadSession({ createAsset, uploadFile });
    const file = new Blob(["audio"], { type: "audio/webm" });

    await expect(session.save(input, file)).rejects.toThrow("network");
    expect(session.pending?.asset.id).toBe(asset.id);

    await expect(session.save(input, null)).resolves.toMatchObject({ checksum: "sha256-test" });
    expect(createAsset).toHaveBeenCalledTimes(1);
    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(uploadFile.mock.calls[1]?.[0]).toBe(asset.id);
    expect(uploadFile.mock.calls[1]?.[1]).toBe(file);
    expect(session.pending).toBeNull();
  });

  it("bruger en ny valgt fil ved retry på samme asset", async () => {
    const createAsset = vi.fn(async (_input: AudioAssetInput) => asset);
    const uploadFile = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error("file too large"), { status: 413 }))
      .mockResolvedValueOnce({ id: asset.id, checksum: "sha256-small", byteSize: 5 });
    const session = new AudioUploadSession({ createAsset, uploadFile });
    const oversized = new Blob(["oversized"], { type: "audio/webm" });
    const replacement = new Blob(["small"], { type: "audio/webm" });

    await expect(session.save(input, oversized)).rejects.toMatchObject({ status: 413 });
    await expect(session.save(input, replacement)).resolves.toMatchObject({ checksum: "sha256-small" });
    expect(createAsset).toHaveBeenCalledTimes(1);
    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(uploadFile.mock.calls[1]?.[1]).toBe(replacement);
    expect(session.pending).toBeNull();
  });
});
