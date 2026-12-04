import arena from "../../arena1.jpg";
import background from "../../woodbg2.jpg";
import defeat from "../../defeat.png";
import enemy1 from "../../enemy.png";
import enemy2 from "../../enemy2.png";
import enemy3 from "../../enemy3.png";
import enemy4 from "../../enemy4.png";
import enemy5 from "../../enemy5.png";
import hero from "../../hero.png";
import logo from "../../casterlogo.png";
import victory from "../../victory.png";
import blueTonic from "../../sym_bluebottle.png";
import bottle from "../../sym_bottle1.png";
import fire from "../../sym_fire1.png";
import gem1 from "../../sym_gem1.png";
import gem2 from "../../sym_gem2.png";
import gem3 from "../../sym_gem3.png";
import heart from "../../sym_heart.png";
import shield1 from "../../sym_shield1.png";
import shield2 from "../../sym_shield2.png";
import shield3 from "../../sym_shield3.png";
import redTonic from "../../sym_redbottle.png";
import sword1 from "../../sym_sword1.png";
import sword2 from "../../sym_sword2.png";
import sword3 from "../../sym_sword3.png";
import type { ArtKey } from "./game/types";

// Generated per-symbol art (see ART-PROMPTS.md); symbols without a file fall back to their ArtKey.
const symbolFiles = import.meta.glob("../art/symbols/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

export const SYMBOL_ART_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(symbolFiles).map(([path, url]) => [path.split("/").pop()!.replace(/\.png$/, ""), url]),
);

export const ASSET_URLS: Record<ArtKey, string> = {
  "woodbg2.jpg": background,
  "arena1.jpg": arena,
  "casterlogo.png": logo,
  "hero.png": hero,
  "enemy.png": enemy1,
  "enemy2.png": enemy2,
  "enemy3.png": enemy3,
  "enemy4.png": enemy4,
  "enemy5.png": enemy5,
  "victory.png": victory,
  "defeat.png": defeat,
  "sym_sword1.png": sword1,
  "sym_sword2.png": sword2,
  "sym_sword3.png": sword3,
  "sym_shield1.png": shield1,
  "sym_shield2.png": shield2,
  "sym_shield3.png": shield3,
  "sym_gem1.png": gem1,
  "sym_gem2.png": gem2,
  "sym_gem3.png": gem3,
  "sym_heart.png": heart,
  "sym_redbottle.png": redTonic,
  "sym_bluebottle.png": blueTonic,
  "sym_bottle1.png": bottle,
  "sym_fire1.png": fire,
};
