/** 対局の進行：クロックを押す → キングを握る → 手が開く → 指す（指される／ルーク）→ 勝ち負け。 */
import { bgmOff, bgmOn, duck, ensureAudio, play, say } from './audio.ts';
import {
  addTime,
  advanceDaily,
  checkBadges,
  cupPoint,
  DAILY_REWARD,
  ensureDaily,
  milestone,
  nearMiss,
  tierOf,
  TIER_COLORS,
  tierVibe,
} from './extras.ts';
import { burst } from './particles.ts';
import type { Clip } from './video.ts';
import {
  blitzLimit,
  clampRating,
  EVENT_BONUS,
  FEVER_CHANCE,
  FEVER_MS,
  fxOf,
  fxUnlockedAt,
  formatSec,
  OPP_FLAG_CHANCE,
  OPPONENTS,
  opponentIndex,
  PIECES,
  pieceUnlockedAt,
  QUEEN_CHANCE,
  RESIGN_CHANCE,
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
import { defaults, MAX_LOG, save, type FxId, type LogEntry, type PieceId, type SaveData, type SkinId } from './storage.ts';
import * as ui from './ui.ts';

export type Phase = 'idle' | 'draw' | 'reveal' | 'play' | 'cpu' | 'anim' | 'over';
/** その局で起きるレアイベント（none はふつうの対局） */
type Ev = 'none' | 'rook' | 'resign' | 'flag' | 'queen';
/** どうやって勝ったか */
type WinKind = 'move' | 'rook' | 'queen' | 'resign' | 'flag';

/** 手が自動で開くまでと、開いた手を見せる時間 */
const DRAW_MS = 650;
const REVEAL_MS = 450;

/**
 * 棋譜。あなたはいつも白で a1、相手はいつも黒で b1。先手・後手だけが手の中のキングで決まる。
 * 先手なら白が b1 を取る。後手なら黒が先に a1 を取る（黒の手なので「1…」と書く）。
 */
const MATE = '1. Kxb1#';
const LOST = '1… Kxa1#';
/** ルーク：白のルークが a1 に飛び込み、黒のキングがそれを取り、白のキングが取り返す */
const ROOK_MATE = '1… Kxa1?? 2. Kxa1#';
/** ほかのレアイベントの棋譜 */
const NOTATION: Record<WinKind, string> = {
  move: MATE,
  rook: ROOK_MATE,
  queen: '1. a8=Q Qxb1#',
  resign: '1… 投了',
  flag: '1… 時間切れ（黒）',
};

const LOSE_NOTES = ['後手なら仕方ない。', '次こそ白いキングを。', 'チェスは非情。', '連勝はまた積めばいい。'];
const fmt = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(2);
/** BRILLIANT になる速さ（これ以内ならスローモーションとリプレイ） */
const BRILLIANT_MS = 350;
const GOLD = ['#fff6c4', '#ffd23f', '#fff', '#f2d58a', '#d69a00'];
/** 評価ごとの文字と色（動画にも使う） */
const GRADES = {
  brilliant: { sym: '!!', text: 'BRILLIANT!!', color: '#26e0c8', voice: 'Brilliant! Checkmate!' },
  great: { sym: '!', text: 'GREAT!', color: '#6f9cff', voice: 'Great move! Checkmate!' },
  best: { sym: '★', text: 'BEST MOVE', color: '#9be35a', voice: 'Checkmate!' },
} as const;
type GradeId = keyof typeof GRADES;

export class Game {
  phase: Phase = 'idle';
  s: SaveData;
  /** あなたが先手か（手の中のキングで決まる）。駒の色はいつも白。 */
  private first = true;
  private ev: Ev = 'none';
  private selected = false;
  private timers: number[] = [];
  /** 自分の番になった時刻（チェスクロック） */
  private turnAt = 0;
  private lastMoveMs = 0;
  /** この手をエンジンが指したか（最速記録の対象外） */
  private engineMoved = false;
  private raf = 0;
  /** この局がボス戦か（優勝がかかった局） */
  private bossGame = false;
  /** フィーバーが終わる時刻（0 はフィーバーなし） */
  private feverUntil = 0;
  private feverTimer = 0;
  /** リプレイを流している最中か（タップで飛ばせる） */
  private replaying = false;
  /** 最後に勝った決め手（動画にする） */
  lastClip: Clip | null = null;

  constructor(s: SaveData) {
    this.s = s;
  }

  get round(): number {
    return roundOf(this.s.streak);
  }

  /** BGM の重ね具合：3連勝で太鼓、7連勝でメロディ、10連勝で全部。ブリッツは最低でも太鼓 */
  get level(): number {
    const st = this.s.streak;
    const lv = st >= 10 ? 3 : st >= 7 ? 2 : st >= 3 ? 1 : 0;
    return this.s.blitz ? Math.max(1, lv) : lv;
  }

  get boss(): boolean {
    return this.bossGame;
  }

  get fever(): boolean {
    return this.feverUntil > performance.now();
  }

  /** BGM のテンポ。連勝が伸びるほど速くなる */
  get bpm(): number {
    return 112 + Math.min(this.s.streak, 15) * 4 + (this.s.blitz ? 20 : 0);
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
    ui.setTier(tierOf(this.s.streak));
    ui.hideFists();
    ui.renderOpponent(this.s.streak);
    ui.setStatus('クロックを押して対局開始', 'あなたはいつも白。白いキングなら先手で勝ち');
    ui.setGo('押して<br>対局開始', true);
    this.resetClock();
  }

  /** 対局開始。クロックのボタン・キー・自動進行から呼ばれる。 */
  start = (): void => {
    if (this.phase !== 'idle' && this.phase !== 'over') return;
    ensureAudio();
    bgmOn();
    this.clearTimers();
    // リプレイの途中で次の対局を始めたときも、飛ばした扱いにする
    this.replaying = false;
    play('press');
    this.phase = 'draw';
    this.selected = false;
    ui.setBoard();
    ui.renderOpponent(this.s.streak);
    this.resetClock();
    ui.setGo('対局中', false);
    ui.setTier(tierOf(this.s.streak));
    this.first = Math.random() < firstChance(this.s.streak);
    this.ev = this.decideRook(this.first);
    // 優勝がかかった局はボス戦
    this.bossGame = cupPoint(this.s.streak);
    ui.setBoss(this.bossGame);
    ui.showFists((h) => this.choose(h));
    play(this.bossGame ? 'boss' : 'draw');
    // 優勝の1勝手前は、手が開くまでじっくり溜める（心臓の音）
    const tense = cupPoint(this.s.streak) && !this.s.engine;
    if (tense) {
      ui.setTense(true);
      ui.setStatus('<b>ボス戦！ あと1勝で優勝…！</b>', 'どちらかの手をタップ');
      for (let i = 0; i < 4; i++) this.later(() => play('heartbeat'), i * 600);
    } else {
      ui.setStatus('相手がキングを握った…', 'どちらかの手をタップ（待つと自動で開きます）');
    }
    this.later(() => this.choose(Math.random() < 0.5 ? 0 : 1), this.s.engine ? 500 : tense ? 2400 : DRAW_MS);
  };

  /**
   * この局のレアイベントを決める。後手ならルーク・投了・相手の時間切れ、先手ならポーン昇格。
   * （名前はルークだけだった頃のまま。テストがこの名前で乱数を差し替える）
   */
  private decideRook(first: boolean): Ev {
    const r = Math.random();
    if (first) return r < QUEEN_CHANCE ? 'queen' : 'none';
    if (r < ROOK_CHANCE) return 'rook';
    if (r < ROOK_CHANCE + RESIGN_CHANCE) return 'resign';
    if (r < ROOK_CHANCE + RESIGN_CHANCE + OPP_FLAG_CHANCE) return 'flag';
    return 'none';
  }

  choose(hand: 0 | 1): void {
    if (this.phase !== 'draw') return;
    this.phase = 'reveal';
    this.clearTimers();
    ui.setTense(false);
    this.rollFever();
    ui.revealFists(hand, this.first);
    play(this.first ? 'revealWhite' : 'revealBlack');
    ui.setStatus(
      this.first ? '<b>白いキング</b>！あなたが先手' : '黒いキング…相手が先手',
      this.first ? 'あなた（白）から指せる' : '相手（黒）が先に指す',
    );
    this.later(() => {
      ui.hideFists();
      ui.setBoard();
      if (this.ev === 'queen') this.queenEvent();
      else if (this.first) this.yourTurn();
      else if (this.ev === 'rook') this.rookSac();
      else if (this.ev === 'resign') this.resignEvent();
      else this.cpuTurn(this.ev === 'flag');
    }, REVEAL_MS);
  }

  /* ---------- フィーバータイム ---------- */
  /** ときどきフィーバーが来る（1勝以上していて、フィーバー中でないとき） */
  private rollFever(): void {
    if (this.fever || this.s.streak < 1) return;
    if (Math.random() >= FEVER_CHANCE) return;
    this.startFever();
  }

  startFever(): void {
    this.feverUntil = performance.now() + FEVER_MS;
    this.s.fevers++;
    save(this.s);
    play('fever');
    say('Fever time!');
    ui.banner('FEVER TIME!!');
    ui.vibrate([30, 30, 30, 30, 30]);
    clearInterval(this.feverTimer);
    const tick = (): void => {
      const left = Math.ceil((this.feverUntil - performance.now()) / 1000);
      if (left <= 0) this.stopFever();
      else ui.setFever(left);
    };
    tick();
    this.feverTimer = window.setInterval(tick, 200);
  }

  private stopFever(): void {
    clearInterval(this.feverTimer);
    this.feverUntil = 0;
    ui.setFever(null);
  }

  /** 打つ音付きのキャプション */
  private caption(main: string, sub = ''): void {
    ui.caption(main, sub, () => play('type'));
  }

  /* ---------- 自分の番 ---------- */
  private yourTurn(): void {
    this.phase = 'play';
    this.engineMoved = this.s.engine;
    ui.setStatus(
      this.s.oneTap ? '相手のキングをタップ！' : 'キングをタップ → 光ったマスへ',
      this.s.blitz ? `持ち時間 ${formatSec(this.limit)}。急げ！` : 'あなたのクロックが動いています',
    );
    this.caption('CHECKMATE IN 1 MOVE', this.bossGame ? 'BOSS BATTLE' : this.fever ? 'FEVER ×2' : this.s.blitz ? 'BLITZ' : '');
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
    if (this.replaying && this.phase === 'over') {
      this.skipReplay();
    } else if (this.phase === 'play' && this.s.oneTap) {
      this.tapOpp();
    } else if (this.phase === 'play') {
      if (this.selected) this.deselect();
      else this.select();
    } else if (this.phase === 'cpu') {
      ui.setStatus('相手の手番です！', '相手が考え中…');
      ui.shakeKing();
    }
  }

  /** 相手のキング（光ったマス）を押したとき。1タップモードなら選んでいなくても指す */
  tapOpp(): void {
    if (this.replaying) this.skipReplay();
    if (this.phase !== 'play') return;
    if (this.s.oneTap && !this.selected) {
      this.selected = true;
      ui.selectKing(true);
    }
    this.move();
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
    ui.caption(null);
    ui.camera('opp');
    // BRILLIANT はスローモーション：音が止まって吸い込まれ、届いた瞬間にドン
    const slow = !this.engineMoved && this.lastMoveMs <= BRILLIANT_MS;
    if (slow) {
      duck(820);
      play('whoosh');
    }
    ui.animateCapture(
      true,
      () => {
        if (slow) play('boom');
        play('capture');
        this.win('move');
      },
      slow,
    );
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
  private cpuTurn(flag = false): void {
    this.phase = 'cpu';
    ui.setStatus('相手が考え中…', '相手のクロックが動いています');
    if (flag) {
      this.oppFlagEvent();
      return;
    }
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
      ui.camera('me');
      ui.animateCapture(false, () => {
        play('capture');
        ui.impact(true);
        ui.mark('me', 'mate', '#');
        ui.label('CHECKMATED', 'mate');
        say('Checkmated.');
        this.later(() => ui.camera(null), 900);
        this.lose('mate');
      });
    }, 600 + Math.random() * 500);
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
          this.caption('SACRIFICING THE ROOK!');
          ui.mark('me', 'brilliant', '!!');
          say('The rook!');
        },
        () => {
          play('capture');
          ui.setStatus('相手のキングが食いついた！', '今だ、取り返せ！');
          ui.caption(null);
          ui.mark('me', 'blunder', '??');
          ui.label('BLUNDER??', 'blunder');
        },
        () => {
          play('capture');
          this.win('rook');
        },
        (n) => n,
      );
    }, 600);
  }

  /** ポーン昇格：先手のとき、まれにポーンがクイーンになって代わりに詰ませる */
  private queenEvent(): void {
    this.phase = 'anim';
    this.engineMoved = false;
    ui.setStatus('ポーンが走り出した…！', '');
    ui.animateQueen(
      () => {
        play('queen');
        ui.banner('QUEEN!! ポーン昇格', true);
        this.caption('PAWN PROMOTES!');
        ui.mark('me', 'promo', '=Q');
        say('Promotion!');
        ui.vibrate([30, 30, 30, 30, 120]);
        ui.setStatus('<b>ポーンがクイーンに昇格!!</b>', 'クイーンが相手のキングを狙う');
      },
      () => {
        play('capture');
        this.win('queen');
      },
    );
  }

  /** 相手の投了：後手なのに、相手が指さずに投了する */
  private resignEvent(): void {
    this.phase = 'anim';
    ui.setStatus('相手が考え中…', '…？');
    this.later(() => {
      ui.popText('投了します…');
      play('resign');
      ui.animateResign(() => this.win('resign'));
    }, 700);
  }

  /** 相手の時間切れ：相手が考えすぎて、相手のクロックの旗が落ちる */
  private oppFlagEvent(): void {
    const at = performance.now();
    const tick = (): void => {
      if (this.phase !== 'cpu') return;
      ui.setClock(this.s.blitz ? fmt(this.limit) : '0.00', fmt(performance.now() - at), 'opp', true);
      this.raf = requestAnimationFrame(tick);
    };
    tick();
    this.later(() => ui.setStatus('相手が長考している…', 'まだ指さない…'), 900);
    this.later(() => {
      this.phase = 'anim';
      cancelAnimationFrame(this.raf);
      ui.setClock(this.s.blitz ? fmt(this.limit) : '0.00', fmt(performance.now() - at), null);
      ui.flagFallOpp();
      play('flag');
      ui.popText('相手の時間切れ!!');
      this.win('flag');
    }, 2000);
  }

  /* ---------- 結果 ---------- */
  private win(kind: WinKind): void {
    const s = this.s;
    this.phase = 'over';
    const byRook = kind === 'rook';
    const byMove = kind === 'move';
    const event = !byMove;
    // 図鑑：いま倒した相手（勝つ前の連勝数で決まる）
    const oppNo = opponentIndex(s.streak);
    const newDex = !s.beaten.includes(oppNo);
    if (newDex) s.beaten.push(oppNo);

    s.streak++;
    s.wins++;
    if (s.blitz) s.blitzWins++;
    const tier = tierOf(s.streak);
    let newSkin = null;
    if (s.streak > s.best) {
      s.best = s.streak;
      ui.flash('stBest');
      newSkin = skinUnlockedAt(s.best);
    }
    const oldTitle = titleOf(s.rating);
    const bonus = byRook ? ROOK_BONUS : kind === 'move' ? 0 : EVENT_BONUS[kind];
    // フィーバー中はレート2倍（ブリッツの2倍と重なる）
    const fever = this.fever;
    s.rating = clampRating(s.rating + ratingGain(s.streak) * (s.blitz ? 2 : 1) * (fever ? 2 : 1) + bonus);
    ui.flash('stRate');

    // 最速記録とトップ10（自分で指して勝ったときだけ。エンジンは数えない）
    const moveMs = byMove && !this.engineMoved ? this.lastMoveMs : 0;
    let clock = '';
    let fastestNow = false;
    if (moveMs) {
      clock = `${formatSec(moveMs)}で指した`;
      if (!s.fastest || moveMs < s.fastest) {
        fastestNow = s.fastest > 0;
        s.fastest = Math.round(moveMs);
        clock += '（自己ベスト）';
      } else {
        clock += `（最速 ${formatSec(s.fastest)}）`;
      }
      const rank = addTime(s, moveMs);
      if (rank > 1 && rank <= 10) clock += ` トップ10の${rank}位！`;
    } else if (byMove) {
      clock = 'エンジンが指した';
    }

    // トーナメント
    const cup = s.streak % ROUNDS === 0;
    let firstCup = false;
    let newPiece = null;
    let newFx = null;
    const bossWin = this.bossGame;
    this.bossGame = false;
    if (bossWin) s.bosses++;
    if (cup) {
      s.trophies++;
      newPiece = pieceUnlockedAt(s.trophies);
      newFx = fxUnlockedAt(s.trophies);
      if (!s.blitzUnlocked) {
        s.blitzUnlocked = true;
        firstCup = true;
      }
    }
    if (byRook) s.rookSacs++;
    if (kind === 'queen') s.queens++;
    if (kind === 'resign') s.resigns++;
    if (kind === 'flag') s.oppFlags++;

    // 今日のお題
    const dailyNow = advanceDaily(s, { streak: s.streak, cup, moveMs, event });
    if (dailyNow) s.rating = clampRating(s.rating + DAILY_REWARD);
    const newTitle = titleOf(s.rating);
    const badges = checkBadges(s, { moveMs });

    this.addLog({
      moves: NOTATION[kind],
      win: true,
      note: byMove ? (this.engineMoved ? 'エンジン' : formatSec(this.lastMoveMs)) : '',
      special: event || cup,
    });
    this.persist();

    // 演出：連勝の段階が上がるほど派手に
    ui.setTier(tier);
    ui.boardWin(cup);
    play(cup ? 'trophy' : 'win', tier);
    const grade = this.cinema(kind, bossWin);
    const r = ui.dom.board.getBoundingClientRect();
    const fx = fxOf(s.fx);
    const colors = cup ? ['#f2d58a', '#d6a84a', '#fff', '#fff6c4'] : fever ? GOLD : (fx.colors ?? TIER_COLORS[tier]);
    burst(r.left + r.width / 2, r.top + r.height / 2, cup || fever || tier >= 2, colors, fx.glyphs);
    if (tier >= 3 || cup || fever) this.later(() => burst(r.left + r.width / 2, r.top + r.height / 3, true, colors, fx.glyphs), 260);
    // ボスの駒は粉々に
    if (bossWin) {
      ui.shatter(byRook ? 'me' : 'opp');
      play('shatter');
    }
    // 決め手を動画にできるように覚えておく
    const g = grade ? GRADES[grade] : null;
    this.lastClip = {
      kind,
      grade: g?.text ?? '',
      gradeColor: g?.color ?? '#fff',
      streak: s.streak,
      ms: moveMs,
      cup,
      boss: bossWin,
      slow: grade === 'brilliant',
      colors,
      turns: tier >= 4 ? 4 : tier >= 2 ? 3 : 2,
    };
    ui.dom.shareVid.disabled = false;
    ui.vibrate(tierVibe(tier));

    const msg: Record<WinKind, [string, string]> = {
      move: ['<b>チェックメイト！</b> あなたの勝ち', `先手（白）で取った。${clock}`],
      rook: ['<b>ルーク捨て!!</b> 逆転勝ち', '後手だったけど、相手（黒）がルークを取った隙に取り返した'],
      queen: ['<b>クイーン昇格!!</b> あなたの勝ち', 'ポーンがクイーンになって詰ませた'],
      resign: ['<b>相手が投了！</b> あなたの勝ち', '後手だったけど、相手（黒）が戦わずに投了した'],
      flag: ['<b>相手の時間切れ！</b> あなたの勝ち', '後手だったけど、相手（黒）が考えすぎて時間切れになった'],
    };
    ui.setStatus(...msg[kind]);

    // 大きな知らせは1つだけ（重なると読めないため）。イベントはもう出している。
    // 優勝は CHECKMATE / BOSS DOWN の文字が消えてから出す
    const bannerAt = cup ? 1100 : byMove || kind === 'queen' ? 650 : 0;
    if (cup) {
      ui.renderOpponent(s.streak, true);
      this.later(() => ui.banner('トーナメント優勝!!'), bannerAt);
      if (firstCup) ui.setStatus(`<b>トーナメント優勝!!</b>`, 'ブリッツが解放された（下のスイッチ）');
    } else if (byMove) {
      const ms = milestone(s.streak);
      if (newTitle !== oldTitle) this.later(() => ui.banner(`称号「${newTitle}」!!`), bannerAt);
      else if (ms) this.later(() => ui.banner(ms), bannerAt);
      else if (newSkin) this.later(() => ui.banner(`${newSkin.name}の盤 解放!!`), bannerAt);
      else if (fastestNow) this.later(() => ui.banner('最速更新!!'), bannerAt);
    }

    // 小さな知らせ（順番に上から出る）
    const toasts: [string, string][] = [];
    if (newDex) toasts.push(['図鑑に登録', `No.${String(oppNo + 1).padStart(2, '0')} ${OPPONENTS[oppNo].name}`]);
    if (dailyNow) toasts.push(['今日のお題 達成！', `レート +${DAILY_REWARD}`]);
    if (newPiece) toasts.push(['駒のスキン 解放', `${newPiece.name}の駒（設定から選べる）`]);
    if (newFx) toasts.push(['勝ちエフェクト 解放', `${newFx.name}（設定から選べる）`]);
    // 実績はまとめて1つの知らせにする（続けて出すと長く待たされるため）
    if (badges.length) toasts.push([badges.length > 1 ? `実績解除 ×${badges.length}` : '実績解除', badges.map((b) => b.name).join('・')]);
    if (toasts.length) this.later(() => play('badge'), 500);
    toasts.forEach(([l, t]) => ui.toast(l, t));

    ui.setGo('次の<br>対局へ', true);
    // BRILLIANT と優勝の一局は、カメラを変えてリプレイ（タップで飛ばせる）
    const replay = byMove && !this.engineMoved && (grade === 'brilliant' || cup);
    if (replay) {
      this.later(() => {
        this.replaying = true;
        ui.replay(() => {
          this.replaying = false;
        });
      }, cup ? 2400 : 1150);
    }
    this.later(this.start, (cup ? 1900 : event ? 1600 : 1200) + (replay ? (cup ? 2300 : 1700) : 0));
  }

  /** リプレイを飛ばして、すぐ次の対局へ */
  skipReplay(): void {
    if (!this.replaying || this.phase !== 'over') return;
    this.replaying = false;
    ui.endReplay();
    this.start();
  }

  /**
   * 勝った瞬間の決め演出：カメラが寄り、集中線とフラッシュ、記号メダルと評価の文字。
   * 自分で指したときは速さで BRILLIANT（0.35秒以内）/ GREAT（0.7秒以内）/ BEST、続けて CHECKMATE。
   */
  private cinema(kind: WinKind, boss: boolean): GradeId | null {
    const toOpp = kind === 'move' || kind === 'queen';
    if (kind === 'resign' || kind === 'flag') {
      ui.impact();
      ui.mark('opp', 'win', kind === 'resign' ? '1-0' : '0:00');
      ui.label(kind === 'resign' ? 'RESIGNS' : 'TIME OUT', 'win');
      say(boss ? 'Boss defeated!' : kind === 'resign' ? 'Resigns!' : 'Time out!');
      return null;
    }
    ui.camera(toOpp ? 'opp' : 'me');
    ui.impact();
    const side = toOpp ? 'opp' : 'me';
    let grade: GradeId | null = null;
    if (kind === 'move') {
      const ms = this.engineMoved ? Infinity : this.lastMoveMs;
      grade = ms <= BRILLIANT_MS ? 'brilliant' : ms <= 700 ? 'great' : 'best';
      const g = GRADES[grade];
      ui.mark(side, grade, g.sym);
      ui.label(g.text, grade);
      say(boss ? 'Boss defeated!' : g.voice);
      this.later(() => {
        ui.mark(side, 'mate', '#');
        ui.label(boss ? 'BOSS DOWN' : 'CHECKMATE', 'mate');
        ui.impact(true);
      }, 420);
    } else {
      ui.mark(side, 'mate', '#');
      ui.label(boss ? 'BOSS DOWN' : 'CHECKMATE', 'mate');
      say(boss ? 'Boss defeated!' : 'Checkmate!');
    }
    this.later(() => ui.camera(null), 950);
    return grade;
  }

  private lose(kind: 'mate' | 'time'): void {
    const s = this.s;
    this.phase = 'over';
    this.bossGame = false;
    play('lose');
    ui.vibrate([80, 40, 80]);
    const prev = s.streak;
    const limit = this.limit;
    const near = nearMiss(prev, s.best, s.rating, s.blitz);
    s.streak = 0;
    s.losses++;
    s.rating = clampRating(s.rating - ratingLoss);
    this.addLog({
      moves: kind === 'time' ? '時間切れ' : LOST,
      win: false,
      note: kind === 'time' ? `持ち時間${formatSec(limit)}` : '',
      special: false,
    });
    const badges = checkBadges(s, { moveMs: 0 });
    this.persist();
    ui.renderOpponent(s.streak);
    ui.setTier(0);
    if (badges.length) ui.toast(badges.length > 1 ? `実績解除 ×${badges.length}` : '実績解除', badges.map((b) => b.name).join('・'));

    const stop = near ?? (prev >= 3 ? `${prev}連勝でストップ…` : ui.pick(LOSE_NOTES));
    // CHECKMATED の文字が消えてから出す
    if (near) this.later(() => ui.popText('惜しい!!'), 800);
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

  setPiece(id: PieceId): void {
    if ((PIECES.find((p) => p.id === id)?.cups ?? Infinity) > this.s.trophies) return;
    this.s.piece = id;
    this.persist();
  }

  setOneTap(on: boolean): void {
    this.s.oneTap = on;
    this.persist();
  }

  setFx(id: FxId): void {
    if ((fxOf(id).id !== id) || fxOf(id).cups > this.s.trophies) return;
    this.s.fx = id;
    this.persist();
  }

  setVoice(on: boolean): void {
    this.s.voice = on;
    this.persist();
    if (on) {
      ensureAudio();
      say('Checkmate!');
    }
  }

  setVibe(on: boolean): void {
    this.s.vibe = on;
    this.persist();
    if (on) ui.vibrate(30);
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
    this.stopFever();
    this.replaying = false;
    this.bossGame = false;
    ui.setBoss(false);
    this.s = defaults();
    ensureDaily(this.s);
    save(this.s);
    bgmOff();
    this.phase = 'idle';
    this.selected = false;
    ui.selectKing(false);
    ui.renderStats(this.s);
    this.showIdle();
  }
}
