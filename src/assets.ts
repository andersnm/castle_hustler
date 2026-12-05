import type { ArtKey } from "./game/types";
import arena from "../art/arena1.jpg";
import logo from "../art/casterlogo.png";
import defeat from "../art/defeat.png";
import victory from "../art/victory.png";
import background from "../art/woodbg2.jpg";

export const ART_URLS: Record<ArtKey, string> = {
  "arena1.jpg": arena,
  "casterlogo.png": logo,
  "defeat.png": defeat,
  "victory.png": victory,
  "woodbg2.jpg": background,
};

const byFileName = (files: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split("/").pop()!.replace(/\.png$/, ""), url]));

// Every symbol's icon is art/symbols/<symbol id>.png (see ART-PROMPTS.md), keyed here by symbol id.
export const SYMBOL_ART_URLS = byFileName(
  import.meta.glob("../art/symbols/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>,
);

// The hero and every enemy are art/characters/<id>.png, keyed here by id ("hero" or the enemy id).
export const CHARACTER_ART_URLS = byFileName(
  import.meta.glob("../art/characters/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>,
);
