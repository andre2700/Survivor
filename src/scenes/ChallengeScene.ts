// Tela do desafio maldito do dia: a fase sorteada, as duas maldições, o prêmio da primeira vitória do dia,
// os Selos Malditos (a cada 5, um item Mítico), a sequência de dias e o recorde de hoje. Jogar é livre.
import Phaser from 'phaser';
import { VIEW, setupCamera } from '../ui/view';
import { FONT, button, goldTitle, panel, px, text } from '../ui/theme';
import { CHALLENGE, CURSES, challengeFor, challengeState, startChallenge } from '../systems/challenge';
import { STAGES, getStage } from '../data/stages';
import { loadSave, writeSave } from '../systems/save';
import { formatNumber } from '../core/format';
import { formatTime } from './HudScene';
import { sfx } from '../systems/sfx';
import { fitText } from './OverlayScenes';

export class ChallengeScene extends Phaser.Scene {
  constructor() {
    super('Challenge');
  }

  create() {
    setupCamera(this);
    const { width, height } = VIEW;
    const c = challengeFor();
    const stage = getStage(c.stage);
    const save = loadSave();
    const st = challengeState(save);
    writeSave(save);
    const wonToday = st.wonDay === c.day;
    const best = st.bestDay === c.day ? st.best : 0;

    // fundo: a cor da fase, escurecida, com uma névoa roxa
    this.add.rectangle(-VIEW.bleed, 0, VIEW.screenWidth, height, 0x0b0a14).setOrigin(0);
    this.add.rectangle(-VIEW.bleed, 0, VIEW.screenWidth, height, stage.color, 0.12).setOrigin(0);
    const mist = this.add.image(width / 2, 120, 'glow').setTint(0x8a3aff).setBlendMode(Phaser.BlendModes.ADD).setScale(9, 5).setAlpha(0.35);
    this.tweens.add({ targets: mist, alpha: 0.15, duration: 2200, yoyo: true, repeat: -1 });

    goldTitle(this, width / 2, 44, 'DESAFIO MALDITO', 30);
    text(this, width / 2, 74, `Desafio do dia ${c.day.split('-').reverse().join('/')} · o mesmo para todos`, 11, '#c8b8ff');

    // fase
    const cw = Math.min(width - 28, 380);
    let y = 120;
    panel(this, width / 2, y, cw, 58, 'ui_card_2');
    text(this, width / 2, y - 10, stage.name.toUpperCase(), 18, '#ffffff', { bold: true, strokeThickness: 4 });
    text(this, width / 2, y + 14, `${stage.subtitle} · ${CHALLENGE.minutes} minutos · 3 chefes`, 11, '#e4d4ff');
    y += 52;

    // maldições
    text(this, width / 2, y, 'MALDIÇÕES', 13, '#ff8a9a', { bold: true });
    y += 16;
    for (const id of c.curses) {
      const def = CURSES[id];
      const h = 58;
      panel(this, width / 2, y + h / 2, cw, h, 'ui_panel_dark');
      this.add.image(-cw / 2 + width / 2 + 30, y + h / 2, def.icon).setScale(1.6).setTint(0xff9ab0);
      const left = width / 2 - cw / 2 + 56;
      this.add.text(left, y + 9, def.name, { fontFamily: FONT, fontSize: px(15), fontStyle: 'bold', color: '#ffb0c0', stroke: '#0b0a14', strokeThickness: 3 });
      const d = this.add.text(left, y + 30, def.text, { fontFamily: FONT, fontSize: px(11), color: '#dfe3f5', wordWrap: { width: cw - 70 } });
      fitText(d, cw - 70, 22, 8);
      y += h + 6;
    }
    y += 8;

    // prêmio e progresso
    const ph = 118;
    panel(this, width / 2, y + ph / 2, cw, ph, 'ui_card_3');
    text(this, width / 2, y + 16, wonToday ? '✓ VENCIDO HOJE' : 'PRIMEIRA VITÓRIA DO DIA', 14, wonToday ? '#8cf08a' : '#fff0a0', { bold: true, strokeThickness: 3 });
    const gold = Math.round(CHALLENGE.gold * (1 + Math.max(0, STAGES.findIndex((s) => s.id === c.stage)) * 0.25));
    text(this, width / 2, y + 40, wonToday ? 'Volte amanhã para um desafio novo (pode jogar de novo, sem prêmio)' : `+${formatNumber(gold)} de ouro · item Épico ou melhor · 1 Selo Maldito`, 11, '#ffffff', { wrap: cw - 30 });
    // selos: barra até o próximo Mítico
    const k = st.seals % CHALLENGE.sealsForMythic;
    const bw = cw - 60;
    const bx = width / 2 - bw / 2;
    const g = this.add.graphics();
    for (let i = 0; i < CHALLENGE.sealsForMythic; i++) {
      const sx = bx + (bw / CHALLENGE.sealsForMythic) * (i + 0.5);
      g.fillStyle(i < k ? 0xb060ff : 0x2a1a3a, 1).fillCircle(sx, y + 70, 9);
      g.lineStyle(2, 0xe4c4ff, 1).strokeCircle(sx, y + 70, 9);
    }
    text(this, width / 2, y + 92, `Selos Malditos: ${st.seals} · a cada ${CHALLENGE.sealsForMythic}, um item MÍTICO`, 11, '#e4c4ff', { bold: true });
    y += ph + 10;
    const info = [`Dias seguidos: ${st.streak}`, best ? `Seu recorde hoje: ${formatTime(best)}` : 'Ainda não jogou hoje'];
    text(this, width / 2, y + 6, info.join(' · '), 11, '#b8bdd8');

    const play = button(this, width / 2, height - 92, 'ENFRENTAR', () => {
      sfx('boss');
      startChallenge(c);
      this.cameras.main.fadeOut(300, 10, 4, 20);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Game'));
    }, { width: 230, height: 50, size: 20, variant: 'purple' });
    this.tweens.add({ targets: play, scale: 1.04, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    button(this, width / 2, height - 36, 'VOLTAR', () => {
      sfx('select');
      this.scene.start('Menu');
    }, { width: 200, height: 38, size: 14 });
  }
}
