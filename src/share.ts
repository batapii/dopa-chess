/** 記録を1枚の画像にしてシェアする（スマホは共有シート、PC はダウンロード）。 */
import { BADGES, tierOf, TIER_COLORS } from './extras.ts';
import { titleOf } from './progress.ts';
import type { SaveData } from './storage.ts';

const W = 1080;
const H = 1350;

/** ページの中の駒の形（<symbol>）を、色を付けた単独の SVG 画像にする */
export function pieceImage(id: string, fill: string, stroke: string): Promise<HTMLImageElement | null> {
  const sym = document.getElementById(id);
  if (!sym) return Promise.resolve(null);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 124"><g fill="${fill}" stroke="${stroke}" stroke-width="3">${sym.innerHTML}</g></svg>`;
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

export function font(size: number, display: boolean): string {
  const fam = display && document.fonts?.check(`${size}px "Dela Gothic One"`) ? '"Dela Gothic One"' : '"Hiragino Sans", "Noto Sans JP", sans-serif';
  return `${display ? 400 : 900} ${size}px ${fam}`;
}

export async function makeShareImage(s: SaveData): Promise<Blob | null> {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  if (!c) return null;
  const tier = tierOf(s.best);
  const colors = TIER_COLORS[tier];

  // ラシャの緑
  const bg = c.createRadialGradient(W / 2, 0, 50, W / 2, H * 0.4, H);
  bg.addColorStop(0, '#1d4a39');
  bg.addColorStop(1, '#0b2219');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);

  // ロゴ
  c.textAlign = 'center';
  c.fillStyle = '#f4ecd8';
  c.font = font(84, true);
  c.fillText('ドパドパチェス', W / 2, 150);

  // 盤（オーラ付き）
  const cell = 300;
  const bx = W / 2 - cell;
  const by = 230;
  c.save();
  c.shadowColor = colors[0];
  c.shadowBlur = tier ? 40 + tier * 18 : 0;
  c.fillStyle = '#3a2414';
  c.fillRect(bx - 24, by - 24, cell * 2 + 48, cell + 48);
  c.restore();
  c.fillStyle = '#a87650';
  c.fillRect(bx, by, cell, cell);
  c.fillStyle = '#f0dcb8';
  c.fillRect(bx + cell, by, cell, cell);
  const [wk, bk] = await Promise.all([pieceImage('king', '#f7efdc', '#2b1d12'), pieceImage('king', '#2a221d', '#000')]);
  const pw = cell * 0.62;
  const ph = pw * 1.24;
  if (wk) c.drawImage(wk, bx + (cell - pw) / 2, by + (cell - ph) / 2, pw, ph);
  if (bk) c.drawImage(bk, bx + cell + (cell - pw) / 2, by + (cell - ph) / 2, pw, ph);

  // 記録
  c.fillStyle = '#ffd23f';
  c.font = font(64, true);
  c.fillText('最高', W / 2, 700);
  c.font = font(220, true);
  c.fillText(`${s.best}`, W / 2, 920);
  c.font = font(72, true);
  c.fillText('連勝', W / 2, 1010);

  c.fillStyle = '#f4ecd8';
  c.font = font(46, false);
  c.fillText(`称号「${titleOf(s.rating)}」 レート ${s.rating}`, W / 2, 1100);
  c.fillStyle = '#cfdcd2';
  c.font = font(38, false);
  const got = s.badges.filter((id) => BADGES.some((b) => b.id === id)).length;
  c.fillText(`優勝 ${s.trophies}回 ・ ルーク ${s.rookSacs}回 ・ 実績 ${got}/${BADGES.length}`, W / 2, 1170);

  c.fillStyle = '#d6a84a';
  c.font = font(34, false);
  c.fillText(location.host + location.pathname.replace(/index\.html$/, ''), W / 2, 1280);

  return new Promise((ok) => cv.toBlob((b) => ok(b), 'image/png'));
}

/** 共有シートで送る。使えなければ画像をダウンロードする */
export async function shareImage(s: SaveData): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  const blob = await makeShareImage(s);
  if (!blob) return 'failed';
  const file = new File([blob], `dopadopa-chess-${s.best}.png`, { type: 'image/png' });
  const text = `ドパドパチェスで最高${s.best}連勝！ #ドパドパチェス`;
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
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'downloaded';
}
