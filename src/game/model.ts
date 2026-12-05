import { ENEMIES, STARTING_DECK_IDS, SYMBOLS, SYMBOL_BY_ID, affectsSymbol, boostedAmount, drawWeight, STAT_POTION_KINDS, UTILITY_CLASSES } from "./content";
import {
  DEFAULT_SETTINGS,
  FINAL_FLOOR,
  battleGold,
  equivalentFloor,
  finalFloorFor,
  scaledEnemy,
} from "./balance";
import type {
  CardInstance,
  BoardCard,
  EnemyDefinition,
  EnemyIntent,
  EnemyRank,
  EnemyState,
  GameState,
  RunSettings,
  ShopItem,
  StatOption,
  SymbolDefinition,
} from "./types";

const STARTING_HEALTH = 20;
const ACTIONS_PER_TURN = 2;
const BOARD_SIZE = 9;
export const UPGRADE_PRICE = 3;
export const SHOP_PRICES = { common: 2, uncommon: 4, rare: 6 } as const;
export { FINAL_FLOOR };

// Every MINIBOSS_EVERY-th floor before the last is a miniboss fight; the last floor is a boss.
const MINIBOSS_EVERY = 5;
// Share of maximum health restored after each victory.
const VICTORY_HEAL_FRACTION = 0.25;
function randomIndex(length: number, random: () => number): number {
  return Math.min(length - 1, Math.floor(random() * length));
}

function shuffle<T>(values: readonly T[], random: () => number): T[] {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = randomIndex(index + 1, random);
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function createCard(state: GameState, symbol: SymbolDefinition, upgrades = 0): CardInstance {
  const card: CardInstance = {
    id: `card-${state.nextCardId}`,
    symbolId: symbol.id,
    upgrades,
    usesLeft: symbol.exhaustAfter ?? null,
  };
  state.nextCardId += 1;
  return card;
}

function createInitialState(settings: RunSettings): GameState {
  const state: GameState = {
    screen: "menu",
    floor: 1,
    hero: { health: STARTING_HEALTH, maxHealth: STARTING_HEALTH, block: 0, maxBlock: 20 },
    deck: [],
    enemy: null,
    turn: 0,
    actions: ACTIONS_PER_TURN,
    board: Array.from({ length: BOARD_SIZE }, () => null),
    gold: 0,
    settings: { ...settings },
    finalFloor: finalFloorFor(settings),
    shop: { potions: [], utility: [], upgradePrice: UPGRADE_PRICE },
    rewardGold: 0,
    rewardOptions: [],
    rewardUpgrades: [],
    spentThisTurn: [],
    statOptions: [],
    upgradeOptions: [],
    upgradeCardId: null,
    message: "",
    nextCardId: 1,
  };
  for (const id of STARTING_DECK_IDS) {
    const symbol = SYMBOL_BY_ID.get(id);
    if (!symbol) throw new Error(`Unknown starting symbol: ${id}`);
    state.deck.push(createCard(state, symbol));
  }
  return state;
}

export function startRun(
  random: () => number = Math.random,
  settings: RunSettings = DEFAULT_SETTINGS,
): GameState {
  const state = createInitialState(settings);
  beginFloor(state, random);
  return state;
}

export function createMenuState(): GameState {
  return createInitialState(DEFAULT_SETTINGS);
}

function dealBoard(state: GameState, random: () => number): void {
  const available = state.deck.filter((card) => !state.spentThisTurn.includes(card.id));
  const dealt = shuffle(available, random).slice(0, BOARD_SIZE);
  const positions = shuffle(
    Array.from({ length: BOARD_SIZE }, (_, index) => index),
    random,
  );
  state.board = Array.from({ length: BOARD_SIZE }, () => null);
  dealt.forEach((card, index) => {
    const position = positions[index];
    if (position === undefined) throw new Error("A dealt card has no board position.");
    state.board[position] = { cardId: card.id, symbolId: card.symbolId, bonus: 0 };
  });
  // A tile on several matches (say a row and a column) collects every bonus.
  for (const match of findLineMatches(state.board)) {
    for (const cell of match.cells) {
      const slot = state.board[cell];
      if (slot) slot.bonus += match.length;
    }
  }
}

export function isMinibossFloor(floor: number, finalFloor: number): boolean {
  return floor < finalFloor && floor % MINIBOSS_EVERY === 0;
}

export function rankForFloor(floor: number, finalFloor: number): EnemyRank {
  if (floor === finalFloor) return "boss";
  return isMinibossFloor(floor, finalFloor) ? "miniboss" : "regular";
}

// Minibosses and bosses offer better rewards and gold.
export const isElite = (enemy: { rank: EnemyRank }): boolean => enemy.rank !== "regular";

function enemyForFloor(floor: number, finalFloor: number, random: () => number): EnemyDefinition {
  const rank = rankForFloor(floor, finalFloor);
  const pool = ENEMIES.filter((enemy) => enemy.rank === rank);
  const enemy = pool[randomIndex(pool.length, random)];
  if (!enemy) throw new Error(`No ${rank} enemy is configured for floor ${floor}.`);
  return enemy;
}

// Every battle starts with a fresh coin joining the deck.
function grantBattleCoin(state: GameState, random: () => number): void {
  const coins = SYMBOLS.filter((symbol) => symbol.class === "coin");
  const [coin] = drawSymbols(random, 1, runProgress(state), false, coins);
  if (coin) state.deck.push(createCard(state, coin));
}

function beginFloor(state: GameState, random: () => number): void {
  grantBattleCoin(state, random);
  const enemy = enemyForFloor(state.floor, state.finalFloor, random);
  startCombat(state, enemy.id, random);
}

export function startCombat(
  state: GameState,
  enemyId: string,
  random: () => number = Math.random,
): void {
  const definition = ENEMIES.find((enemy) => enemy.id === enemyId);
  if (!definition) throw new Error(`Unknown enemy: ${enemyId}`);
  const scaled = scaledEnemy(definition, state.floor, state.settings);
  state.enemy = {
    ...definition,
    intents: scaled.intents,
    health: scaled.health,
    maxHealth: scaled.health,
    maxBlock: Math.max(12, scaled.health),
    block: 0,
    charge: 0,
  };
  state.rewardGold = battleGold(scaled.health, state.floor, state.settings, isElite(definition));
  state.screen = "combat";
  state.turn = 0;
  state.spentThisTurn = [];
  state.actions = ACTIONS_PER_TURN;
  state.message = "Choose a symbol to activate.";
  dealBoard(state, random);
  rollShop(state, random);
}

function applyDamage(target: { health: number; block: number }, amount: number): void {
  const blocked = Math.min(target.block, amount);
  target.block -= blocked;
  target.health = Math.max(0, target.health - (amount - blocked));
}

export function adjacentIndices(index: number): number[] {
  const row = Math.floor(index / 3);
  const column = index % 3;
  return [
    column > 0 ? index - 1 : -1,
    column < 2 ? index + 1 : -1,
    row > 0 ? index - 3 : -1,
    row < 2 ? index + 3 : -1,
  ].filter((neighbor) => neighbor >= 0);
}

export function needsTarget(symbol: SymbolDefinition): boolean {
  return symbol.effects.some(
    (effect) => effect.kind === "destroyAdjacent" || effect.kind === "boostAdjacent",
  );
}

// Adjacent cells holding a symbol of a class that the symbol at `index` may affect.
export function validTargets(state: GameState, index: number): number[] {
  const source = state.board[index];
  const sourceSymbol = source ? SYMBOL_BY_ID.get(source.symbolId) : undefined;
  return adjacentIndices(index).filter((neighbor) => {
    const slot = state.board[neighbor];
    const target = slot ? SYMBOL_BY_ID.get(slot.symbolId) : undefined;
    return Boolean(target) && (!sourceSymbol || affectsSymbol(sourceSymbol, target as SymbolDefinition));
  });
}

function boostAdjacentThisTurn(
  state: GameState,
  index: number,
  amount: number,
): void {
  for (const neighborIndex of validTargets(state, index)) {
    const neighbor = state.board[neighborIndex];
    if (neighbor) neighbor.bonus += amount;
  }
}

function freeAdjacent(state: GameState, index: number): void {
  for (const neighborIndex of adjacentIndices(index)) {
    const neighbor = state.board[neighborIndex];
    if (neighbor) neighbor.free = true;
  }
}

const UPGRADE_ODDS = 0.3;

// Offered symbols may arrive upgraded, up to the best upgrade already in the deck.
// Each extra level is UPGRADE_ODDS times as likely as the one below it, whatever the rarity.
function rollRewardUpgrade(state: GameState, random: () => number): number {
  const cap = Math.max(1, ...state.deck.map((card) => card.upgrades));
  const weights = Array.from({ length: cap + 1 }, (_, level) => UPGRADE_ODDS ** level);
  let roll = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let level = 0; level <= cap; level += 1) {
    roll -= weights[level] ?? 0;
    if (roll < 0) return level;
  }
  return 0;
}

function setRewards(state: GameState, random: () => number, elite = false): void {
  state.rewardOptions = drawSymbols(random, 3, runProgress(state), elite);
  state.rewardUpgrades = state.rewardOptions.map(() => rollRewardUpgrade(state, random));
}

function runProgress(state: GameState): number {
  return Math.min(1, (state.floor - 1) / Math.max(1, state.finalFloor - 1));
}

type Rarity = SymbolDefinition["rarity"];

// Chance of each rarity per offered slot; rarer symbols appear more often as the run goes on.
export function rarityWeights(progress: number, elite = false): Record<Rarity, number> {
  if (elite) return { common: 0, uncommon: 0.6 - 0.1 * progress, rare: 0.4 + 0.1 * progress };
  return {
    common: 0.65 - 0.3 * progress,
    uncommon: 0.28 + 0.07 * progress,
    rare: 0.07 + 0.23 * progress,
  };
}

// Rolls a rarity for every slot from the weights, then picks a random unused symbol of that rarity.
function rollRarity(
  weights: Record<Rarity, number>,
  available: readonly Rarity[],
  random: () => number,
): Rarity | undefined {
  const rarities = available.filter((rarity) => weights[rarity] > 0);
  const total = rarities.reduce((sum, rarity) => sum + weights[rarity], 0);
  let roll = random() * total;
  for (const rarity of rarities) {
    roll -= weights[rarity];
    if (roll < 0) return rarity;
  }
  return rarities[rarities.length - 1];
}

export function drawSymbols(
  random: () => number,
  count: number,
  progress: number,
  elite = false,
  pool: readonly SymbolDefinition[] = SYMBOLS,
): SymbolDefinition[] {
  const weights = rarityWeights(progress, elite);
  const remaining = shuffle(pool, random);
  const chosen: SymbolDefinition[] = [];
  for (let slot = 0; slot < count; slot += 1) {
    const present = (["common", "uncommon", "rare"] as const).filter((rarity) =>
      remaining.some((symbol) => symbol.rarity === rarity),
    );
    const rarity = rollRarity(weights, present, random);
    if (!rarity) break;
    const candidates = remaining.filter((symbol) => symbol.rarity === rarity);
    let pick = random() * candidates.reduce((sum, symbol) => sum + drawWeight(symbol), 0);
    let chosenSymbol = candidates[candidates.length - 1];
    for (const candidate of candidates) {
      pick -= drawWeight(candidate);
      if (pick < 0) {
        chosenSymbol = candidate;
        break;
      }
    }
    const index = chosenSymbol ? remaining.indexOf(chosenSymbol) : -1;
    const [symbol] = index >= 0 ? remaining.splice(index, 1) : [];
    if (symbol) chosen.push(symbol);
  }
  return chosen;
}

// The shop is rerolled every turn: a heal, max health and max block potion whose rarities are
// rolled like rewards, and three distinct coin, upgrader or utility symbols.
function rollShop(state: GameState, random: () => number): void {
  const progress = runProgress(state);
  const weights = rarityWeights(progress);
  const priced = (symbol: SymbolDefinition): ShopItem => ({ symbolId: symbol.id, price: SHOP_PRICES[symbol.rarity] });
  const potions = STAT_POTION_KINDS.map((kind): ShopItem | null => {
    const family = SYMBOLS.filter((symbol) => symbol.effects[0]?.kind === kind);
    const rarity = rollRarity(weights, ["common", "uncommon", "rare"], random);
    const symbol = family.find((candidate) => candidate.rarity === rarity) ?? family[0];
    return symbol ? priced(symbol) : null;
  });
  const utilityPool = SYMBOLS.filter((symbol) => UTILITY_CLASSES.includes(symbol.class));
  state.shop = {
    potions,
    utility: drawSymbols(random, 3, progress, false, utilityPool).map(priced),
    upgradePrice: UPGRADE_PRICE,
  };
}
export type BuyResult = { bought: boolean; cell: number | null };
const NOT_BOUGHT: BuyResult = { bought: false, cell: null };

function matchBonuses(board: GameState["board"]): number[] {
  const bonuses = new Array<number>(BOARD_SIZE).fill(0);
  for (const match of findLineMatches(board)) {
    for (const cell of match.cells) bonuses[cell] = (bonuses[cell] ?? 0) + match.length;
  }
  return bonuses;
}

// Puts a freshly bought card on a random open cell, with any line-match bonus it creates.
// Without an open cell the card simply waits for the next deal.
function spawnOnBoard(state: GameState, card: CardInstance, random: () => number): number | null {
  const open = state.board.flatMap((slot, index) => (slot ? [] : [index]));
  const cell = open[randomIndex(open.length, random)];
  if (cell === undefined) return null;
  const before = matchBonuses(state.board);
  state.board[cell] = { cardId: card.id, symbolId: card.symbolId, bonus: 0 };
  const after = matchBonuses(state.board);
  state.board.forEach((slot, index) => {
    if (slot) slot.bonus += (after[index] ?? 0) - (before[index] ?? 0);
  });
  return cell;
}

export type ShopTarget = { slot: "utility" | "potion"; index: number };

export function buyShopSymbol(
  state: GameState,
  target: ShopTarget,
  random: () => number = Math.random,
): BuyResult {
  if (state.screen !== "combat") return NOT_BOUGHT;
  const offers = target.slot === "utility" ? state.shop.utility : state.shop.potions;
  const item = offers[target.index];
  const symbol = item ? SYMBOL_BY_ID.get(item.symbolId) : undefined;
  if (!item || !symbol) return NOT_BOUGHT;
  if (state.gold < item.price) {
    state.message = `The ${symbol.name} costs ${item.price} gold.`;
    return NOT_BOUGHT;
  }
  state.gold -= item.price;
  const card = createCard(state, symbol);
  state.deck.push(card);
  offers[target.index] = null;
  const cell = spawnOnBoard(state, card, random);
  state.message = cell === null
    ? `Bought ${symbol.name}. It joins your next deal.`
    : `Bought ${symbol.name}. It appears on the board.`;
  return { bought: true, cell };
}

/** Buys +1 on the symbol currently on the given board cell. */
export function buyShopUpgrade(state: GameState, cell: number): boolean {
  if (state.screen !== "combat") return false;
  const slot = state.board[cell];
  const card = slot ? state.deck.find((candidate) => candidate.id === slot.cardId) : undefined;
  if (!card) return false;
  if (state.gold < state.shop.upgradePrice) {
    state.message = `An upgrade costs ${state.shop.upgradePrice} gold.`;
    return false;
  }
  state.gold -= state.shop.upgradePrice;
  card.upgrades += 1;
  state.message = `${symbolForCard(card).name} upgraded to +${card.upgrades}.`;
  return true;
}
export function slotCost(slot: BoardCard, symbol: SymbolDefinition): number {
  return slot.free ? 0 : symbol.actionCost ?? 1;
}

export function useSlot(
  state: GameState,
  index: number,
  random: () => number = Math.random,
  targetIndex?: number,
): boolean {
  if (state.screen !== "combat" || !state.enemy) return false;
  const slot = state.board[index];
  if (!slot) return false;
  const cardIndex = state.deck.findIndex((card) => card.id === slot.cardId);
  const card = state.deck[cardIndex];
  const symbol = SYMBOL_BY_ID.get(slot.symbolId);
  if (!card || !symbol) throw new Error("A dealt symbol is missing from the deck.");

  const cost = slotCost(slot, symbol);
  if (state.actions < cost) {
    state.message = "Not enough actions. End the turn or use a focus gem.";
    return false;
  }
  if (
    needsTarget(symbol) &&
    (targetIndex === undefined || !validTargets(state, index).includes(targetIndex))
  ) {
    state.message = "Choose an adjacent symbol.";
    return false;
  }

  state.actions -= cost;
  state.message = `${symbol.name} activated.`;
  let rerolled = false;
  for (const [effectIndex, effect] of symbol.effects.entries()) {
    const amount = boostedAmount(symbol, effectIndex, card.upgrades + slot.bonus);
    switch (effect.kind) {
      case "destroyAdjacent": {
        const target = targetIndex === undefined ? undefined : state.board[targetIndex];
        if (targetIndex === undefined || !target) break;
        const targetCardIndex = state.deck.findIndex((deckCard) => deckCard.id === target.cardId);
        if (targetCardIndex >= 0) state.deck.splice(targetCardIndex, 1);
        state.board[targetIndex] = null;
        state.message = `${symbol.name} destroyed ${SYMBOL_BY_ID.get(target.symbolId)?.name ?? "a symbol"}.`;
        break;
      }
      case "damage":
        applyDamage(state.enemy, amount);
        break;
      case "block":
        state.hero.block = Math.min(state.hero.maxBlock, state.hero.block + amount);
        break;
      case "heal":
        state.hero.health = Math.min(state.hero.maxHealth, state.hero.health + amount);
        break;
      case "maxHealth":
        state.hero.maxHealth += amount;
        state.hero.health += amount;
        break;
      case "maxBlock":
        state.hero.maxBlock += amount;
        break;
      case "gainActions":
        state.actions += amount;
        break;
      case "boostAdjacent": {
        const target = targetIndex === undefined ? undefined : state.board[targetIndex];
        const targetCard = target
          ? state.deck.find((deckCard) => deckCard.id === target.cardId)
          : undefined;
        if (targetCard) {
          targetCard.upgrades += amount;
          state.message = `${symbol.name} upgraded ${SYMBOL_BY_ID.get(targetCard.symbolId)?.name ?? "a symbol"}.`;
        }
        break;
      }
      case "boostAdjacentAll":
        for (const neighborIndex of validTargets(state, index)) {
          const neighbor = state.board[neighborIndex];
          const neighborCard = neighbor
            ? state.deck.find((deckCard) => deckCard.id === neighbor.cardId)
            : undefined;
          if (neighborCard) neighborCard.upgrades += amount;
        }
        break;
      case "boostAdjacentTurn":
        boostAdjacentThisTurn(state, index, amount);
        break;
      case "freeAdjacentTurn":
        freeAdjacent(state, index);
        break;
      case "gainGold":
        state.gold += amount;
        break;
      case "reroll":
        rerolled = true;
        break;
    }
  }

  state.board[index] = null;
  state.spentThisTurn.push(card.id);
  if (card.usesLeft !== null) {
    card.usesLeft -= 1;
    // An exhausted card leaves the deck for good.
    if (card.usesLeft <= 0) {
      const spentIndex = state.deck.findIndex((deckCard) => deckCard.id === card.id);
      if (spentIndex >= 0) state.deck.splice(spentIndex, 1);
    }
  }
  if (rerolled) {
    dealBoard(state, random);
    state.message = `${symbol.name}: the board is rerolled.`;
  }

  if (state.enemy.health <= 0) {
    state.enemy.health = 0;
    if (state.floor === state.finalFloor) {
      state.screen = "victory";
      state.message = "The keep is yours.";
    } else {
      state.gold += state.rewardGold;
      state.hero.health = Math.min(
        state.hero.maxHealth,
        state.hero.health + Math.ceil(state.hero.maxHealth * VICTORY_HEAL_FRACTION),
      );
      state.screen = "rewardChoice";
      prepareRewards(state, random);
      state.message = `Victory. +${state.rewardGold} gold. Choose your reward.`;
    }
    return true;
  }
  return true;
}

function nextIntent(enemy: EnemyState, turn: number): EnemyIntent {
  const intent = enemy.intents[turn % enemy.intents.length];
  if (!intent) throw new Error(`Enemy "${enemy.id}" has no intent at turn ${turn}.`);
  return intent;
}

export function intentDescription(enemy: EnemyState, turn: number): string {
  const intent = nextIntent(enemy, turn);
  switch (intent.kind) {
    case "attack":
      return `Attack ${intent.amount + enemy.charge}`;
    case "block":
      return `Gain ${intent.amount + enemy.charge} block`;
    case "charge":
      return `Charge +${intent.amount}`;
    case "heal":
      return `Heal ${intent.amount}`;
    case "wait":
      return "Wait";
  }
}

export function endTurn(state: GameState, random: () => number = Math.random): void {
  if (state.screen !== "combat" || !state.enemy) return;
  const intent = nextIntent(state.enemy, state.turn);
  switch (intent.kind) {
    case "attack":
      applyDamage(state.hero, intent.amount + state.enemy.charge);
      break;
    case "block":
      state.enemy.block = Math.min(
        state.enemy.maxBlock,
        state.enemy.block + intent.amount + state.enemy.charge,
      );
      break;
    case "charge":
      state.enemy.charge += intent.amount;
      break;
    case "heal":
      state.enemy.health = Math.min(
        state.enemy.maxHealth,
        state.enemy.health + intent.amount,
      );
      break;
    case "wait":
      break;
  }

  if (state.hero.health <= 0) {
    state.hero.health = 0;
    state.screen = "defeat";
    state.message = "Your expedition ends here.";
    return;
  }

  state.turn += 1;
  state.actions = ACTIONS_PER_TURN;
  state.spentThisTurn = [];
  state.message = "A new deal. Choose your symbols.";
  dealBoard(state, random);
  rollShop(state, random);
}

export type RewardKind = "symbol" | "stat" | "upgrade";

/** Size of the stat reward: +5 at the start, growing with progress through the run. */
export function statAmount(state: GameState): number {
  return 5 + Math.floor((equivalentFloor(state.floor, state.settings) - 1) / 3);
}

// Offers up to three deck cards, preferring different symbols.
function upgradeCandidates(state: GameState, random: () => number): string[] {
  const picked: CardInstance[] = [];
  const seen = new Set<string>();
  for (const card of shuffle(state.deck, random)) {
    if (seen.has(card.symbolId)) continue;
    seen.add(card.symbolId);
    picked.push(card);
    if (picked.length === 3) break;
  }
  return picked.map((card) => card.id);
}

function prepareSymbolRewards(state: GameState, random: () => number): void {
  if (state.rewardOptions.length === 0) setRewards(state, random, state.enemy ? isElite(state.enemy) : false);
}

function prepareStatRewards(state: GameState): void {
  if (state.statOptions.length > 0) return;
  const amount = statAmount(state);
  state.statOptions = [
    { id: "health", amount },
    { id: "gold", amount },
    { id: "block", amount },
  ];
}

function prepareUpgradeRewards(state: GameState, random: () => number): void {
  if (state.upgradeOptions.length === 0) state.upgradeOptions = upgradeCandidates(state, random);
}

// All three reward kinds are rolled once per victory, so browsing them back and forth cannot reroll.
function prepareRewards(state: GameState, random: () => number): void {
  prepareSymbolRewards(state, random);
  prepareStatRewards(state);
  prepareUpgradeRewards(state, random);
}

export function chooseRewardKind(
  state: GameState,
  kind: RewardKind,
  random: () => number = Math.random,
): void {
  if (state.screen !== "rewardChoice") return;
  if (kind === "symbol") {
    prepareSymbolRewards(state, random);
    state.screen = "battleReward";
    state.message = "Choose a symbol for your deck.";
  } else if (kind === "stat") {
    prepareStatRewards(state);
    state.screen = "statReward";
    state.message = "Choose a stat boost.";
  } else {
    prepareUpgradeRewards(state, random);
    state.screen = "upgradePick";
    state.message = "Choose a symbol to upgrade.";
  }
}

/** Returns from a reward list to the choice of reward kinds without taking anything. */
export function backToRewardChoice(state: GameState): void {
  if (state.screen !== "battleReward" && state.screen !== "statReward" && state.screen !== "upgradePick") return;
  state.screen = "rewardChoice";
  state.message = "Choose your reward.";
}
function nextFloor(state: GameState, random: () => number): void {
  state.floor += 1;
  state.rewardOptions = [];
  state.rewardUpgrades = [];
  state.statOptions = [];
  state.upgradeOptions = [];
  beginFloor(state, random);
}

export function selectStat(
  state: GameState,
  statId: StatOption["id"],
  random: () => number = Math.random,
): void {
  if (state.screen !== "statReward") return;
  const option = state.statOptions.find((candidate) => candidate.id === statId);
  if (!option) return;
  if (option.id === "health") {
    state.hero.maxHealth += option.amount;
    state.hero.health += option.amount;
  } else if (option.id === "block") {
    state.hero.maxBlock += option.amount;
  } else {
    state.gold += option.amount;
  }
  nextFloor(state, random);
}

export function selectUpgrade(state: GameState, cardId: string): void {
  if (state.screen !== "upgradePick" || !state.upgradeOptions.includes(cardId)) return;
  const card = state.deck.find((candidate) => candidate.id === cardId);
  if (!card) return;
  card.upgrades += 1;
  state.upgradeCardId = card.id;
  state.upgradeOptions = [];
  state.screen = "upgradeReveal";
  state.message = "The symbol is permanently stronger.";
}

export function finishCardUpgrade(
  state: GameState,
  random: () => number = Math.random,
): void {
  if (state.screen !== "upgradeReveal" || !state.upgradeCardId) return;
  state.upgradeCardId = null;
  nextFloor(state, random);
}

export function selectReward(
  state: GameState,
  symbolId: string,
  random: () => number = Math.random,
): void {
  if (state.screen !== "battleReward") return;
  const symbol = state.rewardOptions.find((option) => option.id === symbolId);
  if (!symbol) return;

  const upgrades = state.rewardUpgrades[state.rewardOptions.indexOf(symbol)] ?? 0;
  state.deck.push(createCard(state, symbol, upgrades));
  nextFloor(state, random);
}
export type LineMatch = { cells: number[]; length: 2 | 3 };

// Every straight line of three cells: rows, columns and both diagonals.
const LINES: readonly (readonly number[])[] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

/**
 * Finds runs of two or three identical symbols side by side along a row, column or diagonal.
 * Cells are listed in line order, so a drawn line can run from the first cell to the last.
 */
export function findLineMatches(board: readonly ({ symbolId: string } | null | undefined)[]): LineMatch[] {
  const matches: LineMatch[] = [];
  for (const line of LINES) {
    let start = 0;
    while (start < line.length) {
      const symbolId = board[line[start] as number]?.symbolId;
      let end = start;
      while (symbolId && end + 1 < line.length && board[line[end + 1] as number]?.symbolId === symbolId) end += 1;
      const length = end - start + 1;
      if (length >= 2) matches.push({ cells: line.slice(start, end + 1), length: length as 2 | 3 });
      start = end + 1;
    }
  }
  return matches;
}
export function symbolForCard(card: CardInstance): SymbolDefinition {
  const symbol = SYMBOL_BY_ID.get(card.symbolId);
  if (!symbol) throw new Error(`Unknown symbol on card "${card.id}".`);
  return symbol;
}

export function cardAt(state: GameState, index: number): CardInstance | undefined {
  const slot = state.board[index];
  return slot ? state.deck.find((card) => card.id === slot.cardId) : undefined;
}

export function availableActionCost(card: CardInstance, slot?: BoardCard | null): number {
  const symbol = symbolForCard(card);
  return slot ? slotCost(slot, symbol) : symbol.actionCost ?? 1;
}
