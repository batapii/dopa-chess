/** 勝ったときの火花・紙吹雪・リング・文字。全画面の canvas に描く。 */

type Particle =
  | { kind: 'spark'; x: number; y: number; vx: number; vy: number; life: number; color: string }
  | { kind: 'confetti'; x: number; y: number; vx: number; vy: number; rot: number; life: number; color: string }
  | { kind: 'ring'; x: number; y: number; size: number; life: number; color: string }
  | { kind: 'text'; x: number; y: number; text: string; life: number; color: string }
  | { kind: 'shard'; x: number; y: number; vx: number; vy: number; rot: number; vr: number; w: number; h: number; life: number; color: string };

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const nav = navigator as Navigator & { deviceMemory?: number };
/** スマホ・タブレット（指で操作する端末） */
const touch = matchMedia('(pointer: coarse)').matches;
/** 低スペック端末やスマホでは粒の数と解像度を落とす */
export const low = touch || (navigator.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
/** 一度に出す粒の上限。連勝で続けて出ても重くならないように */
const MAX = low ? 140 : 320;

let cv: HTMLCanvasElement;
let cx: CanvasRenderingContext2D;
let particles: Particle[] = [];
let raf = 0;
let scale = 1;
let last = 0;

const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

function fit(): void {
  // 紙吹雪は細かさがいらないので、スマホでは等倍で描く（2〜3倍で描くと塗る画素が4〜9倍になる）
  scale = Math.min(devicePixelRatio || 1, low ? 1 : 1.5);
  cv.width = Math.round(innerWidth * scale);
  cv.height = Math.round(innerHeight * scale);
}

export function initParticles(canvas: HTMLCanvasElement): void {
  cv = canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  cx = ctx;
  fit();
  cv.hidden = true;
  addEventListener('resize', fit);
}

/** 粒が動いていなければ動かし始める */
function run(): void {
  if (raf) return;
  // 粒がないあいだは canvas を消しておく（全画面の透明な層を合成し続けないため）
  cv.hidden = false;
  last = performance.now();
  raf = requestAnimationFrame(tick);
}

/** ボスの駒が粉々に砕ける：大きめの破片が回りながら落ちる */
export function shards(x: number, y: number, colors: readonly string[]): void {
  if (reduced || !cx) return;
  const n = low ? 26 : 48;
  for (let i = 0; i < n && particles.length < MAX + 60; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 2 + Math.random() * 8;
    particles.push({
      kind: 'shard',
      x: x + (Math.random() - 0.5) * 30,
      y: y + (Math.random() - 0.5) * 40,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 4,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.5,
      w: 6 + Math.random() * 14,
      h: 4 + Math.random() * 10,
      life: 70 + Math.random() * 30,
      color: pick(colors),
    });
  }
  run();
}

/** 回っている駒のまわりに散る、少しの火の粉 */
export function embers(x: number, y: number, colors: readonly string[]): void {
  if (reduced || !cx) return;
  for (let i = 0; i < (low ? 14 : 28) && particles.length < MAX; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const v = 2 + Math.random() * 5;
    particles.push({ kind: 'spark', x: x + (Math.random() - 0.5) * 40, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 26 + Math.random() * 20, color: pick(colors) });
  }
  run();
}

export function burst(x: number, y: number, big: boolean, colors: readonly string[], glyphs: readonly string[] = ['!!', '#', '1-0', 'Kx']): void {
  if (reduced || !cx) return;
  const k = (low ? 0.45 : 1) * (big ? 1.6 : 1);
  const add = (p: Particle) => {
    if (particles.length < MAX) particles.push(p);
  };
  for (let i = 0; i < 60 * k; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 3 + Math.random() * 9;
    add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 40 + Math.random() * 30, color: pick(colors) });
  }
  for (let i = 0; i < 90 * k; i++) {
    add({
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
  particles.push({ kind: 'text', x, y, text: pick(glyphs), life: 60, color: pick(colors) });
  run();
}

function tick(now: number): void {
  // 画面のリフレッシュレートや処理落ちに関係なく、同じ速さで動かす（60fps を 1 とする）
  const dt = Math.min(3, (now - last) / (1000 / 60));
  last = now;
  const s = scale;
  cx.setTransform(1, 0, 0, 1, 0, 0);
  cx.clearRect(0, 0, cv.width, cv.height);
  const alive: Particle[] = [];
  for (const p of particles) {
    p.life -= dt;
    if (p.life > 0) alive.push(p);
  }
  particles = alive;
  for (const p of particles) {
    cx.globalAlpha = Math.min(1, p.life / 30);
    switch (p.kind) {
      case 'spark':
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 0.25 * dt;
        p.vx *= 0.97 ** dt;
        cx.setTransform(s, 0, 0, s, 0, 0);
        cx.fillStyle = p.color;
        cx.fillRect(p.x, p.y, 4, 4);
        break;
      case 'confetti': {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += 0.1 * dt;
        // save/restore を使わず、回転と位置を一度に指定する
        const c = Math.cos(p.rot) * s;
        const n = Math.sin(p.rot) * s;
        cx.setTransform(c, n, -n, c, p.x * s, p.y * s);
        cx.fillStyle = p.color;
        cx.fillRect(-5, -3, 10, 6);
        break;
      }
      case 'ring':
        p.size += 6 * dt;
        cx.setTransform(s, 0, 0, s, 0, 0);
        cx.strokeStyle = p.color;
        cx.lineWidth = 4;
        cx.beginPath();
        cx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        cx.stroke();
        break;
      case 'shard': {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 0.35 * dt;
        p.rot += p.vr * dt;
        const c = Math.cos(p.rot) * s;
        const n = Math.sin(p.rot) * s;
        cx.setTransform(c, n, -n, c, p.x * s, p.y * s);
        cx.fillStyle = p.color;
        cx.beginPath();
        cx.moveTo(-p.w / 2, -p.h / 2);
        cx.lineTo(p.w / 2, -p.h / 3);
        cx.lineTo(0, p.h / 2);
        cx.closePath();
        cx.fill();
        break;
      }
      case 'text':
        p.y -= 1.5 * dt;
        cx.setTransform(s, 0, 0, s, 0, 0);
        cx.fillStyle = p.color;
        cx.font = '40px "Dela Gothic One", sans-serif';
        cx.textAlign = 'center';
        cx.fillText(p.text, p.x, p.y);
        break;
    }
  }
  cx.globalAlpha = 1;
  if (particles.length) {
    raf = requestAnimationFrame(tick);
  } else {
    raf = 0;
    cv.hidden = true;
  }
}
