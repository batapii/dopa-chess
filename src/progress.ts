/** ドパドパチェス独自の育成要素：レーティングと称号、対戦相手、盤のスキン。 */
import type { SkinId } from './storage.ts';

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

/* ---------- 対戦相手（連勝が伸びるほど強そうになる） ---------- */
const OPPONENTS: [number, string][] = [
  [30, '盤の神様'],
  [20, '伝説のグランドマスター'],
  [15, '世界大会の常連'],
  [10, '謎のAI「Kx-9000」'],
  [5, '町大会の優勝者'],
  [3, 'チェス部の部長'],
  [0, '近所の公園のおじさん'],
];

export function opponentOf(streak: number): string {
  return (OPPONENTS.find(([min]) => streak >= min) ?? OPPONENTS[OPPONENTS.length - 1])[1];
}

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
