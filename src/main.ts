import "./style.css";
import { GameView } from "./view";

const canvas = document.querySelector<HTMLCanvasElement>("#game");
if (!canvas) throw new Error("The game canvas is missing from index.html.");

const view = new GameView(canvas);
void view.loadAssets().catch((error: unknown) => {
  console.error("Castle Hustler could not start:", error);
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = "#20180f";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#f4e4c4";
  context.font = "24px Georgia, serif";
  context.fillText("Unable to load game assets. Check the console for details.", 48, 80);
});
