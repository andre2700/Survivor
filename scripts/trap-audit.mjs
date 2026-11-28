// Capturas das armadilhas de uma fase: escondida, aviso e acionada, para cada tipo.
// node scripts/trap-audit.mjs <fase> <pasta>
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const stage = process.argv[2] ?? 'clareira';
const out = process.argv[3] ?? `screenshots/traps-${stage}`;
const kinds = (process.env.KINDS ?? 'spikes,pit,roots,ice,crust,sink,ring,plates,ambush').split(',');
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5176, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const wait = (ms) => page.waitForTimeout(ms);
const run = (fn, arg) => page.evaluate(fn, arg);
const until = (fn, timeout = 15000) => page.waitForFunction(fn, null, { timeout });
const clip = { x: 45, y: 222, width: 300, height: 400 };
const shot = (n) => page.screenshot({ path: `${out}/${n}.png`, clip });

await page.goto('http://127.0.0.1:5176/');
await run(() => localStorage.setItem('survivor-dev', JSON.stringify({ heroImmortal: true })));
await run((s) => localStorage.setItem('survivor-save-v1', JSON.stringify({ version: 2, gold: 5000, tutorial: 99, stage: s })), stage);
await page.reload();
await until(() => window.__game?.scene?.isActive('Menu'));
await run(() => window.__game.scene.getScene('Menu').scene.start('Game'));
await until(() => window.__game.scene.isActive('Hud'));
await run(() => {
  const g = window.__game.scene.getScene('Game');
  g.setUserZoom(1.6);
});
for (const [i, kind] of kinds.entries()) {
  // limpa a área e põe a armadilha à frente
  const pos = await run((k) => {
    const g = window.__game.scene.getScene('Game');
    g.devKillAll();
    g.hp = g.stats.maxHp;
    g.player.x += 400;
    g.facing.set(1, 0);
    g.trapSys.devPlace(k);
    const t = g.trapSys.list[g.trapSys.list.length - 1];
    const p = k === 'spikes' ? { x: (t.x + t.x2) / 2, y: (t.y + t.y2) / 2 } : k === 'plates' ? t.plates[0] : { x: t.x, y: t.y };
    // câmera no meio entre o herói e a armadilha
    g.player.x = p.x - 95;
    g.player.y = p.y + 6;
    return { x: p.x, y: p.y };
  }, kind);
  await wait(350);
  await shot(`${i}-${kind}-a-hidden`);
  await run((p) => {
    const g = window.__game.scene.getScene('Game');
    g.player.x = p.x;
    g.player.y = p.y;
  }, pos);
  await wait(250);
  await shot(`${i}-${kind}-b-warn`);
  await wait(700);
  await shot(`${i}-${kind}-c-fired`);
  await wait(1500);
}
console.log(errors.length ? 'ERROS:\n' + errors.join('\n') : 'sem erros');
await browser.close();
await server.close();
