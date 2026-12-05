// Slices generated sheets / single icons from art/incoming into art/symbols/<id>.png, and character images into art/characters/<id>.png. Run: npm run art:import
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import sharp from "sharp";
import { GRID, ROOT, briefs, characterBriefs, retired, sheetName, sheets } from "./art-lib.mjs";

const OUT_SIZE = 256;
// Characters keep their proportions and are scaled to fit inside this square.
const CHARACTER_SIZE = 512;
const EXTENSIONS = ["png", "jpg", "jpeg", "webp"];
const incoming = join(ROOT, "art", "incoming");
const outDir = join(ROOT, "art", "symbols");
const characterDir = join(ROOT, "art", "characters");
mkdirSync(incoming, { recursive: true });
mkdirSync(outDir, { recursive: true });
mkdirSync(characterDir, { recursive: true });

// Turns magenta-ish pixels transparent, with a soft edge to avoid pink fringes.
async function keyOut(buffer, width, height) {
  const { data } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const magentaness = Math.min(r, b) - g;
    if (magentaness > 110) {
      data[i + 3] = 0;
    } else if (magentaness > 50) {
      data[i + 3] = Math.round(data[i + 3] * (1 - (magentaness - 50) / 60));
      data[i] = Math.min(r, g + 40);
      data[i + 2] = Math.min(b, g + 40);
    }
  }
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function finish(buffer, width, height, id) {
  const keyed = await keyOut(buffer, width, height);
  await sharp(keyed)
    .trim()
    .resize(OUT_SIZE, OUT_SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(join(outDir, `${id}.png`));
  console.log(`  -> art/symbols/${id}.png`);
}

async function finishCharacter(buffer, width, height, id) {
  const keyed = await keyOut(buffer, width, height);
  await sharp(keyed)
    .trim()
    .resize(CHARACTER_SIZE, CHARACTER_SIZE, { fit: "inside" })
    .png()
    .toFile(join(characterDir, `${id}.png`));
  console.log(`  -> art/characters/${id}.png`);
}

let imported = 0;

for (const [index, group] of sheets.entries()) {
  const file = EXTENSIONS.map((ext) => join(incoming, `${sheetName(index)}.${ext}`)).find(existsSync);
  if (!file) continue;
  console.log(basename(file));
  const { width, height } = await sharp(file).metadata();
  const cellW = Math.floor(width / GRID);
  const cellH = Math.floor(height / GRID);
  for (const [i, id] of group.entries()) {
    if (retired.has(id)) continue;
    const left = (i % GRID) * cellW;
    const top = Math.floor(i / GRID) * cellH;
    const cell = await sharp(file).extract({ left, top, width: cellW, height: cellH }).png().toBuffer();
    await finish(cell, cellW, cellH, id);
    imported++;
  }
}

for (const name of readdirSync(incoming)) {
  const id = name.replace(/\.(png|jpe?g|webp)$/i, "");
  const character = id in characterBriefs;
  if (!character && (!(id in briefs) || retired.has(id))) continue;
  console.log(`${name}`);
  const file = join(incoming, name);
  const { width, height } = await sharp(file).metadata();
  const buffer = await sharp(file).png().toBuffer();
  if (character) await finishCharacter(buffer, width, height, id);
  else await finish(buffer, width, height, id);
  imported++;
}

console.log(imported === 0 ? "Nothing to import. Put sheets or images in art/incoming (see ART-PROMPTS.md)." : `Imported ${imported} image(s).`);
