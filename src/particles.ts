/** 勝ったときの火花・紙吹雪・リング・文字。全画面の canvas に描く。 */

type Particle =
  | { kind: 'spark'; x: number; y: number; vx: number; vy: number; life: number; color: string }
  | { kind: 'confetti'; x: number; y: number; vx: number; vy: number; rot: number; life: number; color: string }
  | { kind: 'ring'; x: number; y: number; size: number; life: number; color: string }
  | { kind: 'text'; x: number; y: number; text: string; life: number; color: string };

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const nav = navigator as Navigator & { deviceMemory?: number };
/** 低スペック端末では粒の数と解像度を落とす */
export const low = (navigator.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;

let cv: HTMLCanvasElement;
let cx: CanvasRenderingContext2D;
let particles: Particle[] = [];
let raf = 0;

const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

function fit(): void {
  const r = Math.min(devicePixelRatio || 1, low ? 1 : 2);
  cv.width = innerWidth * r;
  cv.height = innerHeight * r;
  cx.setTransform(r, 0, 0, r, 0, 0);
}

export function initParticles(canvas: HTMLCanvasElement): void {
  cv = canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  cx = ctx;
  fit();
  addEventListener('resize', fit);
}

export function burst(x: number, y: number, big: boolean, colors: readonly string[]): void {
  if (reduced || !cx) return;
  const k = (low ? 0.45 : 1) * (big ? 1.6 : 1);
  for (let i = 0; i < 60 * k; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 3 + Math.random() * 9;
    particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 40 + Math.random() * 30, color: pick(colors) });
  }
  for (let i = 0; i < 90 * k; i++) {
    particles.push({
      kind: 'confetti',
      x: Math.random() * innerWidth,
      y: -20 - Math.random() * 200,
      vx: (Math.random() - 0.5) * 3,
      vy: 2 + Math.random() * 4,
      rot: Math.random() * Math.PI * 2,
      life: 160,
      color: pick(colors),
    });
  }
  for (let i = 0; i < 3; i++) particles.push({ kind: 'ring', x, y, size: 10 + i * 25, life: 40, color: pick(colors) });
  particles.push({ kind: 'text', x, y, text: pick(['!!', '#', '1-0', 'Kx']), life: 60, color: pick(colors) });
  if (!raf) raf = requestAnimationFrame(tick);
}

function tick(): void {
  cx.clearRect(0, 0, innerWidth, innerHeight);
  particles = particles.filter((p) => --p.life > 0);
  for (const p of particles) {
    cx.globalAlpha = Math.min(1, p.life / 30);
    cx.fillStyle = cx.strokeStyle = p.color;
    switch (p.kind) {
      case 'spark':
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.25;
        p.vx *= 0.97;
        cx.fillRect(p.x, p.y, 4, 4);
        break;
      case 'confetti':
        p.x += p.vx;
        p.y += p.vy;
        p.rot += 0.1;
        cx.save();
        cx.translate(p.x, p.y);
        cx.rotate(p.rot);
        cx.fillRect(-5, -3, 10, 6);
        cx.restore();
        break;
      case 'ring':
        p.size += 6;
        cx.lineWidth = 4;
        cx.beginPath();
        cx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        cx.stroke();
        break;
      case 'text':
        p.y -= 1.5;
        cx.font = '40px "Dela Gothic One", sans-serif';
        cx.textAlign = 'center';
        cx.fillText(p.text, p.x, p.y);
        break;
    }
  }
  cx.globalAlpha = 1;
  raf = particles.length ? requestAnimationFrame(tick) : 0;
}
