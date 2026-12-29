import { defineConfig } from 'vite';

const relay = process.env.VITE_RELAY ?? '';
/** What the published page may load and talk to. The interface sets styles from code, so those stay open. */
const POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "img-src 'self' data: blob:", "media-src 'self' blob:",
  ["connect-src 'self' data: blob:", ...(relay ? [relay, relay.replace(/^http/, 'ws')] : [])].join(' '), "base-uri 'none'", "form-action 'none'",
].join('; ');

export default defineConfig({
  plugins: [{
    name: 'policy', apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
    ],
  }],
});
