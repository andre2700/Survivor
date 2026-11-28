// O Observador: encontro sobrenatural muito raro (easter egg). Nenhum texto explica nada.
// - Observar (cerca de 1 a cada 30 partidas): uma figura alta e magra aparece parada perto da borda da
//   tela, olhando o herói. A música some até o silêncio. Se o herói chega perto, ela some e, um tempo
//   depois, reaparece em outro ponto da borda, um pouco mais perto. Os monstros têm medo dela: os que
//   estão perto desistem do herói e fogem na direção contrária.
// - Perseguição (cerca de 1 a cada 150 partidas): depois de observar um pouco, aparece CORRA, a tela
//   escurece nas bordas, no lugar da música só um zumbido grave, e ela vem atrás do herói, quase tão
//   rápida quanto ele, atravessando muros. Ser pego não mata: muito dano, a tela falha e o herói é
//   jogado longe. Escapar (sobreviver até ela desistir) dá um item Lendário no baú do fim da partida.
// Sem susto: nada pula na tela e não há som alto (classificação livre). Nunca nas 3 primeiras
// partidas, no tutorial ou com um chefe da fase na tela.
import Phaser from 'phaser';
import { frameName, slotsOf } from '../art/textures';
import { LAYER, type GameScene } from '../scenes/GameScene';
import { hushMusic } from './music';
import { drone, sfx } from './sfx';
import { loadSave, writeSave } from './save';
import { vibrate } from './settings';

export const OBSERVER = {
  /** chance por partida de cada encontro, e quantas partidas antes de poder acontecer */
  watchChance: 1 / 30,
  chaseChance: 1 / 150,
  minRuns: 3,
  /** quando pode começar (s de partida) */
  window: [120, 720] as [number, number],
  /** aparições ao observar, quanto dura cada uma no máximo (s) e o intervalo entre elas (s) */
  appearances: 4,
  stay: 22,
  gap: [14, 26] as [number, number],
  /** distância da borda (fração da meia tela) na 1ª aparição; cada uma vem mais perto */
  edge: [0.92, 0.8, 0.68, 0.56],
  /** herói a menos disto: ela some */
  vanish: 110,
  /** monstros a menos disto fogem dela */
  fear: 230,
  /** perseguição: observa por isto (s) antes do CORRA, dura isto, velocidade (× a do herói) e dano */
  chaseAfter: 7,
  chaseTime: 18,
  chaseSpeed: 0.9,
  caughtDamage: 0.35,
};

type Phase = 'idle' | 'watch' | 'gone' | 'chase' | 'done';

export class Observer {
  private phase: Phase = 'idle';
  private img?: Phaser.GameObjects.Image;
  private veil?: Phaser.GameObjects.Graphics;
  private slots: Record<string, number> = {};
  private kind: 'watch' | 'chase' | null = null;
  /** quando começa (s de partida), aparição atual, fim da aparição e próxima volta */
  private at = Infinity;
  private shown = 0;
  private until = 0;
  private back = 0;
  private tiltUntil = 0;
  private nextTilt = 0;
  private chaseEnd = 0;

  constructor(private sc: GameScene) {
    const save = loadSave();
    if ((save.life.runs ?? 0) < OBSERVER.minRuns || save.tutorial < 99) return;
    const r = Math.random();
    this.kind = r < OBSERVER.chaseChance ? 'chase' : r < OBSERVER.chaseChance + OBSERVER.watchChance ? 'watch' : null;
    if (this.kind) this.at = Phaser.Math.FloatBetween(OBSERVER.window[0], OBSERVER.window[1]);
  }

  /** Está na tela (para os monstros fugirem). */
  get presence(): { x: number; y: number } | null {
    return this.img && this.img.visible && this.img.alpha > 0.3 ? this.img : null;
  }

  get active() {
    return this.phase !== 'idle' && this.phase !== 'done';
  }

  /** DEV: começa agora. */
  start(kind: 'watch' | 'chase') {
    this.end(true);
    this.kind = kind;
    this.at = this.sc.elapsed;
    this.phase = 'idle';
  }

  update(dt: number) {
    const sc = this.sc;
    const t = sc.elapsed;
    if (this.phase === 'idle') {
      if (!this.kind || t < this.at) return;
      // nunca com chefe da fase na tela: espera
      if (sc.boss?.active || sc.bossSpawned) {
        this.at = t + 30;
        return;
      }
      this.begin();
      return;
    }
    if (this.phase === 'done') return;
    if (this.phase === 'gone') {
      if (t >= this.back) this.appear();
      return;
    }
    const img = this.img!;
    const p = sc.player;
    const d = Math.hypot(p.x - img.x, p.y - img.y);
    img.setDepth(img.y);
    if (this.phase === 'watch') {
      img.flipX = p.x < img.x;
      if (img.alpha < 1) img.alpha = Math.min(1, img.alpha + dt * 0.6);
      // às vezes inclina a cabeça, curiosa
      if (t >= this.nextTilt) {
        this.tiltUntil = t + 1.6;
        this.nextTilt = t + Phaser.Math.FloatBetween(4, 8);
      }
      this.frame(t < this.tiltUntil ? 'windup' : 'idle');
      // fora da vista (o herói se afastou): segue o herói, reaparecendo na borda
      const view = sc.cameras.main.worldView;
      const off = !view.contains(img.x, img.y - 30);
      // perseguição: depois de observar um pouco (ou se o herói chegar perto), CORRA
      if (this.kind === 'chase') {
        if (t >= this.until - OBSERVER.stay + OBSERVER.chaseAfter || d < OBSERVER.vanish) this.startChase();
        return;
      }
      if (d < OBSERVER.vanish || t >= this.until || off) this.vanish(d < OBSERVER.vanish);
      return;
    }
    // perseguição
    const speed = sc.stats.moveSpeed * OBSERVER.chaseSpeed * (t < this.chaseEnd - OBSERVER.chaseTime + 0.8 ? 0.3 : 1);
    if (d > 1) {
      img.x += ((p.x - img.x) / d) * speed * dt;
      img.y += ((p.y - img.y) / d) * speed * dt;
    }
    img.flipX = p.x < img.x;
    this.frame(d < 50 ? 'attack' : Math.floor(t * 5) % 2 ? 'walk_a' : 'walk_b');
    this.drawVeil(0.55 + 0.1 * Math.sin(t * 2));
    if (d < 16) this.caught();
    else if (t >= this.chaseEnd) this.escaped();
  }

  private begin() {
    const sc = this.sc;
    const save = loadSave();
    save.observer = save.observer ?? { seen: 0, chased: 0, escaped: 0 };
    save.observer.seen++;
    writeSave(save);
    this.img = sc.add.image(0, 0, 'atlas', frameName('observer', 0)).setOrigin(0.5, 0.95).setAlpha(0);
    this.slots = slotsOf('observer') as Record<string, number>;
    this.shown = 0;
    hushMusic(0, 6);
    this.appear();
  }

  /** Aparece parada perto da borda da tela, cada vez mais perto. */
  private appear() {
    const sc = this.sc;
    const img = this.img!;
    if (this.shown >= OBSERVER.appearances) {
      this.end();
      return;
    }
    const k = OBSERVER.edge[Math.min(this.shown, OBSERVER.edge.length - 1)];
    const p = sc.player;
    // um ponto da borda longe da direção em que o herói anda (ele a vê de canto de olho)
    const away = Math.atan2(sc.facing.y, sc.facing.x) + Math.PI + Phaser.Math.FloatBetween(-1.4, 1.4);
    const hw = (sc.viewW / 2) * k;
    const hh = (sc.viewH / 2) * k;
    const c = Math.cos(away);
    const s = Math.sin(away);
    const m = Math.min(Math.abs(hw / (c || 1e-6)), Math.abs(hh / (s || 1e-6)));
    img.setPosition(p.x + c * m, p.y + s * m + 30).setVisible(true).setAlpha(0);
    this.frame('idle');
    this.shown++;
    this.phase = 'watch';
    this.until = sc.elapsed + OBSERVER.stay;
    this.nextTilt = sc.elapsed + 3;
  }

  private vanish(close: boolean) {
    const sc = this.sc;
    const img = this.img!;
    this.phase = 'gone';
    this.back = sc.elapsed + Phaser.Math.FloatBetween(OBSERVER.gap[0], OBSERVER.gap[1]);
    if (close) {
      // some num piscar, sem barulho
      sc.tweens.add({ targets: img, alpha: 0, scaleX: img.scaleX * 0.4, duration: 120, onComplete: () => img.setVisible(false).setScale(1) });
    } else {
      img.setVisible(false);
    }
  }

  private startChase() {
    const sc = this.sc;
    const save = loadSave();
    save.observer = save.observer ?? { seen: 0, chased: 0, escaped: 0 };
    save.observer.chased++;
    writeSave(save);
    this.phase = 'chase';
    this.chaseEnd = sc.elapsed + OBSERVER.chaseTime;
    this.img!.setAlpha(1).setVisible(true);
    hushMusic(0, 0.2);
    drone(true);
    sc.events.emit('scare', 'CORRA');
    vibrate([30, 60, 30]);
    this.veil = sc.add.graphics().setDepth(LAYER.overlay - 1);
  }

  /** Bordas escuras na perseguição. */
  private drawVeil(a: number) {
    const sc = this.sc;
    const g = this.veil;
    if (!g) return;
    const v = sc.cameras.main.worldView;
    g.clear();
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      const w = (v.width * 0.22 * (bands - i)) / bands;
      const h = (v.height * 0.16 * (bands - i)) / bands;
      g.fillStyle(0x05040a, (a / bands) * 1.4);
      g.fillRect(v.x, v.y, w, v.height);
      g.fillRect(v.right - w, v.y, w, v.height);
      g.fillRect(v.x, v.y, v.width, h);
      g.fillRect(v.x, v.bottom - h, v.width, h);
    }
  }

  private caught() {
    const sc = this.sc;
    const p = sc.player;
    // a tela "falha": escurece de uma vez, treme e o herói aparece longe; não mata
    sc.cameras.main.flash(380, 10, 8, 16);
    sc.cameras.main.shake(400, 0.02);
    sfx('hurt');
    vibrate([80, 40, 120]);
    sc.hp = Math.max(1, sc.hp - sc.stats.maxHp * OBSERVER.caughtDamage);
    sc.invulnUntil = sc.elapsed + 1.5;
    const a = Math.random() * Math.PI * 2;
    p.x += Math.cos(a) * 260;
    p.y += Math.sin(a) * 200;
    this.end();
  }

  private escaped() {
    const sc = this.sc;
    const img = this.img!;
    const save = loadSave();
    save.observer = save.observer ?? { seen: 0, chased: 0, escaped: 0 };
    save.observer.escaped++;
    writeSave(save);
    // para, inclina a cabeça e se desfaz devagar; deixa um presente para o baú do fim da partida
    this.frame('windup');
    sc.addChestItem(4);
    this.img = undefined;
    sc.tweens.add({ targets: img, alpha: 0, duration: 2200, onComplete: () => img.destroy() });
    this.end();
    sc.time.delayedCall(2400, () => sc.events.emit('announce', 'VOCÊ ESCAPOU... ALGO FICOU NO BAÚ DA PARTIDA'));
  }

  /** Fim do encontro: a música volta devagar. `quiet`: sem efeitos (reinício pelo DEV). */
  end(quiet = false) {
    if (this.phase === 'idle' && !this.img) return;
    this.img?.destroy();
    this.img = undefined;
    this.veil?.destroy();
    this.veil = undefined;
    drone(false);
    hushMusic(1, quiet ? 0.5 : 6);
    this.phase = 'done';
  }

  private frame(slot: string) {
    this.img?.setFrame(frameName('observer', this.slots[slot] ?? 0));
  }
}
