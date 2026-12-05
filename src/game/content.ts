import type { EnemyDefinition, SymbolClass, SymbolDefinition } from "./types";

type BaseSymbol = Omit<SymbolDefinition, "class">;

export const ALL_SYMBOL_CLASSES: readonly SymbolClass[] = ["weapon", "potion", "booster", "coin", "upgrader", "utility", "special"];

// Symbols with exhaustAfter leave the deck for good after that many uses (uses carry over between battles).
const BASE_SYMBOLS: readonly BaseSymbol[] = [
  {
    id: "spark-gem",
    name: "Spark Gem",
    rarity: "common",
    description: "Gain 1 action.",
    actionCost: 0,
    effects: [{ kind: "gainActions", amount: 1 }],
    exhaustAfter: 3,
  },
  {
    id: "rally-charm",
    affectsSymbolClasses: ["weapon", "potion"],
    name: "Rally Charm",
    rarity: "common",
    description: "Adjacent weapons and potions get +2 this turn.",
    effects: [{ kind: "boostAdjacentTurn", amount: 2 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "rally-banner",
    affectsSymbolClasses: ["weapon", "potion"],
    name: "Rally Banner",
    rarity: "uncommon",
    description: "Adjacent weapons and potions get +5 this turn.",
    effects: [{ kind: "boostAdjacentTurn", amount: 5 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "war-horn",
    affectsSymbolClasses: ["weapon", "potion"],
    name: "War Horn",
    rarity: "rare",
    description: "Adjacent weapons and potions get +9 this turn.",
    effects: [{ kind: "boostAdjacentTurn", amount: 9 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "quicksilver-sigil",
    name: "Quicksilver Sigil",
    rarity: "rare",
    description: "Adjacent symbols cost no actions this turn.",
    effects: [{ kind: "freeAdjacentTurn", amount: 0 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "loaded-dice",
    name: "Loaded Dice",
    rarity: "common",
    description: "Reroll the board with the symbols you have not played this turn.",
    actionCost: 0,
    effects: [{ kind: "reroll", amount: 0 }],
    exhaustAfter: 3,
  },
  {
    id: "copper-coin",
    name: "Copper Coin",
    rarity: "common",
    description: "Gain 1 gold.",
    effects: [{ kind: "gainGold", amount: 1 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "purging-flame",
    affectsSymbolClasses: ALL_SYMBOL_CLASSES,
    name: "Purging Flame",
    rarity: "common",
    description: "Destroy an adjacent symbol, removing it from your deck for good.",
    effects: [{ kind: "destroyAdjacent", amount: 0 }],
    exhaustAfter: 2,
  },
  {
    id: "valnir-sword",
    name: "Valnir Sword",
    rarity: "common",
    description: "Deal 2 damage.",
    effects: [{ kind: "damage", amount: 2 }],
  },
  {
    id: "dagnur-shield",
    name: "Dagnur Shield",
    rarity: "common",
    description: "Gain 2 block.",
    effects: [{ kind: "block", amount: 2 }],
  },
  {
    id: "bastion-pebble",
    name: "Bastion Pebble",
    rarity: "common",
    description: "Raise your maximum block by 3.",
    effects: [{ kind: "maxBlock", amount: 3 }],
    actionCost: 0,
    exhaustAfter: 1,
  },
  {
    id: "bastion-ward",
    name: "Bastion Ward",
    rarity: "uncommon",
    description: "Raise your maximum block by 6.",
    effects: [{ kind: "maxBlock", amount: 6 }],
    actionCost: 0,
    exhaustAfter: 1,
  },
  {
    id: "bastion-seal",
    name: "Bastion Seal",
    rarity: "rare",
    description: "Raise your maximum block by 9.",
    effects: [{ kind: "maxBlock", amount: 9 }],
    actionCost: 0,
    exhaustAfter: 1,
  },
  {
    id: "focus-gem",
    name: "Focus Gem",
    rarity: "uncommon",
    description: "Gain 2 actions.",
    actionCost: 0,
    effects: [{ kind: "gainActions", amount: 2 }],
    exhaustAfter: 3,
  },
  {
    id: "power-gem",
    name: "Power Gem",
    rarity: "rare",
    description: "Gain 3 actions.",
    actionCost: 0,
    effects: [{ kind: "gainActions", amount: 3 }],
    exhaustAfter: 3,
  },
  {
    id: "optimizer",
    affectsSymbolClasses: ["weapon", "potion"],
    name: "Optimizer",
    rarity: "common",
    description: "Permanently upgrade one adjacent weapon or potion of your choice by 1.",
    effects: [{ kind: "boostAdjacent", amount: 1 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "heart-charm",
    name: "Heart Charm",
    rarity: "common",
    description: "Gain 3 maximum health.",
    effects: [{ kind: "maxHealth", amount: 3 }],
    actionCost: 0,
    exhaustAfter: 1,
  },
  {
    id: "heart-amulet",
    name: "Heart Amulet",
    rarity: "uncommon",
    description: "Gain 6 maximum health.",
    effects: [{ kind: "maxHealth", amount: 6 }],
    actionCost: 0,
    exhaustAfter: 1,
  },
  {
    id: "heartstone",
    name: "Heartstone",
    rarity: "rare",
    description: "Gain 9 maximum health.",
    effects: [{ kind: "maxHealth", amount: 9 }],
    actionCost: 0,
    exhaustAfter: 1,
  },
  {
    id: "red-tonic",
    name: "Red Tonic",
    rarity: "common",
    description: "Heal 3 health.",
    effects: [{ kind: "heal", amount: 3 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "blue-tonic",
    name: "Blue Tonic",
    rarity: "uncommon",
    description: "Heal 6 health.",
    effects: [{ kind: "heal", amount: 6 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "golden-tonic",
    name: "Golden Tonic",
    rarity: "rare",
    description: "Heal 9 health.",
    effects: [{ kind: "heal", amount: 9 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "masterwork-rune",
    affectsSymbolClasses: ["weapon", "potion"],
    name: "Masterwork Rune",
    rarity: "rare",
    description: "Permanently upgrade one adjacent weapon or potion of your choice by 3.",
    effects: [{ kind: "boostAdjacent", amount: 3 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "smiths-blessing",
    affectsSymbolClasses: ["weapon", "potion"],
    name: "Smith's Blessing",
    rarity: "uncommon",
    description: "Permanently upgrade one adjacent weapon or potion of your choice by 2.",
    effects: [{ kind: "boostAdjacent", amount: 2 }],
    actionCost: 0,
    exhaustAfter: 3,
  },
  {
    id: "anvil-of-ages",
    affectsSymbolClasses: ["weapon", "potion"],
    name: "Anvil of Ages",
    rarity: "rare",
    description: "Permanently upgrade all adjacent weapons and potions by 3.",
    effects: [{ kind: "boostAdjacentAll", amount: 3 }],
    actionCost: 0,
    exhaustAfter: 1,
  },
];

const hasEffect = (symbol: BaseSymbol, kinds: readonly string[]): boolean =>
  symbol.effects.some((effect) => kinds.includes(effect.kind));

/**
 * Weapons deal damage or give block; potions heal; boosters raise maximum health or block;
 * coins give gold; upgraders boost adjacent symbols; utility symbols give actions, reroll, destroy or
 * free adjacent symbols; anything left over is special.
 */
export function classifySymbol(symbol: BaseSymbol): SymbolClass {
  if (hasEffect(symbol, ["damage", "block"])) return "weapon";
  if (hasEffect(symbol, ["heal"])) return "potion";
  if (hasEffect(symbol, ["maxHealth", "maxBlock"])) return "booster";
  if (hasEffect(symbol, ["gainGold"])) return "coin";
  if (hasEffect(symbol, ["boostAdjacent", "boostAdjacentAll", "boostAdjacentTurn"])) return "upgrader";
  if (hasEffect(symbol, ["reroll", "destroyAdjacent", "freeAdjacentTurn", "gainActions"])) return "utility";
  return "special";
}
export const SYMBOLS: readonly SymbolDefinition[] = BASE_SYMBOLS.map((base) => {
  const symbol: SymbolDefinition = { ...base, class: classifySymbol(base) };
  if (symbol.exhaustAfter === undefined) return symbol;
  const uses = symbol.exhaustAfter;
  return {
    ...symbol,
    description: `${symbol.description} Exhausts after ${uses} ${uses === 1 ? "use" : "uses"}.`,
  };
});

export const STARTING_DECK_IDS: readonly string[] = [
  "valnir-sword",
  "valnir-sword",
  "valnir-sword",
  "valnir-sword",
  "valnir-sword",
  "dagnur-shield",
  "dagnur-shield",
  "dagnur-shield",
  "dagnur-shield",
  "red-tonic",
  "optimizer",
];

// Every enemy charges at some point; the charge step is moved to the front of each cycle when a fight starts.
export const ENEMIES: readonly EnemyDefinition[] = [
  {
    // Weak but erratic: hits, hides, then a charged hit.
    id: "canthearu",
    name: "Canthearu",
    rank: "regular",
    health: 9,
    intents: [
      { kind: "attack", amount: 3 },
      { kind: "block", amount: 3 },
      { kind: "charge", amount: 2 },
      { kind: "attack", amount: 4 },
      { kind: "wait" },
    ],
  },
  {
    id: "sawthem",
    name: "Sawthem",
    rank: "regular",
    health: 15,
    intents: [
      { kind: "block", amount: 3 },
      { kind: "attack", amount: 4 },
      { kind: "attack", amount: 5 },
      { kind: "charge", amount: 2 },
      { kind: "heal", amount: 3 },
    ],
  },
  {
    id: "krieger",
    name: "Krieger",
    rank: "regular",
    health: 20,
    intents: [
      { kind: "block", amount: 4 },
      { kind: "attack", amount: 5 },
      { kind: "charge", amount: 2 },
      { kind: "attack", amount: 6 },
      { kind: "heal", amount: 3 },
    ],
  },
  {
    // Swarming biter: many small hits that a little charge makes painful.
    id: "gravemaw",
    name: "Gravemaw",
    rank: "regular",
    health: 14,
    intents: [
      { kind: "attack", amount: 2 },
      { kind: "attack", amount: 3 },
      { kind: "charge", amount: 1 },
      { kind: "attack", amount: 3 },
    ],
  },
  {
    // Turtle: walls up, then lands one huge blow.
    id: "ironhide",
    name: "Ironhide",
    rank: "regular",
    health: 22,
    intents: [
      { kind: "block", amount: 5 },
      { kind: "charge", amount: 3 },
      { kind: "block", amount: 4 },
      { kind: "attack", amount: 7 },
      { kind: "wait" },
    ],
  },
  {
    // Fragile witch who heals and builds charge; kill her fast.
    id: "hexmire",
    name: "Hexmire",
    rank: "regular",
    health: 12,
    intents: [
      { kind: "charge", amount: 2 },
      { kind: "attack", amount: 4 },
      { kind: "heal", amount: 4 },
      { kind: "charge", amount: 1 },
      { kind: "attack", amount: 5 },
    ],
  },
  {
    // Relentless beast: attacks almost every turn.
    id: "bramblefang",
    name: "Bramblefang",
    rank: "regular",
    health: 13,
    intents: [
      { kind: "attack", amount: 4 },
      { kind: "attack", amount: 4 },
      { kind: "charge", amount: 1 },
      { kind: "attack", amount: 5 },
      { kind: "block", amount: 2 },
    ],
  },
  {
    // Slow builder: long wind-up, then a heavy strike.
    id: "mournwraith",
    name: "Mournwraith",
    rank: "regular",
    health: 16,
    intents: [
      { kind: "wait" },
      { kind: "charge", amount: 3 },
      { kind: "heal", amount: 3 },
      { kind: "attack", amount: 7 },
    ],
  },
  {
    // Short, fast cycle of firebolts.
    id: "sootling",
    name: "Sootling",
    rank: "regular",
    health: 10,
    intents: [
      { kind: "attack", amount: 3 },
      { kind: "charge", amount: 2 },
      { kind: "attack", amount: 4 },
    ],
  },
  {
    // Executioner: telegraphs a massive swing between long pauses.
    id: "vardek",
    name: "Vardek the Headsman",
    rank: "regular",
    health: 19,
    intents: [
      { kind: "block", amount: 4 },
      { kind: "charge", amount: 2 },
      { kind: "attack", amount: 7 },
      { kind: "wait" },
      { kind: "attack", amount: 3 },
    ],
  },
  {
    id: "rabbel",
    name: "Rabbel",
    rank: "miniboss",
    health: 25,
    intents: [
      { kind: "attack", amount: 5 },
      { kind: "wait" },
      { kind: "attack", amount: 6 },
      { kind: "block", amount: 8 },
      { kind: "charge", amount: 2 },
    ],
  },
  {
    // Sustains herself: attacks, shields and heals in a long cycle.
    id: "skarra",
    name: "Skarra the Bone Queen",
    rank: "miniboss",
    health: 24,
    intents: [
      { kind: "charge", amount: 2 },
      { kind: "attack", amount: 5 },
      { kind: "heal", amount: 4 },
      { kind: "attack", amount: 5 },
      { kind: "block", amount: 6 },
      { kind: "attack", amount: 6 },
    ],
  },
  {
    id: "romulis",
    name: "Romulis, the Crownless",
    rank: "boss",
    health: 38,
    intents: [
      { kind: "charge", amount: 2 },
      { kind: "attack", amount: 6 },
      { kind: "block", amount: 5 },
      { kind: "attack", amount: 7 },
      { kind: "heal", amount: 4 },
    ],
  },
  {
    // Fortress of a boss: heavy block and charge, then crushing blows.
    id: "malgrath",
    name: "Malgrath, the Hollow King",
    rank: "boss",
    health: 34,
    intents: [
      { kind: "block", amount: 7 },
      { kind: "charge", amount: 3 },
      { kind: "attack", amount: 6 },
      { kind: "attack", amount: 8 },
      { kind: "heal", amount: 3 },
      { kind: "wait" },
    ],
  },
];

/**
 * Spreads a boost over a symbol's effects one point at a time (first effect first),
 * so two-stat symbols no longer gain the boost twice over. A single-effect symbol takes all of it.
 */
export function boostedAmount(symbol: SymbolDefinition, effectIndex: number, boost: number): number {
  const effect = symbol.effects[effectIndex];
  if (!effect) return 0;
  const count = symbol.effects.length;
  const share = Math.max(0, Math.floor((boost + count - 1 - effectIndex) / count));
  return effect.amount + share;
}

// Stat potions sold in the shop, one slot per effect kind.
export const STAT_POTION_KINDS = ["heal", "maxHealth", "maxBlock"] as const;

// Classes that make up the shop's utility offers.
export const UTILITY_CLASSES: readonly SymbolClass[] = ["coin", "upgrader", "utility"];

// Relative chance of a symbol turning up in reward draws. Stat boosters, potions and upgraders
// are the symbols worth picking up; the basic weapons are better upgraded than collected.
const DRAW_WEIGHT_BY_CLASS: Record<SymbolClass, number> = {
  weapon: 0.5,
  potion: 2,
  booster: 2,
  coin: 1,
  upgrader: 2,
  utility: 1,
  special: 1,
};

export function drawWeight(symbol: Pick<SymbolDefinition, "class">): number {
  return DRAW_WEIGHT_BY_CLASS[symbol.class];
}

/** Human wording for the classes an effect touches, e.g. "weapon or potion" or "weapons and potions". */
export function classNoun(classes: readonly SymbolClass[] | undefined, plural = false): string {
  if (!classes || classes.length >= ALL_SYMBOL_CLASSES.length) return plural ? "symbols" : "symbol";
  return plural ? classes.map((name) => `${name}s`).join(" and ") : classes.join(" or ");
}
/** Whether the boost/upgrade/destroy effects of `source` may touch `target`. */
export function affectsSymbol(source: Pick<SymbolDefinition, "affectsSymbolClasses">, target: Pick<SymbolDefinition, "class">): boolean {
  return !source.affectsSymbolClasses || source.affectsSymbolClasses.includes(target.class);
}

export const SYMBOL_BY_ID = new Map(SYMBOLS.map((symbol) => [symbol.id, symbol]));
