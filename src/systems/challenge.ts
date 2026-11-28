// Desafio maldito do dia: modo livre (sem anúncio), igual para todos no mesmo dia. A data sorteia uma fase
// (mesmo ainda bloqueada: é a chance de espiar fases futuras) e duas maldições que mudam a partida. Dura
// 10 minutos, com os três chefes comprimidos nesse tempo. Não conta estrelas nem libera fases. A primeira
// vitória do dia rende ouro, um item Épico ou melhor e um Selo Maldito; a cada 5 selos, um item Mítico.
import { STAGES, type StageId } from '../data/stages';
import { WEAPONS, WEAPON_IDS } from '../data/weapons';
import { today } from '../data/missions';
import type { SaveData } from './save';
import { setRunOverride } from './dev';

export type CurseId = 'giants' | 'horde' | 'spells' | 'steel' | 'glass' | 'noheal' | 'haste' | 'dark' | 'plain';

export interface CurseDef {
  name: string;
  text: string;
  icon: string;
}

export const CURSES: Record<CurseId, CurseDef> = {
  giants: { name: 'Gigantes', text: 'Inimigos 50% maiores, com +60% de vida e um pouco mais lentos', icon: 'icon_skull' },
  horde: { name: 'Horda Dupla', text: 'O dobro de inimigos chegando', icon: 'icon_skull' },
  spells: { name: 'Só Feitiços', text: 'Só armas de magia aparecem nas cartas', icon: 'icon_book' },
  steel: { name: 'Só Aço', text: 'Só armas físicas (sem magia) aparecem nas cartas', icon: 'icon_sword' },
  glass: { name: 'Corpo de Vidro', text: 'Metade da vida, mas +50% de dano', icon: 'heart' },
  noheal: { name: 'Sem Cura', text: 'Nada recupera vida: sem regeneração, corações nem curas', icon: 'icon_cross' },
  haste: { name: 'Pressa', text: 'Inimigos 30% mais rápidos e você 10% mais rápido', icon: 'icon_boot' },
  dark: { name: 'Escuridão', text: 'Só dá para ver perto do herói', icon: 'icon_element' },
  plain: { name: 'Cartas Comuns', text: 'Uma carta a mais para escolher, mas todas comuns', icon: 'icon_dice' },
};

/** Maldições que não combinam entre si (as duas mexem nas armas). */
const CLASH: [CurseId, CurseId][] = [['spells', 'steel']];

/** Duração (min), ouro da vitória e quantos selos valem um item Mítico. */
export const CHALLENGE = { minutes: 10, gold: 400, sealsForMythic: 5 };

export interface Challenge {
  day: string;
  stage: StageId;
  curses: CurseId[];
}

/** Gerador com semente (o mesmo desafio para todos no mesmo dia). */
function seeded(text: string) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
}

export function challengeFor(day = today()): Challenge {
  const rnd = seeded(`desafio:${day}`);
  const stages = STAGES.filter((s) => s.playable);
  const stage = stages[Math.floor(rnd() * stages.length)].id;
  const ids = Object.keys(CURSES) as CurseId[];
  const curses: CurseId[] = [];
  while (curses.length < 2) {
    const c = ids[Math.floor(rnd() * ids.length)];
    if (curses.includes(c) || CLASH.some(([a, b]) => (a === c && curses.includes(b)) || (b === c && curses.includes(a)))) continue;
    curses.push(c);
  }
  return { day, stage, curses };
}

/** Armas que a maldição tira das cartas (chaves do sorteio de cartas: `w:<id>`). */
export function bannedWeapons(c: Challenge): string[] {
  const spell = (id: (typeof WEAPON_IDS)[number]) => WEAPONS[id].tags.includes('spell');
  if (c.curses.includes('spells')) return WEAPON_IDS.filter((id) => !spell(id)).map((id) => `w:${id}`);
  if (c.curses.includes('steel')) return WEAPON_IDS.filter(spell).map((id) => `w:${id}`);
  return [];
}

export interface ChallengeState {
  /** dia da última vitória, selos e a sequência de dias seguidos vencendo */
  wonDay?: string;
  seals: number;
  streak: number;
  /** melhor tempo no desafio de hoje (s) */
  bestDay?: string;
  best: number;
}

export function challengeState(save: SaveData): ChallengeState {
  save.challenge ??= { seals: 0, streak: 0, best: 0 };
  return save.challenge;
}

/** Desafio esperando a partida começar (a GameScene pega com takeChallenge). */
let pending: Challenge | null = null;

export function startChallenge(c: Challenge) {
  pending = c;
  setRunOverride(CHALLENGE.minutes);
}

export function takeChallenge(): Challenge | null {
  const c = pending;
  pending = null;
  if (!c) setRunOverride(null);
  return c;
}

/** Ontem (para a sequência de dias seguidos). */
export function yesterday(day = today()) {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return today(d);
}
