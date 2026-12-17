

export type ImageKind = "events" | "team";

export interface ProcessedImage {
  blob: Blob;
  thumb: Blob;
  width: number;
  height: number;
  originalBytes: number;
  originalWidth: number;
  originalHeight: number;
}

export interface ImageBudget {
  maxEdge: number;
  thumbEdge: number;
  startQuality: number;
  minQuality: number;
  /** Soft ceiling for the main image before reducing quality. */
  softBytes: number;
  /** Soft ceiling for the thumbnail. */
  thumbSoftBytes: number;
  square: boolean;
}

export interface UploadResult {
  url: string;
  thumbUrl: string;
}