import { describe, expect, it } from "vitest";
import briefs from "../../art/symbol-briefs.json";
import retired from "../../art/retired.json";
import { SYMBOLS } from "./content";

describe("art briefs", () => {
  it("has exactly one art brief per symbol", () => {
    expect(Object.keys(briefs).filter((id) => !retired.includes(id)).sort()).toEqual(SYMBOLS.map((symbol) => symbol.id).sort());
  });
});
