// O pet na partida: segue o herói um pouco atrás e ataca sozinho. Usa os quadros da forma atual
// (2 de movimento, preparar e atacar) com balanço por código (voando: flutua; andando: pulinhos).
// Cada linhagem tem o seu kit, que cresce a cada estágio; o Supremo tem um golpe especial a cada 30 s.
// O dano acompanha o nível e o estágio do pet, o dano do herói e a força da fase.
import Phaser from 'phaser';
import { frameHd, frameName, loopFrame, slotsOf, type Slots } from '../art/textures';
import { damageMult } from '../core/stats';
import { getPet, petPower, type MissionStat, type PetDef, type PetForm, type PetStage } from '../data/pets';
import { stageScaling } from '../data/stages';
import type { Enemy } from '../entities';
import { LAYER, type GameScene } from '../scenes/GameScene';
import type { PetState } from './pets';
import { sfx } from './sfx';
import { CompanionBrain, type CompanionStyle } from './companion';
import { warnCircle } from './telegraph';

/** Tiro básico por estágio: intervalo (s), quantos por vez, dano, tamanho e raio da área (0 = só o alvo). */
interface Shot { every: number; count: number; damage: number; size: number; aoe: number }
const shots = (rows: [number, number, number, number, number][]): Shot[] =>
  rows.map(([every, count, damage, size, aoe]) => ({ every, count, damage, size, aoe }));

const KIT: Record<PetDef['id'], Shot[]> = {
  fire: shots([[1.6, 1, 9, 0.5, 0], [1.4, 1, 14, 0.8, 16], [1.3, 2, 17, 1.05, 30], [1.2, 3, 22, 1.5, 44], [1, 4, 28, 2.1, 62]]),
  water: shots([[1.6, 1, 8, 0.5, 0], [1.4, 1, 13, 0.8, 14], [1.3, 2, 16, 1.05, 28], [1.2, 3, 21, 1.5, 42], [1.1, 3, 27, 2, 18]]),
  air: shots([[1.4, 1, 7, 0.5, 0], [1.25, 1, 11, 0.8, 0], [1.15, 2, 14, 1.05, 0], [1.05, 3, 19, 1.5, 0], [0.95, 3, 25, 2, 0]]),
  earth: shots([[1.8, 1, 10, 0.5, 0], [1.6, 1, 15, 0.8, 18], [1.5, 1, 20, 1.1, 28], [1.35, 2, 26, 1.7, 44], [1.2, 3, 32, 2.4, 60]]),
  light: shots([[1.7, 1, 6, 0.5, 0], [1.5, 1, 11, 0.8, 0], [1.35, 2, 14, 1.05, 0], [1.2, 2, 20, 1.4, 40], [1.05, 4, 26, 1.8, 52]]),
  dark: shots([[1.5, 1, 10, 0.6, 18], [1.35, 1, 15, 0.85, 22], [1.2, 1, 19, 1.1, 28], [1.1, 2, 25, 1.6, 42], [1, 3, 31, 2.2, 58]]),
};
/** Projétil de cada linhagem (a Sombra ataca de perto: avança e arranha). */
const PROJECTILE: Record<PetDef['id'], string> = {
  fire: 'fx_fireball', water: 'fx_water_orb', air: 'fx_wind_blade', earth: 'fx_rock', light: 'fx_light_orb', dark: 'fx_shadow_claw',
};
const COLOR: Record<PetDef['id'], number> = { fire: 0xff8a3a, water: 0x41a6f6, air: 0xb8f0a0, earth: 0xc08040, light: 0xffe9a0, dark: 0xa070ff };
const ULT_NAME: Record<PetDef['id'], string> = { fire: 'CHUVA SOLAR!', water: 'MAREMOTO!', air: 'FURACÃO!', earth: 'TERREMOTO!', light: 'JULGAMENTO!', dark: 'ECLIPSE!' };

/** Golpe extra do Adulto (e do Supremo), a cada `every` s. */
const SPECIAL = { every: 8, damage: 3 };
/** Golpe do Supremo. */
const ULT = { every: 30, first: 12, damage: 9 };
/**
 * Jeito de cada linhagem andar e atacar (ver PET_ATTACK em data/pets.ts): a Sombra luta corpo a corpo; as
 * outras atacam de longe, cada uma até o seu alcance. Voadores atravessam muros.
 */
const STYLE: Record<PetDef['id'], Omit<CompanionStyle, 'flies'>> = {
  fire: { melee: false, reach: 150, speed: 1.15 },
  water: { melee: false, reach: 125, speed: 1.1 },
  air: { melee: false, reach: 120, speed: 1.25 },
  earth: { melee: false, reach: 150, speed: 1.05 },
  light: { melee: false, reach: 160, speed: 1.15 },
  dark: { melee: true, reach: 18, speed: 1.35 },
};
/** Preparar e atacar (s): o pet mostra os quadros antes e durante o golpe. */
const WINDUP = 0.22;
/** Tamanho do pet na partida por estágio (os pequenos crescem mais; o Supremo já tem porte de chefe). */
const GAME_SCALE = [1.45, 1.4, 1.3, 1.2, 1.05];
const STRIKE = 0.28;

export class PetCompanion {
  readonly img: Phaser.GameObjects.Image;
  /** sombra no chão (o pet que voa fica acima dela) */
  private shadow: Phaser.GameObjects.Image;
  private def: PetDef;
  private form: PetForm;
  private slots: Slots;
  private stage: PetStage;
  private plus = 0;
  /** aura de poder (Adulto em diante; maior a cada ascensão) */
  private aura?: Phaser.GameObjects.Image;
  private power: number;
  private nextShot = 1;
  private nextSpecial = SPECIAL.every;
  private nextUlt = ULT.first;
  private nextHeal = 3;
  private nextGems = 0;
  /** ataque em andamento: até quando mostra preparar e atacar */
  private windupUntil = 0;
  private strikeUntil = 0;
  /** movimento solto em volta do herói, atrás dos inimigos perto dele */
  private brain: CompanionBrain;
  /** inimigos derrotados pelo pet nesta partida (requisito de evolução) */
  kills = 0;
  /** contadores das missões feitos pelo próprio pet (empurrões, atordoados, cura) */
  readonly mission: Partial<Record<MissionStat, number>> = {};

  constructor(private sc: GameScene, id: PetDef['id'], state: PetState) {
    this.def = getPet(id);
    this.stage = state.stage;
    this.form = this.def.forms[this.stage];
    this.slots = slotsOf(this.form.texture);
    this.power = petPower(state.level, this.stage, state.plus);
    this.plus = state.plus;
    const p = sc.player;
    this.img = sc.add.image(p.x - 20, p.y, 'atlas', frameName(this.form.texture)).setOrigin(0.5, 0.95).setScale(GAME_SCALE[this.stage]);
    // espaço pessoal: metade da largura na tela (o pet grande passeia mais longe do herói)
    this.brain = new CompanionBrain(sc, p.x - 40, p.y, { ...STYLE[id], flies: this.def.flies, room: Math.min(40, this.lw * 0.5) });
    this.shadow = sc.add.image(this.img.x, this.img.y, 'atlas', frameName('shadow')).setAlpha(0.45);
    if (this.stage >= 3) {
      this.aura = sc.add.image(0, 0, 'atlas', frameName('glow')).setTint(COLOR[this.def.id]).setBlendMode(Phaser.BlendModes.ADD).setDepth(LAYER.groundFx);
    }
  }

  /** Tamanho na tela (a textura é desenhada na resolução lógica, não na dela). */
  private get lw() {
    return this.img.displayWidth / frameHd(this.img);
  }

  private get lh() {
    return this.img.displayHeight / frameHd(this.img);
  }

  private dmg(base: number) {
    const sc = this.sc;
    return base * this.power * damageMult(sc.stats) * Math.pow(stageScaling(sc.stage, sc.elapsed / 900).hp, 0.85);
  }

  private count(stat: MissionStat, n = 1) {
    this.mission[stat] = (this.mission[stat] ?? 0) + n;
  }

  /** Golpe do pet: conta abates, empurrões (Ar) e o roubo de ouro (Sombra). */
  private hit(e: Enemy, amount: number, knock: number, effect: number) {
    if (!e.active) return;
    const sc = this.sc;
    sc.hitEnemy(e, amount, knock, this.def.element, true, effect);
    if (knock > 0 && this.def.id === 'air') this.count('pushes');
    if (!e.active) {
      this.kills++;
      // Sombra (Jovem em diante): rouba ouro de quem derruba
      if (this.def.id === 'dark' && this.stage >= 2) sc.gold += (this.stage - 1) * stageScaling(sc.stage).reward;
    }
  }

  /** Atordoa (Terra): fica parado um instante, com a cor da pedra. */
  private stun(e: Enemy, time: number) {
    if (!e.active) return;
    const f = this.sc.control(e);
    if (!f) return;
    e.frozenUntil = Math.max(e.frozenUntil, this.sc.elapsed + time * f);
    e.statusEnd = Math.max(e.statusEnd, e.frozenUntil);
    e.setTint(0xc8a070);
    this.count('stuns');
  }

  private heal(amount: number) {
    const sc = this.sc;
    const got = Math.min(amount, sc.stats.maxHp - sc.hp);
    if (got <= 0) return;
    sc.hp += got;
    this.count('heal', got);
    sc.floatText(sc.player.x, sc.player.y - 26, `+${Math.round(got)}`, '#8cf08a', false);
    const ring = sc.add.image(sc.player.x, sc.player.y - 6, 'atlas', frameName('aura')).setTint(0xfff0a0).setBlendMode(Phaser.BlendModes.ADD).setDepth(LAYER.fx).setScale(0.4).setAlpha(0.8);
    sc.tweens.add({ targets: ring, scale: 0.8, alpha: 0, duration: 450, onComplete: () => ring.destroy() });
  }

  private setSlot(slot: string) {
    this.img.setFrame(frameName(this.form.texture, this.slots[slot] ?? 0));
  }

  update(dt: number) {
    const sc = this.sc;
    const p = sc.player;
    const t = sc.elapsed;
    // anda solto em volta do herói e vai atrás dos inimigos perto dele; para no lugar para preparar o golpe
    const b = this.brain;
    b.update(dt, t < this.windupUntil || (this.def.id === 'dark' && t < this.strikeUntil));
    this.img.setPosition(b.x, b.y);
    // quadro: preparar, atacar ou o ciclo de movimento (andando: o passo acompanha o deslocamento)
    const move = this.form.move ?? ['walk_a', 'walk_b'];
    const moving = b.speed > 6;
    if (t < this.windupUntil) this.setSlot('windup');
    else if (t < this.strikeUntil) this.setSlot('attack');
    else if (this.def.flies) this.setSlot(move[Math.floor(t * 6) % move.length]);
    else this.setSlot(moving ? move[Math.floor(b.walked / (6 + this.lw * 0.18)) % move.length] : move[0]);
    if (this.def.flies) {
      this.img.setOrigin(0.5, 1.22 + Math.sin(t * 3) * 0.05);
      // inclina na direção em que voa
      this.img.setScale(GAME_SCALE[this.stage]).setRotation(Phaser.Math.Clamp(b.vx / 600, -0.12, 0.12));
    } else {
      // pulinhos só andando, no ritmo do passo
      const hop = moving ? Math.abs(Math.sin(b.walked * 0.18)) * Math.min(1, b.speed / 50) : 0;
      this.img.setOrigin(0.5, 0.95 + hop * (this.stage < 2 ? 0.15 : 0.04));
      const gs = GAME_SCALE[this.stage];
      this.img.setScale(gs * (1 + (1 - hop) * 0.04 * (moving ? 1 : 0)), gs * (1 - (1 - hop) * 0.04 * (moving ? 1 : 0))).setRotation(0);
    }
    // olha para o alvo; sem alvo, para onde anda (ou para onde o herói olha)
    const target = b.target;
    this.img.setFlipX(target ? target.x < this.img.x : moving && Math.abs(b.vx) > 4 ? b.vx < 0 : p.flipX);
    this.img.setDepth(this.img.y + 0.5);
    const w = this.lw / 46;
    this.shadow.setPosition(this.img.x, this.img.y).setScale(w * (this.def.flies ? 0.7 : 0.9), w * 0.45).setDepth(LAYER.groundFx);
    this.img.setAlpha(p.alpha < 1 ? 0.85 : 1);
    if (this.aura) {
      const s = (this.stage === 4 ? 4 : 2.6) * (1 + Math.min(1.5, this.plus * 0.15));
      this.aura.setPosition(this.img.x, this.img.y - this.lh * 0.45).setScale(s * (1 + Math.sin(t * 3) * 0.06)).setAlpha(0.28 + Math.min(0.3, this.plus * 0.04));
    }

    // Sombra (Criança em diante): puxa as gemas perto dela
    if (this.def.id === 'dark' && this.stage >= 1 && t >= this.nextGems) {
      this.nextGems = t + 0.2;
      sc.pullGemsNear(this.img.x, this.img.y, 50 + this.stage * 12);
    }
    // Luz: cura o herói de tempos em tempos
    if (this.def.id === 'light' && t >= this.nextHeal) {
      this.nextHeal = t + [4, 4, 3.5, 3.2, 3][this.stage];
      this.heal(sc.stats.maxHp * [0.01, 0.015, 0.02, 0.025, 0.03][this.stage]);
    }
    this.act(t);
  }

  /** Começa um ataque: mostra preparar, depois atacar e chama `release` no meio do golpe. */
  private attack(t: number, release: () => void) {
    this.windupUntil = t + WINDUP;
    this.strikeUntil = t + WINDUP + STRIKE;
    this.sc.time.delayedCall(WINDUP * 1000, () => {
      if (this.img.active) release();
    });
  }

  private act(t: number) {
    const sc = this.sc;
    if (t < this.strikeUntil) return;
    if (this.stage === 4 && t >= this.nextUlt) {
      this.nextUlt = t + ULT.every;
      this.attack(t, () => this.ultimate());
      return;
    }
    if (this.stage >= 3 && t >= this.nextSpecial) {
      const e = sc.nearestEnemies(this.img.x, this.img.y, 1, 150)[0];
      if (e) {
        this.nextSpecial = t + SPECIAL.every;
        this.attack(t, () => this.special(e));
        return;
      }
      this.nextSpecial = t + 0.5;
    }
    if (t < this.nextShot) return;
    const cfg = KIT[this.def.id][this.stage];
    // só ataca o alvo ao alcance (o corpo a corpo encostado; os outros dentro do alcance do tiro)
    const main = this.brain.target;
    if (!main?.active || !this.brain.inReach(main, this.def.id === 'dark' ? 8 : 0)) {
      this.nextShot = t + 0.15;
      return;
    }
    this.nextShot = t + cfg.every;
    const reach = STYLE[this.def.id].reach + 20;
    const others = sc.nearestEnemies(main.x, main.y, cfg.count + 1, 90).filter((e) => e !== main && Math.hypot(e.x - this.img.x, e.y - this.img.y) <= reach);
    const targets = [main, ...others].slice(0, cfg.count);
    const d = this.dmg(cfg.damage);
    switch (this.def.id) {
      case 'dark':
        // corpo a corpo: um passo à frente e garras em arco na direção do alvo (golpes extras seguidos)
        return this.attack(t, () => {
          const a = Math.atan2(main.y - this.img.y, main.x - this.img.x);
          this.brain.vx = Math.cos(a) * 160;
          this.brain.vy = Math.sin(a) * 160;
          for (let i = 0; i < cfg.count; i++) sc.time.delayedCall(i * 140, () => this.arcClaw(a + (i % 2 ? 0.35 : -0.35) * Math.min(1, i), d, cfg));
        });
      case 'water':
        // jato em linha que atravessa (no Supremo, longo e largo)
        return this.attack(t, () => targets.forEach((e, i) => sc.time.delayedCall(i * 110, () => {
          if (this.stage === 4) this.beam(e, d, cfg.aoe, 280);
          else this.beam(e, d, 5 + cfg.size * 5, STYLE.water.reach + 30 + this.stage * 15);
        })));
      case 'air': {
        // leque de lâminas: o número de tiros vira lâminas abertas em arco na direção do alvo
        const n = cfg.count + 2;
        const a0 = Math.atan2(main.y - this.img.y, main.x - this.img.x);
        return this.attack(t, () => {
          for (let i = 0; i < n; i++) this.blade(a0 + (i - (n - 1) / 2) * (0.85 / Math.max(1, n - 1)), d, cfg, 170 + this.stage * 20, this.stage === 4 && i === (n - 1) / 2);
        });
      }
      case 'light':
        // raio de luz do céu no alvo (pontual, área pequena que cresce com o estágio)
        return this.attack(t, () => targets.forEach((e, i) => sc.time.delayedCall(i * 90, () => this.pillar(e.x, e.y, Math.max(cfg.aoe, 16 + this.stage * 6), d))));
      default:
        // Fogo: bola em linha reta que explode em área; Terra: pedra em arco numa área marcada no chão
        return this.attack(t, () => targets.forEach((e, i) => sc.time.delayedCall(i * 90, () => this.shoot(e, d, { ...cfg, aoe: Math.max(cfg.aoe, this.def.id === 'earth' ? 18 : 14) }))));
    }
  }

  /** Sombra: garras em arco à frente (cone de 100°), ferindo todos dentro. */
  private arcClaw(a: number, d: number, cfg: Shot) {
    const sc = this.sc;
    if (!this.img.active) return;
    const r = 26 + cfg.size * 10;
    const cx = this.img.x;
    const cy = this.img.y - 6;
    // o arco do golpe: um corte em meia-lua e as marcas das garras na ponta
    const slash = sc.add.image(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, 'atlas', frameName('slash')).setRotation(a)
      .setScale(r / 30).setTint(0xb080ff).setBlendMode(Phaser.BlendModes.ADD).setDepth(LAYER.fx);
    sc.tweens.add({ targets: slash, alpha: 0, scale: (r / 30) * 1.25, duration: 220, onComplete: () => slash.destroy() });
    const claw = sc.add.image(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8, 'atlas', frameName('fx_shadow_claw')).setScale(cfg.size).setDepth(LAYER.fx).setFlipX(Math.cos(a) < 0);
    sc.tweens.add({ targets: claw, alpha: 0, scale: cfg.size * 1.3, duration: 260, onComplete: () => claw.destroy() });
    sfx('slash');
    sc.queryEnemies(cx, cy, r + 12, (e) => {
      const dx = e.x - cx;
      const dy = e.y - cy;
      if (dx * dx + dy * dy > (r + e.radius) ** 2) return;
      if (Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - a)) > 0.9) return;
      this.hit(e, d, 0.4, 0.35);
    });
  }

  /** Luz: pilar de luz cai do céu sobre o alvo e explode em área. */
  private pillar(x: number, y: number, r: number, d: number) {
    const sc = this.sc;
    const view = sc.cameras.main.worldView;
    sc.weapons.drawBolt(x, y, view.y - 10, false, 0xfff0a0);
    sc.impact(x, y, 0xfff0a0, r / 22);
    const ring = sc.add.image(x, y, 'atlas', frameName('aura')).setTint(0xfff0a0).setBlendMode(Phaser.BlendModes.ADD).setDepth(LAYER.fx).setScale(0.3, 0.2);
    sc.tweens.add({ targets: ring, scaleX: r / 40, scaleY: r / 55, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
    sfx('zap');
    sc.queryEnemies(x, y, r + 4, (e) => {
      if ((e.x - x) ** 2 + ((e.y - y) / 0.8) ** 2 < r * r) this.hit(e, d, 0.6, 0.5);
    });
  }

  /** Água (Supremo): jato d'água em linha que atravessa todos até o fim da mira. */
  private beam(e: Enemy, d: number, half: number, len = 280) {
    const sc = this.sc;
    const m = this.mouth();
    const a = Math.atan2(e.y - m.y, e.x - m.x);
    const ex = m.x + Math.cos(a) * len;
    const ey = m.y + Math.sin(a) * len;
    const g = sc.add.graphics().setDepth(LAYER.fx).setBlendMode(Phaser.BlendModes.ADD);
    sc.tweens.addCounter({
      from: 0, to: 1, duration: 420,
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 1;
        const w = half * 2 * (k < 0.2 ? k * 5 : 1 - (k - 0.2) * 0.9);
        g.clear().lineStyle(w * 1.4, 0x2a7ad8, 0.45).lineBetween(m.x, m.y, ex, ey)
          .lineStyle(w, 0x41a6f6, 0.8).lineBetween(m.x, m.y, ex, ey)
          .lineStyle(w * 0.35, 0xe8f8ff, 0.95).lineBetween(m.x, m.y, ex, ey);
      },
      onComplete: () => g.destroy(),
    });
    for (let i = 1; i <= 4; i++) sc.impact(m.x + Math.cos(a) * len * (i / 4), m.y + Math.sin(a) * len * (i / 4), 0x8fd8ff, 0.4 + half / 20);
    sfx('splash');
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    sc.queryEnemies((m.x + ex) / 2, (m.y + ey) / 2, len / 2 + half, (foe) => {
      const px = foe.x - m.x;
      const py = foe.y - m.y;
      const along = px * nx + py * ny;
      if (along < 0 || along > len || Math.abs(px * ny - py * nx) > half + 6) return;
      this.hit(foe, d, 1.2, 0.6);
    });
  }

  /** Ar (Adulto em diante): lâmina que atravessa a fila de inimigos; no Supremo, um mini-tornado que puxa. */
  private blade(a: number, d: number, cfg: Shot, len = 300, tornado = false) {
    const sc = this.sc;
    const m = this.mouth();
    const key = tornado ? 'fx_tornado' : 'fx_wind_blade';
    const img = sc.add.image(m.x, m.y, 'atlas', frameName(key)).setDepth(LAYER.fx)
      .setScale(tornado ? 0.55 : cfg.size).setRotation(tornado ? 0 : a).setOrigin(0.5, tornado ? 0.8 : 0.5);
    const hitSet = new Set<Enemy>();
    const t0 = sc.elapsed;
    sfx('whoosh');
    sc.tweens.addCounter({
      from: 0, to: 1, duration: 650,
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 1;
        const x = m.x + Math.cos(a) * len * k;
        const y = m.y + Math.sin(a) * len * k;
        img.setPosition(x, y).setFrame(loopFrame(key, sc.elapsed - t0, 12)).setAlpha(k > 0.85 ? (1 - k) * 6 : 1);
        const r = 14 * cfg.size;
        sc.queryEnemies(x, y, r * (tornado ? 2.4 : 1), (foe) => {
          if (tornado && !foe.boss) {
            // puxa para o centro do tornado
            foe.x += (x - foe.x) * 0.08;
            foe.y += (y - foe.y) * 0.08;
          }
          if (hitSet.has(foe) || (foe.x - x) ** 2 + (foe.y - y) ** 2 > r * r * (tornado ? 2.2 : 1)) return;
          hitSet.add(foe);
          this.hit(foe, d, 2.2, 0.4);
        });
      },
      onComplete: () => img.destroy(),
    });
  }

  /** Boca: frente da cabeça, do lado para onde o pet olha. */
  private mouth() {
    const f = this.img.flipX ? -1 : 1;
    return { x: this.img.x + f * this.lw * 0.35, y: this.img.y - this.lh * (this.img.originY - 0.35) };
  }

  /** Projétil da linhagem até o inimigo (a pedra vai em arco); na chegada fere o alvo ou a área. */
  private shoot(e: Enemy, damage: number, cfg: Shot) {
    const sc = this.sc;
    if (!this.img.active) return;
    const id = this.def.id;
    const key = PROJECTILE[id];
    const m = this.mouth();
    const ex = e.x;
    const ey = e.y - 6;
    const ball = sc.add.image(m.x, m.y, 'atlas', frameName(key)).setScale(cfg.size).setDepth(LAYER.fx)
      .setRotation(id === 'earth' ? 0 : Math.atan2(ey - m.y, ex - m.x));
    const dist = Math.hypot(ex - m.x, ey - m.y);
    const dur = Math.max(140, (dist / (id === 'earth' ? 240 : 300)) * 1000);
    const t0 = sc.elapsed;
    // pedra em arco: o lugar da queda fica marcado no chão durante o voo
    if (id === 'earth') warnCircle(sc, ex, ey + 6, cfg.aoe, COLOR.earth, dur / 1000);
    sfx(id === 'water' ? 'splash' : 'whoosh');
    sc.tweens.addCounter({
      from: 0, to: 1, duration: dur,
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 1;
        ball.setPosition(m.x + (ex - m.x) * k, m.y + (ey - m.y) * k - (id === 'earth' ? Math.sin(k * Math.PI) * (30 + this.stage * 14) : 0));
        if (id === 'earth') ball.setRotation(k * 8);
        else ball.setFrame(loopFrame(key, sc.elapsed - t0, 10));
        if (id === 'fire' && Math.random() < 0.3 + cfg.size * 0.2) sc.emitFlame(ball.x, ball.y);
      },
      onComplete: () => {
        ball.destroy();
        this.land(ex, ey, damage, cfg, e);
      },
    });
  }

  /** Chegada do tiro: efeito de cada linhagem. */
  private land(x: number, y: number, damage: number, cfg: Shot, target: Enemy) {
    const sc = this.sc;
    const id = this.def.id;
    if (id === 'fire' && cfg.aoe >= 26) {
      sc.elements.vfx('vfx_explosion', x, y + cfg.aoe * 0.4, cfg.aoe * 2, [[0, 0.04], [1, 0.05], [2, 0.1], [3, 0.2]]);
      sfx('boom');
    } else sc.impact(x, y, COLOR[id], 0.5 + cfg.size * 0.4 + cfg.aoe / 40);
    if (this.stage >= 3 && cfg.aoe) {
      if (id === 'earth') {
        // pedregulho: espinhos brotam em volta da queda
        sc.weapons.spike(x, y + 4, cfg.size * 0.7);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          sc.weapons.spike(x + Math.cos(a) * cfg.aoe * 0.65, y + Math.sin(a) * cfg.aoe * 0.5, cfg.size * 0.45);
        }
        sc.cameras.main.shake(120, 0.003);
        sfx('boom');
      } else if (id === 'water') {
        // a bola estoura numa onda em volta
        const splash = sc.add.image(x, y + 8, 'atlas', frameName('fx_wave')).setOrigin(0.5, 1).setScale(cfg.aoe / 60).setDepth(LAYER.fx);
        sc.tweens.add({ targets: splash, scaleX: cfg.aoe / 40, alpha: 0, duration: 420, onComplete: () => splash.destroy() });
        sfx('splash');
      } else if (id === 'dark') sc.impact(x, y, 0x5a2aa0, cfg.aoe / 20);
    }
    // Ar: só o alvo, com empurrão forte; os outros: o alvo ou a área
    const knock = id === 'air' ? 1.5 + this.stage * 0.4 : 0.4;
    const effect = id === 'water' ? 0.5 : 0.35;
    if (!cfg.aoe) {
      if (target.active && (target.x - x) ** 2 + (target.y - 6 - y) ** 2 < 30 * 30) this.hit(target, damage, knock, effect);
      return;
    }
    sc.queryEnemies(x, y, cfg.aoe + 4, (foe) => {
      if ((foe.x - x) ** 2 + (foe.y - y) ** 2 >= cfg.aoe * cfg.aoe) return;
      this.hit(foe, damage, knock, effect);
      // Terra: chance de atordoar
      if (id === 'earth' && Math.random() < 0.25 + this.stage * 0.08) this.stun(foe, 0.6 + this.stage * 0.15);
    });
  }

  /** Sombra: arranhão em área em cima do alvo. */
  private claw(e: Enemy, damage: number, cfg: Shot) {
    const sc = this.sc;
    if (!e.active) return;
    const fx = sc.add.image(e.x, e.y - 8, 'atlas', frameName('fx_shadow_claw')).setScale(cfg.size).setDepth(LAYER.fx).setFlipX(e.x < this.img.x);
    sc.tweens.add({ targets: fx, alpha: 0, scale: cfg.size * 1.3, duration: 260, onComplete: () => fx.destroy() });
    sfx('hit');
    sc.queryEnemies(e.x, e.y, cfg.aoe + 4, (foe) => {
      if ((foe.x - e.x) ** 2 + (foe.y - e.y) ** 2 < cfg.aoe * cfg.aoe) this.hit(foe, damage, 0.3, 0.3);
    });
  }

  /** Golpe do Adulto (e do Supremo). */
  private special(e: Enemy) {
    const m = this.mouth();
    const a = Math.atan2(e.y - m.y, e.x - m.x);
    const d = this.dmg(KIT[this.def.id][this.stage].damage * SPECIAL.damage);
    // no Supremo o golpe extra é maior
    const big = this.stage === 4 ? 1.5 : 1;
    switch (this.def.id) {
      case 'fire': return this.breath(a, d, big);
      case 'water': return this.wave(a, d, m, big, 220 * big);
      case 'air': return this.tornado(e.x, e.y, d, big, 3);
      case 'earth': return this.wall(d, big);
      case 'light': return this.shield();
      case 'dark': return this.frenzy(d, big);
    }
  }

  private breath(a: number, d: number, big = 1) {
    const sc = this.sc;
    const m = this.mouth();
    const range = 130 * big;
    for (let i = 0; i < 11; i++) {
      const ai = a + (i - 5) * 0.09;
      const img = sc.add.image(m.x, m.y, 'atlas', frameName('fx_fireball')).setRotation(ai).setScale(0.6 * big).setDepth(LAYER.fx);
      sc.tweens.add({ targets: img, x: m.x + Math.cos(ai) * range, y: m.y + Math.sin(ai) * range, scale: 1.4 * big, alpha: 0, duration: 450, onComplete: () => img.destroy() });
    }
    sfx('whoosh');
    sc.floatText(this.img.x, this.img.y - this.lh - 6, 'SOPRO DE FOGO!', '#ffb070', false);
    sc.queryEnemies(m.x, m.y, range, (e) => {
      if (Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(e.y - m.y, e.x - m.x) - a)) < 0.5) this.hit(e, d, 0.8, 0.6);
    });
  }

  /** Água: uma onda sai de `from` na direção `a`, ferindo e empurrando quem estiver no caminho. */
  private wave(a: number, d: number, from: { x: number; y: number }, scale = 1, len = 220) {
    const sc = this.sc;
    const img = sc.add.image(from.x, from.y + 10, 'atlas', frameName('fx_wave')).setOrigin(0.5, 1).setScale(scale).setDepth(LAYER.fx).setFlipX(Math.cos(a) < 0);
    const ex = from.x + Math.cos(a) * len;
    const ey = from.y + Math.sin(a) * len;
    const hitSet = new Set<Enemy>();
    const t0 = sc.elapsed;
    sfx('splash');
    if (scale <= 1.5) sc.floatText(this.img.x, this.img.y - this.lh - 6, 'ONDA!', '#8fd8ff', false);
    sc.tweens.addCounter({
      from: 0, to: 1, duration: 900,
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 1;
        const x = from.x + (ex - from.x) * k;
        const y = from.y + (ey - from.y) * k;
        img.setPosition(x, y + 10).setFrame(loopFrame('fx_wave', sc.elapsed - t0, 8)).setAlpha(k > 0.8 ? (1 - k) * 5 : 1);
        sc.queryEnemies(x, y, 30 * scale, (e) => {
          if (hitSet.has(e)) return;
          hitSet.add(e);
          this.hit(e, d, 1.6, 0.8);
        });
      },
      onComplete: () => img.destroy(),
    });
  }

  /** Ar: tornado que puxa e fere em pulsos (anda `drift` px no tempo dele). */
  private tornado(x: number, y: number, d: number, scale: number, time: number, drift = 0) {
    const sc = this.sc;
    const img = sc.add.image(x, y + 10, 'atlas', frameName('fx_tornado')).setOrigin(0.5, 1).setScale(scale).setDepth(y + 20);
    const r = 34 * scale;
    const t0 = sc.elapsed;
    let next = 0;
    sfx('whoosh');
    if (scale <= 1.5) sc.floatText(this.img.x, this.img.y - this.lh - 6, 'TORNADO!', '#c8f8b0', false);
    sc.tweens.addCounter({
      from: 0, to: 1, duration: time * 1000,
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 1;
        const cx = x + drift * k;
        img.setPosition(cx, y + 10).setFrame(loopFrame('fx_tornado', sc.elapsed - t0, 12)).setAlpha(k > 0.85 ? (1 - k) * 6 : 0.95);
        sc.queryEnemies(cx, y, r * 2, (e) => {
          if (e.boss) return;
          const dx = cx - e.x;
          const dy = y - e.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < r * 2) {
            e.x += (dx / dist) * 1.2;
            e.y += (dy / dist) * 1.2;
          }
        });
        const now = sc.elapsed - t0;
        if (now >= next) {
          next = now + 0.35;
          sc.queryEnemies(cx, y, r, (e) => {
            if ((e.x - cx) ** 2 + (e.y - y) ** 2 < r * r) this.hit(e, d / 4, 0, 0.3);
          });
        }
      },
      onComplete: () => img.destroy(),
    });
  }

  /** Terra: anel de espinhos de pedra em volta do pet, fere e atordoa. */
  private wall(d: number, big = 1) {
    const sc = this.sc;
    const x = this.img.x;
    const y = this.img.y;
    const r = 64 * big;
    const n = Math.round(10 * big);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      sc.weapons.spike(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.6, 0.9 * big);
    }
    sc.cameras.main.shake(150, 0.003);
    sfx('boom');
    sc.floatText(x, y - 34, 'MURALHA!', '#e0b070', false);
    sc.queryEnemies(x, y, r, (e) => {
      if ((e.x - x) ** 2 + ((e.y - y) / 0.8) ** 2 >= r * r) return;
      this.hit(e, d, 0.6, 0.4);
      this.stun(e, 1.2);
    });
  }

  /** Luz: escudo que deixa o herói invulnerável por um instante. */
  private shield() {
    const sc = this.sc;
    const time = 1.5 + (this.stage - 3) * 0.5;
    sc.invulnUntil = Math.max(sc.invulnUntil, sc.elapsed + time);
    sc.floatText(sc.player.x, sc.player.y - 34, 'ESCUDO DE LUZ!', '#fff0a0', false);
    const ring = sc.add.image(sc.player.x, sc.player.y - 6, 'atlas', frameName('aura')).setTint(0xfff0a0).setBlendMode(Phaser.BlendModes.ADD).setDepth(LAYER.fx).setScale(0.65);
    sc.tweens.add({
      targets: ring, scale: 0.75, alpha: 0.5, duration: 300, yoyo: true, repeat: Math.ceil((time * 1000) / 600),
      onUpdate: () => ring.setPosition(sc.player.x, sc.player.y - 6), onComplete: () => ring.destroy(),
    });
    sfx('select');
  }

  /** Sombra: rajada de arranhões em vários inimigos em volta. */
  private frenzy(d: number, big = 1) {
    const sc = this.sc;
    sc.floatText(this.img.x, this.img.y - this.lh - 6, 'FRENESI!', '#c8a0ff', false);
    sc.nearestEnemies(this.img.x, this.img.y, Math.round(6 * big), 140 * big).forEach((e, i) => sc.time.delayedCall(i * 90, () => this.claw(e, d / 2, KIT.dark[this.stage])));
  }

  /** Golpe do Supremo de cada linhagem, na tela toda. */
  private ultimate() {
    const sc = this.sc;
    const view = sc.cameras.main.worldView;
    const d = this.dmg(KIT[this.def.id][4].damage * ULT.damage);
    sc.events.emit('announce', ULT_NAME[this.def.id]);
    sc.cameras.main.shake(500, 0.006);
    sfx('levelup');
    const glow = sc.add.image(this.img.x, this.img.y - this.lh * 0.6, 'atlas', frameName('glow')).setTint(COLOR[this.def.id]).setBlendMode(Phaser.BlendModes.ADD).setDepth(LAYER.fx).setScale(2);
    sc.tweens.add({ targets: glow, scale: 9, alpha: 0, duration: 700, onComplete: () => glow.destroy() });
    const foes = sc.activeEnemies().filter((e) => view.contains(e.x, e.y));
    switch (this.def.id) {
      case 'fire':
        return this.solarRain(view, foes, d);
      case 'water':
        // ondas gigantes atravessam a tela de um lado ao outro
        for (let i = 0; i < 4; i++) {
          const y = view.y + view.height * (0.2 + i * 0.2);
          const left = i % 2 === 0;
          sc.time.delayedCall(i * 200, () => this.wave(left ? 0 : Math.PI, d, { x: left ? view.x - 30 : view.right + 30, y }, 2.2, view.width + 60));
        }
        return;
      case 'air':
        return this.tornado(view.x + 40, view.centerY, d * 2, 2.6, 5, view.width - 80);
      case 'earth':
        for (const e of foes) {
          sc.weapons.spike(e.x, e.y + 6, 1.2);
          this.hit(e, d, 0.5, 0.5);
          this.stun(e, 2);
        }
        sc.cameras.main.shake(900, 0.012);
        return;
      case 'light':
        this.heal(sc.stats.maxHp * 0.25);
        foes.slice(0, 14).forEach((e, i) => sc.time.delayedCall(i * 70, () => {
          if (!e.active) return;
          sc.weapons.drawBolt(e.x, e.y, view.y - 10, false, 0xfff0a0);
          sc.impact(e.x, e.y, 0xfff0a0, 1.4);
          this.hit(e, d, 0.4, 0.5);
        }));
        return;
      case 'dark': {
        // eclipse: a tela escurece e os inimigos da tela sofrem em pulsos
        const veil = sc.add.rectangle(view.centerX, view.centerY, view.width + 40, view.height + 40, 0x0a0016, 0).setDepth(LAYER.fx + 3);
        sc.tweens.add({ targets: veil, fillAlpha: 0.55, duration: 300, yoyo: true, hold: 2400, onComplete: () => veil.destroy() });
        for (let k = 0; k < 4; k++) {
          sc.time.delayedCall(300 + k * 700, () => {
            for (const e of sc.activeEnemies()) if (view.contains(e.x, e.y)) {
              this.hit(e, d / 3, 0, 0.3);
              sc.impact(e.x, e.y, 0xa070ff, 0.6);
            }
          });
        }
        return;
      }
    }
  }

  /** Rei Solar: meteoros caem sobre os inimigos da tela toda. */
  private solarRain(view: Phaser.Geom.Rectangle, foes: Enemy[], d: number) {
    const sc = this.sc;
    const radius = 40;
    for (let i = 0; i < 12; i++) {
      const e = foes.length ? foes[Math.floor(Math.random() * foes.length)] : undefined;
      const x = e ? e.x + (Math.random() - 0.5) * 20 : view.x + Math.random() * view.width;
      const y = e ? e.y : view.y + Math.random() * view.height;
      sc.time.delayedCall(150 + i * 110, () => {
        const ball = sc.add.image(x + 60, view.y - 30, 'atlas', frameName('fx_fireball')).setScale(1.8).setDepth(LAYER.fx + 2)
          .setRotation(Math.atan2(y - (view.y - 30), -60));
        sc.tweens.add({
          targets: ball, x, y, duration: 420, ease: 'Quad.In',
          onComplete: () => {
            ball.destroy();
            sc.elements.vfx('vfx_explosion', x, y + radius * 0.4, radius * 2.2, [[0, 0.04], [1, 0.05], [2, 0.1], [3, 0.22]]);
            sfx('boom');
            sc.queryEnemies(x, y, radius + 4, (foe) => {
              if ((foe.x - x) ** 2 + (foe.y - y) ** 2 < radius * radius) this.hit(foe, d, 1, 0.8);
            });
          },
        });
      });
    }
  }

  destroy() {
    this.img.destroy();
    this.shadow.destroy();
    this.aura?.destroy();
  }
}
