/** 画面の部品と、表示を変える関数。ゲームの進行は持たない。 */
import { formatSec, SKINS, titleOf } from './progress.ts';
import type { SaveData, SkinId } from './storage.ts';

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
  frame: el('frame'),
  vs: el('vs'),
  skins: el('skins'),
  board: el('board'),
  badge: el('badge'),
  draw: el('draw'),
  pop: el('pop'),
  sqTop: el<HTMLButtonElement>('sqTop'),
  sqBot: el<HTMLButtonElement>('sqBot'),
  pTop: svg('pTop'),
  pBot: svg('pBot'),
  rankTop: el('rTop'),
  rankBot: el('rBot'),
  status: el('status'),
  sub: el('sub'),
  share: el<HTMLAnchorElement>('share'),
  btnGo: el<HTMLButtonElement>('btnGo'),
  btnReset: el<HTMLButtonElement>('btnReset'),
  soundPill: el<HTMLButtonElement>('soundPill'),
  btnSe: el<HTMLButtonElement>('btnSe'),
  btnBgm: el<HTMLButtonElement>('btnBgm'),
  chkAuto: el<HTMLInputElement>('chkAuto'),
  chkTrue: el<HTMLInputElement>('chkTrue'),
  sheet: el('sheet'),
  handle: el<HTMLButtonElement>('handle'),
  tip: el('tip'),
  dlgTrue: el<HTMLDialogElement>('dlgTrue'),
  dlgReset: el<HTMLDialogElement>('dlgReset'),
  btnTrueYes: el<HTMLButtonElement>('tYes'),
  btnTrueNo: el<HTMLButtonElement>('tNo'),
  btnResetYes: el<HTMLButtonElement>('rYes'),
  btnResetNo: el<HTMLButtonElement>('rNo'),
  fx: el<HTMLCanvasElement>('fx'),
  banner: el('banner'),
};

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

/** CSS アニメーションを最初からやり直す */
function restartAnim(e: Element, cls: string): void {
  e.classList.remove(cls);
  void (e as HTMLElement).getBoundingClientRect();
  e.classList.add(cls);
}

let lastStreak = -1;
export function renderStats(s: SaveData): void {
  el('vNow').textContent = String(s.streak);
  el('vBest').textContent = String(s.best);
  el('vTot').textContent = `${s.wins}勝${s.losses}敗`;
  el('rev').textContent = s.trueMode ? (s.revive ? '復活×1' : '復活済') : '';
  if (s.streak > lastStreak && lastStreak >= 0) restartAnim(el('vNow').parentElement!, 'bump');
  lastStreak = s.streak;
  document.body.classList.toggle('fever', s.streak >= 5 && !reduced);
  document.body.classList.toggle('true', s.trueMode);

  setPressed(dom.btnSe, s.se, `効果音 <b>${s.se ? 'ON' : 'OFF'}</b>`);
  setPressed(dom.btnBgm, s.bgm, `BGM <b>${s.bgm ? 'ON' : 'OFF'}</b>`);
  const any = s.se || s.bgm;
  dom.soundPill.setAttribute('aria-pressed', String(any));
  el('soundPillTxt').textContent = any ? 'ON' : 'OFF';
  dom.soundPill.setAttribute('aria-label', `サウンド ${any ? 'オン' : 'オフ'}`);

  dom.chkAuto.checked = s.auto;
  const st = el('autoState');
  st.textContent = s.auto ? 'ON' : 'OFF';
  st.classList.toggle('on', s.auto);

  el('lockCard').hidden = s.unlocked;
  el('trueRow').hidden = !s.unlocked;
  dom.chkTrue.checked = s.trueMode;

  const title = titleOf(s.rating);
  el('vRate').textContent = String(s.rating);
  el('vTitle').textContent = title;
  el('rTitle').textContent = title;
  el('rRate').textContent = String(s.rating);
  el('rFast').textContent = s.fastest ? formatSec(s.fastest) : '—';
  const games = s.wins + s.losses;
  el('rWin').textContent = games ? `${Math.round((s.wins / games) * 100)}%` : '—';

  document.body.dataset.skin = s.skin;
  renderSkins(s.skin, s.best);
  updateShare(s);
}

let onSkin: (id: SkinId) => void = () => {};
export function onSkinChoose(fn: (id: SkinId) => void): void {
  onSkin = fn;
}

function renderSkins(current: SkinId, best: number): void {
  dom.skins.innerHTML = SKINS.map((k) => {
    const open = k.unlockAt <= best;
    return `<button class="skin" data-id="${k.id}" aria-pressed="${k.id === current}" ${open ? '' : 'disabled'}><i class="sw-${k.id}"></i>${k.name}<small>${open ? (k.id === current ? '使用中' : '選ぶ') : `最高${k.unlockAt}連勝`}</small></button>`;
  }).join('');
  dom.skins.querySelectorAll<HTMLButtonElement>('.skin').forEach((b) => {
    b.onclick = () => onSkin(b.dataset.id as SkinId);
  });
}

export function setOpponent(name: string | null): void {
  dom.vs.textContent = name ? `VS ${name}` : '';
}

export function flashRate(): void {
  restartAnim(el('stRate'), 'up');
}

function setPressed(b: HTMLButtonElement, on: boolean, html: string): void {
  b.setAttribute('aria-pressed', String(on));
  b.innerHTML = html;
}

export function flashBest(): void {
  restartAnim(el('stBest'), 'rec');
}

function updateShare(s: SaveData): void {
  const best = s.best;
  const title = titleOf(s.rating);
  const crowns = best >= 20 ? '♛♛♛♛' : best >= 10 ? '♛♛♛' : best >= 5 ? '♛♛' : '♛';
  const text = pick([
    `ドパドパチェスで最高${best}連勝${crowns} 1手で終わるのに終わらない。`,
    `${crowns} ドパドパチェス 最高${best}連勝。白を引き続ける才能。`,
    `世界一短いチェスで${best}連勝しました${crowns}`,
    `ドパドパチェス 称号「${title}」レート${s.rating}、最高${best}連勝${crowns}`,
  ]);
  const url = location.href.split('#')[0];
  dom.share.href =
    'https://twitter.com/intent/tweet?text=' + encodeURIComponent(`${text} #ドパドパチェス`) + '&url=' + encodeURIComponent(url);
}

/** 盤を初期配置に戻す。自分は常に下。白の陣地は1段目。 */
export function setBoard(white: boolean): void {
  dom.rankTop.textContent = white ? '2' : '1';
  dom.rankBot.textContent = white ? '1' : '2';
  // a1 は黒マス。白番なら下が a1（黒マス）、黒番なら盤を回して下が a2（白マス）。
  dom.sqTop.className = 'sq ' + (white ? 'light' : 'dark');
  dom.sqBot.className = 'sq ' + (white ? 'dark' : 'light');
  dom.pBot.setAttribute('class', 'pc ' + (white ? 'w' : 'b'));
  dom.pTop.setAttribute('class', 'pc ' + (white ? 'b' : 'w'));
  for (const p of [dom.pTop, dom.pBot]) {
    p.style.transform = '';
    p.style.opacity = '';
  }
  dom.sqBot.setAttribute('aria-label', `自分の${white ? '白' : '黒'}キング`);
  dom.sqTop.setAttribute('aria-label', `相手の${white ? '黒' : '白'}キング`);
  setFrame(null);
}

export function setFrame(mode: 'live' | 'win' | null): void {
  dom.frame.classList.toggle('live', mode === 'live');
  dom.frame.classList.toggle('win', mode === 'win');
}

export function setBadge(text: string | null, cpu = false): void {
  dom.badge.hidden = !text;
  dom.badge.textContent = text ?? '';
  dom.badge.classList.toggle('cpu', cpu);
}

/** 盤の下の2行。main は <b> などの強調を含むことがある（固定の文言だけを渡す）。 */
export function setStatus(main: string, sub = ''): void {
  dom.status.innerHTML = main;
  dom.sub.textContent = sub;
}

export function setGo(label: string, enabled: boolean): void {
  dom.btnGo.textContent = label;
  dom.btnGo.disabled = !enabled;
}

export function popText(text: string): void {
  dom.pop.textContent = text;
  restartAnim(dom.pop, 'show');
}

/* ---------- ポーンを握った両手 ---------- */
const fists = (): HTMLButtonElement[] => [...dom.draw.querySelectorAll<HTMLButtonElement>('.fist')];

export function showFists(onChoose: (hand: 0 | 1) => void): void {
  for (const f of fists()) {
    f.className = 'fist';
    f.disabled = false;
    f.onclick = () => onChoose(f.dataset.h === '1' ? 1 : 0);
  }
  dom.draw.hidden = false;
}

/** 両手を開く。選んだ手に playerWhite の色、もう片方に逆の色。 */
export function revealFists(chosen: 0 | 1, playerWhite: boolean): void {
  fists().forEach((f, i) => {
    const w = i === chosen ? playerWhite : !playerWhite;
    f.className = `fist open ${w ? 'w' : 'b'}${i === chosen ? '' : ' other'}`;
    f.disabled = true;
  });
}

export function hideFists(): void {
  dom.draw.hidden = true;
}

/* ---------- 駒 ---------- */
export function selectKing(on: boolean): void {
  dom.pBot.classList.toggle('sel', on);
  dom.sqTop.classList.toggle('target', on);
}

export function shakeKing(): void {
  restartAnim(dom.pBot, 'shake');
}

/** 動く側のキングを相手のマスへ動かし、取られた側を飛ばす。終わったら done。 */
export function animateCapture(byPlayer: boolean, done: () => void): void {
  const mover = byPlayer ? dom.pBot : dom.pTop;
  const victim = byPlayer ? dom.pTop : dom.pBot;
  const h = (byPlayer ? dom.sqBot : dom.sqTop).offsetHeight;
  mover.style.transform = `translateY(${byPlayer ? -h : h}px)`;
  victim.classList.add('taken');
  setTimeout(() => {
    victim.classList.remove('taken');
    victim.style.opacity = '0';
    done();
  }, 230);
}

/* ---------- メニュー（ボトムシート） ---------- */
export function setSheet(open: boolean): void {
  dom.sheet.classList.toggle('open', open);
  dom.handle.setAttribute('aria-expanded', String(open));
  el('handleArrow').textContent = open ? '▼' : '▲';
  measureSheet();
}

export const sheetOpen = (): boolean => dom.sheet.classList.contains('open');

/** 閉じたメニューの高さを測り、盤の大きさと下の余白に反映する */
export function measureSheet(): void {
  const body = el('sheetBody');
  // 開閉アニメーション中でも正しく測れるよう、伸び縮みする中身の高さは常に引く
  const closedH = dom.sheet.offsetHeight - body.offsetHeight;
  document.documentElement.style.setProperty('--sheet-h', `${Math.round(closedH)}px`);
  fitBoard(closedH);
}

/** 画面の高さと幅に合わせてマスの大きさを決める（70〜210px） */
function fitBoard(sheetH: number): void {
  const top = document.querySelector<HTMLElement>('.top')?.offsetHeight ?? 70;
  const statusH = 70;
  const byH = (innerHeight - top - statusH - sheetH - 18 - 24 - 34) / 2;
  const statsW = document.querySelector<HTMLElement>('.stats')?.offsetWidth || 112;
  const byW = Math.min(innerWidth, 480) - 32 - 16 - statsW - 24 - 10;
  const cell = Math.round(Math.max(70, Math.min(210, byH, byW)));
  document.documentElement.style.setProperty('--cell', `${cell}px`);
}

export function banner(text: string): void {
  dom.banner.textContent = text;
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

export function vibrate(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* 対応していない端末は無視 */
  }
}
