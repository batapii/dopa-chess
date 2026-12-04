/** 保存する記録と設定。このブラウザの localStorage にだけ残る。 */
export type SkinId = 'classic' | 'marble' | 'neon' | 'gold';
export type PieceId = 'classic' | 'glass' | 'ruby' | 'gold' | 'rainbow';
/** 勝ったときのエフェクト（紙吹雪・回転の光・着地の輪） */
export type FxId = 'classic' | 'sakura' | 'thunder' | 'star' | 'galaxy';

/** 今日のお題（日付が変わると新しいお題になる） */
export interface Daily {
  /** YYYY-MM-DD（端末の日付） */
  date: string;
  id: string;
  prog: number;
  done: boolean;
}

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
  /** 駒のスキン（優勝回数で解放） */
  piece: PieceId;
  /** 解除した実績の id */
  badges: string[];
  /** 倒した対戦相手（図鑑）の番号 */
  beaten: number[];
  /** 指すまでの時間のトップ10（ミリ秒、速い順） */
  times: number[];
  /** 相手のキングをタップするだけで指す */
  oneTap: boolean;
  /** 振動（対応端末のみ） */
  vibe: boolean;
  daily: Daily;
  /** 今日のお題を達成した回数 */
  dailyDone: number;
  /** レアイベントの回数 */
  queens: number;
  resigns: number;
  oppFlags: number;
  /** ブリッツでの勝ち数 */
  blitzWins: number;
  /** 勝ちエフェクト（優勝回数で解放） */
  fx: FxId;
  /** 実況ボイス（Brilliant! / Checkmate!） */
  voice: boolean;
  /** フィーバータイムが来た回数 */
  fevers: number;
  /** ボス（優勝がかかった局の相手）を倒した回数 */
  bosses: number;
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
  piece: 'classic',
  badges: [],
  beaten: [],
  times: [],
  oneTap: false,
  vibe: true,
  daily: { date: '', id: '', prog: 0, done: false },
  dailyDone: 0,
  queens: 0,
  resigns: 0,
  oppFlags: 0,
  blitzWins: 0,
  fx: 'classic',
  voice: true,
  fevers: 0,
  bosses: 0,
});

const isStrs = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isNums = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x));
function isDaily(v: unknown): v is Daily {
  if (!v || typeof v !== 'object') return false;
  const d = v as Record<string, unknown>;
  return typeof d.date === 'string' && typeof d.id === 'string' && typeof d.prog === 'number' && typeof d.done === 'boolean';
}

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
    } else if (k === 'badges') {
      if (isStrs(r.badges)) data.badges = [...new Set(r.badges)];
    } else if (k === 'beaten') {
      if (isNums(r.beaten)) data.beaten = [...new Set(r.beaten)];
    } else if (k === 'times') {
      if (isNums(r.times)) data.times = r.times.filter((t) => t > 0).sort((a, b) => a - b).slice(0, 10);
    } else if (k === 'daily') {
      if (isDaily(r.daily)) data.daily = r.daily;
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
