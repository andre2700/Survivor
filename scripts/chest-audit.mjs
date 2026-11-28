// Capturas da abertura dos baús (madeira, prata, ouro) e do mímico: node scripts/chest-audit.mjs <pasta>
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'screenshots/chests';
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5175, host: '127.0.0.1' }, logLevel: 'error' });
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

await page.goto('http://127.0.0.1:5175/');
await run(() => localStorage.setItem('survivor-save-v1', JSON.stringify({ version: 2, gold: 5000, tutorialDone: true })));
await page.reload();
await until(() => window.__game?.scene?.isActive('Menu'));
await run(() => window.__game.scene.getScene('Menu').scene.start('Game'));
await until(() => window.__game.scene.isActive('Hud'));
await run(() => {
  const g = window.__game.scene.getScene('Game');
  g.loadout.weapons = { sword: 4, wand: 2 };
  g.weapons.sync(g.loadout.weapons);
  g.hp = 30;
});
for (const [i, tier] of [0, 1, 2].entries()) {
  await run((t) => {
    const g = window.__game.scene.getScene('Game');
    g.devChest(t);
    // leva o baú até o herói
    g.player.x += g.facing.x >= 0 ? 50 : -50;
    g.player.y += 24;
  }, tier);
  await until(() => window.__game.scene.isActive('Chest'));
  await shot(`${i}-a-shake`);
  await wait(1250);
  await shot(`${i}-b-open`);
  await wait(3200);
  await shot(`${i}-c-done`);
  await run(() => window.__game.scene.getScene('Game').closeChest());
  await wait(300);
  if (await run(() => window.__game.scene.isActive('LevelUp'))) await run(() => {
    const g = window.__game.scene.getScene('Game');
    g.chooseUpgrade(g.currentOptions[0]);
  });
}
await shot('3-after');
// mímico: aparece no chão, depois acorda
await run(() => window.__game.scene.getScene('Game').devChest('mimic'));
await wait(400);
await shot('4-mimic-ground');
await run(() => {
  const g = window.__game.scene.getScene('Game');
  g.player.x += g.facing.x >= 0 ? 50 : -50;
  g.player.y += 24;
});
await wait(500);
await shot('5-mimic-awake');
console.log('estado:', await run(() => {
  const g = window.__game.scene.getScene('Game');
  return { state: g.state, weapons: g.loadout.weapons, frenzy: g.frenzyUntil, mimics: g.activeEnemies().filter((e) => e.tag === 'chestMimic').length };
}));
console.log(errors.length ? 'ERROS:\n' + errors.join('\n') : 'sem erros');
await browser.close();
await server.close();
