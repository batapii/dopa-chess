import './style.css';
import { initAudio } from './audio.ts';
import { Game } from './game.ts';
import { initParticles, low } from './particles.ts';
import { validSkin } from './progress.ts';
import { load } from './storage.ts';
import * as ui from './ui.ts';

const saved = load();
saved.skin = validSkin(saved.skin, saved.best);
const game = new Game(saved);
const { dom } = ui;

initAudio({
  se: () => game.s.se,
  bgm: () => game.s.bgm,
  bpm: () => game.bpm,
  fever: () => game.fever,
  trueMode: () => game.s.trueMode,
});
initParticles(dom.fx);
document.body.classList.toggle('low', low);

/* 盤と対局ボタン */
dom.sqBot.onclick = () => game.tapOwnKing();
dom.sqTop.onclick = () => game.move();
dom.btnGo.onclick = game.start;

/* キーボード：Space/Enter で開始、↑ で前進、Esc で選択解除 */
addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement | null;
  if (t?.closest('dialog, input')) return;
  if (e.key === 'ArrowUp' && game.phase === 'play') {
    e.preventDefault();
    game.keyUp();
  } else if (e.key === 'Escape' && game.phase === 'play') {
    game.deselect();
  } else if ((e.key === ' ' || e.key === 'Enter') && (game.phase === 'idle' || game.phase === 'over') && !t?.closest('button, a')) {
    e.preventDefault();
    game.start();
  }
});

/* 盤の外を押したら選択解除 */
document.addEventListener('click', (e) => {
  if (game.phase !== 'play') return;
  const t = e.target as HTMLElement;
  if (!t.closest('#board')) game.deselect();
});

/* サウンド */
dom.soundPill.onclick = () => {
  const on = !(game.s.se || game.s.bgm);
  game.setSound(on, on);
};
dom.btnSe.onclick = () => game.setSound(!game.s.se, game.s.bgm);
dom.btnBgm.onclick = () => game.setSound(game.s.se, !game.s.bgm);

/* 盤のスキン */
ui.onSkinChoose((id) => game.setSkin(id));

/* モード */
dom.chkAuto.onchange = () => game.setAuto(dom.chkAuto.checked);
dom.chkTrue.onchange = () => game.setTrueMode(dom.chkTrue.checked);

/* メニュー：タップで開閉、上下スワイプでも開閉 */
dom.handle.onclick = () => ui.setSheet(!ui.sheetOpen());
let touchY: number | null = null;
dom.sheet.addEventListener('touchstart', (e) => (touchY = e.touches[0].clientY), { passive: true });
dom.sheet.addEventListener(
  'touchend',
  (e) => {
    if (touchY === null) return;
    const dy = e.changedTouches[0].clientY - touchY;
    touchY = null;
    const body = document.getElementById('sheetBody');
    // 開いたメニューの中身をスクロールしている途中は閉じない
    if (dy > 50 && ui.sheetOpen() && (!body || body.scrollTop <= 0)) ui.setSheet(false);
    else if (dy < -50 && !ui.sheetOpen()) ui.setSheet(true);
  },
  { passive: true },
);

/* 超ドパモード解放ダイアログ（Esc で閉じたら「今はやめておく」扱い） */
dom.btnTrueYes.onclick = () => game.answerTrueOffer(true);
dom.btnTrueNo.onclick = () => game.answerTrueOffer(false);
dom.dlgTrue.addEventListener('cancel', (e) => {
  e.preventDefault();
  game.answerTrueOffer(false);
});

/* リセット確認 */
dom.btnReset.onclick = () => ui.openDialog(dom.dlgReset);
dom.btnResetNo.onclick = () => ui.closeDialog(dom.dlgReset);
dom.btnResetYes.onclick = () => {
  ui.closeDialog(dom.dlgReset);
  game.reset();
  ui.setSheet(true);
};

/* 画面サイズに合わせて盤を調整 */
addEventListener('resize', () => ui.measureSheet());
document.fonts?.ready.then(() => ui.measureSheet());

/* 初期表示 */
ui.renderStats(game.s);
game.showIdle();
ui.setSheet(true);
if (game.s.auto) {
  // 前回オートのまま閉じても、勝手に始まらないようにする
  game.s.auto = false;
  ui.renderStats(game.s);
}
