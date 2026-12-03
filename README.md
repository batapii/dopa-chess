# dopa-chess

ドパドパチェス：1列×2段の盤でキング同士が向かい合う、1手で決着する世界一短いチェス。連勝を伸ばし続けるゲームです。

- 相手が白と黒のポーンを左右の手に隠す。白を引けば先手（＝勝ち）、黒なら後手（＝負け）。
- 5連勝で FEVER。10連勝で「超ドパモード」解放（白を引く確率96.5%、1回だけ復活、2.5倍速）。
- 全自動の「オートドパ」つき。記録はブラウザの localStorage に保存。
- 効果音と BGM は Web Audio で合成（音声ファイルなし）。

## 開発

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 型チェック + dist/ に出力
```

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `src/main.ts` | 起動と入力のつなぎ込み |
| `src/game.ts` | 対局の進行・連勝・各モード |
| `src/ui.ts` | 画面の部品と表示の更新 |
| `src/audio.ts` | 効果音・BGM |
| `src/particles.ts` | 勝利エフェクト（canvas） |
| `src/storage.ts` | 記録と設定の保存 |
| `src/style.css` | 見た目 |
