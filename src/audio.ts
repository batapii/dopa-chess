/** 効果音と BGM。音声ファイルは使わず、Web Audio でその場で合成する。 */

let ac: AudioContext | null = null;
let master: GainNode;
let bgmGain: GainNode;
let nextTime = 0;
let step = 0;
let bgmTimer: number | undefined;

export interface AudioOptions {
  se: () => boolean;
  bgm: () => boolean;
  /** 現在のテンポ（BPM） */
  bpm: () => number;
  /** トーナメント後半など、BGM を賑やかにするか */
  hot: () => boolean;
}

let opt: AudioOptions;

export function initAudio(o: AudioOptions): void {
  opt = o;
}

/** ユーザー操作の中で呼ぶ（ブラウザは操作なしに音を鳴らせない）。 */
export function ensureAudio(): void {
  if (ac) {
    if (ac.state === 'suspended') void ac.resume();
    return;
  }
  try {
    ac = new AudioContext();
  } catch {
    return;
  }
  master = ac.createGain();
  master.gain.value = 0.5;
  master.connect(ac.destination);
  bgmGain = ac.createGain();
  bgmGain.gain.value = 0.35;
  bgmGain.connect(master);
}

function tone(f: number, t: number, d: number, type: OscillatorType = 'square', v = 0.15, dest?: AudioNode): void {
  if (!ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g);
  g.connect(dest ?? master);
  o.start(t);
  o.stop(t + d + 0.02);
}

/** ノイズの元。最初に一度だけ作り、鳴らすたびに使い回す（毎回作るとスマホで重い） */
let noiseBuf: AudioBuffer | null = null;

function noise(t: number, d: number, v = 0.3, dest?: AudioNode): void {
  if (!ac) return;
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const s = ac.createBufferSource();
  const g = ac.createGain();
  s.buffer = noiseBuf;
  // 音量を d 秒かけて下げる（前の版の「だんだん小さくなるノイズ」と同じ聞こえ方）
  g.gain.setValueAtTime(v, t);
  g.gain.linearRampToValueAtTime(0.0001, t + d);
  s.connect(g);
  g.connect(dest ?? master);
  s.start(t, Math.random() * (1 - Math.min(d, 0.9)), d);
}

const sounds = {
  draw(t: number) {
    for (let i = 0; i < 6; i++) tone(500 + i * 60, t + i * 0.05, 0.06, 'triangle', 0.08);
  },
  revealWhite(t: number) {
    tone(880, t, 0.25, 'triangle', 0.18);
    tone(1320, t + 0.08, 0.3, 'triangle', 0.12);
  },
  revealBlack(t: number) {
    tone(220, t, 0.25, 'triangle', 0.18);
    tone(165, t + 0.08, 0.3, 'triangle', 0.12);
  },
  select(t: number) {
    tone(660, t, 0.08, 'square', 0.08);
  },
  move(t: number) {
    noise(t, 0.06, 0.25);
    tone(140, t, 0.12, 'sine', 0.4);
  },
  capture(t: number) {
    noise(t, 0.35, 0.45);
    tone(90, t, 0.4, 'sine', 0.6);
  },
  /** 勝ち。lv（連勝の段階 0〜4）が上がるほど高く、音が増える */
  win(t: number, lv = 0) {
    const k = 1 + lv * 0.09;
    [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => tone(f * k, t + 0.05 + i * 0.055, 0.5, 'square', 0.07));
    if (lv >= 2) [1047, 1319, 1568].forEach((f) => tone(f * k, t + 0.45, 0.6, 'triangle', 0.06));
    if (lv >= 4) noise(t + 0.4, 0.5, 0.25);
  },
  lose(t: number) {
    [392, 330, 262, 196].forEach((f, i) => tone(f, t + i * 0.14, 0.3, 'sawtooth', 0.08));
  },
  /** クロックを押す音 */
  press(t: number) {
    noise(t, 0.03, 0.35);
    tone(1800, t, 0.03, 'square', 0.05);
  },
  /** THE ROOOOK!!：ドラムロールから金管の和音とシンバル */
  rook(t: number) {
    for (let i = 0; i < 10; i++) noise(t + i * 0.035, 0.03, 0.12 + i * 0.02);
    [196, 247, 294, 392].forEach((f) => tone(f, t + 0.36, 0.9, 'sawtooth', 0.07));
    noise(t + 0.36, 0.8, 0.35);
    tone(65, t + 0.36, 0.6, 'sine', 0.6);
  },
  /** 時間切れの旗が落ちる音 */
  flag(t: number) {
    [880, 880, 880].forEach((f, i) => tone(f, t + i * 0.12, 0.08, 'square', 0.08));
    tone(220, t + 0.4, 0.5, 'sawtooth', 0.1);
  },
  /** 優勝の前の溜め：心臓の音 */
  heartbeat(t: number) {
    tone(70, t, 0.12, 'sine', 0.7);
    tone(60, t + 0.18, 0.14, 'sine', 0.55);
  },
  /** 実績・図鑑・お題 */
  badge(t: number) {
    [1319, 1760, 2637].forEach((f, i) => tone(f, t + i * 0.07, 0.25, 'triangle', 0.09));
  },
  /** ポーン昇格 */
  queen(t: number) {
    [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.08, 0.4, 'sawtooth', 0.06));
    [523, 659, 784].forEach((f) => tone(f * 2, t + 0.45, 0.9, 'triangle', 0.07));
  },
  /** 相手の投了 */
  resign(t: number) {
    [660, 554, 440, 330].forEach((f, i) => tone(f, t + i * 0.1, 0.18, 'triangle', 0.09));
    noise(t + 0.45, 0.12, 0.3);
  },
  /** トーナメント優勝 */
  trophy(t: number) {
    const mel = [523, 659, 784, 1047, 784, 1047, 1319, 1568];
    mel.forEach((f, i) => tone(f, t + i * 0.09, 0.35, 'square', 0.07));
    [523, 659, 784, 1047].forEach((f) => tone(f, t + 0.8, 1.2, 'triangle', 0.08));
  },
};

export type SoundName = keyof typeof sounds;

export function play(name: SoundName, lv = 0): void {
  if (!ac || !opt.se()) return;
  try {
    (sounds[name] as (t: number, lv?: number) => void)(ac.currentTime, lv);
  } catch {
    /* 音が鳴らなくてもゲームは続ける */
  }
}

/* BGM: Dm - B♭ - C - A、1小節16ステップ。[ベースの根音, 和音] */
const PROG: [number, number[]][] = [
  [146.8, [293.7, 349.2, 440]],
  [116.5, [233.1, 293.7, 349.2]],
  [130.8, [261.6, 329.6, 392]],
  [110, [277.2, 329.6, 440]],
];

/** 1.5秒先まで予約しておく。タブが裏に回っても途切れにくい。 */
function schedule(): void {
  if (!ac) return;
  const sp = 60 / opt.bpm() / 4;
  const fever = opt.hot();
  while (nextTime < ac.currentTime + 1.5) {
    const [root, chord] = PROG[(step >> 4) % 4];
    const s = step % 16;
    const t = nextTime;
    if (s % 4 === 0) {
      tone(120, t, 0.12, 'sine', 0.5, bgmGain);
      tone(50, t + 0.02, 0.15, 'sine', 0.4, bgmGain);
    }
    if (s % 2 === 0) tone(root * (s % 8 === 6 ? 2 : 1), t, sp * 1.6, 'triangle', 0.18, bgmGain);
    if (s % 4 === 2) chord.forEach((f) => tone(f, t, sp * 1.2, 'square', 0.035, bgmGain));
    if (fever) {
      if (s % 2 === 1) noise(t, 0.03, 0.06, bgmGain);
      if (s % 4 === 3) tone(chord[s % 3] * 2, t, sp, 'square', 0.03, bgmGain);
    }
    nextTime += sp;
    step++;
  }
}

export function bgmOn(): void {
  if (!ac || bgmTimer !== undefined || !opt.bgm()) return;
  nextTime = ac.currentTime + 0.1;
  bgmTimer = window.setInterval(schedule, 30);
}

export function bgmOff(): void {
  window.clearInterval(bgmTimer);
  bgmTimer = undefined;
}
