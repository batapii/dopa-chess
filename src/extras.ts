/**
 * ドパ要素：連勝の段階演出、実績、今日のお題、最速トップ10、負けたときの「惜しい」。
 * ここは計算だけで、画面には触らない。
 */
import { OPPONENTS, ratingGain, titleOf } from './progress.ts';
import type { Daily, SaveData } from './storage.ts';

/* ---------- 連勝の段階（演出の派手さ） ---------- */
/** 0: ふつう / 1: 3連勝〜 / 2: 5連勝〜 / 3: 7連勝〜 / 4: 10連勝〜（燃える） */
export type Tier = 0 | 1 | 2 | 3 | 4;
export const tierOf = (streak: number): Tier => (streak >= 10 ? 4 : streak >= 7 ? 3 : streak >= 5 ? 2 : streak >= 3 ? 1 : 0);

/** 段階ごとの紙吹雪の色 */
export const TIER_COLORS: readonly (readonly string[])[] = [
  ['#f2d58a', '#2ecc71', '#fff', '#d6a84a', '#e23b2e'],
  ['#5ad1ff', '#2ecc71', '#fff', '#f2d58a'],
  ['#c77dff', '#ff5ad1', '#fff', '#5ad1ff'],
  ['#fff6c4', '#ffd23f', '#fff', '#f2d58a'],
  ['#ff6a00', '#ffd23f', '#ff2a00', '#fff3b0'],
];

/** 勝ったときに盤に出る言葉。段階が上がるほど強い言葉 */
export const TIER_POPS: readonly (readonly string[])[] = [
  ['チェックメイト!!', '詰み!!', 'ブリリアント!!', '最短手順!!', '1–0!!', '完璧!!'],
  ['連勝中!!', 'ノッてる!!', 'ブリリアント!!', '止まらない!!'],
  ['絶好調!!', '神の一手!!', '圧勝!!', 'エグい!!'],
  ['覚醒!!', '伝説級!!', '異次元!!', '無敵!!'],
  ['無双!!', '盤が燃えてる!!', '誰も止められない!!', '神!!'],
];

/** 節目の連勝で出す大きな文字 */
export function milestone(streak: number): string | null {
  const m: Record<number, string> = { 3: '3連勝!!', 5: '5連勝!! 絶好調', 10: '10連勝!! 無双モード', 15: '15連勝!!', 20: '20連勝!! 伝説', 30: '30連勝!!', 50: '50連勝!!!' };
  return m[streak] ?? (streak > 50 && streak % 10 === 0 ? `${streak}連勝!!!` : null);
}

/** 段階ごとの振動（対応端末のみ） */
export const tierVibe = (t: Tier): number | number[] => (t >= 3 ? [40, 30, 60, 30, 120] : t >= 1 ? [30, 30, 60] : 40);

/** 次の1勝で優勝するか（優勝の前の溜め演出） */
export const cupPoint = (streak: number): boolean => streak % 7 === 6;

/* ---------- 実績 ---------- */
export interface Badge {
  id: string;
  name: string;
  /** 解除の条件（未解除のときのヒントにも使う） */
  desc: string;
  test: (s: SaveData, c: BadgeCtx) => boolean;
}

/** その局で起きたこと（実績の判定に使う） */
export interface BadgeCtx {
  /** 自分で指して勝ったときの、指すまでの時間（ミリ秒）。それ以外は 0 */
  moveMs: number;
}

export const BADGES: Badge[] = [
  { id: 'win1', name: '初勝利', desc: '1回勝つ', test: (s) => s.wins >= 1 },
  { id: 'streak3', name: '3連勝', desc: '3連勝する', test: (s) => s.best >= 3 },
  { id: 'streak5', name: '絶好調', desc: '5連勝する', test: (s) => s.best >= 5 },
  { id: 'streak10', name: '無双', desc: '10連勝する', test: (s) => s.best >= 10 },
  { id: 'streak20', name: '伝説', desc: '20連勝する', test: (s) => s.best >= 20 },
  { id: 'cup1', name: '初優勝', desc: 'トーナメントで優勝する', test: (s) => s.trophies >= 1 },
  { id: 'cup5', name: '常勝', desc: '優勝5回', test: (s) => s.trophies >= 5 },
  { id: 'rook1', name: 'THE ROOOOK!!', desc: 'ルークに救われる', test: (s) => s.rookSacs >= 1 },
  { id: 'rook5', name: 'ルークの親友', desc: 'ルークに5回救われる', test: (s) => s.rookSacs >= 5 },
  { id: 'queen1', name: '成り上がり', desc: 'ポーンがクイーンに昇格', test: (s) => s.queens >= 1 },
  { id: 'resign1', name: '戦わずして勝つ', desc: '相手が投了する', test: (s) => s.resigns >= 1 },
  { id: 'fever1', name: 'FEVER!!', desc: 'フィーバータイムが来る', test: (s) => s.fevers >= 1 },
  { id: 'flag1', name: '考えすぎ', desc: '相手が時間切れになる', test: (s) => s.oppFlags >= 1 },
  { id: 'fast300', name: '反射神経', desc: '0.3秒以内に指して勝つ', test: (_, c) => c.moveMs > 0 && c.moveMs <= 300 },
  { id: 'fast200', name: '光速', desc: '0.2秒以内に指して勝つ', test: (_, c) => c.moveMs > 0 && c.moveMs <= 200 },
  { id: 'blitz10', name: 'ブリッツ職人', desc: 'ブリッツで10勝', test: (s) => s.blitzWins >= 10 },
  { id: 'daily1', name: '今日もドパ', desc: '今日のお題を達成', test: (s) => s.dailyDone >= 1 },
  { id: 'daily7', name: '毎日ドパ', desc: '今日のお題を7回達成', test: (s) => s.dailyDone >= 7 },
  { id: 'dex', name: '図鑑コンプ', desc: '対戦相手を全員倒す', test: (s) => s.beaten.length >= OPPONENTS.length },
  { id: 'r1500', name: '大会常連', desc: 'レート1500', test: (s) => s.rating >= 1500 },
  { id: 'r2500', name: 'GM', desc: 'レート2500', test: (s) => s.rating >= 2500 },
  { id: 'games100', name: '百戦錬磨', desc: '100局指す', test: (s) => s.wins + s.losses >= 100 },
];

/** 新しく条件を満たした実績を s.badges に足して返す */
export function checkBadges(s: SaveData, c: BadgeCtx): Badge[] {
  const got = BADGES.filter((b) => !s.badges.includes(b.id) && b.test(s, c));
  s.badges.push(...got.map((b) => b.id));
  return got;
}

/* ---------- 今日のお題 ---------- */
export interface Challenge {
  id: string;
  text: string;
  goal: number;
  /** 'wins' は今日の勝ち数、'streak' は今日の最高連勝、'count' は条件を満たした回数 */
  kind: 'wins' | 'streak' | 'count';
}

export const CHALLENGES: Challenge[] = [
  { id: 'wins5', text: '今日5勝する', goal: 5, kind: 'wins' },
  { id: 'wins15', text: '今日15勝する', goal: 15, kind: 'wins' },
  { id: 'streak5', text: '5連勝する', goal: 5, kind: 'streak' },
  { id: 'streak8', text: '8連勝する', goal: 8, kind: 'streak' },
  { id: 'cup', text: 'トーナメントで優勝する', goal: 1, kind: 'count' },
  { id: 'fast', text: '0.4秒以内に指して勝つ', goal: 1, kind: 'count' },
  { id: 'fast3', text: '0.6秒以内に指して3回勝つ', goal: 3, kind: 'count' },
  { id: 'event', text: 'レアイベントを1回起こす', goal: 1, kind: 'count' },
];
export const DAILY_REWARD = 50;

/** 端末の日付（YYYY-MM-DD） */
export function today(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 日付から毎日同じお題を選ぶ（みんな同じ日に同じお題） */
export function challengeFor(date: string): Challenge {
  let h = 0;
  for (const ch of date) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CHALLENGES[h % CHALLENGES.length];
}

export const challengeOf = (d: Daily): Challenge => CHALLENGES.find((c) => c.id === d.id) ?? challengeFor(d.date);

/** 日付が変わっていたら新しいお題にする */
export function ensureDaily(s: SaveData, date = today()): void {
  if (s.daily.date === date && CHALLENGES.some((c) => c.id === s.daily.id)) return;
  s.daily = { date, id: challengeFor(date).id, prog: 0, done: false };
}

/** 勝ったときに進める。今回で達成したら true */
export function advanceDaily(s: SaveData, e: { streak: number; cup: boolean; moveMs: number; event: boolean }): boolean {
  ensureDaily(s);
  const d = s.daily;
  if (d.done) return false;
  const c = challengeOf(d);
  if (c.kind === 'wins') d.prog++;
  else if (c.kind === 'streak') d.prog = Math.max(d.prog, e.streak);
  else if (c.id === 'cup' && e.cup) d.prog++;
  else if (c.id === 'fast' && e.moveMs > 0 && e.moveMs <= 400) d.prog++;
  else if (c.id === 'fast3' && e.moveMs > 0 && e.moveMs <= 600) d.prog++;
  else if (c.id === 'event' && e.event) d.prog++;
  if (d.prog < c.goal) return false;
  d.prog = c.goal;
  d.done = true;
  s.dailyDone++;
  return true;
}

/* ---------- 最速トップ10 ---------- */
/** 記録に入れて、その順位（1〜10）を返す。圏外なら 0 */
export function addTime(s: SaveData, ms: number): number {
  const t = Math.round(ms);
  const list = [...s.times, t].sort((a, b) => a - b).slice(0, 10);
  s.times = list;
  const rank = list.indexOf(t) + 1;
  return rank;
}

/* ---------- 負けたときの「惜しい」 ---------- */
/**
 * 負けた局で、あと少しで届いたものを1つ選ぶ（なければ null）。
 * prev は負ける前の連勝数、rating は負ける前のレート。
 */
export function nearMiss(prev: number, best: number, rating: number, blitz: boolean): string | null {
  if (prev >= 3 && prev === best) return `${prev}連勝は自己ベスト！ もう1勝で記録更新だった`;
  if (prev >= 1 && best - prev <= 2 && best > prev) return `自己ベスト（${best}連勝）まで、あと${best - prev}勝だった`;
  const left = 7 - (prev % 7);
  if (prev % 7 >= 4) return `優勝まであと${left}勝だった`;
  const next = titleOf(rating + ratingGain(prev + 1) * (blitz ? 2 : 1));
  if (prev >= 1 && next !== titleOf(rating)) return `あと1勝で称号「${next}」だった`;
  return null;
}
