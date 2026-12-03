/** 対局の進行：ポーンを握る → 手を選ぶ → 指す（または指される）→ 勝ち負け。 */
import { bgmOff, bgmOn, ensureAudio, play } from './audio.ts';
import { burst } from './particles.ts';
import { defaults, save, type SaveData } from './storage.ts';
import * as ui from './ui.ts';

export type Phase = 'idle' | 'draw' | 'reveal' | 'play' | 'cpu' | 'anim' | 'over';

/** 白を引く確率 */
const WHITE_RATE = 0.5;
const WHITE_RATE_TRUE = 0.965;
/** 超ドパモードでの待ち時間の倍率（2.5倍速） */
const TRUE_SPEED = 0.4;
const FEVER_AT = 5;
const TRUE_OFFER_EVERY = 10;
/** オートドパはこの連勝以上で負けると止まる */
const AUTO_STOP_AT = 10;

const WIN_MESSAGES = ['チェックメイト!!', '!!（妙手）', '脳汁メイト!!', '1手で完封', 'ドパミン全開!!'];
const WIN_NOTES = [
  'キングは隣り合えない？細かいことはいい。',
  '相手は投了する暇もなかった。',
  '歴史に残る最短棋譜。',
  'グランドマスターも震える速さ。',
  '次も白を引こう。',
];

export class Game {
  phase: Phase = 'idle';
  private white = true;
  private selected = false;
  private offerOpen = false;
  private timers: number[] = [];

  s: SaveData;

  constructor(s: SaveData) {
    this.s = s;
  }

  get fever(): boolean {
    return this.s.streak >= FEVER_AT || this.s.trueMode;
  }

  get bpm(): number {
    return this.s.trueMode ? 170 : this.s.streak >= FEVER_AT ? 148 : 112;
  }

  private persist(): void {
    save(this.s);
    ui.renderStats(this.s);
  }

  /** 待ち時間つきで実行。超ドパモードでは短くなる。 */
  private later(fn: () => void, ms: number, scaled = true): void {
    this.timers.push(window.setTimeout(fn, scaled && this.s.trueMode ? ms * TRUE_SPEED : ms));
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  /** 対局開始。ボタン・キー・自動進行から呼ばれる。 */
  start = (): void => {
    ensureAudio();
    bgmOn();
    this.clearTimers();
    if (this.offerOpen) return;
    this.phase = 'draw';
    this.selected = false;
    ui.showButton(null);
    ui.setMsg('');
    this.white = Math.random() < (this.s.trueMode ? WHITE_RATE_TRUE : WHITE_RATE);
    ui.showFists((h) => this.choose(h));
    ui.revealBoard();
    play('draw');
    ui.setNote('相手がポーンを握りました。<b>白</b>が入っている手を当てよう。');
    if (this.s.auto) this.autoStep();
  };

  /** オートドパ：今の段階に応じて次の操作を予約する */
  private autoStep(): void {
    if (this.phase === 'draw') {
      this.later(() => this.choose(Math.random() < 0.5 ? 0 : 1), 300);
    } else if (this.phase === 'play') {
      this.later(() => {
        this.select();
        this.later(() => this.move(), 350);
      }, 300);
    }
  }

  choose(hand: 0 | 1): void {
    if (this.phase !== 'draw') return;
    this.phase = 'reveal';
    ui.revealFists(hand, this.white);
    play(this.white ? 'revealWhite' : 'revealBlack');
    ui.setNote(this.white ? '<b>白</b>を引いた！あなたが先手です。' : '<b>黒</b>…。相手が先手です。');
    this.later(() => {
      ui.hideOverlay();
      ui.setBoard(this.white);
      if (this.white) this.yourTurn();
      else this.cpuTurn();
    }, 800);
  }

  private yourTurn(): void {
    this.phase = 'play';
    ui.setNote('あなたの番（白）。自分のキングをタップ → 光ったマスへ。');
    if (this.s.auto) this.autoStep();
  }

  select(): void {
    if (this.phase !== 'play') return;
    this.selected = true;
    ui.selectKing(true);
    play('select');
  }

  deselect(): void {
    this.selected = false;
    ui.selectKing(false);
  }

  /** 自分のキングを押したとき */
  tapOwnKing(): void {
    if (this.phase === 'play') {
      if (this.selected) this.deselect();
      else this.select();
    } else if (this.phase === 'cpu') {
      ui.setNote('相手の手番です！');
      ui.shakeKing();
    }
  }

  /** ↑キー：選んでいなければ選び、選んでいれば指す */
  keyUp(): void {
    if (this.phase !== 'play') return;
    if (this.selected) this.move();
    else this.select();
  }

  move(): void {
    if (this.phase !== 'play' || !this.selected) return;
    this.phase = 'anim';
    this.deselect();
    play('move');
    ui.animateCapture(true, () => {
      play('capture');
      this.win();
    });
  }

  private cpuTurn(): void {
    this.phase = 'cpu';
    ui.setNote('相手（白）が考え中…');
    this.later(() => {
      this.phase = 'anim';
      play('move');
      ui.animateCapture(false, () => {
        play('capture');
        this.lose();
      });
    }, 900 + Math.random() * 900);
  }

  /** 棋譜。取られたキングのマス（白が先手なので、白が取るのは常に黒のいる a2）。 */
  private notation(): string {
    return '1. Kxa2#';
  }

  private win(): void {
    const s = this.s;
    this.phase = 'over';
    s.streak++;
    s.wins++;
    if (s.streak > s.best) {
      s.best = s.streak;
      ui.flashBest();
    }
    this.persist();
    ui.glowBoard();
    play('win');
    const r = ui.dom.sqTop.getBoundingClientRect();
    const colors = s.trueMode ? ['#7ef9ff', '#c17bff', '#fff', '#5effa8'] : ['#ffd23f', '#ff3d7f', '#fff', '#7ef9ff', '#ff8a3d'];
    burst(r.left + r.width / 2, r.top + r.height / 2, s.streak >= FEVER_AT, colors);
    ui.vibrate(40);
    ui.setMsg(ui.pick(WIN_MESSAGES));
    ui.setNote(`<b>${this.notation()}</b>　1手であなたの勝ち（1–0）<br>${ui.pick(WIN_NOTES)}`);
    if (s.streak % FEVER_AT === 0) ui.banner(`${s.streak}連勝 FEVER!!`);

    if (s.streak % TRUE_OFFER_EVERY === 0 && !s.unlocked && !this.offerOpen) {
      this.offerOpen = true;
      ui.showButton(null);
      this.later(() => ui.openDialog(ui.dom.dlgTrue), 700);
      return;
    }
    ui.showButton('next');
    this.later(this.start, 1000);
  }

  private lose(): void {
    const s = this.s;
    this.phase = 'over';
    play('lose');
    ui.vibrate([80, 40, 80]);

    if (s.trueMode && s.revive && s.streak > 0) {
      s.revive = false;
      this.persist();
      play('revive');
      ui.banner('復活!!');
      ui.setMsg('復活!! 連勝続行');
      ui.setNote(`<b>${this.notation()}</b>　…を、なかったことにしました。`);
      ui.showButton('next');
      this.later(this.start, 1200);
      return;
    }

    const prev = s.streak;
    s.streak = 0;
    s.losses++;
    s.revive = true;
    this.persist();
    ui.setMsg(prev >= FEVER_AT ? `${prev}連勝でストップ…` : '取られた…');
    ui.setNote(`<b>${this.notation()}</b>　1手で相手の勝ち（0–1）`);
    ui.showButton('revenge');

    if (s.auto) {
      if (prev >= AUTO_STOP_AT) {
        s.auto = false;
        this.persist();
        ui.setNote(`オートドパ停止：${prev}連勝で力尽きた…`);
        return;
      }
      this.later(this.start, 1800, false);
    } else if (s.trueMode) {
      this.later(this.start, 1800);
    }
  }

  /** 超ドパモードの解放ダイアログの答え */
  answerTrueOffer(on: boolean): void {
    ui.closeDialog(ui.dom.dlgTrue);
    this.offerOpen = false;
    if (on) {
      this.s.unlocked = true;
      this.s.trueMode = true;
      this.s.revive = true;
      ui.banner('超ドパモード!!');
    }
    this.persist();
    ui.showButton('next');
    this.later(this.start, 900);
  }

  setAuto(on: boolean): void {
    this.s.auto = on;
    this.persist();
    if (!on) return;
    if (this.phase === 'idle' || this.phase === 'over') this.start();
    else this.autoStep();
  }

  setTrueMode(on: boolean): void {
    this.s.trueMode = on;
    this.persist();
  }

  setSound(se: boolean, bgm: boolean): void {
    this.s.se = se;
    this.s.bgm = bgm;
    ensureAudio();
    if (bgm) bgmOn();
    else bgmOff();
    this.persist();
  }

  /** 記録・設定・解放状態をすべて消す */
  reset(): void {
    this.clearTimers();
    this.s = defaults();
    save(this.s);
    bgmOff();
    this.phase = 'idle';
    this.offerOpen = false;
    ui.setBoard(true);
    ui.showOverlay('<div class="ov-t">リセットしました</div>');
    ui.showButton('start');
    ui.setMsg('');
    ui.renderStats(this.s);
  }
}
