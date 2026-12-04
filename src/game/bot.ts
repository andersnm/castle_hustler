import { DEFAULT_SETTINGS, draftScore } from "./balance";
import {
  buyShopSymbol,
  buyShopUpgrade,
  slotCost,
  validTargets,
  endTurn,
  chooseRewardKind,
  finishCardUpgrade,
  needsTarget,
  selectReward,
  selectStat,
  selectUpgrade,
  startRun,
  symbolForCard,
  useSlot,
} from "./model";
import { SYMBOL_BY_ID, boostedAmount } from "./content";
import type { GameState, RunSettings } from "./types";

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function symbolForId(id: string) {
  const symbol = SYMBOL_BY_ID.get(id);
  if (!symbol) throw new Error(`Unknown symbol: ${id}`);
  return symbol;
}

function incomingAttack(state: GameState): number {
  const enemy = state.enemy;
  if (!enemy) return 0;
  const intent = enemy.intents[state.turn % enemy.intents.length];
  return intent?.kind === "attack" ? intent.amount + enemy.charge : 0;
}

function bestSlot(state: GameState): { index: number; target?: number } {
  const threatened = incomingAttack(state) > state.hero.block;
  let best = -1;
  let bestTarget: number | undefined;
  let bestScore = 0;
  state.board.forEach((slot, index) => {
    if (!slot) return;
    const card = state.deck.find((candidate) => candidate.id === slot.cardId);
    if (!card) return;
    const symbol = symbolForCard(card);
    if (symbol.effects.some((effect) => effect.kind === "destroyAdjacent")) return;
    let target: number | undefined;
    if (needsTarget(symbol)) {
      target = validTargets(state, index)[0];
      if (target === undefined) return;
    }
    const cost = slotCost(slot, symbol);
    if (cost > state.actions) return;
    let score = 0;
    for (const [effectIndex, effect] of symbol.effects.entries()) {
      const amount = boostedAmount(symbol, effectIndex, card.upgrades + slot.bonus);
      if (effect.kind === "damage") score += amount;
      else if (effect.kind === "gainGold") score += threatened ? 0.2 : amount * 1.1;
      else if (effect.kind === "boostAdjacentAll") score += amount * 2;
      else if (effect.kind === "block") score += amount * (threatened ? 1 : 0.4);
      else if (effect.kind === "heal") score += state.hero.health < state.hero.maxHealth ? amount * 0.5 : 0;
      else if (effect.kind === "gainActions") score += amount * 3;
      else if (effect.kind === "maxHealth" || effect.kind === "maxBlock") score += 1;
      else if (effect.kind === "boostAdjacent" || effect.kind === "boostAdjacentTurn") score += amount * 3;
      else if (effect.kind === "freeAdjacentTurn") score += 4;
    }
    if (score <= 0) return;
    if (cost === 0) score += 1000;
    if (score > bestScore) {
      bestScore = score;
      best = index;
      bestTarget = target;
    }
  });
  return { index: best, target: bestTarget };
}

export type RunResult = { won: boolean; floor: number; deck: number; gold: number };

/** Plays a whole run with a simple greedy bot. Used to sanity-check the difficulty curve. */
// Spends gold the way a human would between plays: upgrade the best symbol on the board, then buy good offers.
function shop(state: GameState, random: () => number): void {
  for (let guard = 0; guard < 12; guard += 1) {
    let bought = false;
    let best = -1;
    let bestScore = -1;
    state.board.forEach((slot, index) => {
      const card = slot ? state.deck.find((candidate) => candidate.id === slot.cardId) : undefined;
      if (!card) return;
      const score = draftScore(symbolForCard(card));
      if (score > bestScore) {
        bestScore = score;
        best = index;
      }
    });
    if (best >= 0 && state.gold >= state.shop.upgradePrice && buyShopUpgrade(state, best)) bought = true;
    const offers = [
      ...state.shop.potions.map((item, index) => ({ item, target: { slot: "potion", index } as const })),
      ...state.shop.utility.map((item, index) => ({ item, target: { slot: "utility", index } as const })),
    ];
    for (const { item, target } of offers) {
      if (!item || item.price > state.gold) continue;
      if (draftScore(symbolForId(item.symbolId)) > 1.5 && buyShopSymbol(state, target, random).bought) bought = true;
    }
    if (!bought) return;
  }
}
export function simulateRun(seed: number, settings: RunSettings = DEFAULT_SETTINGS): RunResult {
  const random = mulberry32(seed);
  const state = startRun(random, settings);
  for (let guard = 0; guard < 20000; guard += 1) {
    switch (state.screen) {
      case "combat": {
        shop(state, random);
        const { index, target } = bestSlot(state);
        if (index >= 0) useSlot(state, index, random, target);
        else endTurn(state, random);
        break;
      }
      case "battleReward": {
        const best = state.rewardOptions.reduce((a, b) => (draftScore(b) > draftScore(a) ? b : a));
        selectReward(state, best.id, random);
        break;
      }
      case "rewardChoice": {
        const hurt = state.hero.health < state.hero.maxHealth * 0.5;
        chooseRewardKind(state, hurt ? "stat" : state.floor % 2 === 0 ? "upgrade" : "symbol", random);
        break;
      }
      case "statReward":
        selectStat(state, state.hero.health < state.hero.maxHealth * 0.7 ? "health" : "block", random);
        break;
      case "upgradePick": {
        const best = state.upgradeOptions
          .map((id) => state.deck.find((card) => card.id === id))
          .filter((card): card is NonNullable<typeof card> => Boolean(card))
          .sort((a, b) => draftScore(symbolForCard(b)) - draftScore(symbolForCard(a)))[0];
        if (best) selectUpgrade(state, best.id);
        break;
      }      case "upgradeReveal":
        finishCardUpgrade(state, random);
        break;
      case "victory":
        return { won: true, floor: state.floor, deck: state.deck.length, gold: state.gold };
      case "defeat":
        return { won: false, floor: state.floor, deck: state.deck.length, gold: state.gold };
      case "menu":
        return { won: false, floor: state.floor, deck: state.deck.length, gold: state.gold };
    }
  }
  return { won: false, floor: state.floor, deck: state.deck.length, gold: state.gold };
}
