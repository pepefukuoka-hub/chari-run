# ころんのゲームばこ 作業指示書

このリポジトリには2本のゲームと、どちらで遊ぶか選ぶ画面があります。
- `docs/index.html`：えらぶ画面（`src/launcher.html` をそのまま出力。3D は使わない軽いページ）
- `docs/koron/index.html`：ころんの空島アドベンチャー（下の「構成」）
- `docs/kart/index.html`：ころんの そらカート（`src/kart/` に同じ形でまとめる：`src/kart/js/*.js`、`src/kart/template.html`、`src/kart/style.css`）
- 2本のゲームは別々のページで、片方の重さがもう片方に影響しない。保存（localStorage）は同じ場所を使うので、キーの名前の頭は `koron-`（ころん）と `kart-`（カート）で分ける。
- 曲などのファイルは `src/kart/assets/` に置くと、ビルドで base64 にして1ファイルに埋めこまれる（JS から `ASSETS['ファイル名']`）。コースの曲は `src/kart/js/37_bgmtrack.js` の `COURSE_BGM` で決める。
- `npm run build` で全部、`node build.mjs koron` ／ `node build.mjs kart` で片方だけ作れる。

## ころんの空島アドベンチャー

## 構成
- `src/js/*.js`：ゲーム本体（WebGL2、依存ライブラリなし）。ファイル名の順に連結され、1つの即時関数に入る（全ファイルで変数を共有する）
  - `00_math` 数学 / `10_gl` 描画 / `20_geo` 形状づくり / `30_input` 入力 / `35_sound` 効果音
  - `40_world` 当たり判定 / `50_player` 主人公の動き / `55_camera` カメラ
  - `60_models` モデルと粒子 / `70_level` ステージ / `75_entities` アイテム・敵 / `90_game` 進行・画面表示・ループ
- `src/template.html` / `src/style.css`：枠と見た目
- `build.mjs`：`npm run build` で `docs/koron/index.html` などを生成する
- `docs/` の中は完成品（手で直接編集しない。ソースを直してビルドする）
- デバッグ用に `window.KORON` からゲームの状態を見られる

## 守る決まり
- 完成品はゲームごとに1ファイルに収める。外部の画像・フォント・ライブラリを読み込まない。
- 個人情報、実在の名前、メーカー名、既存ゲームのキャラクター・名前・ステージは入れない。
- 変更したら、ビルドして、動きを確認してからコミットする。確認できなかった項目は「未確認」と報告する。
- コミットメッセージは日本語で、何を変えたかを書く。
