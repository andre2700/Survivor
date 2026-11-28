// Baús da partida: madeira (1 prêmio), prata (3) e ouro (5). Ao abrir, o jogo pausa e mostra a abertura
// (ChestScene); os prêmios são sorteados aqui. Arma +1 nível é o mais comum; também podem sair arma nova,
// carta de atributo, chuva de moedas, vida cheia, frenesi (dano e velocidade por alguns segundos), ímã de
// gemas e um item guardado para o baú do fim da partida. Raramente o baú é um mímico.
import { WEAPON_IDS, type WeaponId } from '../data/weapons';
import { STAT_CARDS } from '../data/cards';
import { RARITIES as ITEM_RARITIES, rollRarity as rollItemRarity } from '../data/items';
import { RARITIES, describeOption, rollRarity, type Loadout, type OptionInfo, type UpgradeOption } from './upgrades';

export type ChestTier = 0 | 1 | 2;

export const CHEST_TIERS = [
  { name: 'Baú de Madeira', prizes: 1, closed: 'chest', open: 'chest_open', color: 0xffd86a, card: 'ui_card_0' },
  { name: 'Baú de Prata', prizes: 3, closed: 'chest_silver', open: 'chest_silver_open', color: 0x9fd8ff, card: 'ui_card_1' },
  { name: 'Baú de Ouro', prizes: 5, closed: 'chest_gold', open: 'chest_gold_open', color: 0xffc040, card: 'ui_card_3' },
] as const;

/** Chance de cada baú (madeira, prata, ouro) antes da Sorte; a Sorte puxa para os melhores. */
const TIER_WEIGHTS = [72, 23, 5];
/** Chance de um baú comum do mapa ser um mímico (nunca nos 90 s iniciais nem no baú de chefe). */
export const MIMIC = { chance: 0.06, after: 90, hp: 2.2 };
/** Frenesi: segundos e bônus (dano e velocidade de ataque somados, velocidade de movimento em %). */
export const FRENZY = { time: 12, power: 0.6, attackSpeed: 0.6, moveSpeed: 0.2 };

export type ChestPrize =
  /** arma ou carta: `info` é o texto da carta no momento do sorteio ("NV 4>5") */
  | { kind: 'upgrade'; opt: UpgradeOption; info: OptionInfo }
  | { kind: 'gold'; amount: number }
  | { kind: 'heal' }
  | { kind: 'frenzy' }
  | { kind: 'magnet' }
  /** item de raridade `rarity` entregue no baú do fim da partida */
  | { kind: 'item'; rarity: number };

export function rollTier(luck: number, min: ChestTier = 0, rnd = Math.random): ChestTier {
  const shift = 1 + Math.max(0, luck) / 100;
  const w = TIER_WEIGHTS.map((v, i) => (i < min ? 0 : v * Math.pow(shift, i)));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r < 0) return i as ChestTier;
  }
  return 2;
}

export interface ChestContext {
  loadout: Loadout;
  luck: number;
  /** vida abaixo do máximo (sem isso a cura não sai) */
  hurt: boolean;
  /** fase (0 = primeira) e dificuldade: melhoram o item guardado */
  stage: number;
  tier: number;
}

type Kind = ChestPrize['kind'] | 'weapon' | 'newWeapon' | 'stat';

/** Peso de cada tipo de prêmio. Os únicos (cura, frenesi, ímã, item) saem no máximo uma vez por baú. */
const WEIGHTS: Record<Kind, number> = {
  weapon: 48, newWeapon: 8, stat: 14, gold: 11, heal: 6, frenzy: 6, magnet: 4, item: 3, upgrade: 0,
};
const ONCE = new Set<Kind>(['gold', 'heal', 'frenzy', 'magnet', 'item', 'newWeapon']);

/**
 * Sorteia os prêmios do baú. Armas e cartas já entram em `ctx.loadout` na ordem (o 2º prêmio da mesma
 * arma mostra o nível seguinte); o resto o jogo aplica ao fechar a abertura.
 */
export function rollChest(chestTier: ChestTier, ctx: ChestContext, rnd = Math.random): ChestPrize[] {
  const n = CHEST_TIERS[chestTier].prizes;
  const used = new Set<Kind>();
  const out: ChestPrize[] = [];
  // baús melhores trazem cartas mais raras
  const luck = ctx.luck + chestTier * 40;
  for (let i = 0; i < n; i++) {
    const owned = WEAPON_IDS.filter((w) => (ctx.loadout.weapons[w] ?? 0) > 0);
    const missing = WEAPON_IDS.filter((w) => !(ctx.loadout.weapons[w] ?? 0));
    const ok = (k: Kind) => {
      if (ONCE.has(k) && used.has(k)) return false;
      if (k === 'weapon') return owned.length > 0;
      if (k === 'newWeapon') return missing.length > 0;
      if (k === 'heal') return ctx.hurt;
      if (k === 'item') return chestTier > 0;
      return k !== 'upgrade';
    };
    // o primeiro prêmio é sempre uma arma que você já tem (o que todo mundo espera de um baú)
    const kinds = (Object.keys(WEIGHTS) as Kind[]).filter(ok);
    let kind: Kind = i === 0 && owned.length ? 'weapon' : kinds[kinds.length - 1];
    if (!(i === 0 && owned.length)) {
      let r = rnd() * kinds.reduce((s, k) => s + WEIGHTS[k], 0);
      for (const k of kinds) {
        r -= WEIGHTS[k];
        if (r < 0) {
          kind = k;
          break;
        }
      }
    }
    used.add(kind);
    if (kind === 'weapon' || kind === 'newWeapon') {
      const list: WeaponId[] = kind === 'weapon' ? owned : missing;
      const id = list[Math.floor(rnd() * list.length)];
      // arma que você tem: +1 nível no baú de madeira; nos melhores a raridade pode subir mais
      const opt: UpgradeOption = { kind: 'weapon', id, rarity: kind === 'newWeapon' || chestTier === 0 ? 0 : rollRarity(luck, rnd) };
      out.push({ kind: 'upgrade', opt, info: describeOption(opt, ctx.loadout) });
      apply(ctx.loadout, opt);
    } else if (kind === 'stat') {
      // a Maldição não é presente
      const cards = STAT_CARDS.filter((c) => c.stat !== 'curse');
      const card = cards[Math.floor(rnd() * cards.length)];
      const opt: UpgradeOption = { kind: 'stat', stat: card.stat, rarity: rollRarity(luck, rnd) };
      out.push({ kind: 'upgrade', opt, info: describeOption(opt, ctx.loadout) });
      apply(ctx.loadout, opt);
    } else if (kind === 'gold') {
      out.push({ kind: 'gold', amount: [30, 70, 150][chestTier] });
    } else if (kind === 'item') {
      const bonus = ctx.stage * 0.08 + ctx.tier * 0.15 + chestTier * 0.4;
      out.push({ kind: 'item', rarity: Math.min(ITEM_RARITIES.length - 1, rollItemRarity(ctx.luck, bonus, chestTier === 2 ? 2 : 1, rnd)) });
    } else {
      out.push({ kind } as ChestPrize);
    }
  }
  return out;
}

function apply(loadout: Loadout, opt: UpgradeOption) {
  const m = RARITIES[opt.rarity].mult;
  if (opt.kind === 'weapon') loadout.weapons[opt.id] = (loadout.weapons[opt.id] ?? 0) + m;
  else if (opt.kind === 'stat') loadout.stats[opt.stat] = (loadout.stats[opt.stat] ?? 0) + m;
}
