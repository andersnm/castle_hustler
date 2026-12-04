import { describe, expect, it } from "vitest";
import briefs from "../../art/symbol-briefs.json";
import retired from "../../art/retired.json";
import { SYMBOL_ART_URLS } from "../assets";
import { SYMBOLS } from "./content";

describe("art briefs", () => {
  it("has exactly one art brief per symbol", () => {
    expect(Object.keys(briefs).filter((id) => !retired.includes(id)).sort()).toEqual(SYMBOLS.map((symbol) => symbol.id).sort());
  });

  it("has an art/symbols/<id>.png icon for every symbol", () => {
    const missing = SYMBOLS.filter((symbol) => !SYMBOL_ART_URLS[symbol.id]);
    expect(missing.map((symbol) => symbol.id)).toEqual([]);
  });
});
