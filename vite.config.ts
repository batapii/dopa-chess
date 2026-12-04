import { defineConfig } from 'vite';

export default defineConfig({
  // 相対パスで出力して、GitHub Pages（/dopa-chess/）でもどこに置いても動くようにする
  base: './',
  server: {
    // 同じ Wi-Fi のスマホから http://<Mac の IP>:5173 で開けるようにする
    host: true,
  },
  preview: { host: true },
});
