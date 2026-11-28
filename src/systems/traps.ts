// Armadilhas escondidas no chão: marcas discretas, quase da cor do chão (quem repara, desvia; quem não
// repara, pisa sem querer). Cada fase tem as suas, de formatos diferentes:
// - espinhos: uma linha (estacas, gelo, lâminas, ossos) que brota do chão logo depois de pisar;
// - chão que cede (poço, raízes que prendem, gelo que racha, crosta que vira lava): uma área retangular
//   com rachaduras que se espalham antes de ceder;
// - areia que afunda: puxa o herói para o centro, que fere;
// - anel de fogo: um círculo de chamas fecha em volta de quem pisou na runa do meio;
// - placas de pressão: várias placas ligadas que explodem em sequência;
// - emboscada: monstros da fase brotam do chão em volta do herói;
// - runa misteriosa (a antiga): efeito aleatório, bom ou ruim.
// Só o herói aciona. Todo golpe tem um instante de aviso (dá para escapar), e os inimigos no caminho
// também sofrem.
import Phaser from 'phaser';
import { ENEMIES } from '../data/enemies';
import type { StageId } from '../data/stages';
import { LAYER, type GameScene } from '../scenes/GameScene';
import { warnCircle } from './telegraph';
import { sfx } from './sfx';
import { vibrate } from './settings';

export type TrapKind = 'spikes' | 'pit' | 'roots' | 'ice' | 'crust' | 'sink' | 'ring' | 'plates' | 'ambush' | 'rune';

interface Theme {
  /** tipos e pesos */
  kinds: Partial<Record<TrapKind, number>>;
  /** cor das marcas escondidas (escura, perto da do chão) */
  mark: number;
  /** cor dos espinhos */
  spike: number;
  /** cor da explosão das placas e do anel */
  fire: number;
}

const THEMES: Record<StageId, Theme> = {
  clareira: { kinds: { spikes: 3, plates: 2, ambush: 2, pit: 1, rune: 1 }, mark: 0x2e3a18, spike: 0xb08050, fire: 0xff9a4a },
  outono: { kinds: { spikes: 3, plates: 2, ambush: 2, ring: 1, rune: 1 }, mark: 0x3a2410, spike: 0xa87048, fire: 0xff8a3a },
  pantano: { kinds: { roots: 3, ambush: 2, spikes: 1, pit: 1, rune: 1 }, mark: 0x1e2a18, spike: 0x8a9a60, fire: 0x9adf6a },
  dunas: { kinds: { sink: 3, ambush: 2, spikes: 1, plates: 1, rune: 1 }, mark: 0x7a5a30, spike: 0xe8d0a0, fire: 0xffb04a },
  sombria: { kinds: { roots: 2, ambush: 2, spikes: 2, pit: 1, rune: 1 }, mark: 0x0e1210, spike: 0xd8d4c8, fire: 0xb07aff },
  pico: { kinds: { ice: 3, spikes: 2, ambush: 1, rune: 1 }, mark: 0x6a88a8, spike: 0xcff4ff, fire: 0x9fe8ff },
  vulcao: { kinds: { crust: 3, ring: 2, plates: 1, ambush: 1, rune: 1 }, mark: 0x1a0c08, spike: 0x5a4a48, fire: 0xff6a2a },
  ruinas: { kinds: { spikes: 3, plates: 3, ambush: 1, pit: 1, rune: 2 }, mark: 0x26262c, spike: 0xc8d0dc, fire: 0xc8a0ff },
  cidadela: { kinds: { ambush: 3, ring: 2, plates: 2, crust: 1, rune: 1 }, mark: 0x2a0808, spike: 0x4a2a2a, fire: 0xff4a2a },
};

/** Nome que aparece ao acionar e cor do texto. */
const LABEL: Record<TrapKind, [string, string]> = {
  spikes: ['ESPINHOS!', '#ff7a5a'],
  pit: ['O CHÃO CEDEU!', '#d8b080'],
  roots: ['RAÍZES!', '#8adf6a'],
  ice: ['O GELO RACHOU!', '#9fe8ff'],
  crust: ['A CROSTA ROMPEU!', '#ff7a3a'],
  sink: ['A AREIA ESTÁ AFUNDANDO!', '#ffd08a'],
  ring: ['ANEL DE FOGO!', '#ff8a3a'],
  plates: ['PLACAS DE PRESSÃO!', '#ffb04a'],
  ambush: ['EMBOSCADA!', '#ff6a5a'],
  rune: ['', '#ffffff'],
};

/** Números de cada armadilha (dano em fração da vida máxima do herói). */
export const TRAPS = {
  /** chance de um trecho do mapa (192 px) ter uma armadilha */
  chance: 0.2,
  spikes: { warn: 0.35, half: 9, hero: 0.14, foe: 1.5, show: 0.9 },
  area: { warn: 0.6, hero: 0.1, foe: 2, snare: 1.4, roots: 2.2, ice: 2.4, lava: 9 },
  sink: { time: 2.6, pull: 46, tick: 0.4, hero: 0.04, core: 16 },
  ring: { r: 66, time: 4.2, tick: 0.3, hero: 0.05, foe: 0.4, close: 0.25 },
  plates: { gap: 0.28, warn: 0.45, r: 34, hero: 0.12, foe: 1.5 },
  ambush: { warn: 0.9, count: 7, r: 80 },
};

interface Trap {
  key: string;
  kind: TrapKind;
  x: number;
  y: number;
  /** espinhos: ponta final da linha; área: largura e altura; placas: posições */
  x2: number;
  y2: number;
  w: number;
  h: number;
  plates: { x: number; y: number }[];
  /** rachaduras da área (segmentos) */
  cracks: number[][];
  g: Phaser.GameObjects.Graphics;
  state: 'armed' | 'warn' | 'active' | 'spent';
  t: number;
  /** próxima vez que fere (efeitos contínuos) */
  next: number;
  /** placas: quantas já explodiram */
  step: number;
  hitHero: boolean;
}

export class Traps {
  private list: Trap[] = [];
  private theme: Theme;

  constructor(private sc: GameScene, stage: StageId) {
    this.theme = THEMES[stage] ?? THEMES.clareira;
  }

  /** Sorteia o tipo de armadilha da fase. */
  pick(r: number): TrapKind {
    const entries = Object.entries(this.theme.kinds) as [TrapKind, number][];
    let v = r * entries.reduce((s, [, w]) => s + w, 0);
    for (const [k, w] of entries) {
      v -= w;
      if (v < 0) return k;
    }
    return entries[0][0];
  }

  /**
   * Cria uma armadilha escondida (trecho do mapa ou evento). `rnd` deixa o formato igual quando o trecho
   * volta a aparecer.
   */
  add(key: string, kind: TrapKind, x: number, y: number, rnd: () => number = Math.random) {
    if (kind === 'rune') return;
    const g = this.sc.add.graphics().setDepth(LAYER.groundDecor);
    const t: Trap = {
      key, kind, x, y, x2: x, y2: y, w: 0, h: 0, plates: [], cracks: [], g, state: 'armed', t: 0, next: 0, step: 0, hitHero: false,
    };
    if (kind === 'spikes') {
      // linha reta (às vezes na diagonal) de 90 a 150 px
      const len = 90 + rnd() * 60;
      // deitada ou levemente inclinada (em pé, os espinhos se empilhariam numa coluna)
      const a = [0, 0, 0.35, -0.35][Math.floor(rnd() * 4)];
      t.x = x - (Math.cos(a) * len) / 2;
      t.y = y - (Math.sin(a) * len) / 2;
      t.x2 = x + (Math.cos(a) * len) / 2;
      t.y2 = y + (Math.sin(a) * len) / 2;
    } else if (kind === 'pit' || kind === 'roots' || kind === 'ice' || kind === 'crust') {
      t.w = 60 + rnd() * 40;
      t.h = 40 + rnd() * 26;
      // rachaduras saindo do centro, em zigue-zague
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + rnd() * 0.8;
        const pts = [x, y];
        let px = x;
        let py = y;
        for (let s = 0; s < 3; s++) {
          px += Math.cos(a + (rnd() - 0.5) * 0.9) * (t.w / 7);
          py += Math.sin(a + (rnd() - 0.5) * 0.9) * (t.h / 7);
          pts.push(px, py);
        }
        t.cracks.push(pts);
      }
    } else if (kind === 'plates') {
      const n = 3 + Math.floor(rnd() * 3);
      const a = rnd() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const d = (i - (n - 1) / 2) * 38;
        const zig = (i % 2 ? 1 : -1) * 10;
        t.plates.push({ x: x + Math.cos(a) * d - Math.sin(a) * zig, y: y + Math.sin(a) * d + Math.cos(a) * zig });
      }
    }
    this.drawHidden(t);
    this.list.push(t);
  }

  /** Remove as armadilhas armadas de um trecho que saiu da vista (voltam iguais se ele reaparecer). */
  drop(prefix: string) {
    this.list = this.list.filter((t) => {
      if (!t.key.startsWith(prefix) || t.state !== 'armed') return true;
      t.g.destroy();
      return false;
    });
  }

  has(key: string) {
    return this.list.some((t) => t.key === key);
  }

  /** Para o DEV: arma uma armadilha bem na frente do herói. */
  devPlace(kind: TrapKind) {
    const p = this.sc.player;
    const f = this.sc.facing;
    const d = kind === 'spikes' ? 0 : 70;
    this.add(`dev:${this.sc.elapsed}`, kind, p.x + f.x * d, p.y + f.y * d + (kind === 'spikes' ? 50 : 0));
  }

  // ---------- desenho ----------

  /** Marca escondida: traços finos e transparentes, na cor escura do chão da fase. */
  private drawHidden(t: Trap) {
    const g = t.g;
    const c = this.theme.mark;
    g.clear();
    switch (t.kind) {
      case 'spikes': {
        // fila de furinhos
        const len = Math.hypot(t.x2 - t.x, t.y2 - t.y);
        const n = Math.floor(len / 9);
        g.fillStyle(c, 0.32);
        for (let i = 0; i <= n; i++) {
          const k = i / n;
          g.fillEllipse(t.x + (t.x2 - t.x) * k, t.y + (t.y2 - t.y) * k, 3.2, 2.2);
        }
        return;
      }
      case 'pit':
      case 'roots':
      case 'ice':
      case 'crust':
        g.lineStyle(1, c, 0.32);
        for (const pts of t.cracks) {
          g.beginPath();
          g.moveTo(pts[0], pts[1]);
          for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
          g.strokePath();
        }
        return;
      case 'sink':
        // redemoinho quase apagado na areia
        g.lineStyle(1, c, 0.3);
        for (let i = 0; i < 3; i++) {
          g.beginPath();
          g.arc(t.x, t.y, 12 + i * 11, i * 2, i * 2 + 2.4);
          g.strokePath();
        }
        return;
      case 'ring':
        g.fillStyle(c, 0.28);
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          g.fillCircle(t.x + Math.cos(a) * TRAPS.ring.r, t.y + Math.sin(a) * TRAPS.ring.r * 0.8, 1.5);
        }
        g.lineStyle(1, c, 0.3).strokeCircle(t.x, t.y, 7);
        return;
      case 'plates':
        for (const p of t.plates) {
          g.fillStyle(c, 0.14).fillRoundedRect(p.x - 7, p.y - 5, 14, 10, 2);
          g.lineStyle(1, c, 0.32).strokeRoundedRect(p.x - 7, p.y - 5, 14, 10, 2);
        }
        return;
      case 'ambush':
        // pedrinhas e ossinhos em roda
        g.fillStyle(c, 0.34);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + 0.3;
          g.fillEllipse(t.x + Math.cos(a) * 26, t.y + Math.sin(a) * 20, 4, 2.5);
        }
        return;
    }
  }

  // ---------- acionar ----------

  private inside(t: Trap, x: number, y: number): boolean {
    switch (t.kind) {
      case 'spikes':
        return segDist(x, y, t.x, t.y, t.x2, t.y2) < TRAPS.spikes.half;
      case 'pit':
      case 'roots':
      case 'ice':
      case 'crust':
        return Math.abs(x - t.x) < t.w / 2 && Math.abs(y - t.y) < t.h / 2;
      case 'sink':
        return (x - t.x) ** 2 + (y - t.y) ** 2 < 38 * 38;
      case 'ring':
        return (x - t.x) ** 2 + (y - t.y) ** 2 < 20 * 20;
      case 'plates':
        return t.plates.some((p) => (x - p.x) ** 2 + (y - p.y) ** 2 < 10 * 10);
      case 'ambush':
        return (x - t.x) ** 2 + (y - t.y) ** 2 < 30 * 30;
      default:
        return false;
    }
  }

  update(dt: number) {
    const sc = this.sc;
    const p = sc.player;
    for (const t of this.list) {
      if (t.state === 'armed') {
        if (this.inside(t, p.x, p.y)) this.trigger(t);
        continue;
      }
      t.t += dt;
      this.run(t, dt);
    }
    // gastas: somem aos poucos
    this.list = this.list.filter((t) => {
      if (t.state !== 'spent') return true;
      t.g.alpha -= dt * 0.5;
      if (t.g.alpha > 0) return true;
      t.g.destroy();
      return false;
    });
  }

  private trigger(t: Trap) {
    const sc = this.sc;
    sc.mapHazards.markUsed(t.key);
    t.state = 'warn';
    t.t = 0;
    const [label, color] = LABEL[t.kind];
    sc.floatText(sc.player.x, sc.player.y - 26, label, color, true);
    vibrate(25);
    if (t.kind === 'spikes') sfx('crack');
    else if (t.kind === 'pit' || t.kind === 'roots' || t.kind === 'ice' || t.kind === 'crust') {
      sfx('rumble');
      sc.cameras.main.shake(TRAPS.area.warn * 1000, 0.004);
    } else if (t.kind === 'sink') {
      sfx('wind');
      t.state = 'active';
    } else if (t.kind === 'ring') {
      sfx('fwoosh');
      t.state = 'active';
    } else if (t.kind === 'plates') {
      sfx('select');
      // a placa pisada é a primeira; as outras seguem pela fila a partir dela
      const p = sc.player;
      t.plates.sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - ((b.x - p.x) ** 2 + (b.y - p.y) ** 2));
      t.state = 'active';
    } else if (t.kind === 'ambush') {
      this.ambush(t);
    }
  }

  private run(t: Trap, dt: number) {
    switch (t.kind) {
      case 'spikes':
        return this.runSpikes(t);
      case 'pit':
      case 'roots':
      case 'ice':
      case 'crust':
        return this.runArea(t);
      case 'sink':
        return this.runSink(t, dt);
      case 'ring':
        return this.runRing(t);
      case 'plates':
        return this.runPlates(t);
      case 'ambush':
        if (t.t > TRAPS.ambush.warn + 0.2) t.state = 'spent';
        return;
    }
  }

  private runSpikes(t: Trap) {
    const sc = this.sc;
    const S = TRAPS.spikes;
    const g = t.g;
    const len = Math.hypot(t.x2 - t.x, t.y2 - t.y);
    const n = Math.floor(len / 9);
    g.clear();
    if (t.state === 'warn') {
      // os furinhos brilham: hora de sair
      const k = t.t / S.warn;
      g.fillStyle(0xff4a3a, 0.35 + 0.5 * k);
      for (let i = 0; i <= n; i++) g.fillEllipse(t.x + ((t.x2 - t.x) * i) / n, t.y + ((t.y2 - t.y) * i) / n, 4, 3);
      if (t.t >= S.warn) {
        t.state = 'active';
        t.t = 0;
        sfx('slash');
        const p = sc.player;
        if (segDist(p.x, p.y, t.x, t.y, t.x2, t.y2) < S.half + 4) sc.hurtPlayer(sc.stats.maxHp * S.hero);
        sc.queryEnemies((t.x + t.x2) / 2, (t.y + t.y2) / 2, len / 2 + 16, (e) => {
          if (e.active && segDist(e.x, e.y, t.x, t.y, t.x2, t.y2) < S.half + e.radius) sc.elementalDamage(e, e.boss ? e.maxHp * 0.03 : e.maxHp * S.foe, '#ff7a5a');
        });
      }
      return;
    }
    // espinhos de pé, depois descem
    const k = t.t < 0.12 ? t.t / 0.12 : Math.max(0, 1 - (t.t - S.show) / 0.25);
    const h = 14 * k;
    for (let i = 0; i <= n; i++) {
      const x = t.x + ((t.x2 - t.x) * i) / n;
      const y = t.y + ((t.y2 - t.y) * i) / n;
      g.fillStyle(0x140c1c, 1).fillTriangle(x - 3.4, y + 1.5, x + 3.4, y + 1.5, x, y - h - 1);
      g.fillStyle(this.theme.spike, 1).fillTriangle(x - 2.4, y + 1, x + 2.4, y + 1, x, y - h);
      g.fillStyle(0xffffff, 0.5).fillTriangle(x - 0.6, y, x + 0.8, y, x, y - h + 1);
    }
    if (t.t > S.show + 0.25) t.state = 'spent';
  }

  private runArea(t: Trap) {
    const A = TRAPS.area;
    const g = t.g;
    g.clear();
    const col = t.kind === 'ice' ? 0xd8f4ff : t.kind === 'crust' ? 0xff6a2a : t.kind === 'roots' ? 0x6a8a3a : 0x2a1a10;
    if (t.state === 'warn') {
      // rachaduras se espalham e a área aparece
      const k = Math.min(1, t.t / A.warn);
      g.fillStyle(0x000000, 0.12 + 0.18 * k).fillRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h);
      g.lineStyle(2, col, 0.6 + 0.4 * k);
      for (const pts of t.cracks) {
        const m = Math.max(4, Math.round((pts.length - 2) * k / 2) * 2 + 2);
        g.beginPath();
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < Math.min(m, pts.length); i += 2) g.lineTo(pts[i] + (pts[i] - t.x) * k * 0.9, pts[i + 1] + (pts[i + 1] - t.y) * k * 0.9);
        g.strokePath();
      }
      if (t.t >= A.warn) this.collapse(t);
      return;
    }
    // aberta: buraco (some aos poucos)
    const left = 1 - t.t / 1.6;
    if (t.kind === 'pit' || t.kind === 'ice') {
      g.fillStyle(t.kind === 'ice' ? 0x1a4a7a : 0x0a0608, 0.85 * left).fillEllipse(t.x, t.y, t.w * 0.9, t.h * 0.8);
      if (t.kind === 'ice') g.lineStyle(2, 0xd8f4ff, 0.8 * left).strokeEllipse(t.x, t.y, t.w * 0.9, t.h * 0.8);
    } else if (t.kind === 'roots') {
      g.lineStyle(3, 0x4a6a2a, left);
      for (const pts of t.cracks) g.lineBetween(pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1] - 10);
    }
    if (t.t > 1.6) t.state = 'spent';
  }

  private collapse(t: Trap) {
    const sc = this.sc;
    const A = TRAPS.area;
    t.state = 'active';
    t.t = 0;
    const p = sc.player;
    const inArea = (x: number, y: number, m = 0) => Math.abs(x - t.x) < t.w / 2 + m && Math.abs(y - t.y) < t.h / 2 + m;
    const heroIn = inArea(p.x, p.y, 4);
    sc.impact(t.x, t.y, t.kind === 'crust' ? 0xff6a2a : t.kind === 'ice' ? 0xbfefff : 0xc8a070, 2);
    if (t.kind === 'roots') {
      // raízes prendem quem estiver em cima (sem dano) e os inimigos também
      sfx('crack');
      if (heroIn) {
        sc.webUntil = Math.max(sc.webUntil, sc.elapsed + A.roots);
        sc.floatText(p.x, p.y - 14, 'PRESO!', '#8adf6a', true);
      }
      sc.queryEnemies(t.x, t.y, t.w, (e) => {
        if (e.active && !e.boss && inArea(e.x, e.y)) e.mudUntil = Math.max(e.mudUntil, sc.elapsed + A.roots * 1.5);
      });
      return;
    }
    sfx(t.kind === 'ice' ? 'freeze' : 'boom');
    if (heroIn) {
      sc.hurtPlayer(sc.stats.maxHp * A.hero);
      sc.webUntil = Math.max(sc.webUntil, sc.elapsed + (t.kind === 'ice' ? A.ice : A.snare));
    }
    // inimigos em cima caem (os comuns somem; chefes só se ferem)
    sc.queryEnemies(t.x, t.y, Math.max(t.w, t.h), (e) => {
      if (e.active && inArea(e.x, e.y)) sc.elementalDamage(e, e.boss ? e.maxHp * 0.03 : e.maxHp * A.foe, '#d8b080');
    });
    if (t.kind === 'crust') {
      // a crosta vira lava por um tempo
      sc.mapHazards.addLava(t.x, t.y, A.lava, 0.6);
      sc.mapHazards.addLava(t.x - t.w * 0.25, t.y + 4, A.lava, 0.45);
      sc.mapHazards.addLava(t.x + t.w * 0.25, t.y - 4, A.lava, 0.45);
    }
  }

  private runSink(t: Trap, dt: number) {
    const sc = this.sc;
    const S = TRAPS.sink;
    const p = sc.player;
    const g = t.g;
    const left = 1 - t.t / S.time;
    g.clear();
    // redemoinho de areia girando
    g.fillStyle(0x7a5a30, 0.25 * left).fillEllipse(t.x, t.y, 120, 90);
    g.lineStyle(2, 0x5a3a18, 0.7 * left);
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.arc(t.x, t.y, 10 + i * 13, t.t * 4 + i * 1.6, t.t * 4 + i * 1.6 + 2.2);
      g.strokePath();
    }
    g.fillStyle(0x2a1a0a, 0.8 * left).fillEllipse(t.x, t.y, S.core * 2, S.core * 1.5);
    // puxa o herói e os inimigos
    const dx = t.x - p.x;
    const dy = t.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 75 && d > 1) {
      const step = Math.min(d, S.pull * dt);
      p.x += (dx / d) * step;
      p.y += (dy / d) * step;
    }
    if (t.t >= t.next) {
      t.next = t.t + S.tick;
      if (d < S.core) sc.hurtPlayer(sc.stats.maxHp * S.hero);
      sc.queryEnemies(t.x, t.y, 70, (e) => {
        if (!e.active || e.boss) return;
        const ed = Math.hypot(t.x - e.x, t.y - e.y);
        if (ed < S.core) sc.elementalDamage(e, e.maxHp * 0.5, '#ffd08a');
        else if (ed < 70) {
          e.x += ((t.x - e.x) / ed) * 8;
          e.y += ((t.y - e.y) / ed) * 8;
        }
      });
    }
    if (t.t >= S.time) t.state = 'spent';
  }

  private runRing(t: Trap) {
    const sc = this.sc;
    const R = TRAPS.ring;
    const g = t.g;
    g.clear();
    // o anel se fecha do diâmetro cheio para um pouco menor
    const r = R.r * (1 - R.close * Math.min(1, t.t / R.time));
    const fade = t.t > R.time - 0.5 ? (R.time - t.t) / 0.5 : 1;
    g.lineStyle(6, this.theme.fire, 0.35 * fade).strokeEllipse(t.x, t.y, r * 2, r * 1.6);
    g.lineStyle(2, 0xffe48a, 0.8 * fade).strokeEllipse(t.x, t.y, r * 2, r * 1.6);
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      sc.flames.emitParticleAt(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r * 0.8);
    }
    if (t.t >= t.next) {
      t.next = t.t + R.tick;
      const onRing = (x: number, y: number, m: number) => {
        const d = Math.hypot((x - t.x) / r, (y - t.y) / (r * 0.8));
        return Math.abs(d - 1) * r < m;
      };
      const p = sc.player;
      if (onRing(p.x, p.y, 9)) sc.hurtPlayer(sc.stats.maxHp * R.hero);
      sc.queryEnemies(t.x, t.y, r + 20, (e) => {
        if (e.active && onRing(e.x, e.y, 8 + e.radius)) sc.elementalDamage(e, e.boss ? e.maxHp * 0.01 : e.maxHp * R.foe, '#ff8a3a');
      });
    }
    if (t.t >= R.time) t.state = 'spent';
  }

  private runPlates(t: Trap) {
    const sc = this.sc;
    const P = TRAPS.plates;
    const g = t.g;
    g.clear();
    t.plates.forEach((p, i) => {
      if (i < t.step) return;
      g.fillStyle(this.theme.fire, 0.5).fillRoundedRect(p.x - 7, p.y - 5, 14, 10, 2);
    });
    // cada placa: aviso no chão e, depois, a explosão
    while (t.step < t.plates.length && t.t >= t.step * P.gap) {
      const p = t.plates[t.step++];
      warnCircle(sc, p.x, p.y, P.r, this.theme.fire, P.warn);
      sc.time.delayedCall(P.warn * 1000, () => {
        sc.elements.vfx('vfx_explosion', p.x, p.y + P.r * 0.4, P.r * 2, [[0, 0.04], [1, 0.06], [2, 0.12], [3, 0.28]]);
        sfx('boom');
        const h = sc.player;
        if ((h.x - p.x) ** 2 + (h.y - p.y) ** 2 < P.r * P.r) sc.hurtPlayer(sc.stats.maxHp * P.hero);
        sc.queryEnemies(p.x, p.y, P.r + 16, (e) => {
          if (e.active && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < (P.r + e.radius) ** 2) sc.elementalDamage(e, e.boss ? e.maxHp * 0.02 : e.maxHp * P.foe, '#ffb04a');
        });
      });
    }
    if (t.step >= t.plates.length && t.t > t.plates.length * P.gap + P.warn + 0.3) t.state = 'spent';
  }

  /** Monstros da onda atual brotam do chão em volta do herói (com aviso no chão onde vão sair). */
  private ambush(t: Trap) {
    const sc = this.sc;
    const A = TRAPS.ambush;
    t.state = 'active';
    sfx('rumble');
    sc.cameras.main.shake(300, 0.006);
    const wave = sc.stage.waves[Math.min(sc.stage.waves.length - 1, Math.floor(sc.elapsed / 60))];
    const pool = wave.pool;
    const p = sc.player;
    const base = Math.random() * Math.PI * 2;
    for (let i = 0; i < A.count; i++) {
      const a = base + (i / A.count) * Math.PI * 2;
      const x = p.x + Math.cos(a) * A.r;
      const y = p.y + Math.sin(a) * A.r * 0.8;
      warnCircle(sc, x, y, 14, 0x8a5a30, A.warn);
      sc.time.delayedCall(A.warn * 1000, () => {
        sc.impact(x, y, 0xb08050, 1.2);
        sc.spawnEnemy(ENEMIES[pool[i % pool.length]], x, y);
      });
    }
  }
}

/** Distância do ponto ao segmento. */
function segDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy || 1;
  const k = Phaser.Math.Clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
  return Math.hypot(px - (x1 + dx * k), py - (y1 + dy * k));
}
