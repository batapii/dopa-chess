/** 対局の進行：ポーンを握る → 手が開く → 指す（または指される）→ 勝ち負け。 */
import { bgmOff, bgmOn, ensureAudio, play } from './audio.ts';
import { burst } from './particles.ts';
import { clampRating, formatSec, opponentOf, ratingGain, ratingLoss, skinUnlocked as skinOk, skinUnlockedAt, titleOf } from './progress.ts';
import { defaults, save, type SaveData, type SkinId } from './storage.ts';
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
/** 手が自動で開くまで（振り駒と同じくらいの約1.4秒になるよう、開いて見せる時間と合わせる） */
const DRAW_MS = 900;
const REVEAL_MS = 600;

const WIN_POPS = ['チェックメイト!!', '詰み!!', 'ブリリアント!!', '最短手順!!', 'ドーパミン!!', '1–0!!'];
const WIN_NOTES = [
  'キングは隣り合えない？細かいことはいい。',
  '相手は投了する暇もなかった。',
  '歴史に残る最短棋譜。',
  'グランドマスターも震える速さ。',
  '次も白を引こう。',
];
const LOSE_NOTES = ['黒を引いたら仕方ない。', '次こそ白を。', 'チェスは非情。', '連勝はまた積めばいい。'];

export class Game {
  phase: Phase = 'idle';
  s: SaveData;
  private white = true;
  private selected = false;
  private offerOpen = false;
  private timers: number[] = [];
  /** 自分の番になった時刻（チェスクロック） */
  private turnAt = 0;
  /** この手をオートで指したか（最速記録の対象外） */
  private autoPlayed = false;

  constructor(s: SaveData) {
    this.s = s;
  }

  get fever(): boolean {
    return this.s.streak >= FEVER_AT || this.s.trueMode;
  }

  get bpm(): number {
    return this.s.trueMode ? 168 : this.s.streak >= FEVER_AT ? 152 : 116;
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

  /** 画面を「対局前」の状態にする */
  showIdle(): void {
    ui.setBoard(true);
    ui.setBadge(null);
    ui.hideFists();
    ui.setStatus('対局開始を押してね', '白を引けば先手。先手なら勝ち。');
    ui.setGo('対局開始', true);
  }

  /** 対局開始。ボタン・キー・自動進行から呼ばれる。 */
  start = (): void => {
    if (this.offerOpen) return;
    if (this.phase !== 'idle' && this.phase !== 'over') return;
    ensureAudio();
    bgmOn();
    this.clearTimers();
    ui.setSheet(false);
    ui.dom.tip.hidden = true;
    this.phase = 'draw';
    this.selected = false;
    ui.setBoard(true);
    ui.setGo('対局中…', false);
    ui.setBadge('白黒決め中');
    ui.setOpponent(opponentOf(this.s.streak));
    ui.setStatus('相手がポーンを握った…', '手をタップで選べます（待つと自動で開きます）');
    this.white = Math.random() < (this.s.trueMode ? WHITE_RATE_TRUE : WHITE_RATE);
    ui.showFists((h) => this.choose(h));
    play('draw');
    this.later(() => this.choose(Math.random() < 0.5 ? 0 : 1), this.s.auto ? 500 : DRAW_MS);
  };

  choose(hand: 0 | 1): void {
    if (this.phase !== 'draw') return;
    this.phase = 'reveal';
    this.clearTimers();
    ui.revealFists(hand, this.white);
    play(this.white ? 'revealWhite' : 'revealBlack');
    ui.setStatus(this.white ? '<b>白</b>！あなたが先手' : '黒…相手が先手', '');
    this.later(() => {
      ui.hideFists();
      ui.setBoard(this.white);
      if (this.white) this.yourTurn();
      else this.cpuTurn();
    }, REVEAL_MS);
  }

  private yourTurn(): void {
    this.phase = 'play';
    ui.setBadge('あなたの手番');
    ui.setFrame('live');
    ui.setStatus('キングをタップして指そう！', 'チェスクロック作動中');
    this.turnAt = performance.now();
    this.autoPlayed = this.s.auto;
    if (this.s.auto) this.autoMove();
  }

  /** オートドパ：キングを選んで指す */
  private autoMove(): void {
    this.autoPlayed = true;
    this.later(() => {
      this.select();
      this.later(() => this.move(), 350);
    }, 300);
  }

  select(): void {
    if (this.phase !== 'play') return;
    this.selected = true;
    ui.selectKing(true);
    ui.setStatus('光ったマスをタップ！');
    play('select');
  }

  deselect(): void {
    this.selected = false;
    ui.selectKing(false);
    if (this.phase === 'play') ui.setStatus('キングをタップして指そう！');
  }

  /** 自分のキングを押したとき */
  tapOwnKing(): void {
    if (this.phase === 'play') {
      if (this.selected) this.deselect();
      else this.select();
    } else if (this.phase === 'cpu') {
      ui.setStatus('相手の手番です！', '相手が考え中…');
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
    this.lastMoveMs = performance.now() - this.turnAt;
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
    ui.setBadge('相手の手番', true);
    ui.setStatus('相手が考え中…');
    this.later(() => {
      this.phase = 'anim';
      play('move');
      ui.animateCapture(false, () => {
        play('capture');
        this.lose();
      });
    }, 900 + Math.random() * 900);
  }

  /** 棋譜。先手は必ず白で、白が取るのは常に黒のいる a2。 */
  private readonly notation = '1. Kxa2#';
  private lastMoveMs = 0;

  private win(): void {
    const s = this.s;
    this.phase = 'over';
    s.streak++;
    s.wins++;
    let newSkin = null;
    if (s.streak > s.best) {
      s.best = s.streak;
      ui.flashBest();
      newSkin = skinUnlockedAt(s.best);
    }
    const oldTitle = titleOf(s.rating);
    s.rating = clampRating(s.rating + ratingGain(s.streak));
    const newTitle = titleOf(s.rating);
    // 最速記録（オートで指した手は数えない）
    let clock = `${formatSec(this.lastMoveMs)}で指した`;
    let fastestNow = false;
    if (!this.autoPlayed && (!s.fastest || this.lastMoveMs < s.fastest)) {
      fastestNow = s.fastest > 0;
      s.fastest = Math.round(this.lastMoveMs);
      clock += '（自己ベスト）';
    } else if (s.fastest) {
      clock += `（最速 ${formatSec(s.fastest)}）`;
    }
    if (this.autoPlayed) clock = 'オートで指した';
    this.persist();
    ui.flashRate();
    ui.setBadge(null);
    ui.setFrame('win');
    play('win');
    ui.popText(ui.pick(WIN_POPS));
    const r = ui.dom.sqTop.getBoundingClientRect();
    const colors = s.trueMode ? ['#7ef9ff', '#c17bff', '#fff', '#5effa8'] : ['#ffe600', '#ff2dc8', '#fff', '#00c7ff', '#ff9500', '#34c759'];
    burst(r.left + r.width / 2, r.top + r.height / 2, s.streak >= FEVER_AT, colors);
    ui.vibrate(40);
    ui.setStatus(`<b>${this.notation}</b> まで1手であなたの勝ち`, this.autoPlayed ? ui.pick(WIN_NOTES) : clock);
    // 大きな知らせは1つだけ出す（重なると読めないため）
    if (newTitle !== oldTitle) ui.banner(`称号「${newTitle}」!!`);
    else if (newSkin) ui.banner(`${newSkin.name}の盤 解放!!`);
    else if (s.streak % FEVER_AT === 0) ui.banner(`${s.streak}連勝 FEVER!!`);
    else if (fastestNow) ui.banner('最速更新!!');

    if (s.streak % TRUE_OFFER_EVERY === 0 && !s.unlocked && !this.offerOpen) {
      this.offerOpen = true;
      ui.setGo('次の対局へ', false);
      this.later(() => ui.openDialog(ui.dom.dlgTrue), 700);
      return;
    }
    ui.setGo('次の対局へ', true);
    this.later(this.start, 1000);
  }

  private lose(): void {
    const s = this.s;
    this.phase = 'over';
    ui.setBadge(null);
    ui.setFrame(null);
    play('lose');
    ui.vibrate([80, 40, 80]);

    if (s.trueMode && s.revive && s.streak > 0) {
      s.revive = false;
      this.persist();
      play('revive');
      ui.banner('復活!!');
      ui.setStatus(`<b>復活!!</b> 連勝続行`, `${this.notation} …を、なかったことにしました。`);
      ui.setGo('次の対局へ', true);
      this.later(this.start, 1200);
      return;
    }

    const prev = s.streak;
    s.streak = 0;
    s.losses++;
    s.rating = clampRating(s.rating - ratingLoss);
    s.revive = true;
    this.persist();
    ui.setStatus(`${this.notation} まで1手で相手の勝ち`, prev >= FEVER_AT ? `${prev}連勝でストップ…` : ui.pick(LOSE_NOTES));
    ui.setGo('リベンジする', true);

    if (s.auto) {
      if (prev >= AUTO_STOP_AT) {
        s.auto = false;
        this.persist();
        ui.setStatus(`オートドパ停止：${prev}連勝で力尽きた…`, `${this.notation} まで1手で相手の勝ち`);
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
    ui.setGo('次の対局へ', true);
    this.later(this.start, 900);
  }

  setAuto(on: boolean): void {
    this.s.auto = on;
    this.persist();
    if (!on) return;
    if (this.phase === 'idle' || this.phase === 'over') this.start();
    else if (this.phase === 'play') this.autoMove();
  }

  setSkin(id: SkinId): void {
    if (!skinOk(id, this.s.best)) return;
    this.s.skin = id;
    this.persist();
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
    this.selected = false;
    ui.selectKing(false);
    ui.setOpponent(null);
    this.showIdle();
    ui.renderStats(this.s);
  }
}
