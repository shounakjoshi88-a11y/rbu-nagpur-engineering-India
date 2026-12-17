import type { RGB } from "./types";

export const TAU = Math.PI * 2;

export const LINES = [
  "Folding the boat. Instructions were in another language.",
  "Captain is a paperclip. We had a small budget.",
  "A fish wants to board. It has no ticket.",
  "Nearly there. Please nobody sneeze.",
  "Ashore! EI Admin is ready, only slightly soggy.",
];

export const WAVES: [number, number, number, number][] = [
  [0.57, 7, 104, 0.8],
  [0.62, 10, 148, -1.1],
  [0.68, 13, 196, 1.25],
  [0.75, 18, 170, -1.55],
  [0.84, 16, 142, 1.9],
];

export const WAVE_COLS: [RGB, RGB][] = [
  [
    [240, 196, 170],
    [222, 150, 135],
  ],
  [
    [235, 176, 151],
    [235, 176, 151],
  ],
  [
    [217, 119, 87],
    [217, 119, 87],
  ],
  [
    [192, 95, 65],
    [192, 95, 65],
  ],
  [
    [168, 76, 51],
    [168, 76, 51],
  ],
];

export const KINDS: [string, string][] = [
  ["#F0B267", "#E08A45"],
  ["#FFFDF8", "#D97757"],
  ["#8DB5A8", "#5F8F86"],
];

export const rgb = (a: RGB) => `rgb(${a[0] | 0},${a[1] | 0},${a[2] | 0})`;
export const mixRGB = (a: RGB, b: RGB, k: number): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
