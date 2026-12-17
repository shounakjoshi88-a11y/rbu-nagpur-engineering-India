export interface BootStats {
  fps: number;
  avgMs: number;
  workMs: number;
  quality: number;
  refresh: number;
  frames: number;
  slow: number;
  maxMs: number;
  qchanges: number;
  log: { t: number; ms: number; q: number }[];
}

export function createBootStats(): BootStats {
  return {
    fps: 60,
    avgMs: 16.7,
    workMs: 4,
    quality: 0.7,
    refresh: 60,
    frames: 0,
    slow: 0,
    maxMs: 0,
    qchanges: 0,
    log: [],
  };
}

// Adaptive quality: hold the panel's refresh rate by trading a little
// drawing resolution, never the frame timing.
export function createQualityController(stats: BootStats, onApply: () => void) {
  let quality = 0.7;
  const Q_MIN = 0.45;
  const Q_MAX = 0.86;
  let targetMs = 1000 / 60;
  let deltaAvg = 1000 / 60;
  let workAvg = 4;
  const probe: number[] = [];
  let probeDone = false;
  let badStreak = 0;
  let goodStreak = 0;
  let lastQualityChange = 0;
  let frameCount = 0;
  const recent: number[] = [];

  function applyQuality() {
    stats.qchanges++;
    recent.length = 0;
    onApply();
    stats.quality = +quality.toFixed(2);
  }

  function sample(now: number, realDtMs: number, workMs: number) {
    deltaAvg += (realDtMs - deltaAvg) * 0.06;
    workAvg += (workMs - workAvg) * 0.06;
    if (probeDone) {
      stats.frames++;
      if (realDtMs > targetMs * 1.45) {
        stats.slow++;
        if (stats.log.length < 30) stats.log.push({ t: Math.round(now), ms: +realDtMs.toFixed(1), q: +quality.toFixed(2) });
      }
      if (realDtMs > stats.maxMs) stats.maxMs = +realDtMs.toFixed(1);
      recent.push(realDtMs);
      if (recent.length > 24) recent.shift();
    }
    if (!probeDone) {
      probe.push(realDtMs);
      if (probe.length >= 60) {
        const sorted = probe.slice().sort((a, b) => a - b);
        const low = sorted[Math.floor(sorted.length * 0.2)];
        targetMs = low < 12 ? 1000 / 120 : 1000 / 60;
        probeDone = true;
        stats.refresh = Math.round(1000 / targetMs);
      }
    } else {
      if (targetMs > 12 && deltaAvg < 11) {
        // Late proof of a high-refresh panel: adopt 120Hz so the controller
        // keeps the canvas light enough for it.
        targetMs = 1000 / 120;
        stats.refresh = 120;
      }
      if (recent.length >= 16 && now - lastQualityChange > 900) {
        const slowLimit = targetMs * 1.2;
        let slowCount = 0;
        for (const ms of recent) if (ms > slowLimit) slowCount++;
        const slowRatio = slowCount / recent.length;
        if (slowRatio > 0.3) {
          badStreak++;
          goodStreak = 0;
        } else if (slowRatio === 0 && deltaAvg < targetMs * 1.08 && workAvg < targetMs * 0.42) {
          goodStreak++;
          badStreak = 0;
        } else {
          badStreak = 0;
          goodStreak = 0;
        }
        if (badStreak > 1 && quality > Q_MIN) {
          quality = Math.max(Q_MIN, quality - 0.12);
          badStreak = 0;
          goodStreak = 0;
          lastQualityChange = now;
          applyQuality();
        } else if (goodStreak > 110 && quality < Q_MAX) {
          quality = Math.min(Q_MAX, quality + 0.06);
          badStreak = 0;
          goodStreak = 0;
          lastQualityChange = now;
          applyQuality();
        }
      }
    }
    if (frameCount++ % 12 === 0) {
      stats.fps = Math.round(1000 / deltaAvg);
      stats.avgMs = +deltaAvg.toFixed(2);
      stats.workMs = +workAvg.toFixed(2);
      stats.quality = +quality.toFixed(2);
    }
  }

  return {
    get value() {
      return quality;
    },
    sample,
  };
}
