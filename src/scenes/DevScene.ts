import Phaser from 'phaser';
import { MAX_EGGS, PETS, STAGE_CAP, rollEggPet } from '../data/pets';
import { addEgg } from '../systems/pets';
import { RARITIES, makeItem } from '../data/items';
import { addItems, nextUid } from '../systems/inventory';
import { WEAPONS, WEAPON_IDS } from '../data/weapons';
import { INFINITE_GOLD, RUN_OPTIONS, SPEED_OPTIONS, cycle, dev, setDev } from '../systems/dev';
import { defaultSave, loadSave, writeSave } from '../systems/save';
import { STAGES } from '../data/stages';
import { daily } from '../systems/progress';
import { dailyFor } from '../data/missions';
import { sfx } from '../systems/sfx';
import { button, goldTitle, onTap, panel, text } from '../ui/theme';
import { VIEW, pointerPos, setupCamera } from '../ui/view';
import type { GameScene } from './GameScene';
import { tr } from '../i18n';

/** Ouro real do jogador, guardado enquanto as moedas infinitas estão ligadas. */
const REAL_GOLD_KEY = 'survivor-dev-gold';

/**
 * Painel de desenvolvedor. Aberto do menu (só configurações) ou da pausa (configurações e
 * ações na partida: níveis, armas, chefe...).
 */
export class DevScene extends Phaser.Scene {
  private from = 'Menu';
  /** "Reiniciar todo o progresso" pede um segundo toque */
  private confirmReset = false;

  constructor() {
    super('Dev');
  }

  init(data: { from?: string }) {
    this.from = data.from ?? 'Menu';
  }

  /** categorias abertas (ficam salvas) e a rolagem (mantida ao redesenhar) */
  private static open = new Set<string>(loadOpen());
  private static scroll = 0;

  create() {
    setupCamera(this);
    const { width, height } = VIEW;
    const inRun = this.from === 'Pause';
    const game = this.scene.get('Game') as GameScene;
    this.add.rectangle(-VIEW.bleed, 0, VIEW.screenWidth, height, 0x0b0a14, 0.94).setOrigin(0).setInteractive();
    goldTitle(this, width / 2, 30, 'DEV', 26);
    const refresh = () => this.scene.restart({ from: this.from });
    const yes = (on: boolean) => (on ? 'SIM' : 'NÃO');

    type Item = [string, () => void];
    const sections: { id: string; title: string; cols: 1 | 2; items: Item[]; weapons?: boolean }[] = [];

    // ---------- Configurações (valem também para as próximas partidas) ----------
    sections.push({ id: 'config', title: 'Configurações', cols: 1, items: [
      // libera de verdade no save (como se tivesse vencido o chefe final de cada fase)
      ['Liberar todas as fases', () => unlockStages(1)],
      ['Liberar todas as fases e dificuldades', () => unlockStages(5)],
      [`Moedas infinitas: ${yes(dev.infiniteGold)}`, () => {
        const save = loadSave();
        if (!dev.infiniteGold) {
          localStorage.setItem(REAL_GOLD_KEY, String(save.gold));
          setDev({ infiniteGold: true });
          save.gold = INFINITE_GOLD;
        } else {
          setDev({ infiniteGold: false });
          save.gold = Number(localStorage.getItem(REAL_GOLD_KEY) ?? 0);
        }
        writeSave(save);
      }],
      [`Partida: ${dev.runMinutes} min`, () => setDev({ runMinutes: cycle(RUN_OPTIONS, dev.runMinutes) })],
      [`Herói imortal: ${yes(dev.heroImmortal)}`, () => setDev({ heroImmortal: !dev.heroImmortal })],
      [`Inimigos imortais: ${yes(dev.enemiesImmortal)}`, () => setDev({ enemiesImmortal: !dev.enemiesImmortal })],
      [`Ver todas as fases (sem salvar): ${yes(dev.allStages)}`, () => setDev({ allStages: !dev.allStages })],
      [`Velocidade: ${dev.speed}×`, () => {
        setDev({ speed: cycle(SPEED_OPTIONS, dev.speed) });
        if (inRun) game.applyDevSpeed();
      }],
      [`Evoluções sempre liberadas: ${yes(dev.freeEvolve)}`, () => setDev({ freeEvolve: !dev.freeEvolve })],
    ] });

    // ---------- Ações na partida ----------
    if (inRun) {
      sections.push({ id: 'run', title: 'Partida', cols: 2, items: [
        ['+1 nível', () => game.devLevelUp(1)],
        ['+5 níveis', () => game.devLevelUp(5)],
        ['Todas as armas +5', () => game.devWeapon(5)],
        ['Curar', () => game.devHeal()],
        ['Matar todos', () => game.devKillAll()],
        ['Avançar 1 min', () => game.devSkip(60)],
        ['Chamar o chefe', () => game.devBoss()],
        ['Próximo evento', () => game.devEvent()],
      ] });
      sections.push({ id: 'chests', title: 'Baús', cols: 2, items: [
        ['Baú de madeira', () => game.devChest(0)],
        ['Baú de prata', () => game.devChest(1)],
        ['Baú de ouro', () => game.devChest(2)],
        ['Baú mímico', () => game.devChest('mimic')],
      ] });
      sections.push({ id: 'encounters', title: 'Armadilhas e encontros', cols: 2, items: [
        ['Próxima armadilha', () => game.devTrap()],
        ['Observador', () => game.devObserver('watch')],
        ['Perseguição (CORRA)', () => game.devObserver('chase')],
      ] });
      sections.push({ id: 'weapons', title: 'Armas (toque = +1 nível)', cols: 2, items: [], weapons: true });
    }

    // ---------- Progresso (save) ----------
    sections.push({ id: 'progress', title: 'Progresso', cols: 1, items: [
      ['Ganhar 10 itens (todas as raridades)', () => {
        const save = loadSave();
        const items = Array.from({ length: 10 }, (_, i) => makeItem(nextUid(save), i % RARITIES.length, 1 + i));
        addItems(save, items);
        save.dust += 200;
        save.newItems = (save.newItems ?? 0) + items.length;
        writeSave(save);
      }],
      ['Ganhar ovo de pet (pronto para chocar)', () => {
        const save = loadSave();
        const pet = rollEggPet(save.stage);
        if (pet && addEgg(save, pet)) save.eggs[save.eggs.length - 1].progress = 1e9;
        writeSave(save);
      }],
      ['Pet ativo: cumprir requisitos da evolução', () => {
        const save = loadSave();
        const p = save.activePet && save.pets[save.activePet];
        if (p) {
          p.level = Math.max(p.level, STAGE_CAP[p.stage] === Infinity ? p.level : STAGE_CAP[p.stage]);
          p.xp = 0;
          p.feeds = Math.max(p.feeds, 3);
          p.kills = Math.max(p.kills, 300);
          p.bossWins = Math.max(p.bossWins, 1);
          p.runs = Math.max(p.runs, 30);
          p.trial = true;
          p.mission = { burnKills: 1e4, steamIce: 1e4, pushes: 1e4, stuns: 1e4, heal: 1e5, gems: 1e4 };
          save.evoCrystals = Math.max(save.evoCrystals, 1);
          save.ancientShards = Math.max(save.ancientShards, 3);
        }
        writeSave(save);
      }],
      ['Ganhar todos os ovos de pet (prontos)', () => {
        const save = loadSave();
        save.eggSeen = true;
        save.eggs = PETS.slice(0, MAX_EGGS).map((p) => ({ uid: save.nextItem++, pet: p.id, need: 1, progress: 1 }));
        writeSave(save);
      }],
      ['Completar as missões de hoje', () => {
        const save = loadSave();
        const d = daily(save);
        for (const m of dailyFor(d.day)) d.progress[m.stat] = m.target;
        writeSave(save);
      }],
      [this.confirmReset ? 'TOQUE DE NOVO: apaga tudo!' : 'Reiniciar todo o progresso', () => {
        if (!this.confirmReset) {
          this.confirmReset = true;
          return;
        }
        this.confirmReset = false;
        writeSave(defaultSave());
      }],
    ] });

    // ---------- lista rolável ----------
    const top = 56;
    const bottom = height - 66;
    const cw = Math.min(width - 24, 380);
    const left = width / 2 - cw / 2;
    const list = this.add.container(0, 0);
    // toque só vale dentro da área visível da lista (o que está escondido pela rolagem não responde)
    const visible = () => {
      const p = this.input.activePointer;
      const y = this.cameras.main.getWorldPoint(p.x, p.y).y;
      return y >= top && y <= bottom;
    };
    let y = top + 8;
    for (const sec of sections) {
      const open = DevScene.open.has(sec.id);
      const head = this.add.container(width / 2, y + 17);
      const hb = panel(this, 0, 0, cw, 34, open ? 'ui_card_1' : 'ui_card_0');
      const ht = text(this, -cw / 2 + 14, 0, `${open ? '▾' : '▸'}  ${tr(sec.title)}`, 14, '#ffffff', { bold: true }).setOrigin(0, 0.5);
      const count = sec.weapons ? WEAPON_IDS.length : sec.items.length;
      const hc = text(this, cw / 2 - 12, 0, String(count), 11, '#b8bdd8').setOrigin(1, 0.5);
      head.add([hb, ht, hc]).setSize(cw, 34).setInteractive({ useHandCursor: true });
      onTap(head, () => {
        if (!visible()) return;
        sfx('select');
        if (open) DevScene.open.delete(sec.id);
        else DevScene.open.add(sec.id);
        saveOpen(DevScene.open);
        refresh();
      });
      list.add(head);
      y += 40;
      if (!open) continue;
      if (sec.weapons) {
        const cols = 5;
        const cell = cw / cols;
        WEAPON_IDS.forEach((id, i) => {
          const cx = left + cell * (i % cols) + cell / 2;
          const cy = y + 22 + Math.floor(i / cols) * 54;
          const level = game.loadout.weapons[id] ?? 0;
          const slot = Math.min(40, cell - 6);
          const box = this.add.container(cx, cy);
          box.add(panel(this, 0, 0, slot, slot, level ? 'ui_card_1' : 'ui_slot'));
          box.add(this.add.image(0, 0, WEAPONS[id].icon).setScale(slot / 27).setAlpha(level ? 1 : 0.5));
          box.add(text(this, 0, 26, level ? `nv ${level}` : '—', 10, level ? '#ffffff' : '#6a6e88', { bold: true }));
          box.setSize(slot, slot + 16).setInteractive({ useHandCursor: true });
          onTap(box, () => {
            if (!visible()) return;
            sfx('select');
            game.devWeapon(1, id);
            refresh();
          });
          list.add(box);
        });
        y += Math.ceil(WEAPON_IDS.length / cols) * 54 + 6;
        continue;
      }
      const bw = sec.cols === 2 ? (cw - 8) / 2 : cw;
      sec.items.forEach(([label, fn], i) => {
        const col = sec.cols === 2 ? i % 2 : 0;
        const row = sec.cols === 2 ? Math.floor(i / 2) : i;
        const bx = left + bw / 2 + col * (bw + 8);
        const b = button(this, bx, y + 17 + row * 40, label, () => {
          if (!visible()) return;
          sfx('select');
          fn();
          refresh();
        }, { width: bw, height: 34, size: 12, variant: label.startsWith('TOQUE') ? 'primary' : undefined });
        list.add(b);
      });
      y += Math.ceil(sec.items.length / sec.cols) * 40 + 6;
    }
    const contentH = y - top;
    const minY = Math.min(0, bottom - top - contentH);
    DevScene.scroll = Phaser.Math.Clamp(DevScene.scroll, minY, 0);
    list.y = DevScene.scroll;
    const mask = this.make.graphics({}, false).fillRect(-VIEW.bleed, top, VIEW.screenWidth, bottom - top);
    list.setMask(mask.createGeometryMask());
    // barrinha de rolagem
    if (minY < 0) {
      const bar = this.add.graphics();
      const draw = () => {
        bar.clear();
        const h = Math.max(30, ((bottom - top) * (bottom - top)) / contentH);
        const k = DevScene.scroll / minY;
        bar.fillStyle(0xffffff, 0.25).fillRoundedRect(width / 2 + cw / 2 + 4, top + (bottom - top - h) * k, 4, h, 2);
      };
      draw();
      let startY = 0;
      let start = 0;
      let dragging = false;
      this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
        startY = pointerPos(this, p).y;
        start = DevScene.scroll;
        dragging = startY >= top && startY <= bottom;
      });
      this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
        if (!p.isDown || !dragging) return;
        DevScene.scroll = Phaser.Math.Clamp(start + pointerPos(this, p).y - startY, minY, 0);
        list.y = DevScene.scroll;
        draw();
      });
      this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
        DevScene.scroll = Phaser.Math.Clamp(DevScene.scroll - dy * 0.6, minY, 0);
        list.y = DevScene.scroll;
        draw();
      });
    }

    button(this, width / 2, height - 34, 'VOLTAR', () => {
      sfx('select');
      if (this.from === 'Menu') {
        this.scene.start('Menu');
        return;
      }
      this.scene.stop();
      this.scene.resume(this.from);
    }, { width: 200, height: 40, size: 15, variant: 'primary' });
  }
}

/** Marca o chefe final vencido em cada fase, nas `tiers` primeiras dificuldades (libera a fase seguinte e a dificuldade seguinte). */
function unlockStages(tiers: number) {
  const save = loadSave();
  for (const st of STAGES) {
    const list = (save.tiers[st.id] ??= []);
    for (let t = 0; t < tiers; t++) {
      const cur = list[t] ?? { stars: [false, false, false], bosses: 0 };
      list[t] = { stars: [true, cur.stars[1], cur.stars[2]], bosses: 3 };
    }
  }
  writeSave(save);
}

const OPEN_KEY = 'survivor-dev-open';

function loadOpen(): string[] {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '["config","run"]');
  } catch {
    return ['config', 'run'];
  }
}

function saveOpen(open: Set<string>) {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify([...open]));
  } catch {
    // sem armazenamento: vale só nesta sessão
  }
}
