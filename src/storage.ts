/** 保存する記録と設定。このブラウザの localStorage にだけ残る。 */
export interface SaveData {
  streak: number;
  best: number;
  wins: number;
  losses: number;
  /** 超ドパモードが解放済みか（10連勝で解放） */
  unlocked: boolean;
  /** 超ドパモードがオンか */
  trueMode: boolean;
  /** 超ドパモードの復活がまだ残っているか（連勝が途切れると戻る） */
  revive: boolean;
  se: boolean;
  bgm: boolean;
  auto: boolean;
  /** チェスのレーティング（勝てば上がり、負ければ下がる） */
  rating: number;
  /** 自分の番になってから指すまでの最速記録（ミリ秒）。0 は記録なし */
  fastest: number;
  /** 盤と駒の見た目 */
  skin: SkinId;
}

export type SkinId = 'classic' | 'marble' | 'neon' | 'gold';

const KEY = 'dopadopa-chess-v1';

export const defaults = (): SaveData => ({
  streak: 0,
  best: 0,
  wins: 0,
  losses: 0,
  unlocked: false,
  trueMode: false,
  revive: true,
  se: true,
  bgm: true,
  auto: false,
  rating: 1000,
  fastest: 0,
  skin: 'classic',
});

export function load(): SaveData {
  const data = defaults();
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (raw && typeof raw === 'object') {
      for (const k of Object.keys(data) as (keyof SaveData)[]) {
        const v = (raw as Record<string, unknown>)[k];
        if (typeof v === typeof data[k]) (data as unknown as Record<string, unknown>)[k] = v;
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
