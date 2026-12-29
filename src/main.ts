import '@fontsource/marcellus';
import '@fontsource/mulish/500.css';
import '@fontsource/mulish/700.css';
import './ui/base.css';
import { App, type BotOptions } from './app';
import { art } from './render/assets';
import { brokenRules } from './sim/check';

/** `?bot=planner&speed=8&seed=1&stop=20` lets the bot play through the real interface. */
function botOptions(): BotOptions | null {
  const q = new URLSearchParams(location.search), style = q.get('bot');
  if (style !== 'planner' && style !== 'naive' && style !== 'expert') return null;
  return { style, speed: Number(q.get('speed') ?? 4), seed: Number(q.get('seed') ?? 1), stopAt: Number(q.get('stop') ?? 99) };
}

async function main() {
  // The checkpoint numerals are painted once, so their font has to be there first.
  await document.fonts.load('66px Marcellus').catch(() => {});
  const loading = document.getElementById('loading')!;
  await art.load((share) => { loading.style.setProperty('--share', String(share)); });
  const app = new App(document.getElementById('view') as HTMLCanvasElement);
  loading.remove();
  app.start(botOptions());
  Object.assign(window, { lapidary: { app, check: () => brokenRules(app.game) } });
}
void main();
