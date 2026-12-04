import './style.css';
import { initAudio } from './audio.ts';
import { Game } from './game.ts';
import { initParticles } from './particles.ts';
import { validSkin } from './progress.ts';
import { load } from './storage.ts';
import * as ui from './ui.ts';

const saved = load();
saved.skin = validSkin(saved.skin, saved.best);
// 前回エンジンのまま閉じても、開いた途端に勝手に始まらないようにする
saved.engine = false;
const game = new Game(saved);
const { dom } = ui;

initAudio({
  se: () => game.s.se,
  bgm: () => game.s.bgm,
  bpm: () => game.bpm,
  hot: () => game.hot,
});
initParticles(dom.fx);

/* 盤とクロック */
dom.sqMe.onclick = () => game.tapOwnKing();
dom.sqOpp.onclick = () => game.move();
dom.btnGo.onclick = game.start;

/* キーボード：Space/Enter でクロックを押す、→ で前進、Esc で選択解除 */
addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement | null;
  if (t?.closest('dialog')) return;
  if ((e.key === 'ArrowRight' || e.key === 'ArrowUp') && game.phase === 'play') {
    e.preventDefault();
    game.keyStep();
  } else if (e.key === 'Escape' && game.phase === 'play') {
    game.deselect();
  } else if ((e.key === ' ' || e.key === 'Enter') && (game.phase === 'idle' || game.phase === 'over') && !t?.closest('button, a, input, label')) {
    e.preventDefault();
    game.start();
  }
});

/* 盤の外を押したら選択解除 */
document.addEventListener('click', (e) => {
  if (game.phase !== 'play') return;
  if (!(e.target as HTMLElement).closest('#board')) game.deselect();
});

/* サウンド */
dom.btnSound.onclick = () => {
  const on = !(game.s.se || game.s.bgm);
  game.setSound(on, on);
};
dom.btnSe.onclick = () => game.setSound(!game.s.se, game.s.bgm);
dom.btnBgm.onclick = () => game.setSound(game.s.se, !game.s.bgm);

/* モードとスキン */
dom.chkEngine.onchange = () => game.setEngine(dom.chkEngine.checked);
dom.chkBlitz.onchange = () => game.setBlitz(dom.chkBlitz.checked);
ui.onSkinChoose((id) => game.setSkin(id));

/* 設定 */
dom.btnMenu.onclick = () => ui.openDialog(dom.dlgMenu);
dom.btnMenuClose.onclick = () => ui.closeDialog(dom.dlgMenu);
dom.dlgMenu.addEventListener('click', (e) => {
  if (e.target === dom.dlgMenu) ui.closeDialog(dom.dlgMenu); // 外側を押したら閉じる
});
dom.btnReset.onclick = () => ui.openDialog(dom.dlgReset);
dom.btnResetNo.onclick = () => ui.closeDialog(dom.dlgReset);
dom.btnResetYes.onclick = () => {
  ui.closeDialog(dom.dlgReset);
  ui.closeDialog(dom.dlgMenu);
  game.reset();
};

/* 画面サイズに合わせて盤を調整 */
const fit = (): void => ui.fitBoard();
addEventListener('resize', fit);
document.fonts?.ready.then(fit);
// フォントは後から読み込むので、読み込みが終わるたびに盤の大きさを合わせ直す
document.fonts?.addEventListener('loadingdone', fit);

/* 初期表示 */
ui.renderStats(game.s);
game.showIdle();
fit();
fit(); // 1回目でマスが変わると周りの高さも変わるので、もう一度合わせる
