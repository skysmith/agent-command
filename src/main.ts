import Phaser from "phaser";

import { commandStore } from "./game/clientStore";
import { ProjectMapScene } from "./phaser/scenes/ProjectMapScene";
import { StarMapScene } from "./phaser/scenes/StarMapScene";
import "./style.css";
import { initDomUi } from "./ui/dom";

initDomUi();

const viewportSize = (): { width: number; height: number } => ({
  width: Math.max(1, Math.round(window.innerWidth)),
  height: Math.max(1, Math.round(window.innerHeight))
});

const gameRoot = document.querySelector<HTMLElement>("#game-root");

function applyRootSize(): { width: number; height: number } {
  const size = viewportSize();
  if (gameRoot) {
    gameRoot.style.width = `${size.width}px`;
    gameRoot.style.height = `${size.height}px`;
  }
  return size;
}

const initialSize = applyRootSize();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game-root",
  width: initialSize.width,
  height: initialSize.height,
  backgroundColor: "#080a0d",
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: initialSize.width,
    height: initialSize.height,
    autoCenter: Phaser.Scale.NO_CENTER
  },
  render: {
    antialias: true,
    pixelArt: false
  },
  scene: [StarMapScene, ProjectMapScene]
});

function syncGameToViewport(): void {
  const size = applyRootSize();
  game.scale.resize(size.width, size.height);
  game.scale.refresh();
  window.dispatchEvent(new CustomEvent("agent-command:layout-changed"));
}

let resizeFrame = 0;
function scheduleViewportSync(): void {
  if (resizeFrame) {
    cancelAnimationFrame(resizeFrame);
  }
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    syncGameToViewport();
    requestAnimationFrame(syncGameToViewport);
  });
}

window.addEventListener("resize", scheduleViewportSync);
window.visualViewport?.addEventListener("resize", scheduleViewportSync);
window.visualViewport?.addEventListener("scroll", scheduleViewportSync);
document.addEventListener("visibilitychange", scheduleViewportSync);
syncGameToViewport();

void commandStore.boot();

if (import.meta.env.DEV) {
  Object.assign(window, { __agentCommand: { game, commandStore, syncGameToViewport } });
}
