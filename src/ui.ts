/** 画面の部品と、表示を変える関数。ゲームの進行は持たない。 */
import { BADGES, challengeOf, cupPoint, ensureDaily, type Tier } from './extras.ts';
import { embers, shards } from './particles.ts';
import { formatSec, FXS, fxOf, OPPONENTS, opponentOf, opponentRating, PIECES, ROUNDS, roundOf, SKINS, titleOf } from './progress.ts';
import type { FxId, LogEntry, PieceId, SaveData, SkinId } from './storage.ts';

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} が見つかりません`);
  return e as T;
}
function svg(id: string): SVGSVGElement {
  const e = document.getElementById(id);
  if (!(e instanceof SVGSVGElement)) throw new Error(`#${id} が見つかりません`);
  return e;
}

export const dom = {
  table: el('table'),
  boardWrap: el('boardWrap'),
  board: el('board'),
  draw: el('draw'),
  pop: el('pop'),
  sqMe: el<HTMLButtonElement>('sqMe'),
  sqOpp: el<HTMLButtonElement>('sqOpp'),
  pMe: svg('pMe'),
  pOpp: svg('pOpp'),
  pRook: svg('pRook'),
  status: el('status'),
  sub: el('sub'),
  clkMe: el('clkMe'),
  clkOpp: el('clkOpp'),
  faceMe: el('faceMe'),
  faceOpp: el('faceOpp'),
  btnGo: el<HTMLButtonElement>('btnGo'),
  chkEngine: el<HTMLInputElement>('chkEngine'),
  chkBlitz: el<HTMLInputElement>('chkBlitz'),
  btnSound: el<HTMLButtonElement>('btnSound'),
  btnMenu: el<HTMLButtonElement>('btnMenu'),
  btnMenuClose: el<HTMLButtonElement>('btnMenuClose'),
  btnSe: el<HTMLButtonElement>('btnSe'),
  btnBgm: el<HTMLButtonElement>('btnBgm'),
  btnReset: el<HTMLButtonElement>('btnReset'),
  skins: el('skins'),
  share: el<HTMLAnchorElement>('share'),
  dlgMenu: el<HTMLDialogElement>('dlgMenu'),
  dlgReset: el<HTMLDialogElement>('dlgReset'),
  btnResetYes: el<HTMLButtonElement>('rYes'),
  btnResetNo: el<HTMLButtonElement>('rNo'),
  fx: el<HTMLCanvasElement>('fx'),
  banner: el('banner'),
  toast: el('toast'),
  shareImg: el<HTMLButtonElement>('shareImg'),
  btnOneTap: el<HTMLButtonElement>('btnOneTap'),
  btnVibe: el<HTMLButtonElement>('btnVibe'),
  pieces: el('pieces'),
  fxs: el('fxs'),
  btnVoice: el<HTMLButtonElement>('btnVoice'),
  shareVid: el<HTMLButtonElement>('shareVid'),
};

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

/** CSS アニメーションを最初からやり直す */
function restartAnim(e: Element, cls: string): void {
  e.classList.remove(cls);
  void (e as HTMLElement).getBoundingClientRect();
  e.classList.add(cls);
}

/* ---------- 成績・相手・トーナメント ---------- */
let lastStreak = -1;
export function renderStats(s: SaveData): void {
  el('vNow').textContent = String(s.streak);
  el('vBest').textContent = String(s.best);
  el('vCup').textContent = String(s.trophies);
  el('vRate').textContent = String(s.rating);
  const title = titleOf(s.rating);
  el('vTitle').textContent = title;
  if (s.streak > lastStreak && lastStreak >= 0) restartAnim(el('vNow').parentElement!, 'bump');
  lastStreak = s.streak;

  // 設定の中の記録
  el('rTitle').textContent = title;
  el('rRate').textContent = String(s.rating);
  el('rFast').textContent = s.fastest ? formatSec(s.fastest) : '—';
  const games = s.wins + s.losses;
  el('rWin').textContent = games ? `${Math.round((s.wins / games) * 100)}%` : '—';
  el('rCup').textContent = `${s.trophies}回`;
  el('rRook').textContent = `${s.rookSacs}回`;

  setPressed(dom.btnOneTap, s.oneTap, `1タップで指す <b>${s.oneTap ? 'ON' : 'OFF'}</b>`);
  setPressed(dom.btnVibe, s.vibe, `振動 <b>${s.vibe ? 'ON' : 'OFF'}</b>`);
  setPressed(dom.btnVoice, s.voice, `実況ボイス <b>${s.voice ? 'ON' : 'OFF'}</b>`);
  vibeOn = s.vibe;
  setPressed(dom.btnSe, s.se, `効果音 <b>${s.se ? 'ON' : 'OFF'}</b>`);
  setPressed(dom.btnBgm, s.bgm, `BGM <b>${s.bgm ? 'ON' : 'OFF'}</b>`);
  const any = s.se || s.bgm;
  dom.btnSound.setAttribute('aria-pressed', String(any));
  el('soundTxt').textContent = any ? 'ON' : 'OFF';

  dom.chkEngine.checked = s.engine;
  dom.chkBlitz.disabled = !s.blitzUnlocked;
  dom.chkBlitz.checked = s.blitz;
  el('blitzSub').textContent = s.blitzUnlocked ? '時間内に指せ。レート2倍' : 'トーナメント優勝で解放';

  document.body.dataset.skin = s.skin;
  document.body.dataset.piece = s.piece;
  document.body.style.setProperty('--glow', fxOf(s.fx).glow);
  renderSkins(s.skin, s.best);
  renderPieces(s.piece, s.trophies);
  renderFx(s.fx, s.trophies);
  renderTop10(s.times);
  renderBadges(s.badges);
  renderDex(s.beaten);
  renderDaily(s);
  renderLog(s);
  updateShare(s);
}

/* ---------- 連勝の段階（盤のオーラ） ---------- */
export function setTier(t: Tier): void {
  dom.board.dataset.tier = String(t);
}

/** 優勝の1勝手前の溜め（画面のふちが鼓動する） */
export function setTense(on: boolean): void {
  document.body.classList.toggle('tense', on);
}

/* ---------- 知らせ（実績・図鑑・お題）。重ならないよう順番に出す ---------- */
const toasts: [string, string][] = [];
let toasting = false;
export function toast(label: string, text: string): void {
  toasts.push([label, text]);
  if (!toasting) nextToast();
}
function nextToast(): void {
  const t = toasts.shift();
  if (!t) {
    toasting = false;
    return;
  }
  toasting = true;
  dom.toast.innerHTML = '';
  const small = document.createElement('small');
  small.textContent = t[0];
  dom.toast.append(small, document.createTextNode(t[1]));
  dom.toast.classList.add('show');
  setTimeout(() => {
    dom.toast.classList.remove('show');
    setTimeout(nextToast, 250);
  }, 1600);
}

/* ---------- 設定の中のコレクション ---------- */
function renderTop10(times: number[]): void {
  const ol = el('top10');
  ol.innerHTML = times.length ? times.map((t) => `<li>${formatSec(t)}</li>`).join('') : '<li class="none">先手で自分で指して勝つと記録されます</li>';
}

function renderBadges(got: string[]): void {
  el('badgeCount').textContent = `${got.filter((id) => BADGES.some((b) => b.id === id)).length}/${BADGES.length}`;
  el('badges').innerHTML = BADGES.map((b) => {
    const on = got.includes(b.id);
    return `<div class="badge${on ? ' got' : ''}"><b>${on ? b.name : '？？？'}</b><small>${b.desc}</small></div>`;
  }).join('');
}

function renderDex(beaten: number[]): void {
  el('dexCount').textContent = `${beaten.filter((i) => i < OPPONENTS.length).length}/${OPPONENTS.length}`;
  el('dex').innerHTML = OPPONENTS.map((o, i) => {
    const on = beaten.includes(i);
    return `<li class="${on ? 'got' : ''}"><span class="no">No.${String(i + 1).padStart(2, '0')}</span><span class="nm">${on ? o.name : '？？？'}</span><span class="at">${o.min}連勝目〜</span></li>`;
  }).join('');
}

let onPiece: (id: PieceId) => void = () => {};
export function onPieceChoose(fn: (id: PieceId) => void): void {
  onPiece = fn;
}

function renderPieces(current: PieceId, cups: number): void {
  dom.pieces.innerHTML = PIECES.map((p) => {
    const open = p.cups <= cups;
    const note = open ? (p.id === current ? '使用中' : '選ぶ') : `優勝${p.cups}回`;
    return `<button class="skin" data-id="${p.id}" aria-pressed="${p.id === current}" ${open ? '' : 'disabled'}><i class="pw-${p.id}"></i>${p.name}<small>${note}</small></button>`;
  }).join('');
  dom.pieces.style.gridTemplateColumns = `repeat(${PIECES.length}, minmax(0, 1fr))`;
  dom.pieces.querySelectorAll<HTMLButtonElement>('.skin').forEach((b) => {
    b.onclick = () => onPiece(b.dataset.id as PieceId);
  });
}

let onFx: (id: FxId) => void = () => {};
export function onFxChoose(fn: (id: FxId) => void): void {
  onFx = fn;
}

function renderFx(current: FxId, cups: number): void {
  dom.fxs.innerHTML = FXS.map((f) => {
    const open = f.cups <= cups;
    const note = open ? (f.id === current ? '使用中' : '選ぶ') : `優勝${f.cups}回`;
    const sw = (f.colors ?? ['#f2d58a', '#2ecc71', '#e23b2e']).slice(0, 3).join(', ');
    return `<button class="skin" data-id="${f.id}" aria-pressed="${f.id === current}" ${open ? '' : 'disabled'}><i style="background: conic-gradient(${sw}, ${sw.split(', ')[0]})"></i>${f.name}<small>${note}</small></button>`;
  }).join('');
  dom.fxs.style.gridTemplateColumns = `repeat(${FXS.length}, minmax(0, 1fr))`;
  dom.fxs.querySelectorAll<HTMLButtonElement>('.skin').forEach((b) => {
    b.onclick = () => onFx(b.dataset.id as FxId);
  });
}

/* ---------- 今日のお題 ---------- */
function renderDaily(s: SaveData): void {
  ensureDaily(s);
  const c = challengeOf(s.daily);
  el('dailyTxt').textContent = c.text;
  const p = Math.min(s.daily.prog, c.goal);
  (el('dailyBar') as HTMLElement).style.width = `${(p / c.goal) * 100}%`;
  el('dailyProg').textContent = s.daily.done ? '達成！ また明日' : `${p} / ${c.goal}`;
  el('daily').classList.toggle('done', s.daily.done);
}

/** 次の相手とトーナメントの進み具合。justWonCup なら7つ全部を埋めて見せる。 */
export function renderOpponent(streak: number, justWonCup = false): void {
  el('oppName').textContent = opponentOf(streak);
  // 優勝がかかった局の相手はボス
  document.querySelector('.opp')?.classList.toggle('boss', !justWonCup && cupPoint(streak));
  el('oppRate').textContent = `R ${opponentRating(streak)}`;
  const done = justWonCup ? ROUNDS : streak % ROUNDS;
  el('roundTxt').textContent = justWonCup ? '優勝!!' : `第${roundOf(streak)}ラウンド`;
  el('rounds').innerHTML = Array.from({ length: ROUNDS }, (_, i) => {
    const cls = [i < done ? 'done' : '', !justWonCup && i === done ? 'cur' : '', i === ROUNDS - 1 ? 'cup' : ''].join(' ').trim();
    return `<li class="${cls}"></li>`;
  }).join('');
}

function setPressed(b: HTMLButtonElement, on: boolean, html: string): void {
  b.setAttribute('aria-pressed', String(on));
  b.innerHTML = html;
}

export function flash(id: 'stBest' | 'stRate'): void {
  restartAnim(el(id), 'flash');
}

/* ---------- スキン ---------- */
let onSkin: (id: SkinId) => void = () => {};
export function onSkinChoose(fn: (id: SkinId) => void): void {
  onSkin = fn;
}

function renderSkins(current: SkinId, best: number): void {
  dom.skins.innerHTML = SKINS.map((k) => {
    const open = k.unlockAt <= best;
    const note = open ? (k.id === current ? '使用中' : '選ぶ') : `最高${k.unlockAt}連勝`;
    return `<button class="skin" data-id="${k.id}" aria-pressed="${k.id === current}" ${open ? '' : 'disabled'}><i class="sw-${k.id}"></i>${k.name}<small>${note}</small></button>`;
  }).join('');
  dom.skins.querySelectorAll<HTMLButtonElement>('.skin').forEach((b) => {
    b.onclick = () => onSkin(b.dataset.id as SkinId);
  });
}

/* ---------- 棋譜用紙 ---------- */
function renderLog(s: SaveData): void {
  const ol = el('log');
  ol.textContent = '';
  if (!s.log.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'まだ対局がありません';
    ol.append(li);
    return;
  }
  for (const e of s.log) {
    const li = document.createElement('li');
    const d = describe(e);
    li.className = (e.win ? 'win' : 'lose') + (e.special ? ' special' : '');
    li.title = `棋譜 ${e.moves}`;
    for (const [cls, text] of [
      ['n', `第${e.n}局`],
      [`c ${d.first ? 'cw' : 'cb'}`, d.first ? '先' : '後'],
      ['m', d.text],
      ['t', d.extra],
      ['r', e.win ? '勝' : '負'],
    ]) {
      const span = document.createElement('span');
      span.className = cls;
      span.textContent = text;
      li.append(span);
    }
    ol.append(li);
  }
}

/**
 * 棋譜用紙の1行を、記号ではなく何が起きたかの言葉にする。
 * 棋譜と勝ち負けから、先手だったか後手だったかもわかる（前の版の記録にも使える）。
 */
function describe(e: LogEntry): { first: boolean; text: string; extra: string } {
  const sec = e.note.match(/[\d.]+秒/)?.[0] ?? (e.note === 'エンジン' ? 'エンジン' : '');
  if (e.moves.includes('??')) return { first: false, text: 'ルーク捨てで逆転', extra: '' };
  if (e.moves.includes('=Q')) return { first: true, text: 'クイーン昇格', extra: '' };
  if (e.moves.includes('投了')) return { first: false, text: '相手が投了', extra: '' };
  if (e.moves.includes('時間切れ（黒）')) return { first: false, text: '相手の時間切れ', extra: '' };
  if (e.moves === '時間切れ') return { first: true, text: '時間切れ', extra: e.note.replace('持ち時間', '') };
  if (e.win) return { first: true, text: '即詰み', extra: sec };
  return { first: false, text: '詰まされた', extra: '' };
}

function updateShare(s: SaveData): void {
  const title = titleOf(s.rating);
  const cups = s.trophies ? `優勝${s.trophies}回、` : '';
  const text = pick([
    `ドパドパチェスで最高${s.best}連勝。${cups}称号「${title}」`,
    `世界一短いチェスで${s.best}連勝しました。${cups}レート${s.rating}`,
    s.rookSacs ? `ドパドパチェス 最高${s.best}連勝。ルークに${s.rookSacs}回救われた` : `ドパドパチェス 最高${s.best}連勝。1手で終わるのに終わらない`,
  ]);
  const url = location.href.split('#')[0];
  dom.share.href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(`${text} #ドパドパチェス`) + '&url=' + encodeURIComponent(url);
}

/* ---------- 盤 ---------- */
/**
 * 盤を初期配置に戻す。あなたはいつも白で左（a1・黒マス）、相手はいつも黒で右（b1・白マス）。
 * 先手・後手は手の中のキングで決まるが、駒の色と盤の向きは変わらない。
 */
export function setBoard(): void {
  el('fMe').textContent = 'a';
  el('fOpp').textContent = 'b';
  el('rMe').textContent = '1';
  dom.sqMe.className = 'sq dark';
  dom.sqOpp.className = 'sq light';
  dom.pMe.setAttribute('class', 'pc w');
  dom.pOpp.setAttribute('class', 'pc b');
  dom.pRook.setAttribute('class', 'pc rook w');
  dom.pRook.toggleAttribute('hidden', true);
  gen++;
  setExtraPiece('rook');
  dom.faceOpp.classList.remove('oppFell');
  for (const p of [dom.pMe, dom.pOpp, dom.pRook]) {
    p.style.transform = '';
    p.style.opacity = '';
  }
  dom.sqMe.setAttribute('aria-label', '自分の白キング');
  dom.sqOpp.setAttribute('aria-label', '相手の黒キング');
  dom.board.classList.remove('win', 'cup');
  clearCinema();
}

/* ---------- 映画っぽい決め演出 ---------- */
/** 評価：速さで決まる（BRILLIANT / GREAT / BEST）。ほかはイベントや結果 */
export type Grade = 'brilliant' | 'great' | 'best' | 'mate' | 'blunder' | 'promo' | 'win';
type Side = 'me' | 'opp';
const sqOf = (s: Side): HTMLElement => (s === 'me' ? dom.sqMe : dom.sqOpp);
const GRADE_CLASSES = ['brilliant', 'great', 'best', 'mate', 'blunder', 'promo', 'win'];

/** カメラを盤に寄せる（focus のマス側へ）。null で元に戻す */
export function camera(focus: Side | null): void {
  if (reduced) return;
  dom.board.classList.toggle('cam', focus !== null);
  dom.board.classList.toggle('fOpp', focus === 'opp');
  dom.board.classList.toggle('fMe', focus === 'me');
}

/** 決まった瞬間：集中線・フラッシュ・揺れ */
export function impact(red = false): void {
  if (reduced) return;
  el('impact').classList.toggle('red', red);
  el('flash').classList.toggle('red', red);
  restartAnim(el('impact'), 'go');
  restartAnim(el('flash'), 'go');
  restartAnim(document.querySelector<HTMLElement>('.hall')!, 'shake');
}

/** マスの右上に記号メダルを出し、マスに色を付ける */
export function mark(side: Side, grade: Grade, symbol: string): void {
  const m = el(side === 'me' ? 'markMe' : 'markOpp');
  m.textContent = symbol;
  m.classList.remove(...GRADE_CLASSES);
  m.classList.add(grade);
  restartAnim(m, 'show');
  const sq = sqOf(side);
  sq.classList.remove(...GRADE_CLASSES.map((g) => `hl-${g}`));
  sq.classList.add(`hl-${grade}`);
}

/** 盤の上に大きな評価の文字を出す */
export function label(text: string, grade: Grade): void {
  const l = el('label');
  l.textContent = text;
  l.classList.remove(...GRADE_CLASSES);
  l.classList.add(grade);
  restartAnim(l, 'show');
}

let typeTimer = 0;
/** 盤の上の見出し。1文字ずつ打つように出す（tick は打つたびに呼ぶ。音用）。null で消す */
export function caption(main: string | null, sub = '', tick?: () => void): void {
  const c = el('caption');
  clearInterval(typeTimer);
  if (main === null) {
    c.classList.remove('show');
    return;
  }
  const addSub = (): void => {
    if (!sub) return;
    const s = document.createElement('small');
    s.textContent = sub;
    c.append(s);
  };
  c.classList.add('show');
  if (reduced) {
    c.textContent = main;
    addSub();
    return;
  }
  let i = 0;
  c.textContent = '';
  typeTimer = window.setInterval(() => {
    i++;
    c.textContent = main.slice(0, i);
    if (main[i - 1] !== ' ') tick?.();
    if (i >= main.length) {
      clearInterval(typeTimer);
      addSub();
    }
  }, 30);
}

/** 決め演出をすべて片付ける（次の対局の前） */
export function clearCinema(): void {
  camera(null);
  caption(null);
  for (const id of ['markMe', 'markOpp', 'label']) el(id).classList.remove('show', ...GRADE_CLASSES);
  for (const sq of [dom.sqMe, dom.sqOpp]) sq.classList.remove(...GRADE_CLASSES.map((g) => `hl-${g}`));
  dom.board.classList.remove('replay', 'fRe');
  dom.boardWrap.classList.remove('slow', 'replay');
}

/* ---------- フィーバー・ボス ---------- */
/** フィーバーの残り秒数を出す。null で終わり */
export function setFever(left: number | null): void {
  const on = left !== null;
  dom.board.classList.toggle('fever', on);
  document.body.classList.toggle('fever', on);
  const t = el('feverTag');
  t.hidden = !on;
  if (on) el('feverSec').textContent = String(left);
}

/** ボス戦の見た目（盤が暗くなる） */
export function setBoss(on: boolean): void {
  dom.board.classList.toggle('boss', on);
  document.body.classList.toggle('boss', on);
}

/** マスの真ん中（画面上の座標）。粒を出す位置に使う */
function centerOf(side: Side): [number, number] {
  const r = sqOf(side).getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}

/** ボスの駒が粉々になる */
export function shatter(side: Side): void {
  const [x, y] = centerOf(side);
  shards(x, y, ['#2a221d', '#5a4d44', '#0d0a08', '#8a7a6a', '#d6a84a']);
}

/** 着地の衝撃波（マスから光の輪が広がる） */
export function shock(side: Side): void {
  if (reduced) return;
  const k = el('shock');
  k.classList.toggle('atMe', side === 'me');
  restartAnim(k, 'go');
}

/** 盤の下の2行。main は <b> を含むことがある（固定の文言と数値だけを渡す）。 */
export function setStatus(main: string, sub = ''): void {
  dom.status.innerHTML = main;
  dom.sub.textContent = sub;
}

export function setGo(html: string, enabled: boolean): void {
  el('goTxt').innerHTML = html;
  dom.btnGo.disabled = !enabled;
}

export function popText(text: string): void {
  dom.pop.textContent = text;
  restartAnim(dom.pop, 'show');
}

export function boardWin(cup: boolean): void {
  restartAnim(dom.board, cup ? 'cup' : 'win');
}

/* ---------- キングを握った両手 ---------- */
const fists = (): HTMLButtonElement[] => [...dom.draw.querySelectorAll<HTMLButtonElement>('.fist')];

export function showFists(onChoose: (hand: 0 | 1) => void): void {
  for (const f of fists()) {
    f.className = 'fist';
    f.disabled = false;
    f.onclick = () => onChoose(f.dataset.h === '1' ? 1 : 0);
  }
  dom.draw.hidden = false;
}

/** 両手を開く。先手なら選んだ手に白いキング、後手なら黒いキング。もう片方は逆の色。 */
export function revealFists(chosen: 0 | 1, first: boolean): void {
  fists().forEach((f, i) => {
    const w = i === chosen ? first : !first;
    f.className = `fist open ${w ? 'w' : 'b'}${i === chosen ? '' : ' other'}`;
    f.disabled = true;
  });
}

export function hideFists(): void {
  dom.draw.hidden = true;
}

/* ---------- 駒の動き ---------- */
export function selectKing(on: boolean): void {
  dom.pMe.classList.toggle('sel', on);
  dom.sqOpp.classList.toggle('target', on);
}

export function shakeKing(): void {
  restartAnim(dom.pMe, 'shake');
}

const STEP_MS = 230;
/** スローモーションのときの、1マス動く時間 */
const SLOW_MS = 760;
/** 盤を並べ直すたびに増える。前の局の動きの続きが、新しい局に混ざらないようにする */
let gen = 0;
/** 1マス分の横の距離 */
const step = (): number => dom.sqMe.offsetWidth;

/** 動く側のキングを相手のマスへ動かし、取られた側を飛ばす。終わったら done。 */
/** そのマスを盤の手前に出す（もう片方は戻す） */
function front(sq: HTMLElement): void {
  dom.sqMe.classList.toggle('front', sq === dom.sqMe);
  dom.sqOpp.classList.toggle('front', sq === dom.sqOpp);
}

/** 取った駒が着地と同時にクルクル回る（縦の軸で2回転しながら跳ねる） */
/** 連勝で回転数が増える：ふつう2回転、5連勝〜3回転、10連勝〜4回転で炎をまとう */
function spin(pc: SVGElement, at = STEP_MS, side: Side = 'opp'): void {
  const g = gen;
  setTimeout(() => {
    if (g !== gen) return;
    const tier = Number(dom.board.dataset.tier) || 0;
    // 回転より先に移動を効かせないと、裏返ったときに移動まで逆向きになる。今の位置をアニメに渡す
    pc.style.setProperty('--pos', pc.style.transform || 'translate(0)');
    pc.style.setProperty('--turns', String(tier >= 4 ? 4 : tier >= 2 ? 3 : 2));
    pc.classList.toggle('blaze', tier >= 4);
    restartAnim(pc, 'spin');
    shock(side);
    if (tier >= 4) {
      const [x, y] = centerOf(side);
      embers(x, y, ['#ff6a00', '#ffd23f', '#ff2a00', '#fff3b0']);
    }
  }, at - 40);
}

/**
 * 動く側のキングを相手のマスへ動かし、取られた側を飛ばす。終わったら done。
 * slow ならスローモーション（BRILLIANT とリプレイ）。
 */
export function animateCapture(byPlayer: boolean, done: () => void, slow = false): void {
  const g = gen;
  const mover = byPlayer ? dom.pMe : dom.pOpp;
  const victim = byPlayer ? dom.pOpp : dom.pMe;
  const ms = slow ? SLOW_MS : STEP_MS;
  front(byPlayer ? dom.sqMe : dom.sqOpp);
  mover.classList.toggle('slow', slow);
  dom.boardWrap.classList.toggle('slow', slow);
  mover.style.transform = `translateX(${byPlayer ? step() : -step()}px)`;
  // スローのときは、届く瞬間に吹き飛ばす
  if (slow) setTimeout(() => g === gen && victim.classList.add('taken'), ms * 0.8);
  else victim.classList.add('taken');
  spin(mover, ms, byPlayer ? 'opp' : 'me');
  setTimeout(() => {
    if (g !== gen) return;
    victim.classList.remove('taken');
    victim.style.opacity = '0';
    mover.classList.remove('slow');
    dom.boardWrap.classList.remove('slow');
    done();
  }, ms);
}

/** リプレイ：取る瞬間を、低い角度のカメラでもう一度スローで見せる */
export function replay(done: () => void): void {
  const g = gen;
  if (reduced) {
    done();
    return;
  }
  el('label').classList.remove('show');
  for (const m of ['markMe', 'markOpp']) el(m).classList.remove('show');
  // 一瞬で元の位置へ戻す
  for (const p of [dom.pMe, dom.pOpp]) {
    p.classList.add('snap');
    p.classList.remove('spin', 'blaze', 'taken');
  }
  dom.pMe.style.transform = '';
  dom.pOpp.style.opacity = '';
  void dom.board.offsetWidth;
  for (const p of [dom.pMe, dom.pOpp]) p.classList.remove('snap');
  dom.board.classList.add('replay', 'cam', 'fRe');
  dom.boardWrap.classList.add('replay');
  dom.board.classList.remove('fOpp', 'fMe');
  setTimeout(() => {
    if (g !== gen) return;
    animateCapture(true, () => {
      setTimeout(() => {
        if (g !== gen) return;
        endReplay();
        done();
      }, 520);
    }, true);
  }, 260);
}

/** リプレイを終える（飛ばしたときも）。駒は取ったあとの位置にそろえる */
export function endReplay(): void {
  if (!dom.board.classList.contains('replay')) return;
  dom.board.classList.remove('replay', 'fRe');
  dom.boardWrap.classList.remove('slow', 'replay');
  camera(null);
  dom.pMe.style.transform = `translateX(${step()}px)`;
  dom.pOpp.style.opacity = '0';
}

/**
 * THE ROOOOK!!：自分のキングが脇へよけ、ルークが自分のマスへ飛び込む（onLanded）。
 * 相手のキングがルークを取り（onTaken）、自分のキングが取り返す（done）。
 */
export function animateRookSac(onLanded: () => void, onTaken: () => void, done: () => void, ms: (n: number) => number): void {
  const r = dom.pRook;
  dom.pMe.classList.add('aside');
  r.toggleAttribute('hidden', false);
  restartAnim(r, 'in');
  setTimeout(() => {
    onLanded();
    restartAnim(document.querySelector<HTMLElement>('.hall')!, 'shake');
    setTimeout(() => {
      // 相手のキングがルークに食いつく
      front(dom.sqOpp);
      dom.pOpp.style.transform = `translateX(${-step()}px)`;
      r.classList.add('taken');
      setTimeout(() => {
        r.toggleAttribute('hidden', true);
        r.classList.remove('taken', 'in');
        onTaken();
        setTimeout(() => {
          // 自分のキングが取り返す
          dom.pMe.classList.remove('aside');
          spin(dom.pMe, STEP_MS, 'me');
          // 相手のキングは位置を inline で持っているので、飛ばす動きも inline で指定する
          dom.pOpp.style.transform = `translate(${-step() * 0.6}px, -140%) rotate(560deg) scale(.4)`;
          dom.pOpp.classList.add('taken');
          setTimeout(() => {
            dom.pOpp.classList.remove('taken');
            dom.pOpp.style.opacity = '0';
            done();
          }, STEP_MS);
        }, ms(500));
      }, STEP_MS);
    }, ms(900));
  }, 450);
}

/** ルークの場所に出す駒（ルークかクイーン） */
function setExtraPiece(kind: 'rook' | 'queen'): void {
  dom.pRook.querySelectorAll('use').forEach((u) => u.setAttribute('href', `#${kind}`));
}

/**
 * ポーン昇格：自分のキングが脇へよけ、クイーンが現れて（onLanded）、相手のキングを取る（done）。
 */
export function animateQueen(onLanded: () => void, done: () => void): void {
  const q = dom.pRook;
  setExtraPiece('queen');
  dom.pMe.classList.add('aside');
  q.toggleAttribute('hidden', false);
  restartAnim(q, 'in');
  setTimeout(() => {
    onLanded();
    setTimeout(() => {
      front(dom.sqMe);
      q.classList.remove('in');
      q.style.transform = `translateX(${step()}px)`;
      dom.pOpp.classList.add('taken');
      spin(q);
      setTimeout(() => {
        dom.pOpp.classList.remove('taken');
        dom.pOpp.style.opacity = '0';
        done();
      }, STEP_MS);
    }, 700);
  }, 450);
}

/** 相手の投了：黒のキングがゆっくり倒れる */
export function animateResign(done: () => void): void {
  dom.pOpp.classList.add('resign');
  setTimeout(done, 650);
}

/** 相手の時間切れ：相手のクロックの旗が落ちる */
export function flagFallOpp(): void {
  dom.faceOpp.classList.add('oppFell');
}

/* ---------- チェスクロック ---------- */
let lastClock = '';
let lastState = '';
let lastClockAt = 0;
/**
 * 毎フレーム呼ばれるので、表示が変わるときだけ DOM を書き換える。
 * 動いている最中の数字は 1 秒に 30 回まで（スマホで軽くするため）。止まったときの数字は必ず出す。
 */
export function setClock(me: string, opp: string, active: 'me' | 'opp' | null, danger = false): void {
  const key = `${me}|${opp}|${active}|${danger}`;
  if (key === lastClock) return;
  const state = `${active}|${danger}`;
  const now = performance.now();
  if (active !== null && state === lastState && now - lastClockAt < 33) return;
  lastClock = key;
  lastState = state;
  lastClockAt = now;
  if (dom.clkMe.textContent !== me) dom.clkMe.textContent = me;
  if (dom.clkOpp.textContent !== opp) dom.clkOpp.textContent = opp;
  dom.faceMe.classList.toggle('active', active === 'me');
  dom.faceOpp.classList.toggle('active', active === 'opp');
  dom.faceMe.classList.toggle('danger', danger);
}

export function setClockLabel(text: string): void {
  el('clkMeLabel').textContent = text;
}

export function flagFall(on: boolean): void {
  dom.faceMe.classList.toggle('fell', on);
}

/* ---------- 盤の大きさ ---------- */
/** 画面の幅と高さに合わせてマスの大きさを決める（80〜220px） */
export function fitBoard(): void {
  const root = document.documentElement;
  const cell = parseFloat(getComputedStyle(root).getPropertyValue('--cell')) || 150;
  const boardH = dom.boardWrap.offsetHeight;
  // 盤以外の対局台の高さ。モードのスイッチは画面の下にはみ出してもよいので数えない
  const modesH = document.querySelector<HTMLElement>('.modes')?.offsetHeight ?? 0;
  const othersH = dom.table.offsetHeight - boardH - modesH;
  const topH = document.querySelector<HTMLElement>('.top')?.offsetHeight ?? 56;
  // 盤の枠と余白（マス以外の部分）
  const extraH = boardH - cell;
  const byH = innerHeight - topH - othersH - extraH - 16;
  const byW = (dom.table.clientWidth - 28 - 20) / 2;
  const next = Math.round(Math.max(80, Math.min(220, byH, byW)));
  root.style.setProperty('--cell', `${next}px`);
}

export function banner(text: string, rook = false): void {
  dom.banner.textContent = text;
  dom.banner.classList.toggle('rook', rook);
  restartAnim(dom.banner, 'show');
}

export function openDialog(d: HTMLDialogElement): void {
  try {
    d.showModal();
  } catch {
    d.setAttribute('open', '');
  }
}

export function closeDialog(d: HTMLDialogElement): void {
  try {
    d.close();
  } catch {
    d.removeAttribute('open');
  }
}

let vibeOn = true;
export function vibrate(pattern: number | number[]): void {
  if (!vibeOn) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* 対応していない端末は無視 */
  }
}
