// Desafio do dia: capturas do menu, da tela do desafio, da partida e do fim (vitória com prêmio).
// node scripts/challenge-audit.mjs <pasta>
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'screenshots/challenge';
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5180, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'pt-BR' });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const wait = (ms) => page.waitForTimeout(ms);
const run = (fn, arg) => page.evaluate(fn, arg);
const until = (fn, timeout = 20000) => page.waitForFunction(fn, null, { timeout });
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });

await page.goto('http://127.0.0.1:5180/');
await run(() => localStorage.setItem('survivor-save-v1', JSON.stringify({ version: 2, gold: 5000, tutorial: 99 })));
await run(() => localStorage.setItem('survivor-dev', JSON.stringify({ heroImmortal: true })));
await page.reload();
await until(() => window.__game?.scene?.isActive('Menu'));
await wait(600);
await shot('1-menu');
await run(() => window.__game.scene.getScene('Menu').scene.start('Challenge'));
await wait(700);
await shot('2-challenge');
// ENFRENTAR (toque de verdade no botão)
const box = await page.locator('canvas').boundingBox();
const k = box.width / 400;
const H = await run(() => window.__game.scale.height);
await page.mouse.click(box.x + 200 * k, box.y + (H - 92) * (box.height / H));
await until(() => window.__game.scene.isActive('Hud'));
await wait(3000);
console.log('partida:', await run(() => {
  const g = window.__game.scene.getScene('Game');
  return { challenge: g.challenge, stage: g.stage.id, maxHp: g.stats.maxHp, options: g.numOptions, banned: [...g.banned].length };
}));
await shot('3-run');
// vence: três chefes
await run(() => { const g = window.__game.scene.getScene('Game'); g.elapsed = 600; g.stats.maxHp = g.hp = 1e9; });
for (let i = 0; i < 30 && !(await run(() => window.__game.scene.isActive('GameOver'))); i++) {
  await run(() => {
    const g = window.__game.scene.getScene('Game');
    if (g.state === 'chest') g.closeChest();
    if (g.state === 'levelup') g.chooseUpgrade(g.currentOptions[0]);
    if (g.boss && g.state === 'playing') g.hitEnemy(g.boss, 1e15);
  });
  await wait(2500);
}
console.log('estado antes do fim:', await run(() => { const g = window.__game.scene.getScene('Game'); return { state: g.state, bosses: g.bossesDown, called: g.bossesCalled, boss: !!g.boss, t: Math.round(g.elapsed) }; }));
await until(() => window.__game.scene.isActive('GameOver'), 15000);
await wait(800);
await shot('4-end');
console.log('fim:', await run(() => JSON.parse(localStorage.getItem('survivor-save-v1')).challenge));
await run(() => { const s = window.__game.scene; s.stop('GameOver'); s.stop('Game'); s.stop('Hud'); s.start('Challenge'); });
await wait(700);
await shot('5-challenge-won');
console.log(errors.length ? 'ERROS:\n' + errors.join('\n') : 'sem erros');
await browser.close();
await server.close();
