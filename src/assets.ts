import type { ArtKey } from "./game/types";
import arena from "../art/arena1.jpg";
import logo from "../art/casterlogo.png";
import defeat from "../art/defeat.png";
import enemy1 from "../art/enemy.png";
import enemy2 from "../art/enemy2.png";
import enemy3 from "../art/enemy3.png";
import enemy4 from "../art/enemy4.png";
import enemy5 from "../art/enemy5.png";
import hero from "../art/hero.png";
import victory from "../art/victory.png";
import background from "../art/woodbg2.jpg";

export const ART_URLS: Record<ArtKey, string> = {
  "arena1.jpg": arena,
  "casterlogo.png": logo,
  "defeat.png": defeat,
  "enemy.png": enemy1,
  "enemy2.png": enemy2,
  "enemy3.png": enemy3,
  "enemy4.png": enemy4,
  "enemy5.png": enemy5,
  "hero.png": hero,
  "victory.png": victory,
  "woodbg2.jpg": background,
};

// Every symbol's icon is art/symbols/<symbol id>.png (see ART-PROMPTS.md), keyed here by symbol id.
const symbolFiles = import.meta.glob("../art/symbols/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

export const SYMBOL_ART_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(symbolFiles).map(([path, url]) => [path.split("/").pop()!.replace(/\.png$/, ""), url]),
);
