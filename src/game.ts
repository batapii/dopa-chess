/** 対局の進行：クロックを押す → ポーンを握る → 手が開く → 指す（指される／ルーク）→ 勝ち負け。 */
import { bgmOff, bgmOn, ensureAudio, play } from './audio.ts';
import { burst } from './particles.ts';
import {
  blitzLimit,
  clampRating,
  formatSec,
  ROOK_BONUS,
  firstChance,
  ROOK_CHANCE,
  ROUNDS,
  ratingGain,
  ratingLoss,
  roundOf,
  skinUnlocked,
  skinUnlockedAt,
  titleOf,
} from './progress.ts';
import { defaults, MAX_LOG, save, type LogEntry, type SaveData, type SkinId } from './storage.ts';
import * as ui from './ui.ts';

export type Phase = 'idle' | 'draw' | 'reveal' | 'play' | 'cpu' | 'anim' | 'over';

/** 手が自動で開くまでと、開いた手を見せる時間 */
const DRAW_MS = 900;
const REVEAL_MS = 600;

/**
 * 棋譜。あなたはいつも白で a1、相手はいつも黒で b1。先手・後手だけがポーンで決まる。
 * 先手なら白が b1 を取る。後手なら黒が先に a1 を取る（黒の手なので「1…」と書く）。
 */
const MATE = '1. Kxb1#';
const LOST = '1… Kxa1#';
/** ルーク：白のルークが a1 に飛び込み、黒のキングがそれを取り、白のキングが取り返す */
const ROOK_MATE = '1… Kxa1?? 2. Kxa1#';

const WIN_POPS = ['チェックメイト!!', '詰み!!', 'ブリリアント!!', '最短手順!!', '1–0!!', '完璧!!'];
const LOSE_NOTES = ['後手なら仕方ない。', '次こそ白いポーンを。', 'チェスは非情。', '連勝はまた積めばいい。'];
const fmt = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(2);

export class Game {
  phase: Phase = 'idle';
  s: SaveData;
  /** あなたが先手か（ポーンで決まる）。駒の色はいつも白。 */
  private first = true;
  private rook = false;
  private selected = false;
  private timers: number[] = [];
  /** 自分の番になった時刻（チェスクロック） */
  private turnAt = 0;
  private lastMoveMs = 0;
  /** この手をエンジンが指したか（最速記録の対象外） */
  private engineMoved = false;
  private raf = 0;

  constructor(s: SaveData) {
    this.s = s;
  }

  get round(): number {
    return roundOf(this.s.streak);
  }

  get hot(): boolean {
    return this.round >= 5 || this.s.blitz;
  }

  get bpm(): number {
    return 112 + (this.round - 1) * 6 + (this.s.blitz ? 20 : 0);
  }

  private get limit(): number {
    return blitzLimit(this.s.streak);
  }

  private persist(): void {
    save(this.s);
    ui.renderStats(this.s);
  }

  private later(fn: () => void, ms: number): void {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    cancelAnimationFrame(this.raf);
  }

  private addLog(e: Omit<LogEntry, 'n'>): void {
    this.s.log.unshift({ n: this.s.wins + this.s.losses, ...e });
    this.s.log.length = Math.min(this.s.log.length, MAX_LOG);
  }

  private resetClock(): void {
    ui.flagFall(false);
    ui.setClockLabel(this.s.blitz ? 'あなた（持ち時間）' : 'あなた');
    ui.setClock(this.s.blitz ? fmt(this.limit) : '0.00', '0.00', null);
  }

  /** 画面を「対局前」の状態にする */
  showIdle(): void {
    ui.setBoard();
    ui.hideFists();
    ui.renderOpponent(this.s.streak);
    ui.setStatus('クロックを押して対局開始', 'あなたはいつも白。白いポーンなら先手で勝ち');
    ui.setGo('押して<br>対局開始', true);
    this.resetClock();
  }

  /** 対局開始。クロックのボタン・キー・自動進行から呼ばれる。 */
  start = (): void => {
    if (this.phase !== 'idle' && this.phase !== 'over') return;
    ensureAudio();
    bgmOn();
    this.clearTimers();
    play('press');
    this.phase = 'draw';
    this.selected = false;
    ui.setBoard();
    ui.renderOpponent(this.s.streak);
    this.resetClock();
    ui.setGo('対局中', false);
    ui.setStatus('相手がポーンを握った…', 'どちらかの手をタップ（待つと自動で開きます）');
    this.first = Math.random() < firstChance(this.s.streak);
    this.rook = !this.first && this.decideRook();
    ui.showFists((h) => this.choose(h));
    play('draw');
    this.later(() => this.choose(Math.random() < 0.5 ? 0 : 1), this.s.engine ? 500 : DRAW_MS);
  };

  /** 後手になったとき、ルークが助けに来るか */
  private decideRook(): boolean {
    return Math.random() < ROOK_CHANCE;
  }

  choose(hand: 0 | 1): void {
    if (this.phase !== 'draw') return;
    this.phase = 'reveal';
    this.clearTimers();
    ui.revealFists(hand, this.first);
    play(this.first ? 'revealWhite' : 'revealBlack');
    ui.setStatus(
      this.first ? '<b>白いポーン</b>！あなたが先手' : '黒いポーン…相手が先手',
      this.first ? 'あなた（白）から指せる' : '相手（黒）が先に指す',
    );
    this.later(() => {
      ui.hideFists();
      ui.setBoard();
      if (this.first) this.yourTurn();
      else if (this.rook) this.rookSac();
      else this.cpuTurn();
    }, REVEAL_MS);
  }

  /* ---------- 自分の番 ---------- */
  private yourTurn(): void {
    this.phase = 'play';
    this.engineMoved = this.s.engine;
    ui.setStatus('キングをタップ → 光ったマスへ', this.s.blitz ? `持ち時間 ${formatSec(this.limit)}。急げ！` : 'あなたのクロックが動いています');
    this.turnAt = performance.now();
    this.tickMine();
    if (this.s.engine) this.engineMove();
  }

  /** 自分のクロックを進める。ブリッツなら残り時間を減らし、0 で時間切れ。 */
  private tickMine = (): void => {
    if (this.phase !== 'play') return;
    const used = performance.now() - this.turnAt;
    if (this.s.blitz) {
      const left = this.limit - used;
      ui.setClock(fmt(left), '0.00', 'me', left < this.limit * 0.35);
      if (left <= 0) {
        this.timeUp();
        return;
      }
    } else {
      ui.setClock(fmt(used), '0.00', 'me');
    }
    this.raf = requestAnimationFrame(this.tickMine);
  };

  /** エンジン：キングを選んで指す */
  private engineMove(): void {
    this.engineMoved = true;
    this.later(() => {
      this.select();
      this.later(() => this.move(), 350);
    }, 300);
  }

  select(): void {
    if (this.phase !== 'play') return;
    this.selected = true;
    ui.selectKing(true);
    ui.setStatus('光ったマスをタップ！', this.s.blitz ? '時間がない！' : '');
    play('select');
  }

  deselect(): void {
    this.selected = false;
    ui.selectKing(false);
    if (this.phase === 'play') ui.setStatus('キングをタップ → 光ったマスへ', '');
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

  /** →キー：選んでいなければ選び、選んでいれば指す */
  keyStep(): void {
    if (this.phase !== 'play') return;
    if (this.selected) this.move();
    else this.select();
  }

  move(): void {
    if (this.phase !== 'play' || !this.selected) return;
    this.lastMoveMs = performance.now() - this.turnAt;
    this.phase = 'anim';
    cancelAnimationFrame(this.raf);
    const shown = this.s.blitz ? fmt(this.limit - this.lastMoveMs) : fmt(this.lastMoveMs);
    ui.setClock(shown, '0.00', null);
    this.deselect();
    play('press');
    play('move');
    ui.animateCapture(true, () => {
      play('capture');
      this.win(false);
    });
  }

  private timeUp(): void {
    this.phase = 'anim';
    this.deselect();
    ui.setClock('0.00', '0.00', null, true);
    ui.flagFall(true);
    play('flag');
    this.lose('time');
  }

  /* ---------- 相手の番 ---------- */
  private cpuTurn(): void {
    this.phase = 'cpu';
    ui.setStatus('相手が考え中…', '相手のクロックが動いています');
    const at = performance.now();
    const tick = (): void => {
      if (this.phase !== 'cpu') return;
      ui.setClock(this.s.blitz ? fmt(this.limit) : '0.00', fmt(performance.now() - at), 'opp');
      this.raf = requestAnimationFrame(tick);
    };
    tick();
    this.later(() => {
      this.phase = 'anim';
      cancelAnimationFrame(this.raf);
      // 相手が指したので相手のクロックを止める
      ui.setClock(this.s.blitz ? fmt(this.limit) : '0.00', fmt(performance.now() - at), null);
      play('press');
      play('move');
      ui.animateCapture(false, () => {
        play('capture');
        this.lose('mate');
      });
    }, 900 + Math.random() * 900);
  }

  /** THE ROOOOK!!：後手でも、まれにあなたの白いルークが身を捨てて助けに来る */
  private rookSac(): void {
    this.phase = 'anim';
    ui.setStatus('相手が考え中…', '');
    this.later(() => {
      ui.animateRookSac(
        () => {
          play('rook');
          ui.banner('THE ROOOOK!!', true);
          ui.vibrate([30, 30, 30, 30, 120]);
          ui.setStatus('ルークが飛び込んできた!!', 'あなたの白いルークが身を捨てる…');
        },
        () => {
          play('capture');
          ui.setStatus('相手のキングが食いついた！', '今だ、取り返せ！');
        },
        () => {
          play('capture');
          this.win(true);
        },
        (n) => n,
      );
    }, 600);
  }

  /* ---------- 結果 ---------- */
  private win(byRook: boolean): void {
    const s = this.s;
    this.phase = 'over';
    s.streak++;
    s.wins++;
    let newSkin = null;
    if (s.streak > s.best) {
      s.best = s.streak;
      ui.flash('stBest');
      newSkin = skinUnlockedAt(s.best);
    }
    const oldTitle = titleOf(s.rating);
    s.rating = clampRating(s.rating + ratingGain(s.streak) * (s.blitz ? 2 : 1) + (byRook ? ROOK_BONUS : 0));
    const newTitle = titleOf(s.rating);
    ui.flash('stRate');

    // 最速記録（エンジンの手とルークの勝ちは数えない）
    let clock = '';
    let fastestNow = false;
    if (!byRook && !this.engineMoved) {
      clock = `${formatSec(this.lastMoveMs)}で指した`;
      if (!s.fastest || this.lastMoveMs < s.fastest) {
        fastestNow = s.fastest > 0;
        s.fastest = Math.round(this.lastMoveMs);
        clock += '（自己ベスト）';
      } else {
        clock += `（最速 ${formatSec(s.fastest)}）`;
      }
    } else if (!byRook) {
      clock = 'エンジンが指した';
    }

    // トーナメント
    const cup = s.streak % ROUNDS === 0;
    let firstCup = false;
    if (cup) {
      s.trophies++;
      if (!s.blitzUnlocked) {
        s.blitzUnlocked = true;
        firstCup = true;
      }
    }
    if (byRook) s.rookSacs++;

    this.addLog({
      moves: byRook ? ROOK_MATE : MATE,
      win: true,
      note: byRook ? '' : this.engineMoved ? 'エンジン' : formatSec(this.lastMoveMs),
      special: byRook || cup,
    });
    this.persist();

    ui.boardWin(cup);
    play(cup ? 'trophy' : 'win');
    if (!byRook) ui.popText(ui.pick(WIN_POPS));
    const r = ui.dom.board.getBoundingClientRect();
    const colors = cup ? ['#f2d58a', '#d6a84a', '#fff', '#fff6c4'] : ['#f2d58a', '#2ecc71', '#fff', '#d6a84a', '#e23b2e'];
    burst(r.left + r.width / 2, r.top + r.height / 2, cup || s.streak >= 5, colors);
    ui.vibrate(40);

    if (byRook) {
      ui.setStatus('<b>ルーク捨て!!</b> 逆転勝ち', '後手だったけど、相手（黒）がルークを取った隙に取り返した');
    } else {
      ui.setStatus('<b>チェックメイト！</b> あなたの勝ち', `先手（白）で取った。${clock}`);
    }

    // 大きな知らせは1つだけ（重なると読めないため）。ルークはもう出している。
    if (cup) {
      ui.renderOpponent(s.streak, true);
      ui.banner('トーナメント優勝!!');
      if (firstCup) ui.setStatus(`<b>トーナメント優勝!!</b>`, 'ブリッツが解放された（下のスイッチ）');
    } else if (!byRook) {
      if (newTitle !== oldTitle) ui.banner(`称号「${newTitle}」!!`);
      else if (newSkin) ui.banner(`${newSkin.name}の盤 解放!!`);
      else if (fastestNow) ui.banner('最速更新!!');
    }

    ui.setGo('次の<br>対局へ', true);
    this.later(this.start, cup ? 2000 : byRook ? 1600 : 1000);
  }

  private lose(kind: 'mate' | 'time'): void {
    const s = this.s;
    this.phase = 'over';
    play('lose');
    ui.vibrate([80, 40, 80]);
    const prev = s.streak;
    const limit = this.limit;
    s.streak = 0;
    s.losses++;
    s.rating = clampRating(s.rating - ratingLoss);
    this.addLog({
      moves: kind === 'time' ? '時間切れ' : LOST,
      win: false,
      note: kind === 'time' ? `持ち時間${formatSec(limit)}` : '',
      special: false,
    });
    this.persist();
    ui.renderOpponent(s.streak);

    const stop = prev >= 3 ? `${prev}連勝でストップ…` : ui.pick(LOSE_NOTES);
    if (kind === 'time') ui.setStatus('時間切れ…あなたの負け', `持ち時間 ${formatSec(limit)} を使い切った。${stop}`);
    else ui.setStatus('詰まされた… あなたの負け', `後手だったので、相手（黒）が先に指した。${stop}`);
    ui.setGo('もう<br>一局', true);

    if (s.engine) {
      s.engine = false;
      this.persist();
      ui.setStatus(`エンジン停止：${prev}連勝で負けた`, kind === 'time' ? '時間切れ' : '後手で、相手（黒）が先に指した');
    }
  }

  /* ---------- 設定 ---------- */
  setEngine(on: boolean): void {
    this.s.engine = on;
    this.persist();
    if (!on) return;
    if (this.phase === 'idle' || this.phase === 'over') this.start();
    else if (this.phase === 'play') this.engineMove();
  }

  setBlitz(on: boolean): void {
    if (!this.s.blitzUnlocked) return;
    this.s.blitz = on;
    this.persist();
    if (this.phase === 'idle' || this.phase === 'over') this.resetClock();
  }

  setSkin(id: SkinId): void {
    if (!skinUnlocked(id, this.s.best)) return;
    this.s.skin = id;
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
    this.selected = false;
    ui.selectKing(false);
    ui.renderStats(this.s);
    this.showIdle();
  }
}
