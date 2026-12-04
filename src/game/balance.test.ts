import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  FINAL_FLOOR,
  LENGTHS,
  battleGold,
  difficulty,
  enemyScale,
  equivalentFloor,
  expectedTurns,
} from "./balance";
import { simulateRun } from "./bot";
import type { RunSettings } from "./types";

function bot(settings: RunSettings, runs: number): { winRate: number; medianDeath: number } {
  let wins = 0;
  const deaths: number[] = [];
  for (let seed = 1; seed <= runs; seed += 1) {
    const result = simulateRun(seed, settings);
    if (result.won) wins += 1;
    else deaths.push(result.floor);
  }
  deaths.sort((a, b) => a - b);
  return { winRate: wins / runs, medianDeath: deaths[Math.floor(deaths.length / 2)] ?? Infinity };
}

describe("run settings", () => {
  it("offers a short and a long run", () => {
    expect(FINAL_FLOOR).toBe(20);
    expect(LENGTHS.long.floors).toBe(20);
    expect(LENGTHS.short.floors).toBeLessThan(LENGTHS.long.floors);
    expect(equivalentFloor(LENGTHS.short.floors, { ...DEFAULT_SETTINGS, length: "short" })).toBe(
      LENGTHS.short.equivalentFloors,
    );
  });

  it("makes easy enemies weaker than hard ones on every floor", () => {
    for (let floor = 1; floor <= FINAL_FLOOR; floor += 1) {
      const easy = enemyScale(floor, false, false, { difficulty: "easy", length: "long" });
      const hard = enemyScale(floor, false, false, { difficulty: "hard", length: "long" });
      expect(easy.health).toBeLessThan(hard.health);
      expect(easy.attack).toBeLessThan(hard.attack);
    }
    expect(difficulty(FINAL_FLOOR)).toBeGreaterThan(difficulty(1));
  });
});

describe("gold rewards", () => {
  it("follow the expected battle length and never vanish", () => {
    const early = expectedTurns(20, 1);
    expect(early).toBeGreaterThan(1.5);
    expect(early).toBeLessThan(10);
    const gold = (floor: number, elite: boolean) => battleGold(20 + floor * 5, floor, DEFAULT_SETTINGS, elite);
    expect(gold(1, false)).toBeGreaterThanOrEqual(1);
    expect(gold(FINAL_FLOOR - 1, false)).toBeGreaterThanOrEqual(1);
    expect(gold(5, true)).toBeGreaterThan(gold(5, false));
  });

  it("pays short runs more per fight so the hero keeps pace", () => {
    const short = { ...DEFAULT_SETTINGS, length: "short" as const };
    expect(battleGold(60, 2, short, false)).toBeGreaterThanOrEqual(battleGold(60, 2, DEFAULT_SETTINGS, false));
  });
});

describe("simulated runs", () => {
  it("keeps hard runs hard and easy runs more winnable", () => {
    const hard = bot({ difficulty: "hard", length: "long" }, 60);
    const easy = bot({ difficulty: "easy", length: "long" }, 60);
    expect(hard.winRate).toBeLessThan(0.4);
    expect(easy.winRate).toBeGreaterThanOrEqual(hard.winRate);
    expect(easy.medianDeath).toBeGreaterThan(hard.medianDeath);
  });

  it("lets a bot finish short runs on easy", () => {
    const easy = bot({ difficulty: "easy", length: "short" }, 60);
    expect(easy.winRate).toBeGreaterThan(0.05);
  });
});