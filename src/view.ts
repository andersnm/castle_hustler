import { ART_URLS, CHARACTER_ART_URLS, SYMBOL_ART_URLS } from "./assets";
import { Fireworks } from "./fireworks";
import { DEFAULT_SETTINGS, DIFFICULTIES, LENGTHS } from "./game/balance";
import { ENEMIES, SYMBOLS, SYMBOL_BY_ID, boostedAmount, classNoun } from "./game/content";
import {
  availableActionCost,
  backToRewardChoice,
  buyShopSymbol,
  buyShopUpgrade,
  chooseRewardKind,
  statAmount,
  cardAt,
  createMenuState,
  endTurn,
  findLineMatches,
  finishCardUpgrade,
  intentDescription,
  needsTarget,
  selectReward,
  selectStat,
  selectUpgrade,
  startRun,
  symbolForCard,
  useSlot,
  validTargets,
} from "./game/model";
import type { LineMatch } from "./game/model";
import type { ArtKey, GameScreen, GameState, RunSettings, ShopItem } from "./game/types";

const WIDTH = 1280;
const HEIGHT = 720;
const CARD_SIZE = 148;
const CARD_GAP = 12;
const POP_MS = 520;
const ATTACK_MS = 650;
const DIM_FADE_MS = 250;
const BOARD_DIM_ALPHA = 0.6;
const POTION_CAPTIONS = ["HEAL POTION", "MAX HEALTH POTION", "MAX BLOCK POTION"];

type HitArea = {
  x: number;
  y: number;
  width: number;
  height: number;
  action: () => void;
};

type PointerPosition = { x: number; y: number };
type ReelSymbol = { symbolId: string; cardId: string; bonus: number } | null;
type ReelState = { columns: ReelSymbol[][]; startedAt: number };
type AttackMotion = {
  attacker: "hero" | "enemy";
  hitTarget: boolean;
  startedAt: number;
};

export class GameView {
  private readonly context: CanvasRenderingContext2D;
  private readonly images = new Map<ArtKey, HTMLImageElement>();
  private readonly symbolImages = new Map<string, HTMLImageElement>();
  private readonly characterImages = new Map<string, HTMLImageElement>();
  private readonly hitAreas: HitArea[] = [];
  private state: GameState;
  private spinning = false;
  private reelState: ReelState | null = null;
  private pointer: PointerPosition | null = null;
  private currentScreen: GameScreen = "menu";
  private screenEnteredAt = performance.now();
  private screenTimer: number | null = null;
  private frameScheduled = false;
  private readonly fireworks = new Fireworks();
  private winLines: { matches: LineMatch[]; startedAt: number } | null = null;
  private targeting: number | null = null;
  private attackMotion: AttackMotion | null = null;
  private settings: RunSettings = { ...DEFAULT_SETTINGS };
  private shopOpen = false;
  // True while the player is picking which board symbol to upgrade for gold.
  private shopUpgrading = false;
  // Hover animation per board cell: 0 = resting, 1 = fully lifted.
  private readonly hoverLift: number[] = Array.from({ length: 9 }, () => 0);
  // When each board cell last received a freshly bought symbol.
  private readonly cellPopAt: number[] = Array.from({ length: 9 }, () => -1000);
  private hoverUpdatedAt = performance.now();
  // Board dimming while shopping: 0 = normal, 1 = fully dimmed.
  private boardDim = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser does not support Canvas 2D.");
    this.context = context;
    this.state = createMenuState();
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
  }

  async loadAssets(): Promise<void> {
    const load = (source: string | undefined, label: string): Promise<HTMLImageElement> =>
      new Promise((resolve, reject) => {
        if (!source) throw new Error(`Missing game image: ${label}`);
        const image = new Image();
        image.addEventListener("load", () => resolve(image), { once: true });
        image.addEventListener("error", () => reject(new Error(`Unable to load game image: ${label}`)), {
          once: true,
        });
        image.src = source;
      });
    await Promise.all([
      ...(Object.entries(ART_URLS) as [ArtKey, string][]).map(async ([key, source]) => {
        this.images.set(key, await load(source, key));
      }),
      ...SYMBOLS.map(async ({ id }) => {
        this.symbolImages.set(id, await load(SYMBOL_ART_URLS[id], `art/symbols/${id}.png`));
      }),
      ...["hero", ...ENEMIES.map((enemy) => enemy.id)].map(async (id) => {
        this.characterImages.set(id, await load(CHARACTER_ART_URLS[id], `art/characters/${id}.png`));
      }),
    ]);
    this.render();
  }

  private drawSymbolImage(symbol: { id: string }, x: number, y: number, width: number, height: number): void {
    const image = this.symbolImages.get(symbol.id);
    if (image) this.context.drawImage(image, x, y, width, height);
  }

  // Fits a character ("hero" or an enemy id) inside the box without stretching, standing on its bottom edge.
  private drawCharacter(id: string, x: number, y: number, width: number, height: number): void {
    const image = this.characterImages.get(id);
    if (!image) return;
    const scale = Math.min(width / image.width, height / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    this.context.drawImage(image, x + (width - drawWidth) / 2, y + height - drawHeight, drawWidth, drawHeight);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.spinning || performance.now() - this.screenEnteredAt < 420) return;
    const bounds = this.canvas.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * WIDTH;
    const y = ((event.clientY - bounds.top) / bounds.height) * HEIGHT;
    const hit = [...this.hitAreas].reverse().find(
      (area) =>
        x >= area.x &&
        x <= area.x + area.width &&
        y >= area.y &&
        y <= area.y + area.height,
    );
    if (!hit && this.targeting !== null) {
      this.targeting = null;
      this.state.message = "Targeting cancelled.";
    }
    if (!hit && this.shopUpgrading) {
      this.shopUpgrading = false;
      this.state.message = "Upgrade cancelled.";
    }
    hit?.action();
    this.render();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const bounds = this.canvas.getBoundingClientRect();
    this.pointer = {
      x: ((event.clientX - bounds.left) / bounds.width) * WIDTH,
      y: ((event.clientY - bounds.top) / bounds.height) * HEIGHT,
    };
    const isOverAction = this.hitAreas.some(
      (area) =>
        this.pointer !== null &&
        this.pointer.x >= area.x &&
        this.pointer.x <= area.x + area.width &&
        this.pointer.y >= area.y &&
        this.pointer.y <= area.y + area.height,
    );
    const isOverSlot =
      this.state.screen === "combat" && this.boardIsLive() && this.getHoveredSlotIndex() !== null;
    this.canvas.style.cursor = isOverAction || isOverSlot ? "pointer" : "default";
    this.render();
  };

  private readonly onPointerLeave = (): void => {
    this.pointer = null;
    this.canvas.style.cursor = "default";
    this.render();
  };

  // Board symbols can be played, except while the shop is open (unless an upgrade target is being picked).
  private boardIsLive(): boolean {
    return !this.shopOpen || this.shopUpgrading;
  }

  private getHoveredSlotIndex(): number | null {
    if (!this.pointer) return null;
    const gridX = 404;
    const gridY = 138;
    const column = Math.floor((this.pointer.x - gridX) / (CARD_SIZE + CARD_GAP));
    const row = Math.floor((this.pointer.y - gridY) / (CARD_SIZE + CARD_GAP));
    if (column < 0 || column > 2 || row < 0 || row > 2) return null;
    const x = gridX + column * (CARD_SIZE + CARD_GAP);
    const y = gridY + row * (CARD_SIZE + CARD_GAP);
    if (
      this.pointer.x < x ||
      this.pointer.x > x + CARD_SIZE ||
      this.pointer.y < y ||
      this.pointer.y > y + CARD_SIZE
    ) return null;
    const index = row * 3 + column;
    return this.state.board[index] ? index : null;
  }

  private spinBoard(renderNow = true): void {
    if (this.spinning || !this.state.board.length) return;
    this.spinning = true;
    this.targeting = null;
    this.winLines = null;
    const fillerCount = 12;
    const columns = Array.from({ length: 3 }, (_, column) => {
      const filler = Array.from({ length: fillerCount }, (_, index): ReelSymbol => {
        const symbol = SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
        return symbol
          ? {
              symbolId: symbol.id,
              cardId: `reel-${column}-${index}`,
              bonus: 0,
            }
          : null;
      });
      const result = Array.from({ length: fillerCount + 3 }, (_, index): ReelSymbol => {
        if (index < fillerCount) return filler[index] ?? null;
        const slot = this.state.board[(index - fillerCount) * 3 + column];
        return slot
          ? { symbolId: slot.symbolId, cardId: slot.cardId, bonus: slot.bonus }
          : null;
      });
      return result;
    });
    const startedAt = performance.now();
    this.reelState = { columns, startedAt };
    if (renderNow) this.render();
  }

  private scheduleFrame(): void {
    if (this.frameScheduled) return;
    this.frameScheduled = true;
    requestAnimationFrame(() => {
      this.frameScheduled = false;
      this.render();
    });
  }

  private onScreenChanged(now: number): void {
    if (this.currentScreen === this.state.screen) return;
    this.currentScreen = this.state.screen;
    this.screenEnteredAt = now;
    if (this.screenTimer !== null) window.clearTimeout(this.screenTimer);

    this.shopOpen = false;
    this.shopUpgrading = false;
    this.boardDim = 0;
    if (this.state.screen === "combat") {
      this.spinBoard(false);
      this.screenTimer = null;
    } else if (this.state.screen === "upgradeReveal") {
      this.screenTimer = window.setTimeout(() => {
        finishCardUpgrade(this.state);
        this.render();
      }, 1650);
    } else {
      this.screenTimer = null;
    }
  }

  // Centre of a grid cell on the canvas.
  private cellCenter(cell: number): { x: number; y: number } {
    const pitch = CARD_SIZE + CARD_GAP;
    return {
      x: 404 + (cell % 3) * pitch + CARD_SIZE / 2,
      y: 138 + Math.floor(cell / 3) * pitch + CARD_SIZE / 2,
    };
  }

  private celebrateMatches(matches: LineMatch[], now: number): void {
    this.winLines = { matches, startedAt: now };
    matches.forEach((match, matchIndex) => {
      const first = this.cellCenter(match.cells[0] as number);
      const last = this.cellCenter(match.cells[match.cells.length - 1] as number);
      const bursts = match.length === 3 ? 5 : 3;
      for (let index = 0; index < bursts; index += 1) {
        const fraction = index / (bursts - 1);
        this.fireworks.burst(first.x + (last.x - first.x) * fraction, first.y + (last.y - first.y) * fraction, {
          delayMs: 250 + index * 130 + matchIndex * 200,
          count: match.length === 3 ? 60 : 40,
          radius: match.length === 3 ? 230 : 160,
        });
      }
    });
    this.scheduleFrame();
  }

  private drawWinLines(now: number): void {
    const winLines = this.winLines;
    if (!winLines) return;
    const elapsed = now - winLines.startedAt;
    const duration = 2400;
    if (elapsed > duration) {
      this.winLines = null;
      return;
    }
    const grow = Math.min(1, elapsed / 450);
    const eased = 1 + 2.2 * (grow - 1) ** 3 + 1.2 * (grow - 1) ** 2;
    const fade = Math.min(1, (duration - elapsed) / 400);
    const context = this.context;

    for (const match of winLines.matches) {
      const first = this.cellCenter(match.cells[0] as number);
      const last = this.cellCenter(match.cells[match.cells.length - 1] as number);
      const span = Math.hypot(last.x - first.x, last.y - first.y);
      const dx = (last.x - first.x) / span;
      const dy = (last.y - first.y) / span;
      // The stroke reaches a little past the outer cell centres, wobbling sideways.
      const reach = CARD_SIZE / 2 - 6;
      const length = span + reach * 2;
      const drawn = length * Math.min(1, Math.max(0, eased));
      const amplitude = (match.length === 3 ? 9 : 6) * (1 + Math.sin(elapsed / 140) * 0.35);
      const trace = (): void => {
        context.beginPath();
        for (let distance = 0; distance <= drawn; distance += 6) {
          const wobble = Math.sin(distance / 26 + elapsed / 90) * amplitude;
          const along = distance - reach;
          const x = first.x + dx * along - dy * wobble;
          const y = first.y + dy * along + dx * wobble;
          if (distance === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
      };
      context.save();
      context.globalAlpha = fade;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.shadowColor = match.length === 3 ? "#ff4fa0" : "#ffb53d";
      context.shadowBlur = 26;
      context.strokeStyle = match.length === 3 ? "#ff3d8b" : "#ff9d1c";
      context.lineWidth = 15;
      trace();
      context.stroke();
      context.shadowBlur = 0;
      context.strokeStyle = "#fff4c2";
      context.lineWidth = 6;
      trace();
      context.stroke();
      context.restore();
    }
    this.scheduleFrame();
  }
  private startAttackMotion(attacker: "hero" | "enemy", hitTarget: boolean): void {
    this.attackMotion = { attacker, hitTarget, startedAt: performance.now() };
    this.scheduleFrame();
  }

  private actorMotion(actor: "hero" | "enemy", now: number): { x: number; y: number } {
    const motion = this.attackMotion;
    if (!motion) return { x: 0, y: 0 };
    const progress = (now - motion.startedAt) / ATTACK_MS;
    if (progress >= 1) {
      this.attackMotion = null;
      return { x: 0, y: 0 };
    }

    const attacker = motion.attacker === actor;
    const direction = motion.attacker === "hero" ? 1 : -1;
    if (attacker) {
      const lunge = progress < 0.38
        ? Math.sin((progress / 0.38) * Math.PI / 2) * 34
        : Math.max(0, Math.cos(((progress - 0.38) / 0.62) * Math.PI / 2)) * 34;
      return { x: direction * lunge, y: -Math.sin(progress * Math.PI) * 4 };
    }

    if (!motion.hitTarget || progress < 0.32) return { x: 0, y: 0 };
    const hitProgress = (progress - 0.32) / 0.68;
    const recoil = Math.sin(hitProgress * Math.PI * 3) * (1 - hitProgress) * 13;
    return { x: direction * recoil, y: Math.abs(recoil) * 0.2 };
  }

  private drawProgressBar(
    x: number,
    y: number,
    width: number,
    height: number,
    progress: number,
    color: string,
  ): void {
    const context = this.context;
    context.fillStyle = "rgba(10, 8, 6, 0.82)";
    context.fillRect(x, y, width, height);
    context.fillStyle = color;
    context.fillRect(x + 2, y + 2, Math.max(0, (width - 4) * Math.max(0, Math.min(1, progress))), height - 4);
    context.strokeStyle = "#b98b51";
    context.lineWidth = 1;
    context.strokeRect(x, y, width, height);
  }

  private addHitArea(area: HitArea): void {
    this.hitAreas.push(area);
  }

  private drawBackground(art: ArtKey, shade = 0.45): void {
    const image = this.images.get(art);
    if (image) {
      const scale = Math.max(WIDTH / image.width, HEIGHT / image.height);
      const imageWidth = image.width * scale;
      const imageHeight = image.height * scale;
      this.context.drawImage(
        image,
        (WIDTH - imageWidth) / 2,
        (HEIGHT - imageHeight) / 2,
        imageWidth,
        imageHeight,
      );
    } else {
      this.context.fillStyle = "#20180f";
      this.context.fillRect(0, 0, WIDTH, HEIGHT);
    }
    this.context.fillStyle = `rgba(15, 11, 8, ${shade})`;
    this.context.fillRect(0, 0, WIDTH, HEIGHT);
  }

  private drawImage(
    art: ArtKey,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    const image = this.images.get(art);
    if (image) this.context.drawImage(image, x, y, width, height);
  }

  private drawPanel(
    x: number,
    y: number,
    width: number,
    height: number,
    fill = "rgba(25, 20, 17, 0.9)",
  ): void {
    const context = this.context;
    context.fillStyle = fill;
    context.fillRect(x, y, width, height);
    context.strokeStyle = "#bb8b4d";
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
  }

  private drawText(
    text: string,
    x: number,
    y: number,
    size = 22,
    color = "#f4e4c4",
    align: CanvasTextAlign = "left",
  ): void {
    this.context.font = `${size}px Georgia, serif`;
    this.context.fillStyle = color;
    this.context.textAlign = align;
    this.context.fillText(text, x, y);
  }

  private wrapLines(text: string, maxWidth: number): string[] {
    const result: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (this.context.measureText(test).width > maxWidth && line) {
        result.push(line);
        line = word;
      } else line = test;
    }
    if (line) result.push(line);
    return result;
  }

  private drawWrappedText(
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight = 24,
    size = 18,
  ): void {
    this.context.font = `${size}px Georgia, serif`;
    this.context.fillStyle = "#d6c5a5";
    this.context.textAlign = "left";
    let line = "";
    let currentY = y;
    for (const word of text.split(/\s+/)) {
      const testLine = line ? `${line} ${word}` : word;
      if (this.context.measureText(testLine).width > maxWidth && line) {
        this.context.fillText(line, x, currentY);
        line = word;
        currentY += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) this.context.fillText(line, x, currentY);
  }

  private drawButton(
    label: string,
    x: number,
    y: number,
    width: number,
    action: () => void,
  ): void {
    this.context.fillStyle = "#8a542d";
    this.context.fillRect(x, y, width, 54);
    this.context.strokeStyle = "#e5bd78";
    this.context.lineWidth = 2;
    this.context.strokeRect(x, y, width, 54);
    this.drawText(label, x + width / 2, y + 35, 23, "#fff1d2", "center");
    this.addHitArea({ x, y, width, height: 54, action });
  }

  private drawChoiceRow(
    title: string,
    y: number,
    options: { label: string; selected: boolean; select: () => void }[],
  ): void {
    this.drawText(title, 640, y, 16, "#bd9460", "center");
    const width = 330;
    const gap = 20;
    const startX = (WIDTH - (width * options.length + gap * (options.length - 1))) / 2;
    options.forEach((option, index) => {
      const x = startX + index * (width + gap);
      this.context.fillStyle = option.selected ? "#8a542d" : "rgba(25, 20, 17, 0.85)";
      this.context.fillRect(x, y + 14, width, 42);
      this.context.strokeStyle = option.selected ? "#f5d384" : "#8a6a42";
      this.context.lineWidth = option.selected ? 3 : 1.5;
      this.context.strokeRect(x, y + 14, width, 42);
      this.drawText(option.label, x + width / 2, y + 42, 17, option.selected ? "#fff1d2" : "#bda780", "center");
      this.addHitArea({ x, y: y + 14, width, height: 42, action: option.select });
    });
  }

  private drawMenu(): void {
    this.drawBackground("woodbg2.jpg", 0.27);
    this.drawImage("casterlogo.png", 410, 52, 460, 270);
    this.drawText("A 3×3 slot-deckbuilding roguelite", 640, 385, 25, "#efdbb6", "center");
    this.drawChoiceRow(
      "DIFFICULTY",
      410,
      (Object.keys(DIFFICULTIES) as RunSettings["difficulty"][]).map((key) => ({
        label: DIFFICULTIES[key].label.toUpperCase(),
        selected: this.settings.difficulty === key,
        select: () => { this.settings = { ...this.settings, difficulty: key }; },
      })),
    );
    this.drawChoiceRow(
      "LENGTH",
      495,
      (Object.keys(LENGTHS) as RunSettings["length"][]).map((key) => ({
        label: `${LENGTHS[key].label.toUpperCase()} · ${LENGTHS[key].minutes} MIN · ${LENGTHS[key].floors} FLOORS`,
        selected: this.settings.length === key,
        select: () => { this.settings = { ...this.settings, length: key }; },
      })),
    );
    this.drawButton("BEGIN YOUR RUN", 475, 580, 330, () => {
      this.state = startRun(Math.random, this.settings);
    });
    this.drawText("Build your deck. Read the grid. Break the siege.", 640, 668, 20, "#d4bc93", "center");
  }

  private drawStatus(x: number, y: number, width: number): void {
    this.drawPanel(x, y, width, 106, "rgba(25, 20, 17, 0.78)");
    this.drawText(
      `HP ${this.state.hero.health}/${this.state.hero.maxHealth}`,
      x + 20,
      y + 29,
      18,
      this.state.hero.health <= 5 ? "#ff8c70" : "#f4e4c4",
    );
    this.drawProgressBar(
      x + 20,
      y + 36,
      width - 40,
      10,
      this.state.hero.health / this.state.hero.maxHealth,
      "#d35445",
    );
    this.drawText(`GOLD ${this.state.gold}`, x + 20, y + 78, 18, "#f5d384");
    this.drawText(`DECK ${this.state.deck.length}`, x + width - 18, y + 30, 15, "#e4bd7d", "right");
  }

  private drawCombat(): void {
    this.drawBackground("arena1.jpg", 0.52);
    const enemy = this.state.enemy;
    if (!enemy) throw new Error("Combat screen has no enemy.");

    this.drawPanel(24, 110, 292, 500);
    const now = performance.now();
    const heroMotion = this.actorMotion("hero", now);
    this.drawCharacter("hero", 104 + heroMotion.x, 124 + heroMotion.y, 132, 132);
    this.drawText("THE HUSTLER", 170, 278, 22, "#f1ce91", "center");
    this.drawText(`Health  ${this.state.hero.health} / ${this.state.hero.maxHealth}`, 48, 318, 19);
    this.drawProgressBar(48, 329, 244, 13, this.state.hero.health / this.state.hero.maxHealth, "#d35445");
    this.drawText(`Block   ${this.state.hero.block} / ${this.state.hero.maxBlock}`, 48, 374, 19);
    this.drawText(`Actions ${this.state.actions}`, 48, 410, 19, "#e8c179");
    this.drawText(`Turn    ${this.state.turn + 1}`, 48, 446, 19);
    this.drawText(`Gold    ${this.state.gold}`, 48, 481, 19, "#f5d384");
    this.drawText(`Floor   ${this.state.floor} / ${this.state.finalFloor}`, 48, 516, 19);
    this.drawWrappedText(
      "Use symbols with your actions. Unused cards return next turn.",
      48,
      558,
      238,
      20,
      15,
    );

    this.drawPanel(964, 110, 292, 500);
    const enemyMotion = this.actorMotion("enemy", now);
    this.drawCharacter(enemy.id, 1040 + enemyMotion.x, 124 + enemyMotion.y, 140, 140);
    this.drawText(enemy.name, 1110, 278, 22, "#f1ce91", "center");
    if (enemy.rank === "boss") this.drawText("FINAL BOSS", 1110, 298, 13, "#ee987b", "center");
    else if (enemy.rank === "miniboss") {
      this.drawText("MINIBOSS", 1110, 298, 13, "#ee987b", "center");
    }
    this.drawText(`Health  ${enemy.health} / ${enemy.maxHealth}`, 988, 318, 19);
    this.drawProgressBar(988, 329, 244, 13, enemy.health / enemy.maxHealth, "#d35445");
    this.drawText(`Block   ${enemy.block} / ${enemy.maxBlock}`, 988, 374, 19);
    this.drawText("INTENT", 988, 430, 16, "#bd9460");
    this.drawWrappedText(intentDescription(enemy, this.state.turn), 988, 462, 238, 26, 22);
    if (enemy.charge > 0) this.drawText(`Charge  +${enemy.charge}`, 988, 520, 18, "#ee987b");

    const gridX = 404;
    const gridY = 138;
    const visibleBoard = this.state.board;
    const hovered = !this.spinning && this.targeting === null && this.boardIsLive() ? this.getHoveredSlotIndex() : null;
    const elapsed = Math.min(64, now - this.hoverUpdatedAt);
    this.hoverUpdatedAt = now;
    let hoverAnimating = false;
    for (let index = 0; index < 9; index += 1) {
      const target = hovered === index ? 1 : 0;
      const current = this.hoverLift[index] ?? 0;
      const step = elapsed / 140;
      const next = target > current ? Math.min(target, current + step) : Math.max(target, current - step);
      this.hoverLift[index] = next;
      if (next !== target) hoverAnimating = true;
    }
    if (hoverAnimating || hovered !== null) this.scheduleFrame();
    const dimTarget = this.shopOpen && !this.shopUpgrading ? 1 : 0;
    const dimStep = elapsed / DIM_FADE_MS;
    this.boardDim =
      dimTarget > this.boardDim ? Math.min(dimTarget, this.boardDim + dimStep) : Math.max(dimTarget, this.boardDim - dimStep);
    if (this.boardDim !== dimTarget) this.scheduleFrame();

    // Lifted cells are drawn last so they overlap their neighbours.
    const order = Array.from({ length: 9 }, (_, index) => index).sort(
      (a, b) => (this.hoverLift[a] ?? 0) - (this.hoverLift[b] ?? 0),
    );
    for (const index of order) {
      const x = gridX + (index % 3) * (CARD_SIZE + CARD_GAP);
      const y = gridY + Math.floor(index / 3) * (CARD_SIZE + CARD_GAP);
      const slot = visibleBoard[index];
      const lift = this.spinning ? 0 : this.hoverLift[index] ?? 0;
      const eased = 1 - (1 - lift) ** 3;
      const context = this.context;
      context.save();
      const popAge = now - (this.cellPopAt[index] ?? -1000);
      if (slot && !this.spinning && popAge >= 0 && popAge < POP_MS) {
        const t = popAge / POP_MS;
        const grow = 0.35 + 0.65 * (1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2);
        const popX = x + CARD_SIZE / 2;
        const popY = y + CARD_SIZE / 2;
        context.globalAlpha = Math.min(1, t * 3);
        context.translate(popX, popY);
        context.scale(grow, grow);
        context.translate(-popX, -popY);
        this.scheduleFrame();
      }
      if (eased > 0 && slot) {
        const centerX = x + CARD_SIZE / 2;
        const centerY = y + CARD_SIZE / 2;
        const scale = 1 + 0.08 * eased + Math.sin(now / 170) * 0.008 * eased;
        context.translate(centerX, centerY - 7 * eased);
        context.rotate(Math.sin(now / 230) * 0.012 * eased);
        context.scale(scale, scale);
        context.translate(-centerX, -centerY);
        context.shadowColor = "rgba(0, 0, 0, 0.65)";
        context.shadowBlur = 22 * eased;
        context.shadowOffsetY = 10 * eased;
      }
      this.drawPanel(x, y, CARD_SIZE, CARD_SIZE, slot ? "rgba(38, 29, 22, 0.94)" : "rgba(22, 18, 15, 0.65)");
      context.shadowColor = "transparent";
      context.shadowBlur = 0;
      context.shadowOffsetY = 0;
      if (this.spinning || !slot) {
        context.restore();
        this.drawCellDim(x, y, popAge);
        continue;
      }

      const card = this.state.deck.find((deckCard) => deckCard.id === slot.cardId);
      if (!card) throw new Error("A grid symbol has no deck card.");
      const symbol = symbolForCard(card);
      this.drawSymbolImage(symbol, x + 43, y + 8, 62, 62);
      this.drawText(symbol.name, x + CARD_SIZE / 2, y + 93, 16, "#f3dfb9", "center");
      const cost = availableActionCost(card, slot);
      this.drawText(cost === 0 ? "FREE" : `${cost} AP`, x + CARD_SIZE / 2, y + 118, 15, "#e5bd78", "center");
      if (slot.bonus + card.upgrades > 0) {
        this.drawText(
          `+${slot.bonus + card.upgrades}`,
          x + CARD_SIZE - 12,
          y + 23,
          18,
          "#9ceb8a",
          "right",
        );
      }
      if (eased > 0) {
        context.shadowColor = "rgba(255, 214, 120, 0.9)";
        context.shadowBlur = 18 * eased;
        context.strokeStyle = `rgba(255, 224, 138, ${0.35 + 0.65 * eased})`;
        context.lineWidth = 2 + 3 * eased;
        context.strokeRect(x + 1, y + 1, CARD_SIZE - 2, CARD_SIZE - 2);
      }
      context.restore();
      this.drawCellDim(x, y, popAge);
      if (this.boardIsLive()) {
        this.addHitArea({
          x,
          y,
          width: CARD_SIZE,
          height: CARD_SIZE,
          action: () => this.activateSlot(index),
        });
      }
    }
    this.drawAffectedNeighbours(hovered, gridX, gridY);
    if (this.spinning) {
      this.drawReels(gridX, gridY);
      this.drawText("SPINNING…", 640, 626, 19, "#f0d7a8", "center");
    } else {
      this.drawText(this.state.message, 640, 626, 17, "#f0d7a8", "center");
      this.drawWinLines(performance.now());
      this.drawTargetingOverlay(gridX, gridY);
      this.drawUpgradeOverlay(gridX, gridY);
      if (this.shopOpen) {
        const price = this.state.shop.upgradePrice;
        this.drawButton(this.shopUpgrading ? "CANCEL UPGRADE" : `UPGRADE · ${price} GOLD`, 525, 650, 230, () => {
          if (this.shopUpgrading) {
            this.shopUpgrading = false;
            this.state.message = "Upgrade cancelled.";
          } else if (this.state.gold < price) {
            this.state.message = `An upgrade costs ${price} gold.`;
          } else if (!this.state.board.some(Boolean)) {
            this.state.message = "No symbols left on the board to upgrade.";
          } else {
            this.shopUpgrading = true;
            this.state.message = "Choose a symbol on the board to upgrade by 1. Click elsewhere to cancel.";
          }
        });
      } else {
        this.drawButton("END TURN", 525, 650, 230, () => this.endCombatTurn());
      }
      this.drawButton(this.shopOpen ? `CLOSE SHOP · ${this.state.gold} GOLD` : `SHOP · ${this.state.gold} GOLD`, 775, 650, 260, () => {
        this.shopOpen = !this.shopOpen;
        this.shopUpgrading = false;
        this.targeting = null;
      });      if (this.shopOpen) this.drawShop();
      if (this.targeting === null) this.drawHoveredSymbol();
    }
  }

  // Shades a board cell while shopping; a freshly placed symbol stays bright through its pop, then fades into the dim.
  private drawCellDim(x: number, y: number, popAge: number): void {
    if (this.boardDim <= 0) return;
    const settle = Math.min(1, Math.max(0, (popAge - POP_MS) / DIM_FADE_MS));
    if (settle < 1) this.scheduleFrame();
    const alpha = BOARD_DIM_ALPHA * this.boardDim * settle;
    if (alpha <= 0) return;
    this.context.fillStyle = `rgba(0, 0, 0, ${alpha})`;
    this.context.fillRect(x, y, CARD_SIZE, CARD_SIZE);
  }

  // Neutral outline on every neighbour the hovered symbol would affect.
  private drawAffectedNeighbours(hovered: number | null, gridX: number, gridY: number): void {
    if (hovered === null) return;
    const slot = this.state.board[hovered];
    const symbol = slot ? SYMBOL_BY_ID.get(slot.symbolId) : undefined;
    const reaches = symbol?.effects.some(
      (effect) =>
        effect.kind === "boostAdjacent" ||
        effect.kind === "boostAdjacentAll" ||
        effect.kind === "boostAdjacentTurn" ||
        effect.kind === "freeAdjacentTurn" ||
        effect.kind === "destroyAdjacent",
    );
    if (!reaches) return;
    const strength = 1 - (1 - (this.hoverLift[hovered] ?? 0)) ** 3;
    const pulse = 0.75 + Math.sin(performance.now() / 260) * 0.25;
    const context = this.context;
    context.save();
    context.setLineDash([9, 6]);
    context.lineWidth = 3;
    context.strokeStyle = `rgba(190, 205, 225, ${0.85 * strength * pulse})`;
    context.shadowColor = `rgba(190, 205, 225, ${0.6 * strength})`;
    context.shadowBlur = 10;
    for (const neighbour of validTargets(this.state, hovered)) {
      const x = gridX + (neighbour % 3) * (CARD_SIZE + CARD_GAP);
      const y = gridY + Math.floor(neighbour / 3) * (CARD_SIZE + CARD_GAP);
      context.strokeRect(x + 3, y + 3, CARD_SIZE - 6, CARD_SIZE - 6);
    }
    context.restore();
  }

  private drawShopButton(
    label: string,
    x: number,
    y: number,
    width: number,
    height: number,
    enabled: boolean,
    action: () => void,
  ): void {
    const context = this.context;
    context.fillStyle = enabled ? "#8a542d" : "#46392d";
    context.fillRect(x, y, width, height);
    context.strokeStyle = enabled ? "#e5bd78" : "#6b5a43";
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    this.drawText(label, x + width / 2, y + height / 2 + 5, 15, enabled ? "#fff1d2" : "#9c8a70", "center");
    this.addHitArea({ x, y, width, height, action });
  }

  private drawShopOffer(
    x: number,
    y: number,
    width: number,
    caption: string,
    item: ShopItem | null,
    action: () => void,
  ): void {
    const height = 140;
    this.drawPanel(x, y, width, height, "rgba(38, 29, 22, 0.96)");
    this.drawText(caption, x + 12, y + 18, 12, "#bd9460");
    const symbol = item ? SYMBOL_BY_ID.get(item.symbolId) : undefined;
    if (!item || !symbol) {
      this.drawText("SOLD OUT", x + width / 2, y + height / 2 + 8, 20, "#8f7c5c", "center");
      return;
    }
    this.drawSymbolImage(symbol, x + 12, y + 26, 56, 56);
    this.drawText(symbol.name, x + 78, y + 48, 17, "#f1ce91");
    this.drawText(symbol.rarity.toUpperCase(), x + 78, y + 68, 12, "#d4bc93");
    this.drawWrappedText(symbol.description, x + 12, y + 100, width - 24, 16, 13);
    this.drawShopButton(`BUY · ${item.price}`, x + width - 104, y + 30, 92, 34, this.state.gold >= item.price, action);
  }

  private buyShopSymbolAt(target: Parameters<typeof buyShopSymbol>[1]): void {
    const result = buyShopSymbol(this.state, target);
    if (result.cell === null) return;
    this.cellPopAt[result.cell] = performance.now();
    const pitch = CARD_SIZE + CARD_GAP;
    this.fireworks.burst(
      404 + (result.cell % 3) * pitch + CARD_SIZE / 2,
      138 + Math.floor(result.cell / 3) * pitch + CARD_SIZE / 2,
      { delayMs: 0, count: 22, radius: 110 },
    );
    this.scheduleFrame();
  }

  // Side panels keep the board visible, but its symbols cannot be played while shopping.
  private drawShop(): void {
    const shop = this.state.shop;
    const enemy = this.state.enemy;
    const top = 100;
    const height = 512;
    const width = 352;
    const leftX = 24;
    const rightX = WIDTH - 24 - width;
    for (const panelX of [leftX, rightX]) {
      this.drawPanel(panelX, top, width, height, "rgba(25, 20, 17, 0.97)");
      this.addHitArea({ x: panelX, y: top, width, height, action: () => undefined });
    }

    this.drawText("STAT POTIONS", leftX + 16, top + 32, 22, "#f1ce91");
    this.drawText(
      `HP ${this.state.hero.health}/${this.state.hero.maxHealth} · BLOCK ${this.state.hero.block}`,
      leftX + width - 16,
      top + 32,
      12,
      "#d4bc93",
      "right",
    );
    shop.potions.forEach((item, index) => {
      this.drawShopOffer(leftX + 12, top + 52 + index * 148, width - 24, POTION_CAPTIONS[index] ?? "", item, () =>
        this.buyShopSymbolAt({ slot: "potion", index }),
      );
    });

    this.drawText("UTILITY", rightX + 16, top + 32, 22, "#f1ce91");
    if (enemy) {
      this.drawText(
        `${enemy.name}: ${intentDescription(enemy, this.state.turn)}`,
        rightX + width - 16,
        top + 32,
        12,
        "#ee987b",
        "right",
      );
    }
    shop.utility.forEach((item, index) => {
      const caption = (item ? SYMBOL_BY_ID.get(item.symbolId)?.class : undefined)?.toUpperCase() ?? "UTILITY";
      this.drawShopOffer(rightX + 12, top + 52 + index * 148, width - 24, caption, item, () =>
        this.buyShopSymbolAt({ slot: "utility", index }),
      );
    });
  }
  private upgradeFromShop(index: number): void {
    if (!buyShopUpgrade(this.state, index)) return;
    this.shopUpgrading = false;
    this.cellPopAt[index] = performance.now();
    const pitch = CARD_SIZE + CARD_GAP;
    this.fireworks.burst(
      404 + (index % 3) * pitch + CARD_SIZE / 2,
      138 + Math.floor(index / 3) * pitch + CARD_SIZE / 2,
      { delayMs: 0, count: 22, radius: 110 },
    );
    this.scheduleFrame();
  }

  // Marks every symbol that can take the paid upgrade and dims the empty cells.
  private drawUpgradeOverlay(gridX: number, gridY: number): void {
    if (!this.shopOpen || !this.shopUpgrading) return;
    const pulse = 0.5 + Math.sin(performance.now() / 160) * 0.5;
    for (let index = 0; index < 9; index += 1) {
      const x = gridX + (index % 3) * (CARD_SIZE + CARD_GAP);
      const y = gridY + Math.floor(index / 3) * (CARD_SIZE + CARD_GAP);
      if (this.state.board[index]) {
        this.context.strokeStyle = `rgba(140, 235, 138, ${0.55 + pulse * 0.45})`;
        this.context.lineWidth = 4 + pulse * 2;
        this.context.strokeRect(x + 2, y + 2, CARD_SIZE - 4, CARD_SIZE - 4);
      } else {
        this.context.fillStyle = "rgba(0, 0, 0, 0.55)";
        this.context.fillRect(x, y, CARD_SIZE, CARD_SIZE);
      }
    }
    this.scheduleFrame();
  }
  private activateSlot(index: number): void {
    const slot = this.state.board[index];
    const card = cardAt(this.state, index);
    const enemy = this.state.enemy;
    if (!slot || !card || !enemy) return;
    if (this.shopUpgrading) {
      this.upgradeFromShop(index);
      return;
    }

    if (this.targeting !== null) {
      const source = this.targeting;
      this.targeting = null;
      if (!validTargets(this.state, source).includes(index)) return;
      useSlot(this.state, source, Math.random, index);
      this.afterSlotUsed();
      return;
    }

    const symbol = symbolForCard(card);
    if (needsTarget(symbol)) {
      const verb = symbol.effects.some((effect) => effect.kind === "destroyAdjacent") ? "destroy" : "upgrade";
      if (this.state.actions < availableActionCost(card, slot)) {
        this.state.message = "Not enough actions.";
      } else if (validTargets(this.state, index).length === 0) {
        this.state.message = `There is no valid adjacent symbol to ${verb}.`;
      } else {
        this.targeting = index;
        this.state.message = `Choose an adjacent symbol to ${verb}. Click elsewhere to cancel.`;
      }
      return;
    }
    const hasAttack = symbol.effects.some((effect) => effect.kind === "damage");
    const rerolls = symbol.effects.some((effect) => effect.kind === "reroll");
    const healthBefore = enemy.health;
    if (!useSlot(this.state, index)) return;
    if (hasAttack) {
      this.startAttackMotion("hero", enemy.health < healthBefore);
    }
    if (rerolls && this.state.screen === "combat") this.spinBoard();
    this.afterSlotUsed();
  }

  private afterSlotUsed(): void {
    if (this.state.screen === "combat") this.scheduleFrame();
  }

  private drawTargetingOverlay(gridX: number, gridY: number): void {
    const source = this.targeting;
    if (source === null) return;
    const targets = validTargets(this.state, source);
    const pulse = 0.5 + Math.sin(performance.now() / 160) * 0.5;
    for (let index = 0; index < 9; index += 1) {
      const x = gridX + (index % 3) * (CARD_SIZE + CARD_GAP);
      const y = gridY + Math.floor(index / 3) * (CARD_SIZE + CARD_GAP);
      if (targets.includes(index)) {
        this.context.strokeStyle = `rgba(255, 90, 70, ${0.55 + pulse * 0.45})`;
        this.context.lineWidth = 4 + pulse * 2;
        this.context.strokeRect(x + 2, y + 2, CARD_SIZE - 4, CARD_SIZE - 4);
      } else {
        this.context.fillStyle = "rgba(0, 0, 0, 0.55)";
        this.context.fillRect(x, y, CARD_SIZE, CARD_SIZE);
        if (index === source) {
          this.context.strokeStyle = "#f5d384";
          this.context.lineWidth = 3;
          this.context.strokeRect(x + 2, y + 2, CARD_SIZE - 4, CARD_SIZE - 4);
        }
      }
    }
    this.scheduleFrame();
  }

  private endCombatTurn(): void {
    this.targeting = null;
    const enemy = this.state.enemy;
    if (!enemy) return;
    const intent = enemy.intents[this.state.turn % enemy.intents.length];
    const isAttack = intent?.kind === "attack";
    const hitsHero = intent?.kind === "attack"
      ? intent.amount + enemy.charge > this.state.hero.block
      : false;
    endTurn(this.state);
    if (isAttack) this.startAttackMotion("enemy", hitsHero);
    if (this.state.screen === "combat") this.spinBoard();
    else this.render();
  }

  private drawReels(gridX: number, gridY: number): void {
    const reelState = this.reelState;
    if (!reelState) return;
    const now = performance.now();
    const pitch = CARD_SIZE + CARD_GAP;

    reelState.columns.forEach((symbols, column) => {
      const x = gridX + column * pitch;
      const startDelay = column * 110;
      const duration = 1080 + column * 120;
      const rawProgress = Math.max(
        0,
        Math.min(1, (now - reelState.startedAt - startDelay) / duration),
      );
      const easedProgress = 1 - (1 - rawProgress) ** 4;
      const offset = easedProgress * 12 * pitch;

      for (let row = 0; row < 3; row += 1) {
        const cellY = gridY + row * pitch;
        this.context.save();
        this.context.beginPath();
        this.context.rect(x, cellY, CARD_SIZE, CARD_SIZE);
        this.context.clip();

        for (let itemIndex = 0; itemIndex < symbols.length; itemIndex += 1) {
          const item = symbols[itemIndex];
          if (!item) continue;
          const itemY = gridY + itemIndex * pitch - offset;
          if (itemY + CARD_SIZE < cellY || itemY > cellY + CARD_SIZE) continue;
          const symbol = SYMBOLS.find((candidate) => candidate.id === item.symbolId);
          if (!symbol) throw new Error(`Unknown symbol on reel: ${item.symbolId}`);
          this.drawSymbolImage(symbol, x + 43, itemY + 8, 62, 62);
          this.drawText(symbol.name, x + CARD_SIZE / 2, itemY + 93, 16, "#f3dfb9", "center");
          const cost = symbol.actionCost ?? 1;
          this.drawText(
            cost === 0 ? "FREE" : `${cost} AP`,
            x + CARD_SIZE / 2,
            itemY + 118,
            15,
            "#e5bd78",
            "center",
          );
        }

        this.context.restore();
        this.context.strokeStyle = "#bb8b4d";
        this.context.lineWidth = 2;
        this.context.strokeRect(x, cellY, CARD_SIZE, CARD_SIZE);
      }
    });
  }

  private drawHoveredSymbol(): void {
    const index = this.getHoveredSlotIndex();
    if (index === null || !this.pointer) return;
    const slot = this.state.board[index];
    if (!slot) return;
    const card = cardAt(this.state, index);
    if (!card) throw new Error("A hovered symbol has no deck card.");
    const symbol = symbolForCard(card);
    const bonus = slot.bonus + card.upgrades;
    const classes = symbol.affectsSymbolClasses;
    const lines = symbol.effects.map((effect, effectIndex) => {
      const amount = boostedAmount(symbol, effectIndex, bonus);
      switch (effect.kind) {
        case "damage":
          return `Deal ${amount} damage`;
        case "block":
          return `Gain ${amount} block`;
        case "heal":
          return `Heal ${amount} health`;
        case "maxHealth":
          return `+${amount} maximum health`;
        case "maxBlock":
          return `+${amount} maximum block`;
        case "gainActions":
          return `Gain ${amount} action${amount === 1 ? "" : "s"}`;
        case "boostAdjacent":
          return `Permanently upgrade one adjacent ${classNoun(classes)} by ${amount}`;
        case "freeAdjacentTurn":
          return "Adjacent symbols cost no actions this turn";
        case "boostAdjacentTurn":
          return `Adjacent ${classNoun(classes, true)} get +${amount} this turn`;
        case "boostAdjacentAll":
          return `Permanently upgrade all adjacent ${classNoun(classes, true)} by ${amount}`;
        case "gainGold":
          return `Gain ${amount} gold`;
        case "reroll":
          return "Reroll the board (played symbols stay out)";
        case "destroyAdjacent":
          return "Destroy an adjacent symbol for good";
      }
    });
    const cost = availableActionCost(card, slot);
    const width = 270;
    this.context.font = "16px Georgia, serif";
    const wrapped = lines.flatMap((line) => this.wrapLines(line, width - 28));
    const height = 96 + wrapped.length * 22;
    const x = Math.min(this.pointer.x + 18, WIDTH - width - 12);
    const y = Math.min(this.pointer.y + 18, HEIGHT - height - 12);

    this.drawPanel(x, y, width, height, "rgba(20, 15, 11, 0.97)");
    this.drawText(symbol.name, x + 14, y + 27, 19, "#f1ce91");
    let lineY = y + 53;
    for (const line of wrapped) {
      this.drawText(line, x + 14, lineY, 16, "#f4e4c4");
      lineY += 22;
    }
    this.drawText(
      `${cost === 0 ? "Free" : `${cost} action${cost === 1 ? "" : "s"}`}${symbol.exhaustAfter ? ` · Exhaust ${card.usesLeft} left` : ""}`,
      x + 14,
      y + height - 13,
      14,
      "#d4bc93",
    );
  }

  // Lets the player browse the other reward kinds before committing to one.
  private drawBackButton(): void {
    this.drawButton("‹ BACK", 40, 646, 170, () => backToRewardChoice(this.state));
  }

  private drawOptionPanels(
    title: string,
    subtitle: string,
    options: {
      heading: string;
      detail: string;
      button: string;
      accent?: string;
      draw?: (x: number, y: number, width: number) => void;
      action: () => void;
    }[],
    allowBack = true,
  ): void {
    this.drawBackground("woodbg2.jpg", 0.34);
    this.drawText(title, 640, 150, 32, "#f1ce91", "center");
    this.drawText(subtitle, 640, 192, 20, "#f5d384", "center");
    const width = 330;
    const gap = 40;
    const startX = (WIDTH - (width * options.length + gap * (options.length - 1))) / 2;
    options.forEach((option, index) => {
      const x = startX + index * (width + gap);
      this.drawPanel(x, 225, width, 310);
      if (option.draw) option.draw(x, 245, width);
      this.drawText(option.heading, x + width / 2, 380, 24, option.accent ?? "#f1ce91", "center");
      this.drawWrappedText(option.detail, x + 28, 418, width - 56, 24, 17);
      this.drawButton(option.button, x + 24, 560, width - 48, option.action);
    });
    if (allowBack) this.drawBackButton();
    this.drawStatus(430, 18, 420);
  }

  private drawRewardChoice(): void {
    const amount = statAmount(this.state);
    const kinds = [
      {
        kind: "symbol" as const,
        heading: "NEW SYMBOL",
        detail: "Pick one of three new symbols to add to your deck.",
        button: "CHOOSE",
      },
      {
        kind: "stat" as const,
        heading: "STAT BOOST",
        detail: `Pick one of three boosts: +${amount} maximum health, +${amount} gold or +${amount} maximum block.`,
        button: "CHOOSE",
      },
      {
        kind: "upgrade" as const,
        heading: "UPGRADE",
        detail: "Permanently upgrade one of three symbols from your deck by +1.",
        button: "CHOOSE",
      },
    ];
    this.drawOptionPanels(
      "VICTORY · CHOOSE YOUR REWARD",
      `+${this.state.rewardGold} gold earned`,
      kinds.map((entry) => ({
        heading: entry.heading,
        detail: entry.detail,
        button: entry.button,
        draw: (x, y, width) => {
          const symbol = SYMBOLS.find((candidate) => candidate.id === {
            symbol: "valnir-sword",
            stat: "heartstone",
            upgrade: "masterwork-rune",
          }[entry.kind]);
          if (symbol) this.drawSymbolImage(symbol, x + width / 2 - 50, y + 6, 100, 100);
        },
        action: () => chooseRewardKind(this.state, entry.kind),
      })),
      false,
    );
  }

  private drawStatReward(): void {
    const stats = {
      health: { heading: "MAXIMUM HEALTH", unit: "health", art: "heartstone", detail: "Raises and restores your health." },
      gold: { heading: "GOLD", unit: "gold", art: "copper-coin", detail: "Spend it in the shop during battle." },
      block: { heading: "MAXIMUM BLOCK", unit: "block", art: "bastion-seal", detail: "Lets you keep more block between turns." },
    } as const;
    this.drawOptionPanels(
      "CHOOSE A STAT BOOST",
      "Stat boosts grow as the run goes on",
      this.state.statOptions.map((option) => {
        const stat = stats[option.id];
        return {
          heading: `+${option.amount} ${stat.heading}`,
          detail: stat.detail,
          button: `TAKE +${option.amount}`,
          draw: (x, y, width) => {
            const symbol = SYMBOLS.find((candidate) => candidate.id === stat.art);
            if (symbol) this.drawSymbolImage(symbol, x + width / 2 - 50, y + 6, 100, 100);
          },
          action: () => selectStat(this.state, option.id),
        };
      }),
    );
  }

  private drawUpgradePick(): void {
    this.drawOptionPanels(
      "CHOOSE A SYMBOL TO UPGRADE",
      "The chosen symbol becomes permanently stronger (+1)",
      this.state.upgradeOptions.flatMap((cardId) => {
        const card = this.state.deck.find((entry) => entry.id === cardId);
        if (!card) return [];
        const symbol = symbolForCard(card);
        return [{
          heading: symbol.name,
          detail: `${symbol.description} Current upgrade: +${card.upgrades}.`,
          button: `UPGRADE TO +${card.upgrades + 1}`,
          draw: (x: number, y: number, width: number) => {
            this.drawSymbolImage(symbol, x + width / 2 - 50, y + 6, 100, 100);
            if (card.upgrades > 0) this.drawText(`+${card.upgrades}`, x + width - 18, y + 36, 30, "#9ceb8a", "right");
          },
          action: () => selectUpgrade(this.state, card.id),
        }];
      }),
    );
  }

  private drawRewards(): void {
    const cards = this.state.rewardOptions.map((symbol) => ({
      id: symbol.id,
      title: symbol.name,
      description: symbol.description,
      rarity: symbol.rarity,
      upgrades: this.state.rewardUpgrades[this.state.rewardOptions.indexOf(symbol)] ?? 0,
    }));
    this.drawBackground("woodbg2.jpg", 0.34);
    this.drawText(
      "CHOOSE A NEW SYMBOL",
      640,
      150,
      32,
      "#f1ce91",
      "center",
    );
    const width = 300;
    const gap = 45;
    const startX = (WIDTH - (width * cards.length + gap * (cards.length - 1))) / 2;
    cards.forEach((card, index) => {
      const x = startX + index * (width + gap);
      this.drawPanel(x, 220, width, 310);
      this.drawSymbolImage(card, x + 105, 242, 90, 90);
      this.drawText(card.title, x + width / 2, 370, 21, "#f1ce91", "center");
      this.drawText(card.rarity.toUpperCase(), x + width / 2, 401, 14, "#d4bc93", "center");
      if (card.upgrades > 0) {
        this.drawText(`+${card.upgrades}`, x + width - 18, 262, 30, "#9ceb8a", "right");
        this.drawText(`Arrives upgraded by +${card.upgrades}`, x + width / 2, 422, 15, "#9ceb8a", "center");
      }
      this.drawWrappedText(card.description, x + 28, 444, width - 56, 22, 16);
      this.drawButton("ADD TO DECK", x + 22, 555, width - 44, () => {
        selectReward(this.state, card.id);
      });
    });
    this.drawBackButton();
    this.drawStatus(430, 18, 420);
  }

  private drawUpgradeReveal(now: number): void {
    const card = this.state.deck.find((entry) => entry.id === this.state.upgradeCardId);
    if (!card) throw new Error("The upgraded card is missing from the deck.");
    const symbol = symbolForCard(card);
    this.drawBackground("woodbg2.jpg", 0.48);
    this.drawText("UPGRADED", 640, 150, 34, "#f1ce91", "center");
    this.drawText("This symbol is permanently stronger.", 640, 194, 19, "#d6c5a5", "center");

    const elapsed = now - this.screenEnteredAt;
    const pulse = Math.sin(elapsed / 95);
    const scale = 1.05 + pulse * 0.045;
    const rotation = pulse * 0.045;
    this.context.save();
    this.context.translate(640, 375);
    this.context.rotate(rotation);
    this.context.scale(scale, scale);
    this.drawPanel(-170, -145, 340, 290, "rgba(25, 20, 17, 0.96)");
    this.drawSymbolImage(symbol, -55, -115, 110, 110);
    this.drawText(symbol.name, 0, 35, 25, "#f1ce91", "center");
    this.drawText(`POWER +${card.upgrades}`, 0, 78, 20, "#b8e898", "center");
    this.drawWrappedText(symbol.description, -135, 120, 270, 22, 16);
    this.context.restore();
  }

  private drawEnding(victory: boolean): void {
    this.drawBackground("woodbg2.jpg", 0.36);
    this.drawCharacter("hero", 130, 310, 150, 150);
    if (this.state.enemy) this.drawCharacter(this.state.enemy.id, 1000, 310, 150, 150);
    this.drawImage(victory ? "victory.png" : "defeat.png", 390, 70, 500, 300);
    this.drawText(
      victory ? "The Crownless Keep is yours." : "Your expedition ends here.",
      640,
      440,
      30,
      "#f1ce91",
      "center",
    );
    this.drawText(
      `You reached floor ${this.state.floor} · Symbols collected: ${this.state.deck.length}`,
      640,
      487,
      19,
      "#d6c5a5",
      "center",
    );
    this.drawButton("PLAY AGAIN", 475, 540, 330, () => {
      this.state = createMenuState();
    });
  }

  // The model leaves combat on the final blow; keep showing the battle until that attack has played out.
  private battleFinishing(now: number): boolean {
    const finishing = this.currentScreen === "combat" && this.state.screen !== "combat" && this.attackMotion !== null &&
      now - this.attackMotion.startedAt < ATTACK_MS;
    if (!finishing && this.state.screen !== "combat") this.attackMotion = null;
    return finishing;
  }

  render(): void {
    this.hitAreas.length = 0;
    const now = performance.now();
    const finishing = this.battleFinishing(now);
    if (!finishing) this.onScreenChanged(now);
    const transitionProgress = Math.min(1, (now - this.screenEnteredAt) / 420);
    const transitionEase = 1 - (1 - transitionProgress) ** 3;
    this.context.save();
    this.context.globalAlpha = transitionEase;
    this.context.translate(0, -34 * (1 - transitionEase));
    switch (finishing ? "combat" : this.state.screen) {
      case "menu":
        this.drawMenu();
        break;
      case "combat":
        this.drawCombat();
        break;
      case "rewardChoice":
        this.drawRewardChoice();
        break;
      case "statReward":
        this.drawStatReward();
        break;
      case "upgradePick":
        this.drawUpgradePick();
        break;
      case "battleReward":
        this.drawRewards();
        break;
      case "upgradeReveal":
        this.drawUpgradeReveal(now);
        break;
      case "victory":
        this.drawEnding(true);
        break;
      case "defeat":
        this.drawEnding(false);
        break;
    }
    this.context.restore();
    // The finished battle is only being watched, not played.
    if (finishing) this.hitAreas.length = 0;
    this.fireworks.draw(this.context, now);

    const reelActive = this.spinning && this.reelState !== null;
    if (this.reelState && this.spinning && now - this.reelState.startedAt >= 1700) {
      this.spinning = false;
      this.reelState = null;
      const matches = findLineMatches(this.state.board);
      if (matches.length > 0) this.celebrateMatches(matches, now);
      this.render();
      return;
    }

    const attackAnimating = this.attackMotion !== null &&
      now - this.attackMotion.startedAt < ATTACK_MS;
    const sceneAnimating = transitionProgress < 1;
    const screenAnimating = this.state.screen === "upgradeReveal";
    if (finishing || reelActive || attackAnimating || sceneAnimating || screenAnimating || this.fireworks.active) {
      this.scheduleFrame();
    }
  }
}
