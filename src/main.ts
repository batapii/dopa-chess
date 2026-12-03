import './style.css';
import { initAudio } from './audio.ts';
import { Game } from './game.ts';
import { initParticles } from './particles.ts';
import { load } from './storage.ts';
import * as ui from './ui.ts';

const game = new Game(load());
const { dom } = ui;

initAudio({
  se: () => game.s.se,
  bgm: () => game.s.bgm,
  bpm: () => game.bpm,
  fever: () => game.fever,
  trueMode: () => game.s.trueMode,
});
initParticles(dom.fx);

/* 盤と対局ボタン */
dom.sqBot.onclick = () => game.tapOwnKing();
dom.sqTop.onclick = () => game.move();
dom.btnStart.onclick = game.start;
dom.btnNext.onclick = game.start;
dom.btnRev.onclick = game.start;

/* キーボード：Space/Enter で開始、↑ で前進、Esc で選択解除 */
addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement | null;
  if (t?.closest('dialog, summary, input')) return;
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

/* 設定 */
dom.chkSe.onchange = () => game.setSound(dom.chkSe.checked, game.s.bgm);
dom.chkBgm.onchange = () => game.setSound(game.s.se, dom.chkBgm.checked);
dom.chkSound.onchange = () => game.setSound(dom.chkSound.checked, dom.chkSound.checked);
dom.chkAuto.onchange = () => game.setAuto(dom.chkAuto.checked);
dom.chkTrue.onchange = () => game.setTrueMode(dom.chkTrue.checked);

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
};

/* 初期表示 */
ui.showOverlay(
  '<div><div class="ov-t">ドパドパ<br>チェス</div><p style="color:var(--mut);margin:6px 0 0;font-size:13px">白を引けば勝ち</p></div>',
);
ui.setBoard(true);
ui.renderStats(game.s);
ui.showButton('start');
