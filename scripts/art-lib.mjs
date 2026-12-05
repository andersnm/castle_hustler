import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const GRID = 3;
export const SHEET_SIZE = GRID * GRID;
export const KEY_COLOR = "#FF00FF";

export const briefs = JSON.parse(readFileSync(join(ROOT, "art", "symbol-briefs.json"), "utf8"));
// The hero and every enemy, keyed by id; their art is art/characters/<id>.png.
export const characterBriefs = JSON.parse(readFileSync(join(ROOT, "art", "character-briefs.json"), "utf8"));
// Removed symbols keep their briefs so the cells of already generated sheets do not shift.
export const retired = new Set(JSON.parse(readFileSync(join(ROOT, "art", "retired.json"), "utf8")));
export const ids = Object.keys(briefs);

// Symbols listed here start a new sheet, so adding symbols never shifts the cells of sheets already generated.
const SHEET_STARTS = new Set(["copper-coin"]);

export const sheets = [];
let current = [];
for (const id of ids) {
  if (current.length === SHEET_SIZE || (SHEET_STARTS.has(id) && current.length > 0)) {
    sheets.push(current);
    current = [];
  }
  current.push(id);
}
if (current.length > 0) sheets.push(current);

export const sheetName = (index) => `sheet-${String(index + 1).padStart(2, "0")}`;
