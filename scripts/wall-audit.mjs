// Barreiras do terreno: capturas de muros perto do herói e teste de contorno (inimigo atrás do muro
// tem de dar a volta e chegar ao herói sem atravessar). node scripts/wall-audit.mjs <fase> <pasta>
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const stage = process.argv[2] ?? 'ruinas';
const out = process.argv[3] ?? `screenshots/walls-${stage}`;
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5177, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const wait = (ms) => page.waitForTimeout(ms);
const run = (fn, arg) => page.evaluate(fn, arg);
const until = (fn, timeout = 15000) => page.waitForFunction(fn, null, { timeout });

await page.goto('http://127.0.0.1:5177/');
await run(() => localStorage.setItem('survivor-dev', JSON.stringify({ heroImmortal: true })));
await run((s) => localStorage.setItem('survivor-save-v1', JSON.stringify({ version: 2, gold: 5000, tutorial: 99, stage: s })), stage);
await page.reload();
await until(() => window.__game?.scene?.isActive('Menu'));
await run(() => window.__game.scene.getScene('Menu').scene.start('Game'));
await until(() => window.__game.scene.isActive('Hud'));
await run(() => window.__game.scene.getScene('Game').setUserZoom(0.7));

// percorre o mapa e fotografa as construções que aparecem
const spots = [[700, 0], [0, 700], [-700, 0], [700, 700], [1300, 300], [300, 1300]];
let n = 0;
for (const [x, y] of spots) {
  const info = await run(([x, y]) => {
    const g = window.__game.scene.getScene('Game');
    g.devKillAll();
    g.player.x = x;
    g.player.y = y;
    g.updateDecor();
    return g.walls.nearHero(500).length;
  }, [x, y]);
  await wait(500);
  if (info) await page.screenshot({ path: `${out}/${n++}-map.png` });
}

// contorno: herói logo abaixo do meio de um muro deitado, inimigos logo acima; eles precisam dar a volta
const res = await run(() => {
  const g = window.__game.scene.getScene('Game');
  g.devKillAll();
  let w = null;
  for (const [x, y] of [[700, 0], [0, 700], [-700, 0], [700, 700], [1300, 300], [300, 1300]]) {
    g.player.x = x; g.player.y = y; g.updateDecor();
    w = g.walls.nearHero(600).find((w) => w.y1 === w.y2 && w.x2 - w.x1 > 180);
    if (w) break;
  }
  if (!w) return null;
  const mx = (w.x1 + w.x2) / 2;
  g.player.x = mx;
  g.player.y = w.y1 + 50;
  g.updateDecor();
  g.walls.update();
  const def = g.activeEnemies().find((e) => !g.walls.passes(e) && !e.boss)?.def;
  g.devKillAll();
  window.__probe = [];
  for (let i = 0; i < 4; i++) {
    const e = g.spawnEnemy(def, mx - 30 + i * 20, w.y1 - 50);
    e.tag = 'guard';
    window.__probe.push(e);
  }
  window.__inWall = 0;
  window.__minD = 1e9;
  window.__hero = { x: g.player.x, y: g.player.y };
  return { len: w.x2 - w.x1, kind: def.id };
});
console.log('teste de contorno:', res);
await run(() => window.__game.scene.getScene('Game').setUserZoom(1));
for (let k = 0; k < 24; k++) {
  await run(() => {
    const g = window.__game.scene.getScene('Game');
    if (g.state === 'levelup') g.chooseUpgrade(g.currentOptions[0]);
    g.player.x = window.__hero.x;
    g.player.y = window.__hero.y;
    g.hp = g.stats.maxHp;
    for (const e of window.__probe) {
      if (!e.active) continue;
      if (g.walls.blocked(e.x, e.y, -2)) window.__inWall++;
      window.__minD = Math.min(window.__minD, Math.hypot(e.x - g.player.x, e.y - g.player.y));
    }
  });
  if (k === 2 || k === 10 || k === 20) await page.screenshot({ path: `${out}/contorno-${k}.png` });
  await wait(400);
}
console.log('contorno:', await run(() => ({ dentroDoMuro: window.__inWall, menorDistancia: Math.round(window.__minD) })));
console.log(errors.length ? 'ERROS:\n' + errors.join('\n') : 'sem erros');
await browser.close();
await server.close();
