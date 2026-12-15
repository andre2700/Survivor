// Movimento: tira de quadros do herói andando (o passo tem de acompanhar o chão), os 6 pets atacando
// (formato de cada golpe) e o aliado resgatado lutando. node scripts/motion-audit.mjs <pasta> [herói]
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'screenshots/motion';
const hero = process.argv[3] ?? 'knight';
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5181, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'pt-BR' });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const wait = (ms) => page.waitForTimeout(ms);
const run = (fn, arg) => page.evaluate(fn, arg);
const until = (fn, timeout = 20000) => page.waitForFunction(fn, null, { timeout });

const pet = (id, stage) => ({ stage, level: 30, xp: 0, feeds: 0, kills: 0, bossWins: 0, runs: 0, plus: 0, trial: false, mission: {} });
async function startRun(petId, stage = 3) {
  await page.goto('http://127.0.0.1:5181/');
  await run(([h, p, st, mk]) => {
    localStorage.setItem('survivor-dev', JSON.stringify({ heroImmortal: true }));
    const save = { version: 2, gold: 5000, tutorial: 99, unlocked: ['knight', 'mage', 'ranger', 'barbarian'], selected: h, pets: {}, eggs: [] };
    if (p) { save.pets[p] = mk; save.activePet = p; }
    localStorage.setItem('survivor-save-v1', JSON.stringify(save));
  }, [hero, petId, stage, petId ? pet(petId, stage) : null]);
  await page.reload();
  await until(() => window.__game?.scene?.isActive('Menu'));
  await run(() => window.__game.scene.getScene('Menu').scene.start('Game'));
  await until(() => window.__game.scene.isActive('Hud'));
  await run(() => { const g = window.__game.scene.getScene('Game'); g.setUserZoom(1.6); g.devKillAll(); });
}
// tela de nível no meio do teste: escolhe a primeira carta (senão a partida fica pausada)
setInterval(() => page.evaluate(() => { const g = window.__game?.scene?.getScene('Game'); if (g?.state === 'levelup') g.chooseUpgrade(g.currentOptions[0]); if (g?.state === 'chest') g.closeChest(); }).catch(() => {}), 150);
const heroBox = async (w, h, dy = 0) => {
  const p = await run(() => { const g = window.__game.scene.getScene('Game'); const c = g.cameras.main; const k = window.__game.canvas.getBoundingClientRect().width / window.__game.scale.width; return { x: (g.player.x - c.worldView.x) * c.zoom * k, y: (g.player.y - c.worldView.y) * c.zoom * k }; });
  return { x: Math.max(0, p.x - w / 2), y: Math.max(0, p.y - h / 2 + dy), width: w, height: h };
};

// 1) herói andando para a direita: 12 quadros, 60 ms
await startRun(null);
await run(() => { window.__game.scene.getScene('Game').joy = { x: 1, y: 0 }; });
await wait(800);
for (let i = 0; i < 12; i++) {
  await page.screenshot({ path: `${out}/walk-${String(i).padStart(2, '0')}.png`, clip: await heroBox(140, 120, -10) });
  await wait(60);
}
const gait = await run(() => { const g = window.__game.scene.getScene('Game'); return { speed: Math.round(g.stats.moveSpeed), walked: Math.round(g.walked) }; });
console.log('herói:', gait);
// parado atacando
await run(() => { const g = window.__game.scene.getScene('Game'); g.joy = { x: 0, y: 0 }; g.devSpawn('slime', g.player.x - 40, g.player.y); });
await wait(300);
for (let i = 0; i < 6; i++) {
  await page.screenshot({ path: `${out}/still-${i}.png`, clip: await heroBox(160, 120, -10) });
  await wait(70);
}

// 2) pets (Adulto): inimigos em volta e capturas do ataque
for (const id of ['fire', 'water', 'air', 'earth', 'light', 'dark']) {
  await startRun(id, 3);
  await run(() => {
    const g = window.__game.scene.getScene('Game');
    g.enemySkills = g.enemySkills; // nada
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; g.devSpawn('goblin', g.player.x + Math.cos(a) * 110, g.player.y + Math.sin(a) * 90); }
  });
  for (let i = 0; i < 4; i++) {
    await wait(i === 0 ? 900 : 280);
    await page.screenshot({ path: `${out}/pet-${id}-${i}.png`, clip: await heroBox(340, 340) });
  }
  console.log('pet', id, await run(() => { const g = window.__game.scene.getScene('Game'); const p = g.pet; return { estado: p.brain.state, longe: Math.round(Math.hypot(p.img.x - g.player.x, p.img.y - g.player.y)), abates: p.kills }; }));
}

// 3) aliado resgatado (cavaleiro, corpo a corpo, ou maga, à distância): passeia e luta
await startRun(null);
await run(() => { const g = window.__game.scene.getScene('Game'); g.runEvents.startCaptive(); const c = g.runEvents.captive; g.player.x = c.img.x; g.player.y = c.img.y + 10; });
await wait(1800);
const positions = [];
for (let i = 0; i < 10; i++) {
  await wait(400);
  positions.push(await run(() => { const g = window.__game.scene.getScene('Game'); const a = g.runEvents.ally; return a ? { x: Math.round(a.img.x - g.player.x), y: Math.round(a.img.y - g.player.y), estado: a.brain.state } : null; }));
  if (i === 3) await run(() => { const g = window.__game.scene.getScene('Game'); for (let k = 0; k < 5; k++) g.devSpawn('goblin', g.player.x + 120, g.player.y - 40 + k * 20); });
  if (i === 6) await page.screenshot({ path: `${out}/ally.png`, clip: await heroBox(340, 340) });
}
console.log('aliado (posição em relação ao herói):', JSON.stringify(positions));
console.log(errors.length ? 'ERROS:\n' + errors.join('\n') : 'sem erros');
await browser.close();
await server.close();
process.exit(0);
