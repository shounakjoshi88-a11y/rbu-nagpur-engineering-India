import { TAU } from "./constants";
import type { Pt } from "./types";

export function createPainter(ctx: CanvasRenderingContext2D, grain: HTMLCanvasElement) {
  const pat = ctx.createPattern(grain, "repeat");

    function sheet(path: () => void, fill: string, blur = 14, oy = -5, depth = 0) {
      ctx.save();
      if (depth) {
        ctx.translate(depth * 0.6, depth);
        ctx.beginPath();
        path();
        ctx.shadowColor = "rgba(70,20,10,.38)";
        ctx.shadowBlur = blur + 6;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "rgba(80,25,15,.34)";
        ctx.fill();
        ctx.translate(-depth * 0.6, -depth);
      }
      ctx.beginPath();
      path();
      if (!depth) {
        ctx.shadowColor = "rgba(80,30,15,.28)";
        ctx.shadowBlur = blur;
        ctx.shadowOffsetY = oy;
      }
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.shadowColor = "transparent";
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fill();
      }
      ctx.restore();
    }

    function light(path: () => void, x0: number, y0: number, x1: number, y1: number) {
      const l = ctx.createLinearGradient(x0, y0, x1, y1);
      l.addColorStop(0, "rgba(255,255,255,.42)");
      l.addColorStop(0.5, "rgba(255,255,255,0)");
      l.addColorStop(1, "rgba(90,30,20,.3)");
      ctx.beginPath();
      path();
      ctx.fillStyle = l;
      ctx.fill();
    }

    function poly(pts: Pt[], col: string, b = 4, o = 2, d?: number) {
      const path = () => {
        pts.forEach((v, i) => (i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1])));
        ctx.closePath();
      };
      const X = pts.map((v) => v[0]);
      const Y = pts.map((v) => v[1]);
      const x0 = Math.min(...X);
      const x1 = Math.max(...X);
      const y0 = Math.min(...Y);
      const y1 = Math.max(...Y);
      sheet(path, col, b, o, d ?? (b ? 3 : 0));
      if (b) light(path, x0, y0, x1, y1);
    }

    function matteDisc(x: number, y: number, r: number, col: string, b = 20) {
      sheet(() => ctx.arc(x, y, r, 0, TAU), col, b, -5, 0);
    }

    function disc(x: number, y: number, r: number, col: string, b = 8) {
      const path = () => ctx.arc(x, y, r, 0, TAU);
      sheet(path, col, b, 3, r > 10 ? 5 : 0);
      if (r > 3) {
        const l = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r);
        l.addColorStop(0, "rgba(255,255,255,.6)");
        l.addColorStop(0.55, "rgba(255,255,255,0)");
        l.addColorStop(1, "rgba(110,35,15,.38)");
        ctx.beginPath();
        path();
        ctx.fillStyle = l;
        ctx.fill();
      }
    }

    function cloud(x: number, y: number, s: number) {
      const puffs: [number, number, number][] = [
        [0, 0, 20],
        [28, -14, 28],
        [58, 2, 19],
        [29, 5, 20],
      ];
      const path = () =>
        puffs.forEach(([a, b, r]) => {
          ctx.moveTo(x + (a + r) * s, y + b * s);
          ctx.arc(x + a * s, y + b * s, r * s, 0, TAU);
        });
      sheet(path, "#F6E3D4", 14, 6, 7 * s);
      ctx.save();
      ctx.beginPath();
      path();
      ctx.clip();
      for (const [a, b, r] of [puffs[3], puffs[0], puffs[2], puffs[1]]) {
        const cx = x + a * s;
        const cy = y + b * s;
        const R2 = r * s;
        const l = ctx.createRadialGradient(cx - R2 * 0.3, cy - R2 * 0.45, 1, cx, cy, R2 * 1.05);
        l.addColorStop(0, "#FFFFFF");
        l.addColorStop(0.65, "#FFF6EC");
        l.addColorStop(1, "rgba(232,190,170,0)");
        ctx.fillStyle = l;
        ctx.beginPath();
        ctx.arc(cx, cy, R2 * 1.05, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    function fish(x: number, y: number, ang: number, s: number, col: string, fin: string, flip: number) {
      const wag = 0.2;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.scale(s, s * flip);
      ctx.save();
      ctx.translate(-24, 0);
      ctx.rotate(wag);
      poly([[3, 0], [-24, -19], [-16, -2]], fin, 4, 2);
      poly([[3, 0], [-16, -2], [-24, 17]], col, 4, 2);
      ctx.restore();
      poly([[-10, -12], [0, -29], [13, -14]], fin, 3, 1);
      poly([[-8, 11], [-4, 23], [8, 13]], fin, 3, 1);
      const body = () => {
        ctx.moveTo(34, 1);
        ctx.bezierCurveTo(22, -19, -6, -21, -27, -4);
        ctx.lineTo(-27, 4);
        ctx.bezierCurveTo(-6, 21, 22, 19, 34, 1);
        ctx.closePath();
      };
      sheet(body, col, 8, 3, 3);
      light(body, 0, -20, 8, 20);
      ctx.save();
      ctx.beginPath();
      body();
      ctx.clip();
      ctx.fillStyle = "rgba(255,252,244,.8)";
      ctx.beginPath();
      ctx.moveTo(36, 2);
      ctx.quadraticCurveTo(5, 7, -30, 1);
      ctx.lineTo(-30, 24);
      ctx.lineTo(36, 24);
      ctx.fill();
      ctx.strokeStyle = "rgba(80,30,15,.25)";
      ctx.lineWidth = 1.4;
      for (let a = -14; a <= 6; a += 9) {
        for (let b = -12; b <= 0; b += 8) {
          ctx.beginPath();
          ctx.arc(a + (b % 16 ? 4 : 0), b, 5, -1.2, 1.2);
          ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.arc(8, 0, 13, -1, 1);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(4, 4);
      ctx.rotate(Math.sin(1 + y * 0.05) * 0.4);
      poly([[0, 0], [-15, 4], [-10, 13]], fin, 3, 1);
      ctx.restore();
      disc(20, -5, 6, "#FFFFFF", 2);
      ctx.fillStyle = "#3D2A23";
      ctx.beginPath();
      ctx.arc(21.5, -5, 3.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(22.6, -6.4, 1.1, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#3D2A23";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(33, 3);
      ctx.quadraticCurveTo(28, 7, 25, 5);
      ctx.stroke();
      ctx.restore();
    }

    function boatBody() {
      poly([[0, -118], [0, -30], [-54, -30]], "#FFFFFF");
      poly([[0, -118], [54, -30], [0, -30]], "#EFE3D2");
      poly([[-84, -36], [-30, -48], [34, -48], [84, -36], [0, -30]], "#C9AE93", 3, 1);

      // The captain: a paperclip with eyes.
      ctx.save();
      ctx.translate(30, -38);
      ctx.strokeStyle = "#7C8791";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-3, 4);
      ctx.lineTo(-3, -18);
      ctx.arc(2, -18, 5, Math.PI, TAU);
      ctx.lineTo(7, 6);
      ctx.arc(0, 6, 7, 0, Math.PI);
      ctx.lineTo(-7, -24);
      ctx.arc(1, -24, 8, Math.PI, TAU);
      ctx.lineTo(9, 0);
      ctx.stroke();
      for (const ex of [-3, 6]) {
        disc(ex, -25, 4, "#fff", 2);
        ctx.fillStyle = "#3D2A23";
        ctx.beginPath();
        ctx.arc(ex + 1, -25, 1.8, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      poly([[-84, -36], [0, -36], [0, 18], [-48, 18]], "#FFFDF8", 8, 5);
      poly([[0, -36], [84, -36], [48, 18], [0, 18]], "#E6D5BF", 8, 5);
    }

    function islandBody(x: number, y: number) {
      poly([[x - 100, y + 40], [x - 50, y - 22], [x, y - 44], [x + 60, y - 18], [x + 110, y + 40]], "#E9B56B", 10, -3);
      poly([[x + 18, y - 38], [x + 24, y - 132], [x + 44, y - 132], [x + 50, y - 28]], "#FFFDF8");
      poly([[x + 21, y - 96], [x + 47, y - 96], [x + 48, y - 74], [x + 20, y - 74]], "#C05F41", 0, 0);
      poly([[x + 18, y - 132], [x + 34, y - 154], [x + 50, y - 132]], "#C05F41");
      poly([[x - 38, y - 20], [x - 34, y - 76], [x - 28, y - 76], [x - 28, y - 20]], "#8A5A44");
      for (const a of [-2.9, -2.2, -1, -0.2]) {
        const cx = x - 31;
        const cy = y - 76;
        poly(
          [
            [cx, cy],
            [cx + Math.cos(a - 0.25) * 26, cy + Math.sin(a - 0.25) * 26],
            [cx + Math.cos(a) * 44, cy + Math.sin(a) * 44 + 12],
          ],
          "#6F8F6A",
        );
      }
    }

    return { poly, disc, matteDisc, cloud, fish, boatBody, islandBody };
  }


export type PaperPainter = ReturnType<typeof createPainter>;
