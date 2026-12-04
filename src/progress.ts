/** ドパドパチェス独自の育成要素：レーティングと称号、対戦相手、盤のスキン。 */
import type { FxId, PieceId, SkinId } from './storage.ts';

/* ---------- レーティングと称号 ---------- */
export const START_RATING = 1000;
const MIN_RATING = 100;

/** 勝ったときの上がり幅。連勝が伸びるほど大きくなる。 */
export const ratingGain = (streakAfterWin: number): number => 10 + Math.min(streakAfterWin, 40) * 2;
/** 負けたときの下がり幅 */
export const ratingLoss = 30;
export const clampRating = (r: number): number => Math.max(MIN_RATING, Math.round(r));

const TITLES: [number, string][] = [
  [3500, '人類の外側'],
  [2800, '世界王者級'],
  [2500, 'GM'],
  [2400, 'IM'],
  [2300, 'FM'],
  [2200, 'CM'],
  [1800, 'エキスパート'],
  [1500, '大会常連'],
  [1200, 'クラブ選手'],
  [0, 'ビギナー'],
];

export function titleOf(rating: number): string {
  return (TITLES.find(([min]) => rating >= min) ?? TITLES[TITLES.length - 1])[1];
}

/* ---------- 対戦相手（連勝が伸びるほど強そうになる。倒すと図鑑に載る） ---------- */
export interface Opponent {
  /** この連勝数から出てくる */
  min: number;
  name: string;
}

/** 弱い順。図鑑の番号はこの並び順 */
export const OPPONENTS: Opponent[] = [
  { min: 0, name: '近所の公園のおじさん' },
  { min: 1, name: '放課後の小学生' },
  { min: 3, name: 'チェス部の部長' },
  { min: 5, name: '町大会の優勝者' },
  { min: 7, name: '大会の第1シード' },
  { min: 10, name: '謎のAI「Kx-9000」' },
  { min: 12, name: '国内チャンピオン' },
  { min: 15, name: '世界大会の常連' },
  { min: 20, name: '伝説のグランドマスター' },
  { min: 25, name: '無敗の覆面棋士' },
  { min: 30, name: '盤の神様' },
  { min: 40, name: '未来から来たAI' },
  { min: 50, name: 'チェスという概念' },
];

/** その連勝数で戦う相手の図鑑番号 */
export function opponentIndex(streak: number): number {
  let i = 0;
  OPPONENTS.forEach((o, k) => {
    if (streak >= o.min) i = k;
  });
  return i;
}

export const opponentOf = (streak: number): string => OPPONENTS[opponentIndex(streak)].name;

/* ---------- 盤のスキン（最高連勝で解放） ---------- */
export interface Skin {
  id: SkinId;
  name: string;
  unlockAt: number;
}

export const SKINS: Skin[] = [
  { id: 'classic', name: 'クラシック', unlockAt: 0 },
  { id: 'marble', name: '大理石', unlockAt: 5 },
  { id: 'neon', name: 'ネオン', unlockAt: 15 },
  { id: 'gold', name: 'ゴールド', unlockAt: 25 },
];

export const skinUnlocked = (id: SkinId, best: number): boolean => (SKINS.find((s) => s.id === id)?.unlockAt ?? Infinity) <= best;

/** 保存値が壊れていたり未解放なら classic に戻す */
export function validSkin(id: string, best: number): SkinId {
  const s = SKINS.find((k) => k.id === id);
  return s && s.unlockAt <= best ? s.id : 'classic';
}

/** この連勝で新しく解放されたスキン（なければ null） */
export const skinUnlockedAt = (best: number): Skin | null => SKINS.find((s) => s.unlockAt > 0 && s.unlockAt === best) ?? null;

/* ---------- 駒のスキン（優勝回数で解放） ---------- */
export interface PieceSkin {
  id: PieceId;
  name: string;
  /** 必要な優勝回数 */
  cups: number;
}

export const PIECES: PieceSkin[] = [
  { id: 'classic', name: '木', cups: 0 },
  { id: 'glass', name: 'ガラス', cups: 1 },
  { id: 'ruby', name: 'ルビー', cups: 3 },
  { id: 'gold', name: '黄金', cups: 5 },
  { id: 'rainbow', name: '虹', cups: 10 },
];

export function validPiece(id: string, cups: number): PieceId {
  const p = PIECES.find((k) => k.id === id);
  return p && p.cups <= cups ? p.id : 'classic';
}

/** この優勝回数で新しく解放された駒（なければ null） */
export const pieceUnlockedAt = (cups: number): PieceSkin | null => PIECES.find((p) => p.cups > 0 && p.cups === cups) ?? null;

/* ---------- 勝ちエフェクト（優勝回数で解放） ---------- */
export interface WinFx {
  id: FxId;
  name: string;
  /** 必要な優勝回数 */
  cups: number;
  /** 紙吹雪の色（null は連勝の段階の色） */
  colors: readonly string[] | null;
  /** 回転の光・着地の輪の色 */
  glow: string;
  /** 火花と一緒に舞う文字 */
  glyphs: readonly string[];
}

export const FXS: WinFx[] = [
  { id: 'classic', name: 'ふつう', cups: 0, colors: null, glow: '#ffd23f', glyphs: ['!!', '#', '1-0', 'Kx'] },
  { id: 'sakura', name: '桜', cups: 2, colors: ['#ffb7d5', '#ff8fb8', '#fff', '#ffd6e8'], glow: '#ff8fb8', glyphs: ['✿', '❀', '#'] },
  { id: 'thunder', name: '雷', cups: 4, colors: ['#5ad1ff', '#fff36b', '#fff', '#8ab4ff'], glow: '#5ad1ff', glyphs: ['⚡', '!!', '#'] },
  { id: 'star', name: '星', cups: 6, colors: ['#ffd23f', '#fff6c4', '#fff', '#ffb000'], glow: '#ffe066', glyphs: ['★', '☆', '#'] },
  { id: 'galaxy', name: '銀河', cups: 8, colors: ['#c77dff', '#5a3dff', '#fff', '#ff5ad1'], glow: '#c77dff', glyphs: ['✦', '✧', '#'] },
];

export const fxOf = (id: FxId): WinFx => FXS.find((f) => f.id === id) ?? FXS[0];

export function validFx(id: string, cups: number): FxId {
  const f = FXS.find((k) => k.id === id);
  return f && f.cups <= cups ? f.id : 'classic';
}

/** この優勝回数で新しく解放されたエフェクト（なければ null） */
export const fxUnlockedAt = (cups: number): WinFx | null => FXS.find((f) => f.cups > 0 && f.cups === cups) ?? null;

/* ---------- フィーバータイム ---------- */
/** 対局を始めるときにフィーバーが来る確率（1勝以上していて、フィーバー中でないとき） */
export const FEVER_CHANCE = 0.07;
/** フィーバーの長さ（ミリ秒）。この間に勝つとレート2倍 */
export const FEVER_MS = 10_000;

/* ---------- チェスクロック ---------- */
export const formatSec = (ms: number): string => `${(ms / 1000).toFixed(2)}秒`;

/* ---------- トーナメント（7連勝で優勝） ---------- */
export const ROUNDS = 7;
/** 次に戦うラウンド（1〜7） */
export const roundOf = (streak: number): number => (streak % ROUNDS) + 1;
/** 相手のレート（見た目だけ。連勝が伸びるほど強い） */
export const opponentRating = (streak: number): number => 800 + streak * 90;

/* ---------- ブリッツ（持ち時間内に指す） ---------- */
/** 持ち時間（ミリ秒）。連勝が伸びるほど短くなる */
export const blitzLimit = (streak: number): number => Math.max(700, 2500 - streak * 120);

/* ---------- 先手を引く確率（ドパドパ調整） ---------- */
/**
 * 白いポーン（先手＝勝ち）を引く確率。5連勝まではほぼ勝てる 95%。
 * そこから1勝ごとに 6% ずつ下がり、11連勝以降は 55%。
 */
export const firstChance = (streak: number): number => (streak < 5 ? 0.95 : Math.max(0.55, 0.95 - (streak - 4) * 0.06));

/* ---------- THE ROOOOK!! ---------- */
/** 後手になったとき、ルークが助けに来る確率 */
export const ROOK_CHANCE = 0.25;
/** ルークで勝ったときのレートのおまけ */
export const ROOK_BONUS = 20;

/* ---------- ほかのレアイベント ---------- */
/** 後手のとき、ルークが来なければ相手が投了する確率／相手が考えすぎて時間切れになる確率 */
export const RESIGN_CHANCE = 0.06;
export const OPP_FLAG_CHANCE = 0.04;
/** 先手のとき、ポーンがクイーンに昇格して代わりに詰ませる確率 */
export const QUEEN_CHANCE = 0.05;
/** イベントで勝ったときのレートのおまけ */
export const EVENT_BONUS = { queen: 30, resign: 10, flag: 10 } as const;
