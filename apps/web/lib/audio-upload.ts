import {
  ApiError,
  postAudioAsset,
  uploadAudioAssetFile,
  type AudioAsset,
  type AudioAssetInput,
  type AudioFileUploadResult,
} from "./auth";

export type PendingAudioUpload = {
  asset: AudioAsset;
  file: Blob;
};

export type AudioUploadDependencies = {
  createAsset: (input: AudioAssetInput) => Promise<AudioAsset>;
  uploadFile: (assetId: string, file: Blob) => Promise<AudioFileUploadResult>;
};

export class AudioUploadSession {
  pending: PendingAudioUpload | null = null;
  private readonly dependencies: AudioUploadDependencies;

  constructor(dependencies: AudioUploadDependencies = {
    createAsset: postAudioAsset,
    uploadFile: uploadAudioAssetFile,
  }) {
    this.dependencies = dependencies;
  }

  async save(input: AudioAssetInput, file: Blob | null): Promise<AudioAsset> {
    const selectedFile = this.pending && file === this.pending.file
      ? this.pending.file
      : file ?? this.pending?.file;
    if (!selectedFile || selectedFile.size === 0) {
      throw new ApiError(400, "Vælg en lydfil eller optag med mikrofonen, før du gemmer.");
    }
    const asset = this.pending?.asset ?? await this.dependencies.createAsset(input);
    this.pending = { asset, file: selectedFile };
    const uploaded = await this.dependencies.uploadFile(asset.id, selectedFile);
    const completed = { ...asset, checksum: uploaded.checksum };
    this.pending = null;
    return completed;
  }
}
