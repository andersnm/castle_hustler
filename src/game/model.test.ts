import { describe, expect, it } from "vitest";
import { battleGold } from "./balance";
import { ALL_SYMBOL_CLASSES, ENEMIES, STARTING_DECK_IDS, SYMBOLS, SYMBOL_BY_ID, boostedAmount, classifySymbol, drawWeight } from "./content";
import {
  createMenuState,
  endTurn,
  FINAL_FLOOR,
  findLineMatches,
  finishCardUpgrade,
  backToRewardChoice,
  buyShopSymbol,
  buyShopUpgrade,
  validTargets,
  drawSymbols,
  rarityWeights,
  selectReward,
  chooseRewardKind,
  isMinibossFloor,
  selectStat,
  selectUpgrade,
  statAmount,
  startCombat,
  startRun,
  useSlot,
} from "./model";

const fixedRandom = (): number => 0;

describe("game model", () => {
  it("starts straight in a battle on floor 1 with a 12-card deck", () => {
    const state = startRun(fixedRandom);
    expect(state.screen).toBe("combat");
    expect(state.floor).toBe(1);
    expect(state.deck).toHaveLength(12);
    expect(state.enemy?.rank).toBe("regular");
  });

  it("destroys a chosen adjacent symbol for good and spends the flame", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    state.deck.push(
      { id: "f", symbolId: "purging-flame", upgrades: 0, usesLeft: 1 },
      { id: "t", symbolId: "valnir-sword", upgrades: 0, usesLeft: null },
    );
    state.board = Array.from({ length: 9 }, () => null);
    state.board[4] = { cardId: "f", symbolId: "purging-flame", bonus: 0 };
    state.board[5] = { cardId: "t", symbolId: "valnir-sword", bonus: 0 };
    state.board[0] = { cardId: "x", symbolId: "valnir-sword", bonus: 0 };
    const deckSize = state.deck.length;

    expect(useSlot(state, 4, fixedRandom)).toBe(false);
    expect(useSlot(state, 4, fixedRandom, 0)).toBe(false);
    expect(state.actions).toBe(2);
    expect(useSlot(state, 4, fixedRandom, 5)).toBe(true);

    expect(state.deck).toHaveLength(deckSize - 2);
    expect(state.deck.some((card) => card.id === "t" || card.id === "f")).toBe(false);
    expect(state.board[5]).toBeNull();
    expect(state.board[4]).toBeNull();
  });

  it("deals the starting symbols across the full grid instead of filling from a corner", () => {
    let seed = 1337;
    const seededRandom = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const state = startRun(seededRandom);
    startCombat(state, "canthearu", seededRandom);
    const occupiedRows = new Set(
      state.board.flatMap((slot, index) => slot ? [Math.floor(index / 3)] : []),
    );

    expect(occupiedRows).toEqual(new Set([0, 1, 2]));
    expect(state.board.filter(Boolean)).toHaveLength(9);
  });

  it("deals a slot grid and permanently upgrades adjacent deck cards", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    state.board = Array.from({ length: 9 }, () => null);
    const optimizer = state.deck.find((card) => card.symbolId === "optimizer");
    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    expect(optimizer).toBeDefined();
    expect(sword).toBeDefined();
    if (!optimizer || !sword || !state.enemy) throw new Error("Test setup failed.");

    state.board[4] = { cardId: optimizer.id, symbolId: optimizer.symbolId, bonus: 0 };
    state.board[3] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };
    const initialHealth = state.enemy.health;

    expect(useSlot(state, 4, fixedRandom)).toBe(false);
    expect(useSlot(state, 4, fixedRandom, 0)).toBe(false);
    expect(useSlot(state, 4, fixedRandom, 3)).toBe(true);
    expect(sword.upgrades).toBe(1);
    expect(state.board[3]?.bonus).toBe(0);
    expect(optimizer.usesLeft).toBe(2);
    expect(state.deck.some((card) => card.id === optimizer.id)).toBe(true);
    expect(useSlot(state, 3, fixedRandom)).toBe(true);
    expect(state.enemy.health).toBe(initialHealth - 3);
    expect(state.board[3]).toBeNull();
  });

  it("finds two and three symbol matches along rows, columns and both diagonals", () => {
    const cell = (symbolId: string) => ({ cardId: symbolId, symbolId, bonus: 0 });
    const empty = () => Array.from({ length: 9 }, () => null) as ReturnType<typeof startRun>["board"];

    const rows = empty();
    rows[0] = cell("a"); rows[1] = cell("a"); rows[2] = cell("b");
    rows[3] = cell("c"); rows[4] = cell("c"); rows[5] = cell("c");
    rows[6] = cell("d"); rows[7] = cell("e"); rows[8] = cell("d");
    expect(findLineMatches(rows)).toEqual([
      { cells: [0, 1], length: 2 },
      { cells: [3, 4, 5], length: 3 },
    ]);

    const columns = empty();
    columns[0] = cell("a"); columns[3] = cell("a"); columns[6] = cell("a");
    columns[1] = cell("b"); columns[4] = cell("c"); columns[7] = cell("c");
    columns[2] = cell("d"); columns[5] = cell("e"); columns[8] = cell("f");
    expect(findLineMatches(columns)).toEqual([
      { cells: [0, 3, 6], length: 3 },
      { cells: [4, 7], length: 2 },
    ]);

    const diagonals = empty();
    diagonals[0] = cell("a"); diagonals[4] = cell("a"); diagonals[8] = cell("a");
    diagonals[2] = cell("b"); diagonals[6] = cell("c");
    diagonals[1] = cell("d"); diagonals[3] = cell("e"); diagonals[5] = cell("f"); diagonals[7] = cell("g");
    expect(findLineMatches(diagonals)).toEqual([{ cells: [0, 4, 8], length: 3 }]);

    const anti = empty();
    anti[2] = cell("a"); anti[4] = cell("a"); anti[6] = cell("b");
    expect(findLineMatches(anti)).toEqual([{ cells: [2, 4], length: 2 }]);

    const broken = empty();
    broken[0] = cell("a"); broken[1] = cell("b"); broken[2] = cell("a");
    expect(findLineMatches(broken)).toEqual([]);
  });

  it("stacks the bonus of a tile that sits on two matching lines", () => {
    const state = startRun(fixedRandom);
    state.deck = Array.from({ length: 9 }, (_, index) => ({
      id: `s-${index}`,
      symbolId: index < 5 ? "valnir-sword" : "dagnur-shield",
      upgrades: 0,
      usesLeft: null,
    }));
    let stacked = false;
    for (let seed = 1; seed < 3000 && !stacked; seed += 1) {
      let value = seed;
      const random = (): number => {
        value = (value * 1664525 + 1013904223) >>> 0;
        return value / 0x1_0000_0000;
      };
      startCombat(state, "canthearu", random);
      const expected = new Array<number>(9).fill(0);
      for (const match of findLineMatches(state.board)) for (const cell of match.cells) expected[cell] = (expected[cell] ?? 0) + match.length;
      state.board.forEach((slot, cell) => expect(slot?.bonus ?? 0).toBe(expected[cell]));
      if (expected.some((value) => value > 3)) stacked = true;
    }
    expect(stacked).toBe(true);
  });
  it("gives matched tiles a temporary bonus equal to the match length", () => {
    const state = startRun(fixedRandom);
    state.deck = ["a", "a", "a", "b"].map((symbolId, index) => ({
      id: `m-${index}`,
      symbolId: symbolId === "a" ? "valnir-sword" : "dagnur-shield",
      upgrades: 0,
      usesLeft: null,
    }));
    // Search seeds until the deal lines up three swords in a row, then check bonuses.
    let found = false;
    for (let seed = 1; seed < 400 && !found; seed += 1) {
      let value = seed;
      const random = (): number => {
        value = (value * 1664525 + 1013904223) >>> 0;
        return value / 0x1_0000_0000;
      };
      startCombat(state, "canthearu", random);
      const matches = findLineMatches(state.board);
      // Three swords on one line, with no other matching line to stack bonuses.
      const triple = matches.find((match) => match.length === 3);
      if (!triple || matches.length !== 1) continue;
      found = true;
      for (const cell of triple.cells) expect(state.board[cell]?.bonus).toBe(3);
      expect(state.board.filter((slot) => slot && slot.bonus === 0)).toHaveLength(1);
    }
    expect(found).toBe(true);
  });

  it("lets enemy block absorb damage, with no way around it", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    if (!state.enemy) throw new Error("Test setup failed.");
    state.enemy.block = 5;
    state.deck.push({ id: "d", symbolId: "valnir-sword", upgrades: 0, usesLeft: null });
    state.board = Array.from({ length: 9 }, () => null);
    state.board[1] = { cardId: "d", symbolId: "valnir-sword", bonus: 0 };
    const health = state.enemy.health;

    useSlot(state, 1, fixedRandom);
    expect(state.enemy.health).toBe(health);
    expect(state.enemy.block).toBe(3);
    expect(SYMBOLS.some((symbol) => symbol.effects.some((effect) => (effect.kind as string) === "pierce"))).toBe(false);
  });
  it("boosts adjacent symbols for one turn without upgrading the deck", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    state.deck.push(
      { id: "r", symbolId: "rally-banner", upgrades: 0, usesLeft: null },
      { id: "d", symbolId: "valnir-sword", upgrades: 0, usesLeft: null },
    );
    state.board = Array.from({ length: 9 }, () => null);
    state.board[4] = { cardId: "r", symbolId: "rally-banner", bonus: 0 };
    state.board[5] = { cardId: "d", symbolId: "valnir-sword", bonus: 0 };
    state.actions = 5;

    useSlot(state, 4, fixedRandom);
    expect(state.board[5]?.bonus).toBe(5);
    expect(state.deck.find((card) => card.id === "d")?.upgrades).toBe(0);
    const health = state.enemy?.health ?? 0;
    useSlot(state, 5, fixedRandom);
    expect(state.enemy?.health).toBe(health - 7);
  });

  it("builds each exhaustible family as a trio by rarity; max health and max block exhaust after 1 use, the rest after 3", () => {
    const families: Record<string, { kind: string; ids: string[]; amounts: number[] }> = {
      heal: { kind: "heal", ids: ["red-tonic", "blue-tonic", "golden-tonic"], amounts: [3, 6, 9] },
      maxHealth: { kind: "maxHealth", ids: ["heart-charm", "heart-amulet", "heartstone"], amounts: [3, 6, 9] },
      maxBlock: { kind: "maxBlock", ids: ["bastion-pebble", "bastion-ward", "bastion-seal"], amounts: [3, 6, 9] },
      actions: { kind: "gainActions", ids: ["spark-gem", "focus-gem", "power-gem"], amounts: [1, 2, 3] },
      boostTurn: { kind: "boostAdjacentTurn", ids: ["rally-charm", "rally-banner", "war-horn"], amounts: [2, 5, 9] },
      boostOne: { kind: "boostAdjacent", ids: ["optimizer", "smiths-blessing", "masterwork-rune"], amounts: [1, 2, 3] },
    };
    const rarities = ["common", "uncommon", "rare"];
    for (const family of Object.values(families)) {
      family.ids.forEach((id, tier) => {
        const symbol = SYMBOLS.find((candidate) => candidate.id === id);
        expect(symbol?.rarity).toBe(rarities[tier]);
        expect(symbol?.effects).toEqual([{ kind: family.kind, amount: family.amounts[tier] }]);
        expect(symbol?.exhaustAfter).toBe(family.kind === "maxHealth" || family.kind === "maxBlock" ? 1 : 3);
      });
    }
    expect(SYMBOLS.find((symbol) => symbol.id === "quicksilver-sigil")?.exhaustAfter).toBe(3);
    for (const [id, amount, rarity] of [["anvil-of-ages", 3, "rare"]] as const) {
      const symbol = SYMBOLS.find((candidate) => candidate.id === id);
      expect(symbol?.rarity).toBe(rarity);
      expect(symbol?.effects).toEqual([{ kind: "boostAdjacentAll", amount }]);
      expect(symbol?.exhaustAfter).toBe(1);
    }
    for (const id of ["rally-charm", "rally-banner", "war-horn", "loaded-dice", "optimizer", "smiths-blessing", "masterwork-rune", "anvil-of-ages", "copper-coin"]) {
      expect(SYMBOLS.find((symbol) => symbol.id === id)?.actionCost).toBe(0);
    }
  });

  it("permanently upgrades every adjacent symbol with Anvil of Ages", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    state.deck.push({ id: "s", symbolId: "anvil-of-ages", upgrades: 0, usesLeft: 1 });
    state.board = Array.from({ length: 9 }, () => null);
    state.board[4] = { cardId: "s", symbolId: "anvil-of-ages", bonus: 0 };
    const neighbours = state.deck.filter((card) => card.symbolId === "valnir-sword");
    [1, 3, 5].forEach((cell, i) => {
      const card = neighbours[i];
      if (!card) throw new Error("Test setup failed.");
      state.board[cell] = { cardId: card.id, symbolId: card.symbolId, bonus: 0 };
    });
    expect(useSlot(state, 4, fixedRandom)).toBe(true);
    expect(neighbours.slice(0, 3).map((card) => card.upgrades)).toEqual([3, 3, 3]);
    expect(state.deck.some((card) => card.id === "s")).toBe(false);
  });

  it("rerolls the board without redealing symbols already played this turn", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    state.deck.push({ id: "d", symbolId: "loaded-dice", upgrades: 0, usesLeft: 3 });
    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    if (!sword) throw new Error("Test setup failed.");
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };
    state.board[1] = { cardId: "d", symbolId: "loaded-dice", bonus: 0 };
    expect(useSlot(state, 0, fixedRandom)).toBe(true);
    const actions = state.actions;

    expect(useSlot(state, 1, fixedRandom)).toBe(true);
    expect(state.actions).toBe(actions);
    const dealt = state.board.flatMap((slot) => (slot ? [slot.cardId] : []));
    expect(dealt).toHaveLength(9);
    expect(dealt).not.toContain(sword.id);
    expect(state.spentThisTurn).toContain(sword.id);

    endTurn(state, fixedRandom);
    expect(state.spentThisTurn).toEqual([]);
  });


  it("makes adjacent symbols free for the turn with Quicksilver Sigil (3 uses)", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    const sigil = SYMBOLS.find((symbol) => symbol.id === "quicksilver-sigil");
    expect(sigil?.exhaustAfter).toBe(3);
    state.deck.push({ id: "q", symbolId: "quicksilver-sigil", upgrades: 0, usesLeft: 3 });
    state.board = Array.from({ length: 9 }, () => null);
    state.board[4] = { cardId: "q", symbolId: "quicksilver-sigil", bonus: 0 };
    const [a, b] = state.deck.filter((card) => card.symbolId === "valnir-sword");
    if (!a || !b) throw new Error("Test setup failed.");
    state.board[3] = { cardId: a.id, symbolId: a.symbolId, bonus: 0 };
    state.board[5] = { cardId: b.id, symbolId: b.symbolId, bonus: 0 };

    expect(useSlot(state, 4, fixedRandom)).toBe(true);
    expect(state.actions).toBe(2);
    expect(useSlot(state, 3, fixedRandom)).toBe(true);
    expect(useSlot(state, 5, fixedRandom)).toBe(true);
    expect(state.actions).toBe(2);
  });

  it("removes exhausted cards from the deck permanently and keeps remaining uses between battles", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    if (!state.enemy) throw new Error("Test setup failed.");
    state.deck.push(
      { id: "g", symbolId: "spark-gem", upgrades: 0, usesLeft: 1 },
      { id: "h", symbolId: "spark-gem", upgrades: 0, usesLeft: 3 },
    );
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: "g", symbolId: "spark-gem", bonus: 0 };
    state.board[2] = { cardId: "h", symbolId: "spark-gem", bonus: 0 };
    const deckSize = state.deck.length;

    expect(useSlot(state, 0, fixedRandom)).toBe(true);
    expect(useSlot(state, 2, fixedRandom)).toBe(true);
    expect(state.deck).toHaveLength(deckSize - 1);
    expect(state.deck.some((card) => card.id === "g")).toBe(false);

    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    if (!sword) throw new Error("Test setup failed.");
    state.enemy.health = 1;
    state.board[1] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };
    expect(useSlot(state, 1, fixedRandom)).toBe(true);
    expect(state.screen).toBe("rewardChoice");

    expect(state.deck.some((card) => card.id === "g")).toBe(false);
    expect(state.deck.find((card) => card.id === "h")?.usesLeft).toBe(2);
    chooseRewardKind(state, "stat", fixedRandom);
    selectStat(state, "gold", fixedRandom);
    expect(state.deck.some((card) => card.id === "g")).toBe(false);
    expect(state.board.some((slot) => slot?.cardId === "g")).toBe(false);
  });

  it("makes the heal, max health and max block symbols free on the board", () => {
    for (const id of ["bastion-pebble", "bastion-ward", "bastion-seal", "heart-charm", "heart-amulet", "heartstone", "red-tonic", "blue-tonic", "golden-tonic"]) {
      expect(SYMBOL_BY_ID.get(id)?.actionCost).toBe(0);
    }
  });
  it("offers upgraded rewards capped by the best deck upgrade, rarer at higher levels", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    expect(state.rewardUpgrades).toEqual([]);
    let seed = 7;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const deckCard = state.deck[0];
    if (!deckCard || !state.enemy) throw new Error("Test setup failed.");
    deckCard.upgrades = 3;
    const counts = [0, 0, 0, 0, 0];
    for (let trial = 0; trial < 3000; trial += 1) {
      state.screen = "combat";
      state.actions = 2;
      state.enemy.health = 1;
      state.board = Array.from({ length: 9 }, () => null);
      const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
      if (!sword) throw new Error("Test setup failed.");
      state.board[0] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };
      state.rewardOptions = [];
      useSlot(state, 0, random);
      chooseRewardKind(state, "symbol", random);
      for (const level of state.rewardUpgrades) counts[level] = (counts[level] ?? 0) + 1;
    }
    expect(counts[4]).toBe(0);
    expect(counts[0]).toBeGreaterThan(counts[1] ?? 0);
    expect(counts[1]).toBeGreaterThan(counts[2] ?? 0);
    expect(counts[2]).toBeGreaterThan(counts[3] ?? 0);
    expect(counts[3]).toBeGreaterThan(0);
  });

  it("applies the upgrade when an upgraded reward is picked", () => {
    const state = startRun(fixedRandom);
    state.screen = "battleReward";
    const option = SYMBOLS[0];
    if (!option) throw new Error("No symbols.");
    state.rewardOptions = [option];
    state.rewardUpgrades = [2];
    selectReward(state, option.id, fixedRandom);
    expect(state.deck.some((card) => card.symbolId === option.id && card.upgrades === 2)).toBe(true);
  });

  it("offers at least ten common symbols with unique ids", () => {
    expect(SYMBOLS.filter((symbol) => symbol.rarity === "common").length).toBeGreaterThanOrEqual(10);
    expect(new Set(SYMBOLS.map((symbol) => symbol.id)).size).toBe(SYMBOLS.length);
  });

  it("does not allow a paid symbol to be used without enough actions", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    expect(sword).toBeDefined();
    if (!sword) throw new Error("Test setup failed.");
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };
    state.actions = 0;

    expect(useSlot(state, 0, fixedRandom)).toBe(false);
    expect(state.board[0]).not.toBeNull();
    expect(state.enemy?.health).toBe(state.enemy?.maxHealth);
  });

  it("allows a free focus gem to generate another action", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    const card = {
      id: "focus-test",
      symbolId: "focus-gem",
      upgrades: 0,
      usesLeft: null,
    };
    state.deck.push(card);
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: card.id, symbolId: card.symbolId, bonus: 0 };

    expect(useSlot(state, 0, fixedRandom)).toBe(true);
    expect(state.actions).toBe(4);
  });

  it("caps block and allows the hero cap to be increased", () => {
    const state = startRun(fixedRandom);
    state.hero.block = 19;
    startCombat(state, "canthearu", fixedRandom);
    expect(state.hero.block).toBe(19);
    const shield = state.deck.find((card) => card.symbolId === "dagnur-shield");
    const bastion = {
      id: "bastion-test",
      symbolId: "bastion-seal",
      upgrades: 0,
      usesLeft: null,
    };
    expect(shield).toBeDefined();
    if (!shield) throw new Error("Test setup failed.");
    state.deck.push(bastion);
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: shield.id, symbolId: shield.symbolId, bonus: 0 };
    state.board[1] = { cardId: bastion.id, symbolId: bastion.symbolId, bonus: 0 };

    useSlot(state, 0, fixedRandom);
    expect(state.hero.block).toBe(20);
    useSlot(state, 1, fixedRandom);
    expect(state.hero.maxBlock).toBe(29);
    expect(state.hero.block).toBe(20);
  });

  it("lets the player pick which of three deck symbols to upgrade, then reveals it", () => {
    const state = startRun(fixedRandom);
    state.screen = "rewardChoice";
    chooseRewardKind(state, "upgrade", fixedRandom);
    expect(state.screen).toBe("upgradePick");
    expect(state.upgradeOptions).toHaveLength(3);
    expect(new Set(state.upgradeOptions.map((id) => state.deck.find((card) => card.id === id)?.symbolId)).size).toBe(3);
    const cardId = state.upgradeOptions[1];
    const card = state.deck.find((entry) => entry.id === cardId);
    if (!cardId || !card) throw new Error("Test setup failed.");

    selectUpgrade(state, "not-offered");
    expect(state.screen).toBe("upgradePick");
    selectUpgrade(state, cardId);

    expect(state.screen).toBe("upgradeReveal");
    expect(state.upgradeCardId).toBe(cardId);
    expect(card.upgrades).toBe(1);
    finishCardUpgrade(state, fixedRandom);
    expect(state.screen).toBe("combat");
    expect(state.floor).toBe(2);
  });

  it("offers a stat boost of health, gold or block that grows with the floor", () => {
    const state = startRun(fixedRandom);
    state.screen = "rewardChoice";
    chooseRewardKind(state, "stat", fixedRandom);
    expect(state.screen).toBe("statReward");
    expect(state.statOptions.map((option) => option.id)).toEqual(["health", "gold", "block"]);
    expect(state.statOptions.every((option) => option.amount === 5)).toBe(true);

    const maxHealth = state.hero.maxHealth;
    selectStat(state, "health", fixedRandom);
    expect(state.hero.maxHealth).toBe(maxHealth + 5);
    expect(state.screen).toBe("combat");
    expect(state.floor).toBe(2);

    state.floor = 19;
    expect(statAmount(state)).toBeGreaterThan(5);
    state.screen = "rewardChoice";
    chooseRewardKind(state, "stat", fixedRandom);
    const block = state.hero.maxBlock;
    selectStat(state, "block", fixedRandom);
    expect(state.hero.maxBlock).toBe(block + statAmount({ ...state, floor: 19 }));
    state.floor = 3;
    state.screen = "rewardChoice";
    chooseRewardKind(state, "stat", fixedRandom);
    selectStat(state, "gold", fixedRandom);
    expect(state.gold).toBeGreaterThanOrEqual(5);
  });
  it("retains hero block across turns", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "sawthem", fixedRandom);
    state.hero.block = 3;
    const initialHealth = state.hero.health;

    endTurn(state, fixedRandom);

    expect(state.hero.health).toBe(initialHealth);
    expect(state.hero.block).toBe(3);
    expect(state.turn).toBe(1);
    expect(state.actions).toBe(2);
    expect(state.board).toHaveLength(9);
  });

  it("retains enemy block across turns and only loses it to damage", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "sawthem", fixedRandom);
    if (!state.enemy) throw new Error("Test setup failed.");

    // Skip the opening charge so the next intent is the enemy's block.
    state.turn = state.enemy.intents.findIndex((intent) => intent.kind === "block");
    const blockIntent = state.enemy.intents[state.turn];
    const gain = blockIntent?.kind === "block" ? blockIntent.amount + state.enemy.charge : 0;
    expect(gain).toBeGreaterThan(0);
    state.enemy.block = 5;
    state.hero.block = 3;
    endTurn(state, fixedRandom);
    expect(state.enemy.block).toBe(5 + gain);
    expect(state.hero.block).toBe(3);

    const next = state.enemy.intents[state.turn];
    expect(next?.kind).not.toBe("block");
    endTurn(state, fixedRandom);
    expect(state.enemy.block).toBe(5 + gain);
  });

  it("defeats the player when an enemy intent deals lethal damage", () => {
    const state = createMenuState();
    state.screen = "combat";
    state.enemy = {
      id: "test-enemy",
      name: "Test Enemy",
      rank: "regular",
      health: 10,
      maxHealth: 10,
      maxBlock: 10,
      block: 0,
      charge: 0,
      intents: [{ kind: "attack", amount: 5 }],
    };
    state.hero.health = 4;

    endTurn(state, fixedRandom);

    expect(state.screen).toBe("defeat");
    expect(state.hero.health).toBe(0);
  });

  it("adds a coin to the deck at the start of every battle, with none in the starter deck", () => {
    expect(STARTING_DECK_IDS.some((id) => SYMBOL_BY_ID.get(id)?.class === "coin")).toBe(false);
    const state = startRun(fixedRandom);
    const coins = () => state.deck.filter((card) => SYMBOL_BY_ID.get(card.symbolId)?.class === "coin");
    expect(coins()).toHaveLength(1);
    state.screen = "rewardChoice";
    chooseRewardKind(state, "stat", fixedRandom);
    selectStat(state, "health", fixedRandom);
    expect(state.floor).toBe(2);
    expect(coins()).toHaveLength(2);
  });

  it("pays the coin's gold when it is used", () => {
    const state = startRun(fixedRandom);
    const coin = state.deck.find((card) => SYMBOL_BY_ID.get(card.symbolId)?.class === "coin");
    if (!coin) throw new Error("Test setup failed.");
    const amount = SYMBOL_BY_ID.get(coin.symbolId)?.effects[0]?.amount ?? 0;
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: coin.id, symbolId: coin.symbolId, bonus: 0 };
    useSlot(state, 0, fixedRandom);
    expect(state.gold).toBe(amount);
  });

  it("pays gold only when a battle is won, never for actions taken", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    if (!state.enemy) throw new Error("Test setup failed.");
    expect(state.rewardGold).toBeGreaterThan(0);
    const buckler = state.deck.find((card) => card.symbolId === "dagnur-shield");
    if (!buckler) throw new Error("Test setup failed.");
    for (let turn = 0; turn < 5; turn += 1) {
      state.actions = 2;
      state.board = Array.from({ length: 9 }, () => null);
      state.board[0] = { cardId: buckler.id, symbolId: buckler.symbolId, bonus: 0 };
      useSlot(state, 0, fixedRandom);
    }
    expect(state.gold).toBe(0);

    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    if (!sword) throw new Error("Test setup failed.");
    state.enemy.health = 1;
    state.actions = 2;
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };
    const payout = state.rewardGold;
    useSlot(state, 0, fixedRandom);
    expect(state.screen).toBe("rewardChoice");
    expect(state.gold).toBe(payout);
  });

  it("offers three potions and three distinct utility symbols each turn, priced by rarity", () => {
    const state = startRun(fixedRandom);
    const { shop } = state;
    expect(shop.potions).toHaveLength(3);
    const kinds = ["heal", "maxHealth", "maxBlock"];
    shop.potions.forEach((item, index) => {
      const symbol = SYMBOL_BY_ID.get(item?.symbolId ?? "");
      expect(symbol?.effects[0]?.kind).toBe(kinds[index]);
      expect(item?.price).toBe({ common: 2, uncommon: 4, rare: 6 }[symbol?.rarity ?? "common"]);
    });
    expect(shop.utility).toHaveLength(3);
    expect(new Set(shop.utility.map((item) => item?.symbolId)).size).toBe(3);
    for (const item of shop.utility) {
      const symbol = SYMBOL_BY_ID.get(item?.symbolId ?? "");
      expect(["coin", "upgrader", "utility"]).toContain(symbol?.class);
      expect(item?.price).toBe({ common: 2, uncommon: 4, rare: 6 }[symbol?.rarity ?? "common"]);
    }
    expect(shop.upgradePrice).toBe(3);

    endTurn(state, fixedRandom);
    expect(state.shop.potions.every((item) => item !== null)).toBe(true);
    expect(state.shop.utility.every((item) => item !== null)).toBe(true);
  });

  it("draws shop utility offers from coins, upgraders and utility symbols (gems, rerolls, destroyers, free-adjacent)", () => {
    let seed = 77;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const state = startRun(fixedRandom);
    const seen = new Set<string>();
    for (let trial = 0; trial < 300; trial += 1) {
      startCombat(state, "canthearu", random);
      for (const item of state.shop.utility) seen.add(item?.symbolId ?? "");
    }
    for (const id of ["loaded-dice", "purging-flame", "quicksilver-sigil", "spark-gem", "focus-gem", "power-gem", "copper-coin", "optimizer", "war-horn"]) {
      expect(seen.has(id)).toBe(true);
    }
    for (const id of seen) expect(["coin", "upgrader", "utility"]).toContain(SYMBOL_BY_ID.get(id)?.class);
    expect(["valnir-sword", "dagnur-shield", "red-tonic", "heart-charm"].some((id) => seen.has(id))).toBe(false);
  });

  it("rolls potion rarities from the same odds as rewards", () => {
    let seed = 21;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const state = startRun(fixedRandom);
    const counts = { common: 0, uncommon: 0, rare: 0 };
    const trials = 1500;
    for (let trial = 0; trial < trials; trial += 1) {
      startCombat(state, "canthearu", random);
      for (const item of state.shop.potions) {
        const rarity = SYMBOL_BY_ID.get(item?.symbolId ?? "")?.rarity;
        if (rarity) counts[rarity] += 1;
      }
    }
    const weights = rarityWeights(0);
    for (const rarity of ["common", "uncommon", "rare"] as const) {
      expect(counts[rarity] / (trials * 3)).toBeCloseTo(weights[rarity], 1);
    }
  });

  it("lets gold buy a shop symbol and spawns it on a random open board cell", () => {
    const state = startRun(fixedRandom);
    const item = state.shop.potions[0];
    if (!item) throw new Error("Test setup failed.");
    state.board = Array.from({ length: 9 }, () => null);
    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    if (!sword) throw new Error("Test setup failed.");
    state.board[0] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };
    const deckSize = state.deck.length;

    state.gold = item.price - 1;
    expect(buyShopSymbol(state, { slot: "potion", index: 0 }, fixedRandom)).toEqual({ bought: false, cell: null });
    expect(state.deck).toHaveLength(deckSize);

    state.gold = item.price;
    const result = buyShopSymbol(state, { slot: "potion", index: 0 }, fixedRandom);
    expect(result.bought).toBe(true);
    expect(result.cell).not.toBeNull();
    expect(result.cell).not.toBe(0);
    expect(state.gold).toBe(0);
    expect(state.deck).toHaveLength(deckSize + 1);
    const spawned = state.board[result.cell as number];
    expect(spawned?.symbolId).toBe(item.symbolId);
    expect(state.deck.some((card) => card.id === spawned?.cardId)).toBe(true);
    expect(state.shop.potions[0]).toBeNull();
    expect(buyShopSymbol(state, { slot: "potion", index: 0 }, fixedRandom).bought).toBe(false);
  });

  it("picks the spawn cell at random among the open cells", () => {
    const cells = new Set<number>();
    for (let step = 0; step < 40; step += 1) {
      const state = startRun(fixedRandom);
      state.gold = 20;
      state.board = Array.from({ length: 9 }, () => null);
      const random = (): number => (step + 0.5) / 40;
      const result = buyShopSymbol(state, { slot: "utility", index: 0 }, random);
      if (result.cell !== null) cells.add(result.cell);
    }
    expect(cells.size).toBeGreaterThan(5);
  });

  it("keeps a bought symbol for the next deal when the board is full", () => {
    const state = startRun(fixedRandom);
    state.gold = 20;
    const filler = state.deck.slice(0, 9);
    state.board = filler.map((card) => ({ cardId: card.id, symbolId: card.symbolId, bonus: 0 }));
    const deckSize = state.deck.length;
    const result = buyShopSymbol(state, { slot: "utility", index: 0 }, fixedRandom);
    expect(result).toEqual({ bought: true, cell: null });
    expect(state.deck).toHaveLength(deckSize + 1);
    expect(state.board.filter(Boolean)).toHaveLength(9);
  });

  it("gives a spawned symbol the line-match bonus it creates", () => {
    const state = startRun(fixedRandom);
    state.gold = 20;
    const swords = state.deck.filter((card) => card.symbolId === "valnir-sword");
    const others = state.deck.filter((card) => card.symbolId !== "valnir-sword");
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: swords[0]?.id ?? "", symbolId: "valnir-sword", bonus: 2 };
    state.board[1] = { cardId: swords[1]?.id ?? "", symbolId: "valnir-sword", bonus: 2 };
    for (let cell = 3; cell < 9; cell += 1) {
      const card = others[cell];
      state.board[cell] = { cardId: card?.id ?? "", symbolId: card?.symbolId ?? "", bonus: 0 };
    }
    state.shop.utility[0] = { symbolId: "valnir-sword", price: 1 };
    const result = buyShopSymbol(state, { slot: "utility", index: 0 }, fixedRandom);
    expect(result.cell).toBe(2);
    expect([0, 1, 2].map((cell) => state.board[cell]?.bonus)).toEqual([3, 3, 3]);
  });

  it("sells a +1 upgrade for 3 gold on any symbol currently on the board", () => {
    const state = startRun(fixedRandom);
    const cell = state.board.findIndex(Boolean);
    const card = state.deck.find((candidate) => candidate.id === state.board[cell]?.cardId);
    if (cell < 0 || !card) throw new Error("Test setup failed.");
    state.gold = 2;
    expect(buyShopUpgrade(state, cell)).toBe(false);
    expect(card.upgrades).toBe(0);

    state.gold = 9;
    state.board[8] = null;
    expect(buyShopUpgrade(state, 8)).toBe(false);
    expect(buyShopUpgrade(state, 99)).toBe(false);
    expect(state.gold).toBe(9);

    expect(buyShopUpgrade(state, cell)).toBe(true);
    expect(card.upgrades).toBe(1);
    expect(state.gold).toBe(6);
    expect(buyShopUpgrade(state, cell)).toBe(true);
    expect(card.upgrades).toBe(2);
    expect(state.gold).toBe(3);
  });

  it("applies the run settings: short runs end on an earlier floor", () => {
    const state = startRun(fixedRandom, { difficulty: "easy", length: "short" });
    expect(state.finalFloor).toBe(5);
    state.floor = 4;
    state.screen = "battleReward";
    state.rewardOptions = [SYMBOLS[0] as (typeof SYMBOLS)[number]];
    state.rewardUpgrades = [0];
    selectReward(state, state.rewardOptions[0]?.id ?? "", fixedRandom);
    expect(state.floor).toBe(5);
    expect(state.enemy?.rank).toBe("boss");
  });

  it("follows the rarity weights when drawing symbols", () => {
    let seed = 11;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    for (const progress of [0, 1]) {
      const counts = { common: 0, uncommon: 0, rare: 0 };
      const trials = 4000;
      for (let trial = 0; trial < trials; trial += 1) {
        for (const symbol of drawSymbols(random, 3, progress)) counts[symbol.rarity] += 1;
      }
      const weights = rarityWeights(progress);
      for (const rarity of ["common", "uncommon", "rare"] as const) {
        expect(counts[rarity] / (trials * 3)).toBeCloseTo(weights[rarity], 1);
      }
    }
  });
  it("makes every floor a battle, with a miniboss every fifth floor and a boss last", () => {
    const state = startRun(fixedRandom);
    for (let floor = 1; floor < FINAL_FLOOR; floor += 1) {
      expect(state.screen).toBe("combat");
      expect(state.floor).toBe(floor);
      expect(state.enemy?.rank).toBe(floor % 5 === 0 ? "miniboss" : "regular");
      expect(isMinibossFloor(floor, FINAL_FLOOR)).toBe(floor % 5 === 0);
      state.screen = "rewardChoice";
      chooseRewardKind(state, "stat", fixedRandom);
      selectStat(state, "gold", fixedRandom);
    }
    expect(state.floor).toBe(FINAL_FLOOR);
    expect(state.enemy?.rank).toBe("boss");
    expect(isMinibossFloor(FINAL_FLOOR, FINAL_FLOOR)).toBe(false);
  });

  it("has 10 regular enemies, 2 minibosses and 2 bosses with unique ids, each with its own intent cycle", () => {
    const ranks = (rank: string) => ENEMIES.filter((enemy) => enemy.rank === rank).length;
    expect([ranks("regular"), ranks("miniboss"), ranks("boss")]).toEqual([10, 2, 2]);
    expect(new Set(ENEMIES.map((enemy) => enemy.id)).size).toBe(ENEMIES.length);
    expect(new Set(ENEMIES.map((enemy) => JSON.stringify(enemy.intents))).size).toBe(ENEMIES.length);
  });

  it("picks the miniboss and boss at random from their pools", () => {
    for (const [floor, rank] of [[5, "miniboss"], [FINAL_FLOOR, "boss"]] as const) {
      const seen = new Set<string>();
      for (const roll of [0, 0.99]) {
        const state = startRun(() => roll);
        state.floor = floor - 1;
        state.screen = "rewardChoice";
        chooseRewardKind(state, "stat", () => roll);
        selectStat(state, "gold", () => roll);
        expect(state.enemy?.rank).toBe(rank);
        seen.add(state.enemy?.id ?? "");
      }
      expect(seen.size).toBe(2);
    }
  });

  it("restores a quarter of maximum health after a victory", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    if (!sword || !state.enemy) throw new Error("Test setup failed.");
    state.hero.health = 5;
    state.enemy.health = 1;
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };
    useSlot(state, 0, fixedRandom);
    expect(state.hero.health).toBe(10);
  });

  it("makes every permanent-upgrade symbol free on the board", () => {
    const upgraders = SYMBOLS.filter((symbol) =>
      symbol.effects.some((effect) => effect.kind === "boostAdjacent" || effect.kind === "boostAdjacentAll"),
    );
    expect(upgraders.length).toBeGreaterThanOrEqual(4);
    for (const symbol of upgraders) expect(symbol.actionCost).toBe(0);
  });
  it("makes elite fights offer uncommon or rare rewards", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "rabbel", fixedRandom);
    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    expect(sword).toBeDefined();
    if (!sword || !state.enemy) throw new Error("Test setup failed.");
    state.enemy.health = 1;
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };

    useSlot(state, 0, fixedRandom);
    chooseRewardKind(state, "symbol", fixedRandom);

    expect(state.screen).toBe("battleReward");
    expect(state.rewardOptions).toHaveLength(3);
    expect(state.rewardOptions.every((symbol) => symbol.rarity !== "common")).toBe(true);
  });

  it("wins the run when the final boss is defeated", () => {
    const state = startRun(fixedRandom);
    state.floor = FINAL_FLOOR;
    startCombat(state, "romulis", fixedRandom);
    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    expect(sword).toBeDefined();
    if (!sword || !state.enemy) throw new Error("Test setup failed.");
    state.enemy.health = 1;
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };

    useSlot(state, 0, fixedRandom);

    expect(state.screen).toBe("victory");
    expect(state.enemy.health).toBe(0);
  });

  it("starts with 2-power attackers and shields only, and no 1-power symbols exist", () => {
    for (const id of ["dagger", "buckler", "needle"]) {
      expect(SYMBOLS.some((symbol) => symbol.id === id)).toBe(false);
    }
    const state = startRun(fixedRandom);
    expect(state.deck).toHaveLength(12);
    expect(state.deck.filter((card) => card.symbolId === "valnir-sword")).toHaveLength(5);
    expect(state.deck.filter((card) => card.symbolId === "dagnur-shield")).toHaveLength(4);
  });

  it("makes every enemy charge at some point", () => {
    for (const enemy of ENEMIES) {
      expect(enemy.intents.some((intent) => intent.kind === "charge")).toBe(true);
    }
  });

  it("spreads boosts over a multi-effect symbol instead of doubling them", () => {
    const twoStat = {
      id: "test-two-stat",
      name: "Two Stat",
      rarity: "common" as const,
      description: "",
      class: "weapon" as const,
      effects: [
        { kind: "damage" as const, amount: 1 },
        { kind: "block" as const, amount: 1 },
      ],
    };
    const amounts = (boost: number) => [0, 1].map((index) => boostedAmount(twoStat, index, boost));
    expect(amounts(0)).toEqual([1, 1]);
    expect(amounts(1)).toEqual([2, 1]);
    expect(amounts(2)).toEqual([2, 2]);
    expect(amounts(3)).toEqual([3, 2]);
    const sword = SYMBOL_BY_ID.get("valnir-sword");
    if (!sword) throw new Error("Test setup failed.");
    expect(boostedAmount(sword, 0, 3)).toBe(5);
  });
  it("makes copper coins free and exhaust after 3 uses", () => {
    expect(SYMBOL_BY_ID.get("copper-coin")?.exhaustAfter).toBe(3);
    expect(SYMBOL_BY_ID.get("copper-coin")?.actionCost).toBe(0);
  });

  it("draws stat boosters, potions and upgraders more often than the basic weapons", () => {
    let seed = 5;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const commons = SYMBOLS.filter((symbol) => symbol.rarity === "common");
    const helpful = (symbol: { class: string }) => ["booster", "potion", "upgrader"].includes(symbol.class);
    const uniformWeapons = commons.filter((symbol) => symbol.class === "weapon").length / commons.length;
    const uniformHelpful = commons.filter(helpful).length / commons.length;
    let weapons = 0;
    let helpfulDraws = 0;
    let total = 0;
    for (let trial = 0; trial < 4000; trial += 1) {
      const [symbol] = drawSymbols(() => random(), 1, 0, false, commons);
      if (!symbol) continue;
      total += 1;
      if (symbol.class === "weapon") weapons += 1;
      if (helpful(symbol)) helpfulDraws += 1;
    }
    expect(weapons / total).toBeLessThan(uniformWeapons);
    expect(helpfulDraws / total).toBeGreaterThan(uniformHelpful);
    expect(drawWeight({ class: "booster" })).toBeGreaterThan(drawWeight({ class: "weapon" }));
  });

  it("classifies symbols into weapon, potion, booster, coin, upgrader, utility and special by their effects", () => {
    const classOf = (id: string) => SYMBOL_BY_ID.get(id)?.class;
    for (const id of ["valnir-sword", "dagnur-shield"]) expect(classOf(id)).toBe("weapon");
    for (const id of ["red-tonic", "blue-tonic", "golden-tonic"]) expect(classOf(id)).toBe("potion");
    for (const id of ["heart-charm", "heart-amulet", "heartstone", "bastion-pebble", "bastion-ward", "bastion-seal"]) {
      expect(classOf(id)).toBe("booster");
    }
    for (const id of ["copper-coin"]) expect(classOf(id)).toBe("coin");
    for (const id of ["optimizer", "smiths-blessing", "masterwork-rune", "anvil-of-ages", "rally-charm", "rally-banner", "war-horn"]) {
      expect(classOf(id)).toBe("upgrader");
    }
    for (const id of ["loaded-dice", "quicksilver-sigil", "purging-flame", "spark-gem", "focus-gem", "power-gem"]) {
      expect(classOf(id)).toBe("utility");
    }
    for (const symbol of SYMBOLS) expect(symbol.class).toBe(classifySymbol(symbol));
  });

  it("makes Purging Flame a common symbol", () => {
    expect(SYMBOL_BY_ID.get("purging-flame")?.rarity).toBe("common");
  });

  it("lets boost and upgrade symbols touch weapons and potions, and Purging Flame touch every class", () => {
    for (const id of ["rally-charm", "rally-banner", "war-horn", "optimizer", "smiths-blessing", "masterwork-rune", "anvil-of-ages"]) {
      expect(SYMBOL_BY_ID.get(id)?.affectsSymbolClasses).toEqual(["weapon", "potion"]);
    }
    expect(SYMBOL_BY_ID.get("purging-flame")?.affectsSymbolClasses).toEqual([...ALL_SYMBOL_CLASSES]);
  });

  it("rally symbols only boost adjacent weapons, and the boost changes their stats", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "krieger", fixedRandom);
    if (!state.enemy) throw new Error("Test setup failed.");
    state.enemy.block = 0;
    state.hero.block = 0;
    state.deck.push(
      { id: "h", symbolId: "war-horn", upgrades: 0, usesLeft: 3 },
      { id: "sh", symbolId: "dagnur-shield", upgrades: 0, usesLeft: null },
      { id: "sw", symbolId: "valnir-sword", upgrades: 0, usesLeft: null },
      { id: "gem", symbolId: "spark-gem", upgrades: 0, usesLeft: 3 },
    );
    state.board = Array.from({ length: 9 }, () => null);
    state.board[4] = { cardId: "h", symbolId: "war-horn", bonus: 0 };
    state.board[3] = { cardId: "sh", symbolId: "dagnur-shield", bonus: 0 };
    state.board[5] = { cardId: "sw", symbolId: "valnir-sword", bonus: 0 };
    state.board[1] = { cardId: "gem", symbolId: "spark-gem", bonus: 0 };
    state.actions = 5;
    useSlot(state, 4, fixedRandom);
    expect(state.board[3]?.bonus).toBe(9);
    expect(state.board[5]?.bonus).toBe(9);
    expect(state.board[1]?.bonus).toBe(0);
    const health = state.enemy.health;
    useSlot(state, 3, fixedRandom);
    expect(state.hero.block).toBe(11);
    useSlot(state, 5, fixedRandom);
    expect(health - state.enemy.health).toBe(11);
  });

  it("only lets perma-upgrades target adjacent weapons and potions, and Purging Flame target anything", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    state.deck.push(
      { id: "o", symbolId: "optimizer", upgrades: 0, usesLeft: 3 },
      { id: "f", symbolId: "purging-flame", upgrades: 0, usesLeft: 2 },
      { id: "w", symbolId: "valnir-sword", upgrades: 0, usesLeft: null },
      { id: "g", symbolId: "spark-gem", upgrades: 0, usesLeft: 3 },
      { id: "t", symbolId: "red-tonic", upgrades: 0, usesLeft: 3 },
      { id: "h", symbolId: "heart-charm", upgrades: 0, usesLeft: 1 },
      { id: "a", symbolId: "anvil-of-ages", upgrades: 0, usesLeft: 1 },
    );
    state.board = Array.from({ length: 9 }, () => null);
    state.board[4] = { cardId: "o", symbolId: "optimizer", bonus: 0 };
    state.board[3] = { cardId: "w", symbolId: "valnir-sword", bonus: 0 };
    state.board[5] = { cardId: "g", symbolId: "spark-gem", bonus: 0 };
    state.board[1] = { cardId: "t", symbolId: "red-tonic", bonus: 0 };
    state.board[7] = { cardId: "h", symbolId: "heart-charm", bonus: 0 };
    expect(validTargets(state, 4)).toEqual([3, 1]);
    expect(useSlot(state, 4, fixedRandom, 5)).toBe(false);
    expect(useSlot(state, 4, fixedRandom, 7)).toBe(false);
    expect(state.deck.find((card) => card.id === "g")?.upgrades).toBe(0);

    state.board[4] = { cardId: "f", symbolId: "purging-flame", bonus: 0 };
    expect(validTargets(state, 4)).toEqual([3, 5, 1, 7]);

    state.board[4] = { cardId: "a", symbolId: "anvil-of-ages", bonus: 0 };
    expect(useSlot(state, 4, fixedRandom)).toBe(true);
    const upgrades = (id: string) => state.deck.find((card) => card.id === id)?.upgrades;
    expect([upgrades("w"), upgrades("t"), upgrades("g"), upgrades("h")]).toEqual([3, 3, 0, 0]);
  });

  it("lets the player browse reward kinds and come back without rerolling them", () => {
    const state = startRun(fixedRandom);
    startCombat(state, "canthearu", fixedRandom);
    const sword = state.deck.find((card) => card.symbolId === "valnir-sword");
    if (!sword || !state.enemy) throw new Error("Test setup failed.");
    state.enemy.health = 1;
    state.board = Array.from({ length: 9 }, () => null);
    state.board[0] = { cardId: sword.id, symbolId: sword.symbolId, bonus: 0 };
    useSlot(state, 0, fixedRandom);
    expect(state.screen).toBe("rewardChoice");
    backToRewardChoice(state);
    expect(state.screen).toBe("rewardChoice");

    chooseRewardKind(state, "symbol", fixedRandom);
    const offered = state.rewardOptions.map((symbol) => symbol.id);
    backToRewardChoice(state);
    expect(state.screen).toBe("rewardChoice");
    chooseRewardKind(state, "stat", fixedRandom);
    expect(state.screen).toBe("statReward");
    backToRewardChoice(state);
    chooseRewardKind(state, "upgrade", fixedRandom);
    const upgradeOffer = [...state.upgradeOptions];
    backToRewardChoice(state);
    chooseRewardKind(state, "upgrade", fixedRandom);
    expect(state.upgradeOptions).toEqual(upgradeOffer);
    backToRewardChoice(state);
    chooseRewardKind(state, "symbol", fixedRandom);
    expect(state.rewardOptions.map((symbol) => symbol.id)).toEqual(offered);
    expect(state.floor).toBe(1);
  });

  it("keeps only Valnir Sword and Dagnur Shield as damage and block symbols", () => {
    const fighters = SYMBOLS.filter((symbol) =>
      symbol.effects.some((effect) => effect.kind === "damage" || effect.kind === "block"),
    );
    expect(fighters.map((symbol) => symbol.id).sort()).toEqual(["dagnur-shield", "valnir-sword"]);
  });
  it("caps gold paid outside the board at 3 per floor", () => {
    for (const elite of [false, true]) {
      for (const floor of [1, 5, 10, 19]) {
        expect(battleGold(500, floor, { difficulty: "hard", length: "short" }, elite)).toBeLessThanOrEqual(3);
      }
    }
  });

  it("applies line-match bonuses to non-weapon symbols exactly like weapons", () => {
    const specials = SYMBOLS.filter((symbol) => symbol.class !== "weapon");
    expect(specials.length).toBeGreaterThan(2);
    const state = startRun(fixedRandom);
    startCombat(state, "krieger", fixedRandom);
    state.deck.push(
      { id: "g1", symbolId: "spark-gem", upgrades: 0, usesLeft: 3 },
      { id: "g2", symbolId: "spark-gem", upgrades: 0, usesLeft: 3 },
      { id: "c1", symbolId: "copper-coin", upgrades: 0, usesLeft: 2 },
      { id: "c2", symbolId: "copper-coin", upgrades: 0, usesLeft: 2 },
      { id: "c3", symbolId: "copper-coin", upgrades: 0, usesLeft: 2 },
    );
    state.board = Array.from({ length: 9 }, () => null);
    // Two gems down a column, three coins along the main diagonal's anti-line (2, 4, 6).
    state.board[0] = { cardId: "g1", symbolId: "spark-gem", bonus: 0 };
    state.board[3] = { cardId: "g2", symbolId: "spark-gem", bonus: 0 };
    state.board[2] = { cardId: "c1", symbolId: "copper-coin", bonus: 0 };
    state.board[4] = { cardId: "c2", symbolId: "copper-coin", bonus: 0 };
    state.board[6] = { cardId: "c3", symbolId: "copper-coin", bonus: 0 };
    for (const match of findLineMatches(state.board)) {
      for (const cell of match.cells) (state.board[cell] as { bonus: number }).bonus += match.length;
    }
    expect([state.board[0]?.bonus, state.board[3]?.bonus]).toEqual([2, 2]);
    expect([2, 4, 6].map((cell) => state.board[cell]?.bonus)).toEqual([3, 3, 3]);

    state.actions = 0;
    useSlot(state, 0, fixedRandom);
    expect(state.actions).toBe(3);
    useSlot(state, 2, fixedRandom);
    expect(state.gold).toBe(4);
  });});
