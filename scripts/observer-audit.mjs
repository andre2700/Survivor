// Encontros com o Observador (pelo DEV): capturas de observar (monstros fugindo) e da perseguição.
// node scripts/observer-audit.mjs <pasta> [fase]
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'screenshots/observer';
const stage = process.argv[3] ?? 'clareira';
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5178, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const wait = (ms) => page.waitForTimeout(ms);
const run = (fn, arg) => page.evaluate(fn, arg);
const until = (fn, timeout = 15000) => page.waitForFunction(fn, null, { timeout });
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });

await page.goto('http://127.0.0.1:5178/');
await run((s) => localStorage.setItem('survivor-save-v1', JSON.stringify({ version: 2, gold: 5000, tutorial: 99, stage: s })), stage);
await page.reload();
await until(() => window.__game?.scene?.isActive('Menu'));
await run(() => window.__game.scene.getScene('Menu').scene.start('Game'));
await until(() => window.__game.scene.isActive('Hud'));
// partida andando um pouco para ter monstros na tela
await run(() => {
  const g = window.__game.scene.getScene('Game');
  g.elapsed = 200;
  g.hp = g.stats.maxHp = 5000;
  g.loadout.weapons = { sword: 1 };
});
await wait(4000);
await run(() => window.__game.scene.getScene('Game').devObserver('watch'));
await wait(2500);
await shot('1-watch');
await wait(2500);
await shot('2-watch-fear');
const watch = await run(() => {
  const g = window.__game.scene.getScene('Game');
  const o = g.observer.presence;
  return { visible: !!o, enemies: g.activeEnemies().length };
});
console.log('observar:', watch);
// herói chega perto: ela some
await run(() => {
  const g = window.__game.scene.getScene('Game');
  const o = g.observer.presence;
  if (o) { g.player.x = o.x - 40; g.player.y = o.y; }
});
await wait(600);
console.log('sumiu ao chegar perto:', await run(() => !window.__game.scene.getScene('Game').observer.presence));
// perseguição
await run(() => window.__game.scene.getScene('Game').devObserver('chase'));
await wait(1500);
await run(() => {
  const g = window.__game.scene.getScene('Game');
  const o = g.observer.presence;
  if (o) { g.player.x = o.x - 60; g.player.y = o.y; }
});
await wait(800);
await shot('3-corra');
await wait(1800);
await shot('4-chase');
const before = await run(() => window.__game.scene.getScene('Game').hp);
await wait(3000);
console.log('perseguição:', await run((b) => {
  const g = window.__game.scene.getScene('Game');
  return { hpAntes: Math.round(b), hpDepois: Math.round(g.hp), ativo: g.observer.active, estado: g.state };
}, before));
await shot('5-after');
console.log(errors.length ? 'ERROS:\n' + errors.join('\n') : 'sem erros');
await browser.close();
await server.close();
