import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Сайт, который ставится на экран «Домой»: манифест, иконка и офлайн-копия (pwa/sw.js).
const pwa = (): Plugin => ({
  name: 'tank-pwa',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' },
    { tag: 'link', attrs: { rel: 'apple-touch-icon', href: './icons/apple-touch-icon.png' }, injectTo: 'head' },
    { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' }, injectTo: 'head' },
    { tag: 'script', children: "if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('./sw.js').then((r) => r.update()).catch(() => {});", injectTo: 'body' },
  ],
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const hash = createHash('sha256');
      const icons = readdirSync('public/icons').map((f) => `icons/${f}`);
      for (const f of ['manifest.webmanifest', ...icons]) hash.update(readFileSync(`public/${f}`));
      for (const out of Object.values(bundle)) hash.update(out.type === 'chunk' ? out.code : out.source);
      const files = [...Object.keys(bundle), 'manifest.webmanifest', ...icons].map((f) => `./${f}`);
      const source = readFileSync('pwa/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 10))
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  },
});

// npm run build — обычный статический сайт в dist/
// vite build --mode single — вся игра одним HTML-файлом в dist-single/
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    publicDir: single ? false : 'public',
    plugins: single ? [viteSingleFile()] : [pwa()],
    build: { target: 'es2020', outDir: single ? 'dist-single' : 'dist', chunkSizeWarningLimit: 1500 },
  };
});
