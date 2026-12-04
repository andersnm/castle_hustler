# Castle Hustler

3x3 slotmachine deckbuilder rougelike. 100% AI generated, based on an older (hand written) prototype.

## Run locally

From this directory:

```sh
npm install
npm run dev
```

## Art workflow

Symbol art is generated externally: `npm run art:prompts` writes `ART-PROMPTS.md`; save the generated sheets (png, jpg or webp) to `art/incoming/` as `sheet-NN.*` (or single icons as `<symbol-id>.*`) and run `npm run art:import`. Results land in `art/symbols/`; symbols without a file fall back to the placeholder art. Sheet 6 holds the three coin symbols.

## Validate and build

```sh
npm test
npm run build
```
