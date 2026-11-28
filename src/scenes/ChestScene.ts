// Abertura do baú (a partida fica pausada): o baú treme, abre com um feixe de luz na cor dele e os
// prêmios saem voando para os cartões, com os ícones girando como uma roleta até parar no prêmio.
// Tocar na tela durante a abertura mostra tudo de uma vez; CONTINUAR volta à partida.
import Phaser from 'phaser';
import { VIEW, setupCamera } from '../ui/view';
import { FONT, button, goldTitle, panel, px, text } from '../ui/theme';
import { CHEST_TIERS, FRENZY, type ChestPrize } from '../systems/chests';
import { RARITIES } from '../systems/upgrades';
import { RARITIES as ITEM_RARITIES } from '../data/items';
import { WEAPONS, WEAPON_IDS } from '../data/weapons';
import { formatNumber } from '../core/format';
import { sfx } from '../systems/sfx';
import { vibrate } from '../systems/settings';
import { dim, fitText, rays } from './OverlayScenes';
import type { GameScene } from './GameScene';

interface Card {
  title: string;
  tag: string;
  tagColor: string;
  text: string;
  icon: string;
  /** cor do ícone (o item guardado usa a cor da raridade) */
  tint?: number;
  /** moldura do cartão (ui_card_0 a 3) */
  frame: string;
  /** prêmio especial: brilho atrás do ícone */
  shine?: number;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

function cardOf(p: ChestPrize): Card {
  switch (p.kind) {
    case 'upgrade': {
      const r = RARITIES[p.opt.rarity];
      return {
        title: p.info.title, tag: p.info.tag, tagColor: r.text, text: p.info.text, icon: p.info.icon,
        frame: `ui_card_${p.opt.rarity}`, shine: p.opt.rarity >= 2 ? r.color : undefined,
      };
    }
    case 'gold':
      return { title: 'Chuva de Moedas', tag: 'TESOURO', tagColor: '#ffd86a', text: `+${formatNumber(p.amount)} de ouro`, icon: 'coin', frame: 'ui_card_3', shine: 0xffd86a };
    case 'heal':
      return { title: 'Vida Cheia', tag: 'CURA', tagColor: '#8cf08a', text: 'Recupera toda a vida', icon: 'heart', frame: 'ui_card_0' };
    case 'frenzy':
      return {
        title: 'Frenesi', tag: 'PODER', tagColor: '#ff7a4a', text: `${FRENZY.time} s com muito mais dano, ataque e velocidade`,
        icon: 'icon_fire', frame: 'ui_card_2', shine: 0xff6a3a,
      };
    case 'magnet':
      return { title: 'Ímã Gigante', tag: 'AJUDA', tagColor: '#7fc4ff', text: 'Puxa todas as gemas do mapa', icon: 'icon_magnet', frame: 'ui_card_1' };
    case 'item': {
      const r = ITEM_RARITIES[p.rarity];
      return {
        title: 'Item Guardado', tag: r.name.toUpperCase(), tagColor: hex(r.color), text: 'Um item a mais no baú do fim da partida',
        icon: 'icon_star', tint: r.color, frame: 'ui_card_2', shine: r.color,
      };
    }
  }
}

/** Ícones que passam na roleta antes de parar no prêmio. */
const ROULETTE = [...WEAPON_IDS.map((w) => WEAPONS[w].icon), 'coin', 'heart', 'icon_fire', 'icon_magnet', 'icon_star', 'icon_potion', 'icon_book', 'icon_boot'];

export class ChestScene extends Phaser.Scene {
  private finished = false;
  private skip?: () => void;

  constructor() {
    super('Chest');
  }

  create() {
    setupCamera(this);
    this.finished = false;
    const game = this.scene.get('Game') as GameScene;
    const open = game.chestOpen;
    if (!open) {
      game.closeChest();
      return;
    }
    const tier = CHEST_TIERS[open.tier];
    const cards = open.prizes.map(cardOf);
    const { width, height } = VIEW;
    const many = cards.length > 1;
    dim(this, 0.8);

    const title = goldTitle(this, width / 2, 40, tier.name.toUpperCase(), 26).setAlpha(0);
    this.tweens.add({ targets: title, alpha: 1, scale: { from: 1.4, to: 1 }, duration: 260, ease: 'Back.Out' });

    // baú e luz
    const cy = many ? Math.min(150, height * 0.22) : height * 0.32;
    const beam = this.add.image(width / 2, cy - 10, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(tier.color).setAlpha(0).setScale(3, 3);
    const ray = rays(this, width / 2, cy, tier.color).setAlpha(0);
    const scale = many ? 2.2 : 2.8;
    const chest = this.add.image(width / 2, cy + 24, tier.closed).setOrigin(0.5, 0.9).setScale(0);
    this.tweens.add({ targets: chest, scale, duration: 280, ease: 'Back.Out' });

    // cartões: um grande no meio (madeira) ou uma lista (prata e ouro)
    const cardW = width - 32;
    const top = cy + 54;
    const bottom = height - 64;
    const gap = 6;
    const cardH = many ? Math.min(78, Math.floor((bottom - top - gap * (cards.length - 1)) / cards.length)) : 104;
    const slotY = (i: number) => (many ? top + i * (cardH + gap) + cardH / 2 : top + 30 + cardH / 2);

    const timers: Phaser.Time.TimerEvent[] = [];
    const built: { c: Phaser.GameObjects.Container; land: () => void }[] = [];
    const later = (ms: number, fn: () => void) => timers.push(this.time.delayedCall(ms, fn));

    // 1) treme cada vez mais forte
    const shakes = [0, 170, 320, 450, 560, 650];
    shakes.forEach((t, i) => later(300 + t, () => {
      const a = 5 + i * 1.6;
      this.tweens.add({ targets: chest, angle: { from: -a, to: a }, duration: 60, yoyo: true, ease: 'Sine.InOut', onComplete: () => chest.setAngle(0) });
      this.tweens.add({ targets: chest, y: cy + 24 - 3 - i, duration: 60, yoyo: true });
      if (i % 2 === 0) sfx('pickup');
    }));

    // 2) abre: clarão, feixe de luz e moedas voando
    const OPEN_AT = 1050;
    const openChest = () => {
      chest.setTexture(tier.open).setAngle(0).setY(cy + 24).setScale(scale * 0.82);
      this.tweens.add({ targets: chest, scaleY: { from: scale * 0.7, to: scale * 0.82 }, duration: 220, ease: 'Back.Out' });
      this.cameras.main.flash(220, 255, 250, 220);
      beam.setAlpha(0.9);
      this.tweens.add({ targets: beam, alpha: 0.45, scaleX: 2.2, scaleY: 4.2, duration: 500, ease: 'Quad.Out' });
      ray.setAlpha(0.25);
      sfx('chest');
      vibrate(30);
      for (let i = 0; i < 14; i++) {
        const coin = this.add.image(width / 2, cy, 'coin').setScale(1.4);
        const a = -Math.PI / 2 + Phaser.Math.FloatBetween(-1.1, 1.1);
        const d = Phaser.Math.Between(50, 120);
        this.tweens.add({
          targets: coin, x: width / 2 + Math.cos(a) * d, y: cy + Math.sin(a) * d + 40, alpha: 0, angle: Phaser.Math.Between(-200, 200),
          duration: 700, ease: 'Quad.Out', onComplete: () => coin.destroy(),
        });
      }
    };
    later(OPEN_AT, openChest);

    // 3) os prêmios saem do baú um a um; o ícone gira como roleta e para no prêmio
    cards.forEach((card, i) => {
      const c = this.add.container(width / 2, cy).setScale(0.15).setAlpha(0);
      const bg = panel(this, 0, 0, cardW, cardH, card.frame);
      const slot = Math.min(56, cardH - 16);
      const sx = -cardW / 2 + 10 + slot / 2;
      const slotBg = panel(this, sx, 0, slot, slot, 'ui_slot');
      const icon = this.add.image(sx, 0, ROULETTE[i % ROULETTE.length]).setScale(slot >= 44 ? 2 : 1.5);
      const left = sx + slot / 2 + 10;
      const textW = cardW / 2 - left - 10;
      const big = !many;
      const t = this.add.text(left, -cardH / 2 + 7, card.title, { fontFamily: FONT, fontSize: px(big ? 18 : 15), fontStyle: 'bold', color: '#ffffff', stroke: '#0b0a14', strokeThickness: 3 });
      fitText(t, textW, 22, 10);
      const tag = this.add.text(left, -cardH / 2 + (big ? 30 : 25), card.tag, { fontFamily: FONT, fontSize: px(big ? 13 : 11), fontStyle: 'bold', color: card.tagColor, stroke: '#0b0a14', strokeThickness: 2 });
      fitText(tag, textW, 16, 8);
      const descTop = -cardH / 2 + (big ? 50 : 40);
      const desc = this.add.text(left, descTop, card.text, { fontFamily: FONT, fontSize: px(big ? 13 : 11), color: '#dfe3f5', wordWrap: { width: textW } });
      fitText(desc, textW, cardH / 2 - descTop - 4, 8);
      const info = [t, tag, desc];
      info.forEach((o) => o.setAlpha(0));
      c.add([bg, slotBg, icon, ...info]);
      let shine: Phaser.GameObjects.Image | undefined;
      if (card.shine !== undefined) {
        shine = this.add.image(sx, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(card.shine).setScale(2.4).setAlpha(0);
        c.addAt(shine, 1);
      }
      let spin: Phaser.Time.TimerEvent | undefined;
      let landed = false;
      const land = () => {
        if (landed) return;
        landed = true;
        spin?.remove();
        this.tweens.killTweensOf(c);
        c.setPosition(width / 2, slotY(i)).setScale(1).setAlpha(1);
        icon.setTexture(card.icon).clearTint();
        if (card.tint !== undefined) icon.setTint(card.tint);
        this.tweens.add({ targets: icon, scale: { from: icon.scale * 1.6, to: icon.scale }, duration: 220, ease: 'Back.Out' });
        info.forEach((o) => o.setAlpha(1));
        if (shine) {
          shine.setAlpha(0.6);
          this.tweens.add({ targets: shine, alpha: 0.15, duration: 700, yoyo: true, repeat: -1 });
        }
      };
      built.push({ c, land });
      const start = OPEN_AT + 250 + i * (many ? 420 : 0);
      later(start, () => {
        c.setAlpha(1);
        let k = i;
        spin = this.time.addEvent({ delay: 70, loop: true, callback: () => icon.setTexture(ROULETTE[k++ % ROULETTE.length]) });
        this.tweens.add({ targets: c, x: width / 2, y: slotY(i), scale: 1, duration: many ? 380 : 700, ease: 'Back.Out' });
      });
      later(start + (many ? 420 : 1100), () => {
        land();
        sfx(card.shine !== undefined ? 'levelup' : 'coin');
      });
    });

    // 4) CONTINUAR
    const finish = () => {
      if (this.finished) return;
      this.finished = true;
      this.children.getByName('hint')?.destroy();
      for (const t of timers) t.remove();
      if (chest.texture.key !== tier.open) openChest();
      for (const b of built) b.land();
      const btn = button(this, width / 2, height - 34, 'CONTINUAR', () => {
        sfx('select');
        game.closeChest();
      }, { width: 200, height: 40, size: 16, variant: 'primary' });
      btn.setAlpha(0);
      this.tweens.add({ targets: btn, alpha: 1, duration: 200 });
    };
    this.skip = finish;
    const last = OPEN_AT + 250 + (cards.length - 1) * (many ? 420 : 0) + (many ? 420 : 1100);
    later(last + 250, finish);
    text(this, width / 2, height - 14, 'Toque para ver tudo', 10, '#8a8fb0').setAlpha(0.8).setName('hint');
    this.input.on('pointerup', () => {
      if (!this.finished) this.skip?.();
    });
  }
}
