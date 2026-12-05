import { describe, expect, it } from "vitest";
import briefs from "../../art/symbol-briefs.json";
import characterBriefs from "../../art/character-briefs.json";
import retired from "../../art/retired.json";
import { CHARACTER_ART_URLS, SYMBOL_ART_URLS } from "../assets";
import { ENEMIES, SYMBOLS } from "./content";

const characterIds = ["hero", ...ENEMIES.map((enemy) => enemy.id)];

describe("art briefs", () => {
  it("has exactly one art brief per symbol", () => {
    expect(Object.keys(briefs).filter((id) => !retired.includes(id)).sort()).toEqual(SYMBOLS.map((symbol) => symbol.id).sort());
  });

  it("has an art/symbols/<id>.png icon for every symbol", () => {
    const missing = SYMBOLS.filter((symbol) => !SYMBOL_ART_URLS[symbol.id]);
    expect(missing.map((symbol) => symbol.id)).toEqual([]);
  });

  it("has exactly one character brief for the hero and every enemy, never sharing an id with a symbol", () => {
    expect(Object.keys(characterBriefs).sort()).toEqual([...characterIds].sort());
    expect(characterIds.filter((id) => id in briefs)).toEqual([]);
  });

  it("has an art/characters/<id>.png image for the hero and every enemy", () => {
    expect(characterIds.filter((id) => !CHARACTER_ART_URLS[id])).toEqual([]);
  });
});
