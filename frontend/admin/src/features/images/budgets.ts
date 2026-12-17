import type { ImageBudget, ImageKind } from "./types";

export const BUDGETS: Record<ImageKind, ImageBudget> = {
  events: {
    maxEdge: 1600,
    thumbEdge: 480,
    startQuality: 0.84,
    minQuality: 0.66,
    softBytes: 520 * 1024,
    thumbSoftBytes: 95 * 1024,
    square: false,
  },
  team: {
    maxEdge: 800,
    thumbEdge: 240,
    startQuality: 0.84,
    minQuality: 0.68,
    softBytes: 260 * 1024,
    thumbSoftBytes: 45 * 1024,
    square: true,
  },
};
