// Cérebro de movimento dos companheiros (pets e o aliado resgatado): andam soltos em volta do herói, vão
// atrás dos inimigos perto dele e voltam quando se afastam demais.
// - Seguir: escolhe um ponto em volta do herói (de 30 a 75 px, qualquer lado) e troca de tempos em tempos,
//   ou quando chega nele; anda com aceleração e freia ao chegar (sem colar atrás do herói).
// - Atacar: um inimigo perto do herói vira o alvo. Corpo a corpo: corre até encostar nele. À distância:
//   fica a uma distância boa do alvo, andando de lado de vez em quando.
// - Voltar: longe demais do herói (coleira), larga o alvo e corre de volta, mais rápido.
import Phaser from 'phaser';
import type { Enemy } from '../entities';
import type { GameScene } from '../scenes/GameScene';

export interface CompanionStyle {
  /** corpo a corpo (encosta no alvo) ou à distância (mantém distância) */
  melee: boolean;
  /** distância do alvo para atacar (corpo a corpo: encostado; à distância: alcance do tiro) */
  reach: number;
  /** quão rápido anda, em relação ao herói */
  speed: number;
  /** voa: atravessa muros */
  flies?: boolean;
  /** espaço pessoal (px): metade do tamanho na tela; o companheiro grande fica mais longe do herói */
  room?: number;
}

export const COMPANION = {
  /** procura inimigos até esta distância do herói */
  aggro: 170,
  /** coleira: mais longe que isto do herói, volta correndo */
  leash: 210,
  /** voltando, só para de correr quando chega a esta distância */
  home: 70,
  /** ponto de passeio em volta do herói: raio mínimo e máximo, e de quanto em quanto tempo troca (s) */
  roam: [30, 75] as [number, number],
  every: [1.6, 3.4] as [number, number],
};

export class CompanionBrain {
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  state: 'follow' | 'engage' | 'return' = 'follow';
  target: Enemy | null = null;
  private spot = { a: Math.random() * Math.PI * 2, r: 50 };
  private nextSpot = 0;
  private strafe = Math.random() < 0.5 ? 1 : -1;
  private nextStrafe = 0;
  /** distância andada (para o passo da animação acompanhar o deslocamento) */
  walked = 0;

  constructor(private sc: GameScene, x: number, y: number, private style: CompanionStyle) {
    this.x = x;
    this.y = y;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  /** O alvo está ao alcance do ataque? */
  inReach(e: Enemy, extra = 0) {
    return Math.hypot(e.x - this.x, e.y - this.y) <= this.style.reach + e.radius * e.baseScale + extra;
  }

  /** Trava o movimento (golpe em andamento, por exemplo) e ainda empurra para fora dos muros. */
  update(dt: number, hold = false) {
    const sc = this.sc;
    const p = sc.player;
    const t = sc.elapsed;
    const heroSpeed = sc.stats.moveSpeed;
    const fromHero = Math.hypot(this.x - p.x, this.y - p.y);
    // estado
    if (fromHero > COMPANION.leash) this.state = 'return';
    if (this.state === 'return' && fromHero < COMPANION.home) this.state = 'follow';
    if (this.state !== 'return') {
      if (!this.target?.active || Math.hypot(this.target.x - p.x, this.target.y - p.y) > COMPANION.aggro * 1.3) this.target = null;
      if (!this.target) this.target = sc.nearestEnemies(p.x, p.y, 1, COMPANION.aggro).find((e) => !e.def.object) ?? null;
      this.state = this.target ? 'engage' : 'follow';
    }
    // aonde ir
    let gx = this.x;
    let gy = this.y;
    let max = heroSpeed * this.style.speed;
    if (this.state === 'return') {
      gx = p.x;
      gy = p.y;
      max = heroSpeed * 1.7;
    } else if (this.state === 'engage' && this.target) {
      const e = this.target;
      const dx = this.x - e.x;
      const dy = this.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      if (this.style.melee) {
        // encosta no alvo, pelo lado em que já está
        const stop = this.style.reach * 0.7 + e.radius * e.baseScale;
        gx = e.x + (dx / d) * stop;
        gy = e.y + (dy / d) * stop;
        max *= 1.25;
      } else {
        // distância boa: um pouco dentro do alcance; de vez em quando anda de lado
        if (t >= this.nextStrafe) {
          this.nextStrafe = t + Phaser.Math.FloatBetween(1.2, 2.4);
          this.strafe = -this.strafe;
        }
        const keep = this.style.reach * 0.75;
        const side = 0.5 * this.strafe;
        gx = e.x + (dx / d) * keep - (dy / d) * keep * side;
        gy = e.y + (dy / d) * keep + (dx / d) * keep * side;
      }
    } else {
      // passeia em volta do herói
      if (t >= this.nextSpot || Math.hypot(this.x - this.spotX, this.y - this.spotY) < 8) {
        this.nextSpot = t + Phaser.Math.FloatBetween(COMPANION.every[0], COMPANION.every[1]);
        // prefere o lado de onde o herói veio ou os lados (não fica na frente dele)
        const back = Math.atan2(-sc.facing.y, -sc.facing.x);
        const room = this.style.room ?? 12;
        this.spot = { a: back + Phaser.Math.FloatBetween(-2, 2), r: Phaser.Math.FloatBetween(COMPANION.roam[0] + room, COMPANION.roam[1] + room * 1.3) };
      }
      gx = this.spotX;
      gy = this.spotY;
    }
    // anda com aceleração e freia ao chegar
    const dx = gx - this.x;
    const dy = gy - this.y;
    const d = Math.hypot(dx, dy);
    let wantX = 0;
    let wantY = 0;
    if (!hold && d > 2) {
      const sp = Math.min(max, d * 4);
      wantX = (dx / d) * sp;
      wantY = (dy / d) * sp;
    }
    const k = Math.min(1, dt * (hold ? 14 : 7));
    this.vx += (wantX - this.vx) * k;
    this.vy += (wantY - this.vy) * k;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // espaço pessoal: não fica em cima do herói (sai de perto devagar, sem tranco)
    const gap = (this.style.room ?? 12) + 14;
    const hx = this.x - p.x;
    const hy = this.y - p.y;
    const hd = Math.hypot(hx, hy);
    if (hd < gap && this.state !== 'return') {
      const push = (gap - hd) * Math.min(1, dt * 6);
      this.x += (hd > 0.1 ? hx / hd : 1) * push;
      this.y += (hd > 0.1 ? hy / hd : 0) * push;
    }
    this.walked += this.speed * dt;
    if (!this.style.flies) sc.walls.pushOut(this, 7);
  }

  private get spotX() {
    return this.sc.player.x + Math.cos(this.spot.a) * this.spot.r;
  }

  private get spotY() {
    return this.sc.player.y + Math.sin(this.spot.a) * this.spot.r * 0.75;
  }
}
