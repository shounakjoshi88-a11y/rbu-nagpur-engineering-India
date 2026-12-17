

export interface PaperDashHandle {
  set(value: number): void;
  stop(): void;
}

export interface DashEls {
  title: HTMLElement;
  line: HTMLElement;
  pct: HTMLElement;
}

export type Pt = [number, number];
export type RGB = [number, number, number];

export interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  s: number;
}
export interface Ring {
  x: number;
  age: number;
}
export interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  c: string;
}
export interface Fish {
  x: number;
  dir: number;
  u: number;
  kind: number;
  s: number;
  out: boolean;
}
export interface Sprite {
  c: HTMLCanvasElement;
  w: number;
  h: number;
  ax: number;
  ay: number;
}
