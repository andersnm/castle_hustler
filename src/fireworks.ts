export type BurstOptions = {
  delayMs?: number;
  count?: number;
  radius?: number;
  colors?: readonly string[];
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
};

type Burst = { startedAt: number; sparks: Spark[]; ringRadius: number; ringColor: string };

const GRAVITY = 520;
const DRAG = 2.2;
const DEFAULT_COLORS = ["#ffd45e", "#ff7a59", "#fff3b0", "#7be0ff", "#ff5fa8", "#9dff7a"];

// Stateless-per-frame particle bursts: positions are computed from elapsed time,
// so any renderer can call draw() each frame and bursts finish on their own.
export class Fireworks {
  private bursts: Burst[] = [];

  get active(): boolean {
    return this.bursts.length > 0;
  }

  burst(x: number, y: number, options: BurstOptions = {}): void {
    const count = options.count ?? 46;
    const radius = options.radius ?? 190;
    const colors = options.colors ?? DEFAULT_COLORS;
    const sparks: Spark[] = [];
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + Math.random() * 0.3;
      const speed = radius * (0.45 + Math.random() * 0.75) * DRAG * 0.7;
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2 + Math.random() * 2.5,
        color: colors[Math.floor(Math.random() * colors.length)] ?? "#ffd45e",
        life: 0.9 + Math.random() * 0.7,
      });
    }
    this.bursts.push({
      startedAt: performance.now() + (options.delayMs ?? 0),
      sparks,
      ringRadius: radius * 0.55,
      ringColor: colors[0] ?? "#ffd45e",
    });
  }

  clear(): void {
    this.bursts = [];
  }

  draw(context: CanvasRenderingContext2D, now: number): void {
    context.save();
    context.globalCompositeOperation = "lighter";
    context.lineCap = "round";
    this.bursts = this.bursts.filter((burst) => {
      const elapsed = (now - burst.startedAt) / 1000;
      if (elapsed < 0) return true;
      let alive = false;
      for (const spark of burst.sparks) {
        if (elapsed > spark.life) continue;
        alive = true;
        const alpha = 1 - elapsed / spark.life;
        const position = (time: number): { x: number; y: number } => {
          const travel = (1 - Math.exp(-DRAG * time)) / DRAG;
          return {
            x: spark.x + spark.vx * travel,
            y: spark.y + spark.vy * travel + 0.5 * GRAVITY * time * time,
          };
        };
        const head = position(elapsed);
        const tail = position(Math.max(0, elapsed - 0.06));
        context.globalAlpha = alpha;
        context.strokeStyle = spark.color;
        context.lineWidth = spark.size * (0.5 + alpha * 0.5);
        context.beginPath();
        context.moveTo(tail.x, tail.y);
        context.lineTo(head.x, head.y);
        context.stroke();
      }
      if (elapsed < 0.35) {
        const ring = elapsed / 0.35;
        context.globalAlpha = (1 - ring) * 0.8;
        context.strokeStyle = burst.ringColor;
        context.lineWidth = 6 * (1 - ring) + 1;
        context.beginPath();
        context.arc(burst.sparks[0]?.x ?? 0, burst.sparks[0]?.y ?? 0, burst.ringRadius * ring, 0, Math.PI * 2);
        context.stroke();
        alive = true;
      }
      return alive;
    });
    context.restore();
  }
}
