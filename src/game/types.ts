export type ArtKey =
  | "woodbg2.jpg"
  | "arena1.jpg"
  | "casterlogo.png"
  | "hero.png"
  | "enemy.png"
  | "enemy2.png"
  | "enemy3.png"
  | "enemy4.png"
  | "enemy5.png"
  | "victory.png"
  | "defeat.png"
  | "sym_sword1.png"
  | "sym_sword2.png"
  | "sym_sword3.png"
  | "sym_shield1.png"
  | "sym_shield2.png"
  | "sym_shield3.png"
  | "sym_gem1.png"
  | "sym_gem2.png"
  | "sym_gem3.png"
  | "sym_heart.png"
  | "sym_redbottle.png"
  | "sym_bluebottle.png"
  | "sym_bottle1.png"
  | "sym_fire1.png";

export type SymbolEffect =
  | { kind: "damage"; amount: number }
  | { kind: "block"; amount: number }
  | { kind: "heal"; amount: number }
  | { kind: "maxHealth"; amount: number }
  | { kind: "maxBlock"; amount: number }
  | { kind: "gainActions"; amount: number }
  | { kind: "boostAdjacent"; amount: number }
  | { kind: "boostAdjacentAll"; amount: number }
  | { kind: "boostAdjacentTurn"; amount: number }
  | { kind: "freeAdjacentTurn"; amount: number }
  | { kind: "gainGold"; amount: number }
  | { kind: "reroll"; amount: number }
  | { kind: "destroyAdjacent"; amount: number };

// Weapons deal damage or give block, potions heal, boosters raise maximum health or block,
// coins give gold, upgraders boost adjacent symbols, utility symbols reroll, destroy or free
// adjacent symbols; everything else is special.
export type SymbolClass = "weapon" | "potion" | "booster" | "coin" | "upgrader" | "utility" | "special";

export type SymbolDefinition = {
  id: string;
  name: string;
  art: ArtKey;
  rarity: "common" | "uncommon" | "rare";
  description: string;
  effects: readonly SymbolEffect[];
  class: SymbolClass;
  // Classes that the boost/upgrade/destroy effects of this symbol may touch; unset means all.
  affectsSymbolClasses?: readonly SymbolClass[];
  actionCost?: number;
  exhaustAfter?: number;
};

export type CardInstance = {
  id: string;
  symbolId: string;
  upgrades: number;
  usesLeft: number | null;
};

export type BoardCard = {
  cardId: string;
  symbolId: string;
  bonus: number;
  free?: boolean;
};

export type EnemyIntent =
  | { kind: "attack"; amount: number }
  | { kind: "block"; amount: number }
  | { kind: "charge"; amount: number }
  | { kind: "heal"; amount: number }
  | { kind: "wait" };

export type EnemyDefinition = {
  id: string;
  name: string;
  art: ArtKey;
  health: number;
  elite?: boolean;
  intents: readonly EnemyIntent[];
};

export type EnemyState = EnemyDefinition & {
  maxHealth: number;
  maxBlock: number;
  block: number;
  charge: number;
};

export type StatOption = { id: "health" | "gold" | "block"; amount: number };
export type GameScreen =
  | "menu"
  | "combat"
  | "rewardChoice"
  | "battleReward"
  | "statReward"
  | "upgradePick"
  | "upgradeReveal"
  | "victory"
  | "defeat";
export type Difficulty = "easy" | "hard";
export type RunLength = "short" | "long";
export type RunSettings = { difficulty: Difficulty; length: RunLength };

export type ShopItem = { symbolId: string; price: number };

export type ShopState = {
  // Heal, max health and max block potions, in that order; null once bought.
  potions: (ShopItem | null)[];
  // Three coin, upgrader or utility symbols; null once bought.
  utility: (ShopItem | null)[];
  // Gold price of +1 on any symbol on the board.
  upgradePrice: number;
};
export type GameState = {
  screen: GameScreen;
  floor: number;
  hero: { health: number; maxHealth: number; block: number; maxBlock: number };
  deck: CardInstance[];
  enemy: EnemyState | null;
  turn: number;
  actions: number;
  board: (BoardCard | null)[];
  gold: number;
  settings: RunSettings;
  finalFloor: number;
  // Offers for the in-battle shop; they are rerolled every turn.
  shop: ShopState;
  // Gold granted for the battle in progress, paid out on victory.
  rewardGold: number;
  rewardOptions: SymbolDefinition[];
  // Starting upgrade level of each reward option, parallel to rewardOptions.
  rewardUpgrades: number[];
  // Cards already played this turn; a reroll never redeals them.
  spentThisTurn: string[];
  // Stat boosts offered after a battle.
  statOptions: StatOption[];
  // Deck cards offered for a permanent upgrade after a battle.
  upgradeOptions: string[];
  upgradeCardId: string | null;
  message: string;
  nextCardId: number;
};
