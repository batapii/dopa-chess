/**
 * 決め手を縦長の短い動画（720×1280、約3秒）にして保存・共有する。
 * 画面をそのまま録るのではなく、決め手の場面を canvas に描き直して MediaRecorder で録る。
 */
import { font, pieceImage } from './share.ts';

export type ClipKind = 'move' | 'rook' | 'queen' | 'resign' | 'flag';

export interface Clip {
  kind: ClipKind;
  /** 評価の文字（BRILLIANT!! など） */
  grade: string;
  /** 評価の色 */
  gradeColor: string;
  /** 勝ったあとの連勝数 */
  streak: number;
  /** 指すまでの時間（ミリ秒）。0 は表示しない */
  ms: number;
  cup: boolean;
  boss: boolean;
  /** スローモーションで見せるか（BRILLIANT） */
  slow: boolean;
  /** 紙吹雪の色 */
  colors: readonly string[];
  /** 回転の数（連勝で増える） */
  turns: number;
}

const W = 720;
const H = 1280;
const DUR = 3.2;
const FPS = 30;

/** この端末で動画を作れるか */
export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function' && mimeType() !== '';
}

function mimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* 次を試す */
    }
  }
  return '';
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const easeOut = (x: number): number => 1 - (1 - clamp01(x)) ** 3;

/** 縁取りした太い文字 */
function bigText(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, scale = 1, alpha = 1): void {
  if (alpha <= 0) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  c.rotate(-0.05);
  c.font = font(size, true);
  // 横幅に収まらない文字は縮める
  const fit = Math.min(1, (W - 70) / (c.measureText(text).width + size * 0.16));
  c.scale(scale * fit, scale * fit);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = size * 0.16;
  c.strokeStyle = '#120c06';
  c.strokeText(text, 0, 0);
  c.shadowColor = fill;
  c.shadowBlur = 30;
  c.fillStyle = fill;
  c.fillText(text, 0, 0);
  c.restore();
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
}

export async function makeClip(clip: Clip): Promise<Blob | null> {
  const type = mimeType();
  if (!type) return null;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  if (!c) return null;
  const [wk, bk] = await Promise.all([pieceImage('king', '#f7efdc', '#2b1d12'), pieceImage('king', '#2a221d', '#000')]);

  const cell = 300;
  const bx = W / 2 - cell;
  const by = 470;
  const pw = cell * 0.66;
  const ph = pw * 1.24;
  const mover = clip.kind === 'move' || clip.kind === 'queen';
  // 時間の流れ：キャプション → 動く → 着地（hit）→ 評価 → CHECKMATE
  const startMove = 0.75;
  const moveDur = clip.slow ? 0.75 : 0.28;
  const hit = mover ? startMove + moveDur : 0.95;
  const bits: Bit[] = Array.from({ length: 130 }, () => ({
    x: Math.random() * W,
    y: -40 - Math.random() * 500,
    vx: (Math.random() - 0.5) * 120,
    vy: 260 + Math.random() * 380,
    r: Math.random() * Math.PI,
    color: clip.colors[Math.floor(Math.random() * clip.colors.length)],
  }));
  const caption = clip.kind === 'move' ? 'CHECKMATE IN 1 MOVE' : clip.kind === 'rook' ? 'SACRIFICING THE ROOK!' : clip.kind === 'queen' ? 'PAWN PROMOTES!' : 'WAITING...';
  const finish = clip.kind === 'resign' ? 'RESIGNS' : clip.kind === 'flag' ? 'TIME OUT' : 'CHECKMATE';

  const draw = (t: number): void => {
    // 背景（ボス戦は暗い赤）
    const bg = c.createRadialGradient(W / 2, H * 0.4, 60, W / 2, H * 0.45, H * 0.8);
    bg.addColorStop(0, clip.boss ? '#3a0d0d' : '#1d4a39');
    bg.addColorStop(1, clip.boss ? '#0a0203' : '#0b2219');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = bg;
    c.fillRect(0, 0, W, H);

    // 着地の瞬間に画面が揺れる
    const shake = t > hit && t < hit + 0.35 ? (1 - (t - hit) / 0.35) * 14 : 0;
    c.setTransform(1, 0, 0, 1, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    // ロゴとキャプション（1文字ずつ）
    c.fillStyle = '#f4ecd8';
    c.font = font(46, true);
    c.textAlign = 'center';
    c.fillText('ドパドパチェス', W / 2, 120);
    if (t < hit + 0.1) {
      const n = Math.floor(clamp01(t / 0.6) * caption.length);
      c.font = font(40, true);
      c.fillStyle = '#fff';
      c.fillText(caption.slice(0, n), W / 2, 380);
      if (clip.boss) {
        c.fillStyle = '#ff6a5a';
        c.font = font(30, true);
        c.fillText('BOSS BATTLE', W / 2, 330);
      }
    }

    // 盤
    c.fillStyle = '#3a2414';
    c.fillRect(bx - 22, by - 22, cell * 2 + 44, cell + 44);
    c.fillStyle = '#a87650';
    c.fillRect(bx, by, cell, cell);
    c.fillStyle = '#f0dcb8';
    c.fillRect(bx + cell, by, cell, cell);
    if (t > hit) {
      // 決まったマスを赤く
      c.fillStyle = `rgba(226, 59, 46, ${0.45 * clamp01((t - hit) / 0.2)})`;
      c.fillRect(mover ? bx + cell : bx, by, cell, cell);
    }

    // 黒のキング（取られて回りながら飛ぶ / 投了で倒れる）
    if (bk) {
      const cx = bx + cell * 1.5;
      const cy = by + cell / 2;
      c.save();
      if (clip.kind === 'resign' || clip.kind === 'flag') {
        const p = easeOut((t - 0.6) / 0.5);
        c.translate(cx, cy + ph / 2);
        c.rotate(p * 1.35);
        c.globalAlpha = 1 - clamp01((t - 1.4) / 0.4);
        c.drawImage(bk, -pw / 2, -ph, pw, ph);
      } else if (t < hit) {
        c.translate(cx, cy);
        c.drawImage(bk, -pw / 2, -ph / 2, pw, ph);
      } else {
        const p = (t - hit) / 0.45;
        if (p < 1) {
          c.translate(cx + p * 200, cy - p * 380);
          c.rotate(p * 9);
          c.scale(1 - p * 0.6, 1 - p * 0.6);
          c.globalAlpha = 1 - p;
          c.drawImage(bk, -pw / 2, -ph / 2, pw, ph);
        }
      }
      c.restore();
    }

    // 白のキング（動いて、着地でクルクル回る）
    if (wk) {
      const p = mover ? easeOut((t - startMove) / moveDur) : 0;
      const x = bx + cell * 0.5 + p * cell;
      const sp = (t - hit) / 0.9;
      let sx = 1;
      let hop = 0;
      let sc = 1;
      if (sp > 0 && sp < 1 && clip.kind !== 'resign' && clip.kind !== 'flag') {
        sx = Math.cos(easeOut(sp) * clip.turns * Math.PI * 2);
        hop = Math.sin(sp * Math.PI) * 70;
        sc = 1 + Math.sin(sp * Math.PI) * 0.15;
      }
      c.save();
      c.translate(x, by + cell / 2 - hop);
      c.scale(sx * sc, sc);
      c.drawImage(wk, -pw / 2, -ph / 2, pw, ph);
      c.restore();
    }

    // 衝撃波
    if (t > hit) {
      for (let i = 0; i < 2; i++) {
        const p = (t - hit - i * 0.1) / 0.6;
        if (p <= 0 || p >= 1) continue;
        c.save();
        c.globalAlpha = 1 - p;
        c.strokeStyle = i ? '#fff' : clip.colors[0];
        c.lineWidth = i ? 4 : 9;
        c.beginPath();
        c.arc(mover ? bx + cell * 1.5 : bx + cell / 2, by + cell / 2, 40 + easeOut(p) * 520, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
    }

    // 紙吹雪
    if (t > hit) {
      const dt = t - hit;
      for (const b of bits) {
        const y = b.y + b.vy * dt;
        if (y > H + 20) continue;
        c.save();
        c.translate(b.x + b.vx * dt, y);
        c.rotate(b.r + dt * 6);
        c.fillStyle = b.color;
        c.fillRect(-9, -5, 18, 10);
        c.restore();
      }
    }

    // フラッシュ
    if (t > hit && t < hit + 0.25) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = `rgba(255, 255, 255, ${0.7 * (1 - (t - hit) / 0.25)})`;
      c.fillRect(0, 0, W, H);
    }

    // 評価 → CHECKMATE
    const gl = t - hit;
    const pop = (x: number): number => (x < 0.12 ? 0.6 + (x / 0.12) * 0.6 : Math.max(1, 1.2 - (x - 0.12) * 1.5));
    if (gl > 0 && gl < 0.5 && clip.kind === 'move') bigText(c, clip.grade, W / 2, by + cell / 2, 92, clip.gradeColor, pop(gl));
    const ml = clip.kind === 'move' ? gl - 0.5 : gl;
    if (ml > 0) bigText(c, finish, W / 2, by + cell / 2, 96, '#ff4a3d', pop(ml));

    // 連勝数
    const sl = gl - 0.4;
    if (sl > 0) {
      bigText(c, `${clip.streak}連勝!!`, W / 2, 1010, 110, '#ffd23f', pop(sl));
      if (clip.cup) bigText(c, clip.boss ? 'BOSS DOWN · 優勝!!' : 'トーナメント優勝!!', W / 2, 1120, 52, '#fff6c4', 1, clamp01(sl * 3));
      else if (clip.ms) bigText(c, `${(clip.ms / 1000).toFixed(2)}秒で詰み`, W / 2, 1120, 48, '#f4ecd8', 1, clamp01(sl * 3));
    }

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = '#d6a84a';
    c.font = font(26, false);
    c.textAlign = 'center';
    c.fillText(location.host + location.pathname.replace(/index\.html$/, ''), W / 2, H - 50);
  };

  draw(0);
  const stream = cv.captureStream(FPS);
  let rec: MediaRecorder;
  try {
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_000_000 });
  } catch {
    return null;
  }
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const stopped = new Promise<void>((ok) => {
    rec.onstop = () => ok();
  });
  rec.start(250);
  const t0 = performance.now();
  await new Promise<void>((ok) => {
    const frame = (): void => {
      const t = (performance.now() - t0) / 1000;
      draw(Math.min(t, DUR));
      if (t < DUR) requestAnimationFrame(frame);
      else ok();
    };
    requestAnimationFrame(frame);
  });
  rec.stop();
  await stopped;
  stream.getTracks().forEach((tr) => tr.stop());
  if (!chunks.length) return null;
  return new Blob(chunks, { type: type.split(';')[0] });
}

/** 共有シートで送る。使えなければ動画をダウンロードする */
export async function shareClip(clip: Clip): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed' | 'unsupported'> {
  if (!canRecord()) return 'unsupported';
  const blob = await makeClip(clip);
  if (!blob) return 'failed';
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  const file = new File([blob], `dopadopa-chess-${clip.streak}.${ext}`, { type: blob.type });
  const text = `ドパドパチェスで${clip.streak}連勝！ #ドパドパチェス`;
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return 'downloaded';
}
