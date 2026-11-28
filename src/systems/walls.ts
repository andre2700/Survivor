// Barreiras do terreno: muros, corredores e salas (Ruínas) ou cristas de pedra e sebes (Bosque Outonal),
// montados com blocos lado a lado. Bloqueiam o herói e os inimigos que andam; voadores, fantasmas e
// procissões passam por cima, e chefes derrubam o muro em que encostam. Os inimigos contornam os muros
// por um mapa de distâncias até o herói (recalculado quando ele muda de casa), e as salas às vezes
// guardam um baú, com armadilha na porta.
// Os muros são gerados por regiões grandes do mapa (sempre iguais para a mesma região) e somem quando
// ficam longe.
import Phaser from 'phaser';
import { frameName } from '../art/textures';
import type { Enemy } from '../entities';
import { LAYER, type GameScene } from '../scenes/GameScene';
import SPRITES from '../art/sprites.json';
import { sfx } from './sfx';

export type WallStyle = 'ruins' | 'grove';

/**
 * Peça longa de barreira: em pé (muro, grade, tronco, crista de pedra; vista de frente, só deitada) ou no
 * chão (abismo, riacho; vista de cima, gira para ficar em pé). `vert`: arte própria para muro em pé.
 * `thick`: espessura da colisão (px). `w`: peso no sorteio.
 */
interface Piece {
  tex: string;
  ground?: boolean;
  vert?: boolean;
  thick: number;
  w: number;
}

const STYLES: Record<WallStyle, { h: Piece[]; v: Piece[]; rubble: number }> = {
  ruins: {
    h: [{ tex: 'ruin_wall_long', thick: 16, w: 4 }, { tex: 'iron_fence', thick: 12, w: 2 }, { tex: 'chasm', ground: true, thick: 20, w: 1 }],
    v: [{ tex: 'ruin_wall_vert', vert: true, thick: 22, w: 3 }, { tex: 'chasm', ground: true, thick: 20, w: 1 }],
    rubble: 0x9a948a,
  },
  grove: {
    h: [{ tex: 'fallen_log_long', thick: 16, w: 3 }, { tex: 'rock_ridge', thick: 18, w: 3 }, { tex: 'creek', ground: true, thick: 16, w: 2 }],
    v: [{ tex: 'creek', ground: true, thick: 16, w: 1 }],
    rubble: 0x8a7a5a,
  },
};

/** Comprimento de cada peça (px) antes de ajustar ao muro. */
const PIECE_LEN = 112;

/** Tamanho da região (px), raio livre em volta do início e casas do mapa de distâncias. */
export const WALLS = { region: 640, clear: 300, cell: 16, fieldW: 76, fieldH: 92 };

/** Quem passa por cima dos muros. */
const FLYERS = new Set(['bat', 'vulture', 'wisp', 'lost_soul', 'winged_imp', 'floating_eye', 'mosquito', 'ember_bat', 'snow_owl', 'phantom_knight']);

/** chave numérica da casa de 64 px do índice (sem criar texto a cada consulta) */
const ikey = (cx: number, cy: number) => (cx + 32768) * 65536 + (cy + 32768);
const NONE: never[] = [];

interface Wall {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** retângulo de colisão */
  r: { x: number; y: number; w: number; h: number };
  blocks: Phaser.GameObjects.Image[];
}

export class Walls {
  readonly on: boolean;
  private style;
  private styleName: WallStyle;
  private regions = new Map<string, Wall[]>();
  /** muros derrubados por chefes (não voltam) */
  private broken = new Set<string>();
  /** índice espacial: casa de 64 px → muros */
  private index = new Map<number, Wall[]>();
  // mapa de distâncias (casas de 16 px em volta do herói)
  private dist = new Int16Array(WALLS.fieldW * WALLS.fieldH);
  private block = new Uint8Array(WALLS.fieldW * WALLS.fieldH);
  private queue = new Int32Array(WALLS.fieldW * WALLS.fieldH);
  private fx = 0;
  private fy = 0;
  private fieldCell = '';
  private fieldAt = -1;
  private fieldLive = false;

  constructor(private sc: GameScene, style?: WallStyle) {
    this.on = !!style;
    this.styleName = style ?? 'ruins';
    this.style = STYLES[this.styleName];
  }

  get count() {
    let n = 0;
    for (const w of this.regions.values()) n += w.length;
    return n;
  }

  // ---------- geração ----------

  /** Gera as regiões em volta do herói e apaga as distantes. */
  ensure(px: number, py: number) {
    if (!this.on) return;
    const R = WALLS.region;
    const cx = Math.floor(px / R);
    const cy = Math.floor(py / R);
    const need = new Set<string>();
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        const key = `${x},${y}`;
        need.add(key);
        if (!this.regions.has(key)) this.regions.set(key, this.generate(x, y));
      }
    }
    for (const [key, walls] of this.regions) {
      if (need.has(key)) continue;
      for (const w of walls) for (const b of w.blocks) b.destroy();
      this.regions.delete(key);
    }
    this.reindex();
  }

  private generate(rx: number, ry: number): Wall[] {
    let seed = (rx * 73856093) ^ (ry * 19349663) ^ 0x2f6b9a1d;
    const rnd = () => {
      seed = (seed ^ (seed >>> 15)) * 2246822519;
      seed ^= seed >>> 13;
      return (seed >>> 0) / 4294967296;
    };
    const R = WALLS.region;
    const ox = rx * R;
    const oy = ry * R;
    const walls: Wall[] = [];
    const add = (x1: number, y1: number, x2: number, y2: number) => {
      const key = `${rx},${ry}:${walls.length}`;
      if (this.broken.has(key)) {
        walls.push({ key, x1, y1, x2, y2, r: { x: 0, y: 0, w: 0, h: 0 }, blocks: [] });
        return;
      }
      walls.push(this.build(key, Math.round(x1), Math.round(y1), Math.round(x2), Math.round(y2), rnd));
    };
    // dois lugares por região, cada um com uma construção (ou nada)
    const slots = [[0.08, 0.08], [0.55, 0.55]];
    for (const [sx, sy] of slots) {
      const bx = ox + (sx + rnd() * 0.12) * R;
      const by = oy + (sy + rnd() * 0.12) * R;
      // longe do início da partida
      if (Math.hypot(bx + R * 0.18, by + R * 0.18) < WALLS.clear + R * 0.2) continue;
      const kind = rnd();
      if (this.styleName === 'ruins' ? kind < 0.45 : kind < 0.35) this.room(bx, by, rnd, add);
      else if (kind < 0.75) this.corridor(bx, by, rnd, add);
      else this.ell(bx, by, rnd, add);
    }
    return walls;
  }

  /** Sala retangular com 1 ou 2 portas; às vezes guarda um baú, com armadilha na porta. */
  private room(x: number, y: number, rnd: () => number, add: (x1: number, y1: number, x2: number, y2: number) => void) {
    const w = 200 + rnd() * 60;
    const h = 150 + rnd() * 50;
    const door = 60;
    const doors = new Set<number>([Math.floor(rnd() * 4)]);
    if (rnd() < 0.5) doors.add(Math.floor(rnd() * 4));
    const side = (i: number, x1: number, y1: number, x2: number, y2: number) => {
      if (!doors.has(i)) return add(x1, y1, x2, y2);
      // porta no meio do lado
      if (y1 === y2) {
        const m = (x1 + x2) / 2;
        add(x1, y1, m - door / 2, y2);
        add(m + door / 2, y1, x2, y2);
      } else {
        const m = (y1 + y2) / 2;
        add(x1, y1, x2, m - door / 2);
        add(x1, m + door / 2, x2, y2);
      }
    };
    side(0, x, y, x + w, y);
    side(1, x + w, y, x + w, y + h);
    side(2, x, y + h, x + w, y + h);
    side(3, x, y, x, y + h);
    const key = `room:${Math.round(x)},${Math.round(y)}`;
    const sc = this.sc;
    if (rnd() < 0.4 && !sc.mapHazards.isUsed(key)) {
      sc.mapHazards.markUsed(key);
      // o baú fica no fundo da sala; uma armadilha da fase guarda a porta
      sc.runEvents.placeChest(x + w / 2, y + h / 2 + 10, { hidden: true });
      const d = [...doors][0];
      const dx = d === 1 ? x + w - 34 : d === 3 ? x + 34 : x + w / 2;
      const dy = d === 0 ? y + 34 : d === 2 ? y + h - 30 : y + h / 2;
      let kind = sc.trapSys.pick(rnd());
      if (kind === 'rune' || kind === 'ambush') kind = 'spikes';
      sc.trapSys.add(`${key}:trap`, kind, dx, dy, rnd);
    }
  }

  /** Corredor: dois muros paralelos (deitados ou em pé), às vezes com uma brecha. */
  private corridor(x: number, y: number, rnd: () => number, add: (x1: number, y1: number, x2: number, y2: number) => void) {
    const len = 260 + rnd() * 120;
    const gap = 70 + rnd() * 20;
    const breach = rnd() < 0.5 ? 0.3 + rnd() * 0.4 : -1;
    const line = (ax: number, ay: number, horizontal: boolean) => {
      const bx = horizontal ? ax + len : ax;
      const by = horizontal ? ay : ay + len;
      if (breach < 0) return add(ax, ay, bx, by);
      const m = breach * len;
      if (horizontal) {
        add(ax, ay, ax + m - 26, ay);
        add(ax + m + 26, ay, bx, by);
      } else {
        add(ax, ay, ax, ay + m - 26);
        add(ax, ay + m + 26, bx, by);
      }
    };
    if (rnd() < 0.5) {
      line(x, y, true);
      line(x, y + gap, true);
    } else {
      line(x, y, false);
      line(x + gap, y, false);
    }
  }

  /** Muro em L. */
  private ell(x: number, y: number, rnd: () => number, add: (x1: number, y1: number, x2: number, y2: number) => void) {
    const a = 180 + rnd() * 100;
    const b = 140 + rnd() * 80;
    const flip = rnd() < 0.5;
    add(x, y, x + a, y);
    if (flip) add(x + a, y, x + a, y + b);
    else add(x, y, x, y + b);
  }

  /** Peças do muro (do mesmo material de ponta a ponta) e o retângulo de colisão. */
  private build(key: string, x1: number, y1: number, x2: number, y2: number, rnd: () => number): Wall {
    const sc = this.sc;
    const horizontal = y1 === y2;
    const list = horizontal ? this.style.h : this.style.v;
    let r = rnd() * list.reduce((a, p) => a + p.w, 0);
    const piece = list.find((p) => (r -= p.w) < 0) ?? list[0];
    const hd = (SPRITES as Record<string, { hd?: number }>)[piece.tex]?.hd ?? 1;
    const len = horizontal ? x2 - x1 : y2 - y1;
    // poucas peças, esticadas no comprimento (menos emendas à vista)
    const n = Math.max(1, Math.round(len / (piece.ground || piece.vert ? PIECE_LEN * 2 : PIECE_LEN * 1.4)));
    const span = len / n;
    const blocks: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < n; i++) {
      const a = (horizontal ? x1 : y1) + span * i;
      const img = sc.add.image(0, 0, 'atlas', frameName(piece.tex)).setFlipX(rnd() < 0.5);
      const w = img.width / hd;
      const h = img.height / hd;
      if (piece.ground) {
        // vista de cima: no chão, girada quando o muro é em pé
        img.setScale((span + 8) / w, (PIECE_LEN + 8) / w).setDepth(LAYER.groundDecor);
        if (horizontal) img.setPosition(a + span / 2, y1);
        else img.setPosition(x1, a + span / 2).setAngle(90);
      } else if (piece.vert) {
        // muro em pé visto de cima: cada peça cobre o seu trecho, apoiada na base
        img.setScale((PIECE_LEN + 8) / h, (span + 8) / h).setOrigin(0.5, 1).setPosition(x1, a + span + 6).setDepth(a + span + 6);
      } else {
        // vista de frente, deitada: a base no traço do muro
        img.setScale((span + 10) / w, (PIECE_LEN + 10) / w).setOrigin(0.5, 0.85).setPosition(a + span / 2, y1).setDepth(y1);
      }
      blocks.push(img);
    }
    const t = piece.thick;
    const rect = horizontal
      ? { x: x1 - 4, y: piece.ground ? y1 - t / 2 : y1 - t + 4, w: len + 8, h: t }
      : { x: x1 - t / 2, y: y1 - 8, w: t, h: len + 14 };
    return { key, x1, y1, x2, y2, r: rect, blocks };
  }

  private reindex() {
    this.index.clear();
    for (const walls of this.regions.values()) {
      for (const w of walls) {
        if (!w.blocks.length) continue;
        const { x, y, w: ww, h } = w.r;
        for (let cx = Math.floor(x / 64); cx <= Math.floor((x + ww) / 64); cx++) {
          for (let cy = Math.floor(y / 64); cy <= Math.floor((y + h) / 64); cy++) {
            const k = ikey(cx, cy);
            let list = this.index.get(k);
            if (!list) this.index.set(k, (list = []));
            list.push(w);
          }
        }
      }
    }
    this.fieldCell = '';
  }

  private near(x: number, y: number): Wall[] {
    return this.index.get(ikey(Math.floor(x / 64), Math.floor(y / 64))) ?? NONE;
  }

  // ---------- colisão ----------

  /** Algum muro neste ponto (com folga `pad`)? */
  blocked(x: number, y: number, pad = 0) {
    if (!this.on) return false;
    for (const w of this.near(x, y)) {
      const r = w.r;
      if (x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad) return true;
    }
    return false;
  }

  /** Empurra o corpo (raio `rad`) para fora dos muros. Devolve se encostou. */
  pushOut(o: { x: number; y: number }, rad: number) {
    if (!this.on) return false;
    let hit = false;
    for (const w of this.near(o.x, o.y)) {
      const r = w.r;
      const cx = Phaser.Math.Clamp(o.x, r.x, r.x + r.w);
      const cy = Phaser.Math.Clamp(o.y, r.y, r.y + r.h);
      const dx = o.x - cx;
      const dy = o.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rad * rad) continue;
      hit = true;
      if (d2 > 0.0001) {
        const d = Math.sqrt(d2);
        o.x = cx + (dx / d) * rad;
        o.y = cy + (dy / d) * rad;
      } else {
        // centro dentro do retângulo: sai pelo lado mais perto
        const l = o.x - r.x;
        const rr = r.x + r.w - o.x;
        const t = o.y - r.y;
        const b = r.y + r.h - o.y;
        const m = Math.min(l, rr, t, b);
        if (m === l) o.x = r.x - rad;
        else if (m === rr) o.x = r.x + r.w + rad;
        else if (m === t) o.y = r.y - rad;
        else o.y = r.y + r.h + rad;
      }
    }
    return hit;
  }

  /** Inimigos que atravessam muros (voadores, fantasmas, procissão, verme enterrado). */
  passes(e: Enemy) {
    return FLYERS.has(e.def.kind) || !!e.marchX || !!e.marchY || !!e.burrowed || !!e.def.object;
  }

  // ---------- mapa de distâncias ----------

  /** Recalcula as distâncias até o herói quando ele muda de casa (ou a cada 0,4 s). */
  update() {
    if (!this.on) return;
    const sc = this.sc;
    const C = WALLS.cell;
    const p = sc.player;
    const pcx = Math.floor(p.x / C);
    const pcy = Math.floor(p.y / C);
    const cellKey = `${pcx},${pcy}`;
    if (cellKey !== this.fieldCell || sc.elapsed - this.fieldAt > 0.4) {
      this.fieldCell = cellKey;
      this.fieldAt = sc.elapsed;
      this.buildField(pcx, pcy);
    }
    this.fadeBlocks();
    this.breakByBosses();
  }

  private buildField(pcx: number, pcy: number) {
    const C = WALLS.cell;
    const W = WALLS.fieldW;
    const H = WALLS.fieldH;
    this.fx = pcx - (W >> 1);
    this.fy = pcy - (H >> 1);
    // casas bloqueadas pelos muros da área
    this.block.fill(0);
    let any = false;
    const x0 = this.fx * C;
    const y0 = this.fy * C;
    const seen = new Set<Wall>();
    for (let cx = Math.floor(x0 / 64); cx <= Math.floor((x0 + W * C) / 64); cx++) {
      for (let cy = Math.floor(y0 / 64); cy <= Math.floor((y0 + H * C) / 64); cy++) {
        for (const w of this.index.get(ikey(cx, cy)) ?? NONE) {
          if (seen.has(w)) continue;
          seen.add(w);
          const r = w.r;
          // folga de meio corpo: o caminho não raspa no muro
          const ax = Math.max(0, Math.floor((r.x - 6 - x0) / C));
          const bx = Math.min(W - 1, Math.floor((r.x + r.w + 6 - x0) / C));
          const ay = Math.max(0, Math.floor((r.y - 6 - y0) / C));
          const by = Math.min(H - 1, Math.floor((r.y + r.h + 6 - y0) / C));
          for (let i = ax; i <= bx; i++) for (let j = ay; j <= by; j++) this.block[j * W + i] = 1;
          any = true;
        }
      }
    }
    this.fieldLive = any;
    if (!any) return;
    // busca em largura a partir do herói
    this.dist.fill(-1);
    const start = (pcy - this.fy) * W + (pcx - this.fx);
    let head = 0;
    let tail = 0;
    this.block[start] = 0;
    this.dist[start] = 0;
    this.queue[tail++] = start;
    while (head < tail) {
      const c = this.queue[head++];
      const cx = c % W;
      const cy = (c / W) | 0;
      const nd = this.dist[c] + 1;
      if (cx > 0) this.visit(c - 1, nd) && (this.queue[tail++] = c - 1);
      if (cx < W - 1) this.visit(c + 1, nd) && (this.queue[tail++] = c + 1);
      if (cy > 0) this.visit(c - W, nd) && (this.queue[tail++] = c - W);
      if (cy < H - 1) this.visit(c + W, nd) && (this.queue[tail++] = c + W);
    }
  }

  private visit(c: number, nd: number) {
    if (this.block[c] || this.dist[c] >= 0) return false;
    this.dist[c] = nd;
    return true;
  }

  /**
   * Direção para o inimigo andar: reto até o herói se não houver muro no caminho; senão, a casa vizinha
   * mais perto do herói pelo mapa de distâncias. Devolve null para seguir reto.
   */
  steer(e: Enemy, px: number, py: number): { x: number; y: number } | null {
    if (!this.fieldLive) return null;
    const C = WALLS.cell;
    const W = WALLS.fieldW;
    const H = WALLS.fieldH;
    const cx = Math.floor(e.x / C) - this.fx;
    const cy = Math.floor(e.y / C) - this.fy;
    if (cx < 1 || cy < 1 || cx >= W - 1 || cy >= H - 1) return null;
    const d = this.dist[cy * W + cx];
    if (d < 0) return null;
    // caminho quase reto: segue direto (movimento mais natural)
    const straight = Math.hypot(px - e.x, py - e.y) / C;
    if (d <= straight * 1.12 + 1.5) return null;
    let best = d;
    let bx = 0;
    let by = 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const nd = this.dist[(cy + oy) * W + cx + ox];
        if (nd < 0) continue;
        // diagonal só se as duas casas do lado estiverem livres (não corta a quina do muro)
        if (ox && oy && (this.dist[cy * W + cx + ox] < 0 || this.dist[(cy + oy) * W + cx] < 0)) continue;
        if (nd < best) {
          best = nd;
          bx = ox;
          by = oy;
        }
      }
    }
    if (!bx && !by) return null;
    const tx = (this.fx + cx + bx + 0.5) * C - e.x;
    const ty = (this.fy + cy + by + 0.5) * C - e.y;
    const l = Math.hypot(tx, ty) || 1;
    return { x: tx / l, y: ty / l };
  }

  // ---------- visual ----------

  /** Blocos ficam translúcidos quando o herói passa atrás deles. */
  private fadeBlocks() {
    const p = this.sc.player;
    for (const w of this.near(p.x, p.y + 20)) {
      for (const b of w.blocks) {
        // só as peças em pé vistas de frente (as do chão e as em pé de cima não escondem o herói)
        if (b.depth < 0 || b.originY === 1) continue;
        const behind = Math.abs(b.x - p.x) < b.displayWidth / 2 && p.y < b.y && p.y > b.y - b.displayHeight * 0.8;
        b.setAlpha(behind ? 0.5 : 1);
      }
    }
  }

  /** Chefes derrubam o muro em que encostam (não voltam). */
  private breakByBosses() {
    const sc = this.sc;
    for (const e of sc.activeEnemies()) {
      if (!e.boss || !e.active) continue;
      const rad = e.radius * e.baseScale;
      for (const w of this.near(e.x, e.y)) {
        const r = w.r;
        const cx = Phaser.Math.Clamp(e.x, r.x, r.x + r.w);
        const cy = Phaser.Math.Clamp(e.y, r.y, r.y + r.h);
        if ((e.x - cx) ** 2 + (e.y - cy) ** 2 > rad * rad) continue;
        this.smash(w);
      }
    }
  }

  private smash(w: Wall) {
    const sc = this.sc;
    this.broken.add(w.key);
    for (const b of w.blocks) {
      sc.impact(b.x, b.y - 10, this.style.rubble, 1);
      sc.tweens.add({ targets: b, alpha: 0, y: b.y + 6, scaleY: b.scaleY * 0.3, duration: 300, onComplete: () => b.destroy() });
    }
    w.blocks = [];
    sfx('rumble');
    sc.cameras.main.shake(200, 0.006);
    this.reindex();
  }

  /** Para o DEV e os testes: muros perto do herói. */
  nearHero(range = 400) {
    const p = this.sc.player;
    const out: { x1: number; y1: number; x2: number; y2: number }[] = [];
    for (const walls of this.regions.values()) {
      for (const w of walls) if (w.blocks.length && Math.hypot((w.x1 + w.x2) / 2 - p.x, (w.y1 + w.y2) / 2 - p.y) < range) out.push(w);
    }
    return out;
  }
}

