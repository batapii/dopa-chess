import './style.css';
import { initAudio } from './audio.ts';
import { Game } from './game.ts';
import { initParticles } from './particles.ts';
import { ensureDaily } from './extras.ts';
import { validFx, validPiece, validSkin } from './progress.ts';
import { shareImage } from './share.ts';
import { canRecord, shareClip } from './video.ts';
import { load } from './storage.ts';
import * as ui from './ui.ts';

const saved = load();
saved.skin = validSkin(saved.skin, saved.best);
saved.piece = validPiece(saved.piece, saved.trophies);
saved.fx = validFx(saved.fx, saved.trophies);
// 前の版の最速記録を、トップ10の1件目として引き継ぐ
if (!saved.times.length && saved.fastest) saved.times = [saved.fastest];
ensureDaily(saved);
// 前回エンジンのまま閉じても、開いた途端に勝手に始まらないようにする
saved.engine = false;
const game = new Game(saved);
const { dom } = ui;

initAudio({
  se: () => game.s.se,
  bgm: () => game.s.bgm,
  bpm: () => game.bpm,
  level: () => game.level,
  boss: () => game.boss,
  voice: () => game.s.voice,
});
initParticles(dom.fx);

/* 盤とクロック */
dom.sqMe.onclick = () => game.tapOwnKing();
dom.sqOpp.onclick = () => game.tapOpp();
dom.btnGo.onclick = game.start;
/* リプレイ中は盤のどこを押しても飛ばせる */
dom.board.addEventListener('click', () => game.skipReplay());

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
ui.onPieceChoose((id) => game.setPiece(id));
ui.onFxChoose((id) => game.setFx(id));
dom.btnVoice.onclick = () => game.setVoice(!game.s.voice);
dom.btnOneTap.onclick = () => game.setOneTap(!game.s.oneTap);
dom.btnVibe.onclick = () => game.setVibe(!game.s.vibe);

/* 画像でシェア */
dom.shareImg.onclick = async () => {
  dom.shareImg.disabled = true;
  const r = await shareImage(game.s);
  dom.shareImg.disabled = false;
  if (r === 'downloaded') ui.toast('画像を保存しました', 'SNS に貼ってシェアしよう');
  else if (r === 'failed') ui.toast('画像を作れませんでした', 'もう一度試してください');
};

/* 決め手を動画で保存 */
if (!canRecord()) dom.shareVid.title = 'この端末は動画の書き出しに対応していません';
dom.shareVid.onclick = async () => {
  const clip = game.lastClip;
  if (!clip) return;
  if (!canRecord()) {
    ui.toast('動画を作れません', 'この端末・ブラウザは動画の書き出しに非対応');
    return;
  }
  dom.shareVid.disabled = true;
  dom.shareVid.textContent = '動画を作成中…';
  const r = await shareClip(clip);
  dom.shareVid.textContent = '決め手を動画で保存';
  dom.shareVid.disabled = false;
  if (r === 'downloaded') ui.toast('動画を保存しました', 'TikTok などに載せてドパろう');
  else if (r === 'failed') ui.toast('動画を作れませんでした', 'もう一度試してください');
};

/* 日付が変わったら今日のお題を新しくする（開きっぱなしでも） */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') ui.renderStats(game.s);
});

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
