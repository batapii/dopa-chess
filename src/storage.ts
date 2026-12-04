/** 保存する記録と設定。このブラウザの localStorage にだけ残る。 */
export type SkinId = 'classic' | 'marble' | 'neon' | 'gold';

export interface LogEntry {
  /** 何局目か */
  n: number;
  /** 棋譜（例: 1. Kxb1#） */
  moves: string;
  win: boolean;
  /** 補足（指すまでの時間、ルーク、時間切れなど） */
  note: string;
  /** ルークや優勝など特別な局 */
  special: boolean;
}

export interface SaveData {
  streak: number;
  best: number;
  wins: number;
  losses: number;
  /** トーナメント優勝回数（7連勝ごとに1回） */
  trophies: number;
  /** ルークが身を捨てて助けてくれた回数 */
  rookSacs: number;
  /** ブリッツが解放済みか（初優勝で解放） */
  blitzUnlocked: boolean;
  blitz: boolean;
  /** エンジン（自動対局） */
  engine: boolean;
  se: boolean;
  bgm: boolean;
  /** チェスのレーティング */
  rating: number;
  /** 自分の番になってから指すまでの最速記録（ミリ秒）。0 は記録なし */
  fastest: number;
  skin: SkinId;
  /** 棋譜用紙（新しい順、最大 MAX_LOG 件） */
  log: LogEntry[];
}

export const MAX_LOG = 40;
const KEY = 'dopadopa-chess-v2';
const OLD_KEY = 'dopadopa-chess-v1';

export const defaults = (): SaveData => ({
  streak: 0,
  best: 0,
  wins: 0,
  losses: 0,
  trophies: 0,
  rookSacs: 0,
  blitzUnlocked: false,
  blitz: false,
  engine: false,
  se: true,
  bgm: true,
  rating: 1000,
  fastest: 0,
  skin: 'classic',
  log: [],
});

function isLog(v: unknown): v is LogEntry[] {
  return (
    Array.isArray(v) &&
    v.every(
      (e) =>
        e &&
        typeof e === 'object' &&
        typeof e.n === 'number' &&
        typeof e.moves === 'string' &&
        typeof e.win === 'boolean' &&
        typeof e.note === 'string' &&
        typeof e.special === 'boolean',
    )
  );
}

/** 同じ型の値だけを取り込む（壊れた値は初期値のまま） */
function merge(data: SaveData, raw: unknown): void {
  if (!raw || typeof raw !== 'object') return;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(data) as (keyof SaveData)[]) {
    if (k === 'log') {
      if (isLog(r.log)) data.log = r.log.slice(0, MAX_LOG);
    } else if (typeof r[k] === typeof data[k]) {
      (data as unknown as Record<string, unknown>)[k] = r[k];
    }
  }
}

export function load(): SaveData {
  const data = defaults();
  try {
    const now = localStorage.getItem(KEY);
    if (now) {
      merge(data, JSON.parse(now));
    } else {
      // 前の版の記録から、成績・レート・最速・スキンだけ引き継ぐ
      const old = localStorage.getItem(OLD_KEY);
      if (old) {
        const o = JSON.parse(old) as Record<string, unknown>;
        merge(data, { best: o.best, wins: o.wins, losses: o.losses, rating: o.rating, fastest: o.fastest, skin: o.skin, se: o.se, bgm: o.bgm });
      }
    }
  } catch {
    /* 壊れた値や使えない localStorage は無視して初期値で遊ぶ */
  }
  return data;
}

export function save(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* 保存できない環境でも遊べるようにする */
  }
}
