/** 画面の部品と、表示を変える関数。ゲームの進行は持たない。 */
import type { SaveData } from './storage.ts';

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} が見つかりません`);
  return e as T;
}

export const dom = {
  board: el('board'),
  overlay: el('ov'),
  sqTop: el<HTMLButtonElement>('sqTop'),
  sqBot: el<HTMLButtonElement>('sqBot'),
  pTop: el('pTop'),
  pBot: el('pBot'),
  rankTop: el('rTop'),
  rankBot: el('rBot'),
  msg: el('msg'),
  note: el('note'),
  share: el<HTMLAnchorElement>('share'),
  btnStart: el<HTMLButtonElement>('btnStart'),
  btnNext: el<HTMLButtonElement>('btnNext'),
  btnRev: el<HTMLButtonElement>('btnRev'),
  btnReset: el<HTMLButtonElement>('btnReset'),
  chkSound: el<HTMLInputElement>('snd'),
  chkSe: el<HTMLInputElement>('se'),
  chkBgm: el<HTMLInputElement>('bgm'),
  chkAuto: el<HTMLInputElement>('auto'),
  chkTrue: el<HTMLInputElement>('tru'),
  dlgTrue: el<HTMLDialogElement>('dlgTrue'),
  dlgReset: el<HTMLDialogElement>('dlgReset'),
  btnTrueYes: el<HTMLButtonElement>('tYes'),
  btnTrueNo: el<HTMLButtonElement>('tNo'),
  btnResetYes: el<HTMLButtonElement>('rYes'),
  btnResetNo: el<HTMLButtonElement>('rNo'),
  fx: el<HTMLCanvasElement>('fx'),
  banner: el('banner'),
};

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

/** CSS アニメーションを最初からやり直す */
function restartAnim(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

export function renderStats(s: SaveData): void {
  el('vNow').textContent = String(s.streak);
  el('vBest').textContent = String(s.best);
  el('vTot').textContent = `${s.wins}-${s.losses}`;
  el('rev').textContent = s.trueMode ? (s.revive ? '復活×1 残り' : '復活 使用済み') : '';
  document.body.classList.toggle('fever', s.streak >= 5 && !reduced);
  document.body.classList.toggle('true', s.trueMode);
  dom.chkSe.checked = s.se;
  dom.chkBgm.checked = s.bgm;
  dom.chkAuto.checked = s.auto;
  dom.chkTrue.disabled = !s.unlocked;
  dom.chkTrue.checked = s.trueMode;
  dom.chkSound.checked = s.se || s.bgm;
  updateShare(s.best);
}

export function flashBest(): void {
  restartAnim(el('stBest'), 'rec');
}

function updateShare(best: number): void {
  const crowns = best >= 20 ? '♛♛♛♛' : best >= 10 ? '♛♛♛' : best >= 5 ? '♛♛' : '♛';
  const text = pick([
    `ドパドパチェスで最高${best}連勝${crowns} 1手で終わるのに終わらない。`,
    `${crowns} ドパドパチェス 最高${best}連勝。白を引き続ける才能。`,
    `世界一短いチェスで${best}連勝しました${crowns}`,
  ]);
  const url = location.href.split('#')[0];
  dom.share.href =
    'https://twitter.com/intent/tweet?text=' + encodeURIComponent(`${text} #ドパドパチェス`) + '&url=' + encodeURIComponent(url);
}

/** 盤を初期配置に戻す。自分は常に下。白の陣地は1段目。 */
export function setBoard(white: boolean): void {
  dom.rankTop.textContent = white ? '2' : '1';
  dom.rankBot.textContent = white ? '1' : '2';
  dom.sqTop.className = 'sq ' + (white ? 'light' : 'dark');
  dom.sqBot.className = 'sq ' + (white ? 'dark' : 'light');
  dom.pBot.className = 'pc ' + (white ? 'w' : 'b');
  dom.pTop.className = 'pc ' + (white ? 'b' : 'w');
  for (const p of [dom.pTop, dom.pBot]) {
    p.style.transform = '';
    p.style.opacity = '';
  }
  dom.sqBot.setAttribute('aria-label', `自分の${white ? '白' : '黒'}キング`);
  dom.board.classList.remove('glow');
}

export function setNote(html: string): void {
  dom.note.innerHTML = html;
}

export function setMsg(text: string): void {
  dom.msg.textContent = text;
}

/** 盤が画面からはみ出していたら見える位置までスクロールする（主にスマホ） */
export function revealBoard(): void {
  const r = dom.board.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight) {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    dom.board.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
  }
}

export function showButton(which: 'start' | 'next' | 'revenge' | null): void {
  dom.btnStart.hidden = which !== 'start';
  dom.btnNext.hidden = which !== 'next';
  dom.btnRev.hidden = which !== 'revenge';
}

export function showOverlay(html: string): void {
  dom.overlay.innerHTML = html;
  dom.overlay.classList.add('on');
}

export function hideOverlay(): void {
  dom.overlay.classList.remove('on');
}

/** ポーンを握った両手を出す。押された手の番号（0=左, 1=右）を返す。 */
export function showFists(onChoose: (hand: 0 | 1) => void): void {
  showOverlay(
    '<div><div class="ov-t">どっちの手？</div><div class="fists">' +
      '<button class="fist" data-h="0" aria-label="左手"></button>' +
      '<button class="fist" data-h="1" aria-label="右手"></button></div></div>',
  );
  dom.overlay.querySelectorAll<HTMLButtonElement>('.fist').forEach((f) => {
    f.onclick = () => onChoose(f.dataset.h === '1' ? 1 : 0);
  });
}

/** 両手を開いて中身を見せる。選んだ手に playerWhite の色、もう片方に逆の色。 */
export function revealFists(chosen: 0 | 1, playerWhite: boolean): void {
  dom.overlay.querySelectorAll<HTMLButtonElement>('.fist').forEach((f, i) => {
    const w = i === chosen ? playerWhite : !playerWhite;
    f.classList.add('open');
    f.disabled = true;
    f.innerHTML = `<span class="pc ${w ? 'w' : 'b'}" style="font-size:inherit">♟</span>`;
    if (i !== chosen) f.style.opacity = '0.45';
  });
}

export function selectKing(on: boolean): void {
  dom.pBot.classList.toggle('sel', on);
  dom.sqTop.classList.toggle('target', on);
}

export function shakeKing(): void {
  restartAnim(dom.pBot, 'shake');
}

/** mover のキングを相手のマスへ動かし、取られた側を飛ばす。終わったら done。 */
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

export function glowBoard(): void {
  dom.board.classList.add('glow');
}

export function banner(text: string): void {
  dom.banner.textContent = text;
  restartAnim(dom.banner, 'go');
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
