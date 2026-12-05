import { STARTING_DECK_IDS, SYMBOLS, SYMBOL_BY_ID, affectsSymbol, boostedAmount } from "./content";
import { findLineMatches } from "./model";
import type { Difficulty, EnemyDefinition, EnemyIntent, RunLength, RunSettings, SymbolDefinition } from "./types";

export const FINAL_FLOOR = 20;

export const LENGTHS: Record<RunLength, { label: string; floors: number; equivalentFloors: number; minutes: number }> = {
  short: { label: "Short", floors: 5, equivalentFloors: 9, minutes: 5 },
  long: { label: "Long", floors: FINAL_FLOOR, equivalentFloors: FINAL_FLOOR, minutes: 20 },
};

// Easy softens every enemy and hard toughens them, relative to the tuned curve.
export const DIFFICULTIES: Record<Difficulty, { label: string; enemyFactor: number }> = {
  easy: { label: "Easy", enemyFactor: 0.7 },
  hard: { label: "Hard", enemyFactor: 1.4 },
};

export const DEFAULT_SETTINGS: RunSettings = { difficulty: "hard", length: "long" };

export function finalFloorFor(settings: RunSettings): number {
  return LENGTHS[settings.length].floors;
}

/** How many "long-run floors" of growth one floor of this run is worth. */
export function paceFor(settings: RunSettings): number {
  const { floors, equivalentFloors } = LENGTHS[settings.length];
  return (equivalentFloors - 1) / (floors - 1);
}

/** Maps a floor of this run onto the long-run floor with the same expected strength. */
export function equivalentFloor(floor: number, settings: RunSettings): number {
  return Math.round(1 + (floor - 1) * paceFor(settings));
}


const BOARD_SIZE = 9;
const ACTIONS_PER_TURN = 2;
const SAMPLES_PER_FLOOR = 240;
const TURNS_PER_SAMPLE = 4;
// A virtual hero drafts about this many symbols and upgrades per floor travelled.
// Includes what the hero can typically afford in the shop.
const SYMBOLS_PER_FLOOR = 0.7;
const UPGRADES_PER_FLOOR = 0.5;
const HEALTH_PER_FLOOR = 1.5;
const STARTING_HEALTH = 20;

export type HeroPower = {
  floor: number;
  /** Median damage a virtual hero deals in one turn (2 actions, greedy play). */
  damage: number;
  /** Median block a virtual hero gains in one turn when it also attacks. */
  block: number;
  /** Expected maximum health of the virtual hero. */
  health: number;
};

type VirtualCard = { symbol: SymbolDefinition; upgrades: number; usesLeft: number | null };
type VirtualSlot = { card: VirtualCard; bonus: number; used: boolean; free: boolean };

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

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.min(index, Math.floor(random() * (index + 1)));
    [copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
  }
  return copy;
}

function median(values: number[]): number {
  // Mean of the middle fifth: a median that does not jump in whole-number steps.
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.slice(Math.floor(sorted.length * 0.4), Math.ceil(sorted.length * 0.6));
  return middle.reduce((sum, value) => sum + value, 0) / Math.max(1, middle.length);
}

// Neighbouring slots whose symbols the slot at `index` is allowed to affect.
function affectedNeighbors(board: (VirtualSlot | null)[], index: number): number[] {
  const source = board[index];
  if (!source) return [];
  return neighbors(index).filter((neighbor) => {
    const other = board[neighbor];
    return other !== null && other !== undefined && affectsSymbol(source.card.symbol, other.card.symbol);
  });
}

function neighbors(index: number): number[] {
  const row = Math.floor(index / 3);
  const column = index % 3;
  return [
    column > 0 ? index - 1 : -1,
    column < 2 ? index + 1 : -1,
    row > 0 ? index - 3 : -1,
    row < 2 ? index + 3 : -1,
  ].filter((value) => value >= 0);
}

/** Rough value of a symbol when drafted, in "damage points". */
export function draftScore(symbol: SymbolDefinition): number {
  let score = 0;
  for (const effect of symbol.effects) {
    switch (effect.kind) {
      case "damage":
        score += effect.amount;
        break;
      case "block":
        score += effect.amount * 0.6;
        break;
      case "gainActions":
        score += effect.amount * 3;
        break;
      case "boostAdjacent":
      case "boostAdjacentTurn":
        score += effect.amount * 2.5;
        break;
      case "heal":
        score += effect.amount * 0.3;
        break;
      case "maxHealth":
      case "maxBlock":
        score += effect.amount * 0.5;
        break;
      case "freeAdjacentTurn":
        score += 4;
        break;
      case "boostAdjacentAll":
        score += effect.amount * 3;
        break;
      case "gainGold":
        score += effect.amount * 0.8;
        break;
      case "reroll":
      case "destroyAdjacent":
        break;
    }
  }
  const uses = symbol.exhaustAfter;
  return uses === undefined ? score : score * Math.min(1, 0.5 + uses / 10);
}

function buildVirtualDeck(floor: number, random: () => number): VirtualCard[] {
  const make = (symbol: SymbolDefinition): VirtualCard => ({
    symbol,
    upgrades: 0,
    usesLeft: symbol.exhaustAfter ?? null,
  });
  const deck = STARTING_DECK_IDS.map((id) => {
    const symbol = SYMBOL_BY_ID.get(id);
    if (!symbol) throw new Error(`Unknown starting symbol: ${id}`);
    return make(symbol);
  });
  const picks = Math.round((floor - 1) * SYMBOLS_PER_FLOOR);
  for (let pick = 0; pick < picks; pick += 1) {
    const offers = shuffled(SYMBOLS, random).slice(0, 3);
    const best = offers.reduce((a, b) => (draftScore(b) > draftScore(a) ? b : a));
    deck.push(make(best));
  }
  const upgrades = Math.round((floor - 1) * UPGRADES_PER_FLOOR);
  for (let index = 0; index < upgrades; index += 1) {
    const card = deck[Math.min(deck.length - 1, Math.floor(random() * deck.length))];
    if (card) card.upgrades += 1;
  }
  return deck;
}

function slotValue(board: (VirtualSlot | null)[], index: number): number {
  const slot = board[index];
  if (!slot) return 0;
  let value = 0;
  for (const [effectIndex, effect] of slot.card.symbol.effects.entries()) {
    const amount = boostedAmount(slot.card.symbol, effectIndex, slot.card.upgrades + slot.bonus);
    switch (effect.kind) {
      case "damage":
        value += amount;
        break;
      case "block":
        value += amount * 0.5;
        break;
      case "gainActions":
        value += amount * 3;
        break;
      case "boostAdjacent":
      case "boostAdjacentAll":
      case "boostAdjacentTurn":
      case "freeAdjacentTurn": {
        const reachable = effect.kind === "freeAdjacentTurn" ? neighbors(index) : affectedNeighbors(board, index);
        const targets = reachable.filter((neighbor) => {
          const other = board[neighbor];
          return other && !other.used;
        }).length;
        if (effect.kind === "freeAdjacentTurn") value += targets * 2;
        else value += effect.amount * (effect.kind === "boostAdjacent" ? Math.min(1, targets) : targets) * 1.5;
        break;
      }
      default:
        break;
    }
  }
  return value;
}

function simulateTurn(
  deck: VirtualCard[],
  random: () => number,
): { damage: number; block: number } {
  const hand = shuffled(deck, random).slice(0, BOARD_SIZE);
  const positions = shuffled(Array.from({ length: BOARD_SIZE }, (_, index) => index), random);
  const board: (VirtualSlot | null)[] = Array.from({ length: BOARD_SIZE }, () => null);
  hand.forEach((card, index) => {
    const position = positions[index];
    if (position !== undefined) board[position] = { card, bonus: 0, used: false, free: false };
  });
  for (const match of findLineMatches(board.map((slot) => (slot ? { symbolId: slot.card.symbol.id } : null)))) {
    for (const cell of match.cells) {
      const slot = board[cell];
      if (slot) slot.bonus += match.length;
    }
  }
  let actions = ACTIONS_PER_TURN;
  let damage = 0;
  let block = 0;
  for (;;) {
    let bestIndex = -1;
    let bestScore = 0;
    board.forEach((slot, index) => {
      if (!slot || slot.used) return;
      const cost = slot.free ? 0 : slot.card.symbol.actionCost ?? 1;
      if (cost > actions) return;
      const value = slotValue(board, index);
      if (value <= 0) return;
      const score = cost === 0 ? value + 1000 : value;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });
    const slot = board[bestIndex];
    if (!slot) break;
    slot.used = true;
    actions -= slot.free ? 0 : slot.card.symbol.actionCost ?? 1;
    for (const [effectIndex, effect] of slot.card.symbol.effects.entries()) {
      const amount = boostedAmount(slot.card.symbol, effectIndex, slot.card.upgrades + slot.bonus);
      if (effect.kind === "damage") damage += amount;
      else if (effect.kind === "block") block += amount;
      else if (effect.kind === "gainActions") actions += amount;
      else if (effect.kind === "boostAdjacentTurn") {
        for (const neighbor of affectedNeighbors(board, bestIndex)) {
          const other = board[neighbor];
          if (other) other.bonus += amount;
        }
      } else if (effect.kind === "freeAdjacentTurn") {
        for (const neighbor of neighbors(bestIndex)) {
          const other = board[neighbor];
          if (other) other.free = true;
        }
      } else if (effect.kind === "boostAdjacentAll") {
        for (const neighbor of affectedNeighbors(board, bestIndex)) {
          const other = board[neighbor];
          if (other) other.card.upgrades += amount;
        }
      } else if (effect.kind === "boostAdjacent") {
        const target = affectedNeighbors(board, bestIndex)
          .map((neighbor) => board[neighbor])
          .filter((other): other is VirtualSlot => Boolean(other))
          .sort((a, b) => slotValue(board, board.indexOf(b)) - slotValue(board, board.indexOf(a)))[0];
        if (target) target.card.upgrades += amount;
      }
    }
    if (slot.card.usesLeft !== null) {
      slot.card.usesLeft -= 1;
      if (slot.card.usesLeft <= 0) deck.splice(deck.indexOf(slot.card), 1);
    }
  }
  return { damage, block };
}

const powerCache = new Map<number, HeroPower>();

/** Monte Carlo estimate of a typical hero's strength on a given floor (seeded, so deterministic). */
export function heroPower(floor: number): HeroPower {
  const cached = powerCache.get(floor);
  if (cached) return cached;
  const random = mulberry32(9001 + floor * 7919);
  const damages: number[] = [];
  const blocks: number[] = [];
  for (let sample = 0; sample < SAMPLES_PER_FLOOR; sample += 1) {
    const deck = buildVirtualDeck(floor, random);
    for (let turn = 0; turn < TURNS_PER_SAMPLE; turn += 1) {
      const result = simulateTurn(deck, random);
      damages.push(result.damage);
      blocks.push(result.block);
    }
  }
  const power: HeroPower = {
    floor,
    damage: median(damages),
    block: median(blocks),
    health: STARTING_HEALTH + HEALTH_PER_FLOOR * (floor - 1),
  };
  powerCache.set(floor, power);
  return power;
}

/** How much harder than the baseline a floor should feel, on top of hero growth. */
export function difficulty(floor: number): number {
  return 1.04 + 0.05 * (floor - 1);
}

/** Health multiplier for every enemy except the final boss. */
export const NON_BOSS_HEALTH_FACTOR = 1.5;

export type EnemyScale = { health: number; attack: number; support: number; floor: number };

export function enemyScale(
  floor: number,
  elite: boolean,
  boss: boolean,
  settings: RunSettings = DEFAULT_SETTINGS,
): EnemyScale {
  const long = equivalentFloor(floor, settings);
  const base = heroPower(1);
  const now = heroPower(long);
  const damageRatio = now.damage / Math.max(1, base.damage);
  const healthRatio = now.health / base.health;
  const tier = boss ? 1.1 : elite ? 1.05 : 1;
  const hard = difficulty(long) * tier * DIFFICULTIES[settings.difficulty].enemyFactor;
  return {
    health: damageRatio ** 0.8 * hard,
    attack: (damageRatio * healthRatio) ** 0.6 * hard,
    support: damageRatio ** 0.4 * hard,
    // Easy mode may soften enemies below their base stats; hard never does.
    floor: DIFFICULTIES[settings.difficulty].enemyFactor,
  };
}

export function scaleIntent(intent: EnemyIntent, scale: EnemyScale): EnemyIntent {
  switch (intent.kind) {
    case "attack":
      return { kind: "attack", amount: Math.max(Math.round(intent.amount * scale.floor), Math.round(intent.amount * scale.attack)) };
    case "charge":
      return { kind: "charge", amount: Math.max(Math.round(intent.amount * scale.floor), Math.round(intent.amount * scale.attack)) };
    case "block":
    case "heal":
      return { kind: intent.kind, amount: Math.max(Math.round(intent.amount * scale.floor), Math.round(intent.amount * scale.support)) };
    case "wait":
      return intent;
  }
}

export function scaledEnemy(
  definition: EnemyDefinition,
  floor: number,
  settings: RunSettings = DEFAULT_SETTINGS,
): { health: number; intents: EnemyIntent[] } {
  const boss = definition.rank === "boss";
  const scale = enemyScale(floor, definition.rank === "miniboss", boss, settings);
  // Normal enemies and minibosses are tougher so fights last long enough for charge to matter; the boss keeps its tuning.
  const toughness = boss ? 1 : NON_BOSS_HEALTH_FACTOR;
  // Charging first means every fight starts by building the enemy's damage bonus.
  const cycle = [...definition.intents].sort((a, b) => Number(b.kind === "charge") - Number(a.kind === "charge"));
  return {
    health: Math.max(
      Math.round(definition.health * scale.floor * toughness),
      Math.round(definition.health * scale.health * toughness),
    ),
    intents: cycle.map((intent) => scaleIntent(intent, scale)),
  };
}

const GOLD_PER_EXPECTED_TURN = 0.25;
/** Most gold a floor may pay outside the board, so coin symbols stay worth playing. */
export const MAX_FLOOR_GOLD = 3;

/** Turns a typical hero needs to beat an enemy, assuming it also has to out-heal or out-block some of the damage. */
export function expectedTurns(enemyHealth: number, floor: number, settings: RunSettings = DEFAULT_SETTINGS): number {
  const power = heroPower(equivalentFloor(floor, settings));
  return Math.max(1, (enemyHealth * 1.25) / Math.max(1, power.damage));
}

/** Gold paid for a win. It follows the expected battle length, so stalling a fight never pays more. */
export function battleGold(
  enemyHealth: number,
  floor: number,
  settings: RunSettings,
  elite: boolean,
): number {
  const turns = expectedTurns(enemyHealth, floor, settings);
  const base = Math.max(1, Math.round(turns * GOLD_PER_EXPECTED_TURN));
  return Math.min(MAX_FLOOR_GOLD, Math.round(base * (elite ? 1.5 : 1) * paceFor(settings)));
}
