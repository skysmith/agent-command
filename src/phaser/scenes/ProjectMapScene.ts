import Phaser from "phaser";

import { commandStore } from "../../game/clientStore";
import { generatedAgentAssets, generatedBuildingAssets, generatedTerrainAssets } from "../../game/generatedAssets";
import type { GeneratedTexture } from "../../game/generatedAssets";
import type { AgentUnit, WorkspaceNode } from "../../shared/types";

type Playfield = {
  x: number;
  y: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
  centerX: number;
  centerY: number;
};

type Point = { x: number; y: number };

type AgentViewMotion = {
  current: Point;
  target: Point;
  manual: boolean;
  markerUntil: number;
  lastUpdated: number;
};

type GameplaySiteKind = "resource" | "build" | "tech" | "review" | "expansion";

type GameplaySiteTemplate = {
  label: string;
  x: number;
  y: number;
  kind: GameplaySiteKind;
  color: number;
};

type BiomeName = "meadow" | "coast" | "badlands" | "alpine" | "volcanic" | "frost";

type BiomeTheme = {
  name: BiomeName;
  baseTop: number;
  baseBottom: number;
  grass: number;
  grassDark: number;
  dirt: number;
  sand: number;
  water: number;
  mountain: number;
  ridge: number;
  accent: number;
  grid: number;
};

const biomeThemes: Record<BiomeName, BiomeTheme> = {
  meadow: {
    name: "meadow",
    baseTop: 0x17301f,
    baseBottom: 0x2d4428,
    grass: 0x2f6f3a,
    grassDark: 0x1b4029,
    dirt: 0x6d5530,
    sand: 0x9a8647,
    water: 0x287a8d,
    mountain: 0x586452,
    ridge: 0xc0d2ad,
    accent: 0x9ee982,
    grid: 0xb9e3c4
  },
  coast: {
    name: "coast",
    baseTop: 0x10343a,
    baseBottom: 0x1c493d,
    grass: 0x2e7048,
    grassDark: 0x174133,
    dirt: 0x7b6140,
    sand: 0xc4a660,
    water: 0x1d7ea2,
    mountain: 0x52656a,
    ridge: 0xbdd4d8,
    accent: 0x80e8d0,
    grid: 0xa5e6e6
  },
  badlands: {
    name: "badlands",
    baseTop: 0x332918,
    baseBottom: 0x4a3820,
    grass: 0x5c6534,
    grassDark: 0x333f27,
    dirt: 0x8c5f32,
    sand: 0xc3914f,
    water: 0x236f86,
    mountain: 0x70513b,
    ridge: 0xe2bd77,
    accent: 0xf0c168,
    grid: 0xffd88a
  },
  alpine: {
    name: "alpine",
    baseTop: 0x162824,
    baseBottom: 0x293b32,
    grass: 0x315b36,
    grassDark: 0x173628,
    dirt: 0x6c5b43,
    sand: 0x9d906d,
    water: 0x2a7f9f,
    mountain: 0x596463,
    ridge: 0xd8e4df,
    accent: 0x9fd5bd,
    grid: 0xc8e5df
  },
  volcanic: {
    name: "volcanic",
    baseTop: 0x1c1b19,
    baseBottom: 0x2c221f,
    grass: 0x48533a,
    grassDark: 0x252d24,
    dirt: 0x5d4031,
    sand: 0x8a6440,
    water: 0x235769,
    mountain: 0x3f3d3d,
    ridge: 0xc1784b,
    accent: 0xff9b4f,
    grid: 0xffc08a
  },
  frost: {
    name: "frost",
    baseTop: 0x17333d,
    baseBottom: 0x263f49,
    grass: 0x42695c,
    grassDark: 0x25464a,
    dirt: 0x56615d,
    sand: 0x9fb6b5,
    water: 0x3b9bc3,
    mountain: 0x60727b,
    ridge: 0xe3f4f2,
    accent: 0xbbefff,
    grid: 0xd8ffff
  }
};

const roleColors: Record<string, number> = {
  scout: 0x64d9e8,
  builder: 0xf2be65,
  tester: 0x8ee17e,
  reviewer: 0xb59cff,
  maintainer: 0xe97776,
  coordinator: 0xf8dc7a
};

const buildingAccent: Record<string, number> = {
  "command-center": 0xf2be65,
  "agent-barracks": 0x64d9e8,
  "git-bay": 0x8ee17e,
  terminal: 0xc8f7ff,
  "review-lab": 0xb59cff,
  scheduler: 0xf8dc7a,
  "skill-forge": 0xe97776,
  "comms-tower": 0x64d9e8
};

const buildingPositions: Record<string, Point> = {
  "command-center": { x: 0.24, y: 0.52 },
  "agent-barracks": { x: 0.16, y: 0.33 },
  "git-bay": { x: 0.36, y: 0.35 },
  terminal: { x: 0.12, y: 0.7 },
  "review-lab": { x: 0.42, y: 0.72 },
  scheduler: { x: 0.58, y: 0.25 },
  "skill-forge": { x: 0.59, y: 0.56 },
  "comms-tower": { x: 0.78, y: 0.48 }
};

const gameplaySiteTemplates: GameplaySiteTemplate[] = [
  { label: "Crystal Field", x: 0.67, y: 0.32, kind: "resource", color: 0x64d9e8 },
  { label: "Feature Pad", x: 0.72, y: 0.61, kind: "build", color: 0xf2be65 },
  { label: "Test Range", x: 0.83, y: 0.38, kind: "tech", color: 0x8ee17e },
  { label: "Review Vault", x: 0.84, y: 0.68, kind: "review", color: 0xb59cff },
  { label: "Expansion Node", x: 0.55, y: 0.48, kind: "expansion", color: 0xf8dc7a },
  { label: "Signal Relay", x: 0.52, y: 0.18, kind: "tech", color: 0x64d9e8 },
  { label: "Upgrade Pad", x: 0.34, y: 0.77, kind: "build", color: 0xf2be65 },
  { label: "Data Vein", x: 0.76, y: 0.82, kind: "resource", color: 0x8ee17e },
  { label: "Shield Line", x: 0.90, y: 0.52, kind: "expansion", color: 0xe97776 },
  { label: "Scout Beacon", x: 0.47, y: 0.30, kind: "tech", color: 0xc8f7ff }
];

export class ProjectMapScene extends Phaser.Scene {
  private graphics!: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];
  private sprites: Phaser.GameObjects.Image[] = [];
  private lastAnimatedRedraw = 0;
  private agentViewMotion = new Map<string, AgentViewMotion>();
  private lastManualMoveAt = 0;
  private focusBeacon: { agentId: string; until: number } | null = null;
  private draggingAgentId: string | null = null;
  private dragStart: Point | null = null;
  private dragMoved = false;

  constructor() {
    super("ProjectMapScene");
  }

  preload(): void {
    for (const asset of [
      ...Object.values(generatedBuildingAssets),
      ...Object.values(generatedAgentAssets),
      ...Object.values(generatedTerrainAssets)
    ]) {
      if (!this.textures.exists(asset.key)) {
        this.load.image(asset.key, asset.url);
      }
    }
  }

  create(): void {
    this.graphics = this.add.graphics();
    this.input.mouse?.disableContextMenu();
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (pointer.rightButtonDown() || pointer.button === 2 || (pointer.event instanceof MouseEvent && pointer.event.button === 2)) {
        this.moveSelectedAgentToPointer(pointer);
        return;
      }
      const agent = this.agentAt(pointer.x, pointer.y);
      if (agent) {
        commandStore.selectAgent(agent.id);
        this.draggingAgentId = agent.id;
        this.dragStart = { x: pointer.x, y: pointer.y };
        this.dragMoved = false;
        return;
      }
      const node = this.nodeAt(pointer.x, pointer.y);
      if (node) {
        commandStore.selectNode(node.id);
      }
    });
    this.input.on("pointermove", this.handlePointerMove);
    this.input.on("pointerup", this.handlePointerUp);
    this.game.canvas.addEventListener("contextmenu", this.handleContextMenu);
    this.input.keyboard?.on("keydown", this.handleKeyDown);
    commandStore.on("change", this.redraw);
    commandStore.on("project-map", this.redraw);
    this.scale.on("resize", this.handleViewportChanged);
    window.addEventListener("agent-command:layout-changed", this.handleViewportChanged);
    window.addEventListener("agent-command:open-starmap", this.openStarmap);
    window.addEventListener("agent-command:focus-agent", this.handleFocusAgent as EventListener);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.redraw();
  }

  update(time: number): void {
    const hasProjectMap = Boolean(commandStore.state.projectMap);
    if (!hasProjectMap) {
      return;
    }
    this.updateAgentMotion(time);
    if (time - this.lastAnimatedRedraw > 95) {
      this.lastAnimatedRedraw = time;
      this.redraw();
    }
  }

  shutdown(): void {
    this.input.off("pointerdown");
    this.input.off("pointermove", this.handlePointerMove);
    this.input.off("pointerup", this.handlePointerUp);
    this.game.canvas.removeEventListener("contextmenu", this.handleContextMenu);
    this.input.keyboard?.off("keydown", this.handleKeyDown);
    commandStore.off("change", this.redraw);
    commandStore.off("project-map", this.redraw);
    this.scale.off("resize", this.handleViewportChanged);
    window.removeEventListener("agent-command:layout-changed", this.handleViewportChanged);
    window.removeEventListener("agent-command:open-starmap", this.openStarmap);
    window.removeEventListener("agent-command:focus-agent", this.handleFocusAgent as EventListener);
    this.labels.forEach((label) => label.destroy());
    this.sprites.forEach((sprite) => sprite.destroy());
    this.labels = [];
    this.sprites = [];
  }

  private openStarmap = (): void => {
    this.scene.start("StarMapScene");
  };

  private handleFocusAgent = (event: CustomEvent<{ agentId?: string }>): void => {
    const agentId = event.detail?.agentId;
    if (!agentId) {
      return;
    }
    const agent = commandStore.state.snapshot?.agents.find((candidate) => candidate.id === agentId);
    if (agent) {
      const motion = this.motionForAgent(agent, performance.now());
      motion.markerUntil = performance.now() + 1800;
      this.focusBeacon = { agentId, until: performance.now() + 1800 };
    }
    this.redraw();
  };

  private handleViewportChanged = (): void => {
    this.redraw();
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }
    const selectedAgent = commandStore.selectedAgent();
    if (!selectedAgent || selectedAgent.projectId !== commandStore.state.selectedProjectId) {
      return;
    }
    const deltas: Partial<Record<string, Point>> = {
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 }
    };
    const delta = deltas[event.key];
    if (!delta) {
      return;
    }
    event.preventDefault();
    const current = this.normalizedAgentPoint(selectedAgent);
    const step = event.shiftKey ? 0.075 : 0.035;
    this.setAgentMoveTarget(selectedAgent, {
      x: this.clampNormalized(current.x + delta.x * step),
      y: this.clampNormalized(current.y + delta.y * step)
    });
  };

  private handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    const rect = this.game.canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * this.scale.width;
    const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * this.scale.height;
    this.moveSelectedAgentToWorldPoint(x, y);
  };

  private handlePointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!this.draggingAgentId || !pointer.isDown || pointer.rightButtonDown()) {
      return;
    }
    const agent = commandStore.selectedAgent();
    if (!agent || agent.id !== this.draggingAgentId) {
      return;
    }
    const start = this.dragStart ?? { x: pointer.downX, y: pointer.downY };
    if (!this.dragMoved && Math.hypot(pointer.x - start.x, pointer.y - start.y) < 7) {
      return;
    }
    this.dragMoved = true;
    this.moveSelectedAgentToWorldPoint(pointer.x, pointer.y, false);
  };

  private handlePointerUp = (): void => {
    if (!this.draggingAgentId) {
      return;
    }
    const agent = commandStore.selectedAgent();
    if (agent && this.dragMoved) {
      commandStore.log(`$ move ${agent.name}`);
      this.lastManualMoveAt = performance.now();
    }
    this.draggingAgentId = null;
    this.dragStart = null;
    this.dragMoved = false;
  };

  private redraw = (): void => {
    if (!this.graphics) {
      return;
    }
    const width = this.scale.width;
    const height = this.scale.height;
    const map = commandStore.state.projectMap;
    const field = this.playfield(width, height);
    this.graphics.clear();
    this.labels.forEach((label) => label.destroy());
    this.sprites.forEach((sprite) => sprite.destroy());
    this.labels = [];
    this.sprites = [];
    this.drawBackdrop(width, height, field);
    if (!map) {
      return;
    }

    this.drawProjectFrame(field);
    this.drawMapTerrain(field);
    const sites = this.visibleSites();
    this.drawGameplayLanes(field, sites);
    for (const node of sites) {
      this.drawNode(node, field);
    }
    for (const building of map.buildings) {
      this.drawBuilding(building, field);
    }
    this.drawWorkSites(field);
    this.drawCollisionLanes(field);
    for (const agent of commandStore.state.snapshot?.agents.filter((unit) => unit.projectId === map.project.id) ?? []) {
      this.drawAgent(agent, field);
    }
    this.drawMinimap(field);
  };

  private playfield(width: number, height: number): Playfield {
    const sidePanel = this.sidePanelReserve(width);
    const bottomHud = this.bottomHudReserve(width, height);
    const x = 16;
    const y = 88;
    const right = Math.max(x + 340, width - sidePanel - 16);
    const bottom = Math.max(y + 300, height - bottomHud - 12);
    return {
      x,
      y,
      width: right - x,
      height: bottom - y,
      right,
      bottom,
      centerX: x + (right - x) * 0.5,
      centerY: y + (bottom - y) * 0.52
    };
  }

  private sidePanelReserve(width: number): number {
    if (width <= 980) {
      return 12;
    }
    if (document.body.dataset.panelMode === "compact") {
      return 16;
    }
    return Math.min(360, Math.max(310, width * 0.22 + 30));
  }

  private bottomHudReserve(width: number, height: number): number {
    if (width <= 980) {
      const panelShare = document.body.dataset.panelMode === "compact" ? 0.34 : 0.42;
      return Math.max(230, height * panelShare + 112);
    }
    return height < 760 ? 106 : 124;
  }

  private drawBackdrop(width: number, height: number, field: Playfield): void {
    const biome = this.biomeForProject();
    this.graphics.fillGradientStyle(0x020506, 0x071016, 0x05070a, 0x0a1114, 1);
    this.graphics.fillRect(0, 0, width, height);

    for (let i = 0; i < 70; i += 1) {
      const x = this.seeded(i, width);
      const y = this.seeded(i + 37, height);
      const alpha = 0.08 + this.seeded(i + 71, 0.24);
      const size = 1 + Math.floor(this.seeded(i + 12, 2.2));
      this.graphics.fillStyle(i % 7 === 0 ? 0xf2be65 : 0x8fb7c2, alpha);
      this.graphics.fillCircle(x, y, size);
    }

    this.graphics.fillStyle(0x000000, 0.46);
    this.graphics.fillRoundedRect(field.x - 18, field.y - 18, field.width + 36, field.height + 36, 12);
    this.drawPlanetTerrain(field, biome);
    this.drawTacticalGrid(field, biome);
  }

  private drawPlanetTerrain(field: Playfield, biome: BiomeTheme): void {
    this.graphics.fillGradientStyle(
      biome.baseTop,
      biome.baseTop,
      biome.baseBottom,
      biome.baseBottom,
      0.99,
      0.98,
      0.99,
      0.98
    );
    this.graphics.fillRoundedRect(field.x - 10, field.y - 10, field.width + 20, field.height + 20, 8);
    this.graphics.lineStyle(1.5, biome.grid, 0.2);
    this.graphics.strokeRoundedRect(field.x - 10, field.y - 10, field.width + 20, field.height + 20, 8);

    const seedBase = this.projectSeed(100);
    const waterAnchor = this.anchorForFeature(seedBase + 1, 0.18, 0.82, 0.18, 0.82);
    const dirtAnchor = this.anchorForFeature(seedBase + 2, 0.22, 0.72, 0.22, 0.74);
    const grassAnchor = this.anchorForFeature(seedBase + 3, 0.14, 0.56, 0.18, 0.72);
    const highlandAnchor = this.anchorForFeature(seedBase + 4, 0.5, 0.9, 0.16, 0.46);

    this.drawIrregularBlob(
      field.x + field.width * grassAnchor.x,
      field.y + field.height * grassAnchor.y,
      field.width * (0.24 + this.seeded(seedBase + 7, 0.08)),
      field.height * (0.16 + this.seeded(seedBase + 8, 0.07)),
      biome.grass,
      0.28,
      seedBase + 10,
      15
    );
    this.drawIrregularBlob(
      field.x + field.width * dirtAnchor.x,
      field.y + field.height * dirtAnchor.y,
      field.width * (0.25 + this.seeded(seedBase + 11, 0.08)),
      field.height * (0.14 + this.seeded(seedBase + 12, 0.06)),
      biome.dirt,
      0.24,
      seedBase + 20,
      14
    );
    this.drawIrregularBlob(
      field.x + field.width * waterAnchor.x,
      field.y + field.height * waterAnchor.y,
      field.width * (0.18 + this.seeded(seedBase + 13, 0.1)),
      field.height * (0.12 + this.seeded(seedBase + 14, 0.08)),
      biome.water,
      biome.name === "coast" ? 0.46 : 0.34,
      seedBase + 30,
      18
    );
    this.drawWaterShimmer(field, biome, waterAnchor, seedBase + 35);
    this.drawIrregularBlob(
      field.x + field.width * (0.18 + this.seeded(seedBase + 15, 0.62)),
      field.y + field.height * (0.58 + this.seeded(seedBase + 16, 0.26)),
      field.width * (0.16 + this.seeded(seedBase + 17, 0.08)),
      field.height * (0.08 + this.seeded(seedBase + 18, 0.05)),
      biome.sand,
      0.17,
      seedBase + 40,
      12
    );

    this.drawMountainCluster(field, biome, seedBase + 50, highlandAnchor.x, highlandAnchor.y, 0.85 + this.seeded(seedBase + 51, 0.42));
    this.drawMountainCluster(
      field,
      biome,
      seedBase + 70,
      0.13 + this.seeded(seedBase + 71, 0.18),
      0.14 + this.seeded(seedBase + 72, 0.16),
      0.55 + this.seeded(seedBase + 73, 0.3)
    );
    this.drawTerrainTrails(field, biome);
    this.drawTerrainTexture(field, biome, seedBase + 90);
    this.drawAmbientLife(field, biome, seedBase + 140);
  }

  private drawTerrainTrails(field: Playfield, biome: BiomeTheme): void {
    const trailRuns = [
      [buildingPositions["command-center"], buildingPositions["agent-barracks"], 0x64d9e8],
      [buildingPositions["command-center"], buildingPositions["git-bay"], 0x8ee17e],
      [buildingPositions["command-center"], buildingPositions["review-lab"], 0xf2be65],
      [buildingPositions["git-bay"], buildingPositions.scheduler, 0xf8dc7a],
      [buildingPositions["skill-forge"], buildingPositions["comms-tower"], 0x64d9e8],
      [buildingPositions.terminal, buildingPositions["review-lab"], 0xc8f7ff]
    ] as const;

    trailRuns.forEach(([start, end, color], index) => {
      const startX = field.x + start.x * field.width;
      const startY = field.y + start.y * field.height;
      const endX = field.x + end.x * field.width;
      const endY = field.y + end.y * field.height;
      const midX = (startX + endX) * 0.5 + (index % 2 === 0 ? 28 : -24);
      const midY = (startY + endY) * 0.5 + (index % 3 === 0 ? -16 : 18);
      this.graphics.lineStyle(13, 0x0a0704, 0.12);
      this.drawSegmentedPath(startX, startY, midX, midY, endX, endY);
      this.graphics.lineStyle(8, biome.dirt, 0.18);
      this.drawSegmentedPath(startX, startY, midX, midY, endX, endY);
      this.graphics.lineStyle(1.2, color, 0.13);
      this.drawSegmentedPath(startX, startY, midX, midY, endX, endY);
    });
  }

  private drawTacticalGrid(field: Playfield, biome: BiomeTheme): void {
    this.graphics.lineStyle(1, biome.grid, 0.04);
    for (let x = field.x - field.height; x < field.right + field.height; x += 68) {
      this.graphics.lineBetween(x, field.y, x + field.height, field.bottom);
      this.graphics.lineBetween(x, field.bottom, x + field.height, field.y);
    }
    this.graphics.lineStyle(1, 0xffffff, 0.03);
    for (let y = field.y + 64; y < field.bottom; y += 96) {
      this.graphics.lineBetween(field.x, y, field.right, y);
    }
  }

  private drawSegmentedPath(startX: number, startY: number, midX: number, midY: number, endX: number, endY: number): void {
    this.graphics.lineBetween(startX, startY, midX, midY);
    this.graphics.lineBetween(midX, midY, endX, endY);
  }

  private drawIrregularBlob(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    color: number,
    alpha: number,
    seed: number,
    points: number
  ): void {
    this.graphics.fillStyle(0x000000, alpha * 0.22);
    this.drawBlobPath(x + 8, y + 10, radiusX, radiusY, seed + 91, points, true);
    this.graphics.fillStyle(color, alpha);
    this.drawBlobPath(x, y, radiusX, radiusY, seed, points, true);
    this.graphics.lineStyle(1, 0xffffff, alpha * 0.12);
    this.drawBlobPath(x, y, radiusX, radiusY, seed, points, false);
  }

  private drawBlobPath(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    seed: number,
    points: number,
    fill: boolean
  ): void {
    this.graphics.beginPath();
    for (let index = 0; index < points; index += 1) {
      const angle = (Math.PI * 2 * index) / points;
      const wobble = 0.76 + this.seeded(seed + index * 19, 0.42);
      const px = x + Math.cos(angle) * radiusX * wobble;
      const py = y + Math.sin(angle) * radiusY * wobble;
      if (index === 0) {
        this.graphics.moveTo(px, py);
      } else {
        this.graphics.lineTo(px, py);
      }
    }
    this.graphics.closePath();
    if (fill) {
      this.graphics.fillPath();
    } else {
      this.graphics.strokePath();
    }
  }

  private drawMountainCluster(
    field: Playfield,
    biome: BiomeTheme,
    seed: number,
    normalizedX: number,
    normalizedY: number,
    scale: number
  ): void {
    const baseX = field.x + normalizedX * field.width;
    const baseY = field.y + normalizedY * field.height;
    const count = 4 + Math.floor(this.seeded(seed + 1, 3));
    for (let index = 0; index < count; index += 1) {
      const x = baseX + (index - count * 0.5) * field.width * 0.045 + this.seeded(seed + index * 7, field.width * 0.04);
      const y = baseY + this.seeded(seed + index * 11, field.height * 0.05);
      const width = field.width * (0.055 + this.seeded(seed + index * 13, 0.035)) * scale;
      const height = field.height * (0.09 + this.seeded(seed + index * 17, 0.055)) * scale;
      this.graphics.fillStyle(0x000000, 0.2);
      this.graphics.fillTriangle(x - width * 0.52 + 7, y + height * 0.42 + 7, x + 7, y - height * 0.58 + 7, x + width * 0.52 + 7, y + height * 0.42 + 7);
      this.graphics.fillStyle(biome.mountain, 0.42);
      this.graphics.fillTriangle(x - width * 0.52, y + height * 0.42, x, y - height * 0.58, x + width * 0.52, y + height * 0.42);
      this.graphics.lineStyle(1, biome.ridge, 0.28);
      this.graphics.lineBetween(x, y - height * 0.58, x - width * 0.14, y + height * 0.08);
      this.graphics.lineBetween(x, y - height * 0.58, x + width * 0.18, y + height * 0.16);
    }
  }

  private drawTerrainTexture(field: Playfield, biome: BiomeTheme, seed: number): void {
    for (let index = 0; index < 95; index += 1) {
      const x = field.x + 18 + this.seeded(seed + index * 5, Math.max(1, field.width - 36));
      const y = field.y + 18 + this.seeded(seed + index * 7, Math.max(1, field.height - 36));
      const color = index % 9 === 0 ? biome.water : index % 5 === 0 ? biome.sand : index % 3 === 0 ? biome.grassDark : biome.grass;
      const alpha = index % 9 === 0 ? 0.16 : 0.1;
      this.graphics.fillStyle(color, alpha);
      if (index % 4 === 0) {
        this.graphics.fillRoundedRect(x - 5, y - 1.5, 10 + this.seeded(seed + index * 13, 16), 3, 2);
      } else {
        this.graphics.fillCircle(x, y, 1.6 + this.seeded(seed + index * 17, 3.2));
      }
    }
  }

  private drawWaterShimmer(field: Playfield, biome: BiomeTheme, anchor: Point, seed: number): void {
    const time = performance.now();
    const centerX = field.x + field.width * anchor.x;
    const centerY = field.y + field.height * anchor.y;
    const radiusX = field.width * (0.13 + this.seeded(seed + 1, 0.08));
    const radiusY = field.height * (0.08 + this.seeded(seed + 2, 0.05));
    for (let index = 0; index < 5; index += 1) {
      const lane = (index - 2) / 2.5;
      const drift = Math.sin(time / 520 + seed + index) * radiusX * 0.08;
      const y = centerY + lane * radiusY * 0.55 + Math.sin(time / 780 + index) * 2;
      const half = radiusX * (0.5 + this.seeded(seed + index * 9, 0.25));
      this.graphics.lineStyle(1.5, biome.ridge, 0.08 + Math.sin(time / 640 + index) * 0.025);
      this.graphics.lineBetween(centerX - half + drift, y, centerX + half + drift, y + Math.sin(index) * 3);
    }
  }

  private drawAmbientLife(field: Playfield, biome: BiomeTheme, seed: number): void {
    const time = performance.now();
    for (let index = 0; index < 28; index += 1) {
      const speed = 0.018 + this.seeded(seed + index * 13, 0.025);
      const xUnit = (this.seeded(seed + index * 3, 1) + (time / 1000) * speed) % 1;
      const yUnit = this.seeded(seed + index * 5, 1);
      const x = field.x + xUnit * field.width;
      const y = field.y + yUnit * field.height + Math.sin(time / 680 + index) * 5;
      const alpha = 0.07 + Math.sin(time / 450 + index) * 0.035;
      this.graphics.fillStyle(index % 4 === 0 ? biome.accent : biome.grid, Math.max(0.02, alpha));
      this.graphics.fillCircle(x, y, 1.4 + this.seeded(seed + index * 7, 2.8));
    }
  }

  private anchorForFeature(seed: number, minX: number, maxX: number, minY: number, maxY: number): Point {
    return {
      x: minX + this.seeded(seed, maxX - minX),
      y: minY + this.seeded(seed + 33, maxY - minY)
    };
  }

  private drawProjectFrame(field: Playfield): void {
    const biome = this.biomeForProject();

    this.graphics.lineStyle(2, biome.grid, 0.1);
    this.graphics.strokeEllipse(field.centerX, field.centerY, field.width * 0.78, field.height * 0.66);
    this.graphics.lineStyle(1, biome.accent, 0.1);
    this.graphics.strokeEllipse(field.centerX, field.centerY + 8, field.width * 0.48, field.height * 0.38);

    this.graphics.lineStyle(2, biome.grid, 0.09);
    this.graphics.lineBetween(field.x + 32, field.centerY, field.right - 32, field.centerY);
    this.graphics.lineBetween(field.centerX, field.y + 28, field.centerX, field.bottom - 28);
  }

  private drawMapTerrain(field: Playfield): void {
    const biome = this.biomeForProject();
    const seed = this.projectSeed(260);
    for (let index = 0; index < gameplaySiteTemplates.length; index += 1) {
      const site = gameplaySiteTemplates[index];
      const x = field.x + site.x * field.width;
      const y = field.y + site.y * field.height;
      const radiusX = site.kind === "resource" ? 34 : site.kind === "expansion" ? 45 : 28;
      const radiusY = site.kind === "resource" ? 19 : site.kind === "expansion" ? 24 : 16;
      const color =
        site.kind === "resource" ? biome.water : site.kind === "build" ? biome.dirt : site.kind === "review" ? biome.sand : biome.grassDark;
      this.graphics.fillStyle(0x000000, 0.12);
      this.graphics.fillEllipse(x + 5, y + 7, radiusX * 1.6, radiusY * 1.45);
      this.graphics.fillStyle(color, site.kind === "resource" ? 0.17 : 0.12);
      this.graphics.fillEllipse(x, y, radiusX * 1.5, radiusY * 1.35);
      if (site.kind === "resource" || site.kind === "tech") {
        this.graphics.fillStyle(site.color, 0.22);
        this.graphics.fillCircle(x + this.seeded(seed + index * 3, 10) - 5, y + this.seeded(seed + index * 5, 8) - 4, 2.5);
      }
    }
  }

  private drawGameplayLanes(field: Playfield, sites: WorkspaceNode[]): void {
    const map = commandStore.state.projectMap;
    if (!map) {
      return;
    }
    const commandCenter = map.buildings.find((building) => building.relativePath === "command-center");
    const origin = commandCenter ? this.nodePosition(commandCenter, field) : { x: field.centerX, y: field.centerY };
    const activeNodeIds = new Set(
      commandStore.state.snapshot?.agents
        .filter((agent) => agent.projectId === map.project.id && agent.nodeId)
        .map((agent) => String(agent.nodeId)) ?? []
    );
    for (const node of sites) {
      const site = this.siteForNode(node);
      const position = this.nodePosition(node, field);
      const important = activeNodeIds.has(node.id) || commandStore.state.selectedNodeId === node.id || site.kind === "resource" || site.kind === "expansion";
      this.graphics.lineStyle(important ? 1.5 : 1, site.color, important ? (site.kind === "resource" ? 0.24 : 0.16) : 0.055);
      this.graphics.lineBetween(origin.x, origin.y, position.x, position.y);
      if (important && (site.kind === "build" || site.kind === "review")) {
        this.graphics.lineStyle(1, 0xf2be65, 0.14);
        this.graphics.lineBetween(field.centerX, field.centerY, position.x, position.y);
      }
    }
  }

  private drawBuilding(node: WorkspaceNode, field: Playfield): void {
    const { x, y } = this.nodePosition(node, field);
    const selected = commandStore.state.selectedNodeId === node.id;
    const key = node.relativePath;
    const accent = selected ? 0xffffff : buildingAccent[key] ?? 0x64d9e8;

    this.graphics.fillStyle(0x000000, selected ? 0.4 : 0.28);
    this.graphics.fillEllipse(x + 5, y + 25, selected ? 124 : 106, selected ? 36 : 30);

    const hasGeneratedAsset = this.drawGeneratedImage(generatedBuildingAssets[key], x, y - 4, 118, selected ? 0.9 : 0.76, 2);

    if (!hasGeneratedAsset && key === "command-center") {
      this.drawCommandCenter(x, y, accent);
    } else if (!hasGeneratedAsset && key === "agent-barracks") {
      this.drawBarracks(x, y, accent);
    } else if (!hasGeneratedAsset && key === "git-bay") {
      this.drawGitBay(x, y, accent);
    } else if (!hasGeneratedAsset && key === "terminal") {
      this.drawTerminalArray(x, y, accent);
    } else if (!hasGeneratedAsset && key === "review-lab") {
      this.drawReviewLab(x, y, accent);
    } else if (!hasGeneratedAsset && key === "scheduler") {
      this.drawScheduler(x, y, accent);
    } else if (!hasGeneratedAsset && key === "skill-forge") {
      this.drawSkillForge(x, y, accent);
    } else if (!hasGeneratedAsset) {
      this.drawCommsTower(x, y, accent);
    }

    this.drawBuildingActivity(x, y, accent, selected, key);

    if (selected) {
      this.drawSelectionBrackets(x, y + 8, 62, 40, accent);
    }

    this.addWorldLabel(x, y + 49, node.name, selected ? "#ffffff" : "#d9e8e3", 4, "11px");
  }

  private drawBuildingActivity(x: number, y: number, accent: number, selected: boolean, key: string): void {
    const time = performance.now();
    const phase = this.hash(key) * 0.01;
    const pulse = 0.5 + Math.sin(time / 520 + phase) * 0.5;
    this.graphics.fillStyle(accent, selected ? 0.82 : 0.35 + pulse * 0.26);
    this.graphics.fillCircle(x + 28 + Math.sin(phase) * 8, y - 38 + Math.cos(phase) * 6, selected ? 3.2 : 2.2);
    this.graphics.fillStyle(0xffffff, 0.3 + pulse * 0.28);
    this.graphics.fillCircle(x - 24 + Math.cos(phase) * 7, y - 30 + Math.sin(phase) * 5, 1.4);
    this.graphics.lineStyle(1, accent, selected ? 0.24 : 0.08 + pulse * 0.08);
    this.graphics.lineBetween(x - 30, y + 28, x + 30, y + 28 + Math.sin(time / 700 + phase) * 2);
  }

  private drawCommandCenter(x: number, y: number, accent: number): void {
    this.graphics.fillStyle(0x141b22, 0.96);
    this.drawOctagon(x, y, 36, 24, true);
    this.graphics.lineStyle(2, accent, 0.72);
    this.drawOctagon(x, y, 36, 24, false);
    this.graphics.fillStyle(0x25313a, 0.96);
    this.drawOctagon(x, y - 9, 22, 17, true);
    this.graphics.fillStyle(accent, 0.85);
    this.graphics.fillCircle(x, y - 10, 8);
    this.graphics.lineStyle(2, 0x64d9e8, 0.42);
    this.graphics.lineBetween(x - 44, y + 11, x - 68, y - 11);
    this.graphics.lineBetween(x + 44, y + 11, x + 68, y - 11);
  }

  private drawBarracks(x: number, y: number, accent: number): void {
    this.graphics.fillStyle(0x111920, 0.96);
    this.graphics.fillRoundedRect(x - 42, y - 20, 84, 38, 5);
    this.graphics.lineStyle(2, accent, 0.72);
    this.graphics.strokeRoundedRect(x - 42, y - 20, 84, 38, 5);
    for (let i = 0; i < 4; i += 1) {
      const podX = x - 30 + i * 20;
      this.graphics.fillStyle(0x20333b, 0.95);
      this.graphics.fillRoundedRect(podX - 7, y - 29, 14, 22, 4);
      this.graphics.fillStyle(accent, 0.7);
      this.graphics.fillCircle(podX, y - 17, 3);
    }
    this.graphics.fillStyle(0x06090b, 0.86);
    this.graphics.fillRect(x - 12, y + 2, 24, 16);
  }

  private drawGitBay(x: number, y: number, accent: number): void {
    this.graphics.fillStyle(0x121b18, 0.96);
    this.graphics.fillRoundedRect(x - 44, y - 18, 88, 38, 4);
    this.graphics.lineStyle(2, accent, 0.7);
    this.graphics.strokeRoundedRect(x - 44, y - 18, 88, 38, 4);
    this.graphics.lineStyle(3, accent, 0.52);
    this.graphics.lineBetween(x - 30, y - 5, x, y - 5);
    this.graphics.lineBetween(x, y - 5, x + 28, y - 20);
    this.graphics.lineBetween(x, y - 5, x + 28, y + 12);
    this.graphics.fillStyle(0x8ee17e, 0.78);
    this.graphics.fillCircle(x - 30, y - 5, 4);
    this.graphics.fillCircle(x + 28, y - 20, 4);
    this.graphics.fillCircle(x + 28, y + 12, 4);
  }

  private drawTerminalArray(x: number, y: number, accent: number): void {
    this.graphics.fillStyle(0x0d161b, 0.96);
    this.graphics.fillRoundedRect(x - 36, y - 15, 72, 30, 4);
    this.graphics.lineStyle(2, accent, 0.68);
    this.graphics.strokeRoundedRect(x - 36, y - 15, 72, 30, 4);
    for (let i = 0; i < 5; i += 1) {
      this.graphics.fillStyle(i % 2 === 0 ? 0x64d9e8 : 0x8ee17e, 0.72);
      this.graphics.fillRect(x - 26 + i * 12, y - 6, 7, 12);
    }
    this.graphics.lineStyle(2, accent, 0.46);
    this.graphics.strokeCircle(x + 34, y - 22, 10);
    this.graphics.lineBetween(x + 27, y - 16, x + 16, y - 4);
  }

  private drawReviewLab(x: number, y: number, accent: number): void {
    this.graphics.fillStyle(0x151322, 0.96);
    this.graphics.fillRoundedRect(x - 40, y - 21, 80, 42, 6);
    this.graphics.lineStyle(2, accent, 0.72);
    this.graphics.strokeRoundedRect(x - 40, y - 21, 80, 42, 6);
    this.graphics.lineStyle(2, 0xffffff, 0.26);
    this.graphics.strokeCircle(x - 14, y, 12);
    this.graphics.strokeCircle(x + 14, y, 12);
    this.graphics.lineBetween(x - 3, y, x + 3, y);
    this.graphics.fillStyle(accent, 0.2);
    this.graphics.fillCircle(x, y, 23);
  }

  private drawScheduler(x: number, y: number, accent: number): void {
    this.graphics.fillStyle(0x171915, 0.96);
    this.graphics.fillTriangle(x - 26, y + 26, x, y - 38, x + 26, y + 26);
    this.graphics.lineStyle(2, accent, 0.74);
    this.graphics.strokeTriangle(x - 26, y + 26, x, y - 38, x + 26, y + 26);
    this.graphics.strokeCircle(x, y - 6, 15);
    this.graphics.lineStyle(2, 0xffffff, 0.42);
    this.graphics.lineBetween(x, y - 6, x + 10, y - 12);
    this.graphics.lineBetween(x, y - 6, x - 4, y + 5);
  }

  private drawSkillForge(x: number, y: number, accent: number): void {
    this.graphics.fillStyle(0x221513, 0.98);
    this.graphics.fillRoundedRect(x - 39, y - 17, 78, 38, 4);
    this.graphics.lineStyle(2, accent, 0.72);
    this.graphics.strokeRoundedRect(x - 39, y - 17, 78, 38, 4);
    this.graphics.fillStyle(accent, 0.36);
    this.graphics.fillCircle(x, y + 2, 18);
    this.graphics.lineStyle(4, 0xf2be65, 0.48);
    this.graphics.lineBetween(x - 50, y - 4, x - 18, y - 4);
    this.graphics.lineBetween(x + 18, y - 4, x + 50, y - 4);
    this.graphics.fillStyle(0xf2be65, 0.9);
    this.graphics.fillCircle(x, y + 2, 6);
  }

  private drawCommsTower(x: number, y: number, accent: number): void {
    this.graphics.fillStyle(0x101922, 0.96);
    this.graphics.fillRoundedRect(x - 16, y - 14, 32, 44, 4);
    this.graphics.lineStyle(2, accent, 0.72);
    this.graphics.strokeRoundedRect(x - 16, y - 14, 32, 44, 4);
    this.graphics.strokeCircle(x, y - 30, 18);
    this.graphics.strokeCircle(x, y - 30, 28);
    this.graphics.lineStyle(2, accent, 0.32);
    this.graphics.lineBetween(x, y - 14, x - 38, y + 18);
    this.graphics.lineBetween(x, y - 14, x + 38, y + 18);
  }

  private drawNode(node: WorkspaceNode, field: Playfield): void {
    const { x, y } = this.nodePosition(node, field);
    const selected = commandStore.state.selectedNodeId === node.id;
    const heat = Math.min(1, node.heat / 4);
    const site = this.siteForNode(node);
    const color = site.color;

    if (heat > 0) {
      this.graphics.fillStyle(0xe97776, heat * 0.18);
      this.graphics.fillCircle(x, y, 38 + heat * 40);
      this.graphics.lineStyle(1, 0xf2be65, heat * 0.34);
      this.graphics.strokeCircle(x, y, 32 + heat * 44);
    }

    const scale = 0.92 + Math.min(0.32, node.size * 0.12);
    this.graphics.fillStyle(0x000000, 0.26);
    this.graphics.fillEllipse(x + 4, y + 18 * scale, 64 * scale, 18 * scale);
    this.graphics.lineStyle(selected ? 3 : 1.5, selected ? 0xf2be65 : color, selected ? 1 : 0.42);
    const generatedTerrain =
      node.kind === "directory" ? generatedTerrainAssets.folderRegion : heat > 0 ? generatedTerrainAssets.hotFileRune : generatedTerrainAssets.fileRune;
    const generatedTerrainSize = node.kind === "directory" ? 76 * scale : heat > 0 ? 60 * scale : 50 * scale;
    const generatedTerrainAlpha = node.kind === "directory" ? 0.58 + heat * 0.12 : heat > 0 ? 0.82 : 0.7;
    const hasGeneratedTerrain = this.drawGeneratedImage(generatedTerrain, x, y - 2 * scale, generatedTerrainSize, generatedTerrainAlpha, 2);
    if (!hasGeneratedTerrain) {
      this.drawGameplaySiteGlyph(site.kind, x, y, color, scale, heat);
    }

    if (selected) {
      this.drawSelectionBrackets(x, y, 52 * scale, 34 * scale, 0xf2be65);
    }

    const labelAlpha = selected || node.heat > 0 ? 1 : 0.84;
    const siteLabel = node.kind === "directory" ? "Folder Region" : heat > 0 ? "Hot File" : "File Rune";
    this.addWorldLabel(x, y + 34 * scale, siteLabel, selected ? "#ffffff" : `rgba(217, 232, 227, ${labelAlpha})`, 4, "11px");
  }

  private drawGameplaySiteGlyph(kind: GameplaySiteKind, x: number, y: number, color: number, scale: number, heat: number): void {
    if (kind === "resource") {
      for (let index = 0; index < 5; index += 1) {
        const offsetX = (index - 2) * 11 * scale;
        const offsetY = (index % 2 === 0 ? -3 : 7) * scale;
        this.graphics.fillStyle(index % 2 === 0 ? 0x16454c : 0x1f5e49, 0.96);
        this.drawRune(x + offsetX, y + offsetY, 8 * scale, 18 * scale);
        this.graphics.fillStyle(color, 0.2 + heat * 0.3);
        this.drawRune(x + offsetX, y + offsetY, 4 * scale, 9 * scale);
      }
      return;
    }

    if (kind === "build") {
      this.drawPad(x, y + 4 * scale, 42 * scale, 24 * scale, color, 0.52);
      this.graphics.fillStyle(0x101820, 0.9);
      this.graphics.fillRoundedRect(x - 26 * scale, y - 16 * scale, 52 * scale, 28 * scale, 4);
      this.graphics.lineStyle(2, color, 0.66);
      this.graphics.strokeRoundedRect(x - 26 * scale, y - 16 * scale, 52 * scale, 28 * scale, 4);
      this.graphics.lineStyle(1, 0xffffff, 0.18);
      this.graphics.lineBetween(x - 18 * scale, y - 2 * scale, x + 18 * scale, y - 2 * scale);
      return;
    }

    if (kind === "review") {
      this.graphics.fillStyle(0x151322, 0.92);
      this.drawOctagon(x, y, 28 * scale, 22 * scale, true);
      this.graphics.lineStyle(2, color, 0.66);
      this.drawOctagon(x, y, 28 * scale, 22 * scale, false);
      this.graphics.strokeCircle(x - 8 * scale, y, 9 * scale);
      this.graphics.strokeCircle(x + 8 * scale, y, 9 * scale);
      return;
    }

    if (kind === "expansion") {
      this.drawPad(x, y + 5 * scale, 44 * scale, 25 * scale, color, 0.38);
      const hasGeneratedAsset = this.drawGeneratedImage(
        generatedBuildingAssets["worktree-expansion-pad"],
        x,
        y - 3 * scale,
        58 * scale,
        0.72 + heat * 0.12,
        2
      );
      if (!hasGeneratedAsset) {
        this.graphics.fillStyle(0x171915, 0.86);
        this.graphics.fillTriangle(x - 25 * scale, y + 18 * scale, x, y - 26 * scale, x + 25 * scale, y + 18 * scale);
        this.graphics.lineStyle(2, color, 0.62);
        this.graphics.strokeTriangle(x - 25 * scale, y + 18 * scale, x, y - 26 * scale, x + 25 * scale, y + 18 * scale);
      }
      return;
    }

    this.graphics.fillStyle(0x0d161b, 0.92);
    this.graphics.fillRoundedRect(x - 30 * scale, y - 14 * scale, 60 * scale, 28 * scale, 4);
    this.graphics.lineStyle(2, color, 0.66);
    this.graphics.strokeRoundedRect(x - 30 * scale, y - 14 * scale, 60 * scale, 28 * scale, 4);
    this.graphics.strokeCircle(x + 26 * scale, y - 20 * scale, 11 * scale);
  }

  private drawWorkSites(field: Playfield): void {
    const map = commandStore.state.projectMap;
    const agents = commandStore.state.snapshot?.agents.filter((agent) => agent.projectId === map?.project.id) ?? [];
    if (!map) {
      return;
    }
    for (const agent of agents) {
      if (agent.status !== "running" && agent.status !== "needs_review" && agent.status !== "reviewed") {
        continue;
      }
      const node = [...map.nodes, ...map.buildings].find((candidate) => candidate.id === agent.nodeId);
      if (!node) {
        continue;
      }
      const position = this.nodePosition(node, field);
      const color = roleColors[agent.role] ?? 0xffffff;
      if (agent.status === "running") {
        this.drawConstructionSite(agent, position, color);
      } else if (agent.status === "needs_review") {
        this.drawUpgradeSite(position, 0xf2be65, "AWAITING REVIEW");
      } else {
        this.drawUpgradeSite(position, 0x8ee17e, "ONLINE");
      }
    }
  }

  private drawConstructionSite(agent: AgentUnit, position: Point, color: number): void {
    const startedAt = Date.parse(agent.updatedAt);
    const elapsed = Number.isFinite(startedAt) ? Date.now() - startedAt : 0;
    const progress = Math.min(0.94, Math.max(0.08, elapsed / 9000));
    const pulse = 0.5 + Math.sin(performance.now() / 140) * 0.5;

    this.graphics.fillStyle(0x000000, 0.34);
    this.graphics.fillEllipse(position.x + 5, position.y + 34, 104, 28);
    this.drawPad(position.x, position.y + 17, 48, 24, color, 0.32);
    this.drawGeneratedImage(generatedTerrainAssets.constructionScaffold, position.x, position.y - 2, 118, 0.58 + pulse * 0.08, 2);
    this.graphics.lineStyle(2, color, 0.54 + pulse * 0.24);
    this.graphics.strokeCircle(position.x, position.y, 46 + pulse * 5);
    this.graphics.lineStyle(1, 0xffffff, 0.36);
    this.graphics.strokeRoundedRect(position.x - 36, position.y - 31, 72, 62, 4);
    this.graphics.lineBetween(position.x - 36, position.y - 31, position.x + 36, position.y + 31);
    this.graphics.lineBetween(position.x + 36, position.y - 31, position.x - 36, position.y + 31);
    this.graphics.lineStyle(3, 0xf2be65, 0.48);
    this.graphics.lineBetween(position.x - 50, position.y - 18, position.x - 18, position.y - 34);
    this.graphics.lineBetween(position.x - 18, position.y - 34, position.x + 22, position.y - 8);
    for (let i = 0; i < 5; i += 1) {
      const sparkX = position.x + Math.sin(performance.now() / 90 + i) * (18 + i * 4);
      const sparkY = position.y - 8 + Math.cos(performance.now() / 120 + i) * 18;
      this.graphics.fillStyle(i % 2 === 0 ? color : 0xf2be65, 0.65);
      this.graphics.fillCircle(sparkX, sparkY, 2);
    }

    this.graphics.fillStyle(0x06090b, 0.9);
    this.graphics.fillRoundedRect(position.x - 46, position.y + 45, 92, 10, 3);
    this.graphics.fillStyle(color, 0.9);
    this.graphics.fillRoundedRect(position.x - 44, position.y + 47, 88 * progress, 6, 2);
    this.addWorldLabel(position.x, position.y - 61, "BUILDING", "#eef7ef", 6, "11px", "700");
  }

  private drawUpgradeSite(position: Point, color: number, labelText: string): void {
    const pulse = 0.5 + Math.sin(performance.now() / 190) * 0.5;
    this.graphics.lineStyle(2.5, color, 0.78 + pulse * 0.18);
    this.graphics.strokeCircle(position.x, position.y, 42);
    this.graphics.lineStyle(1, color, 0.3);
    this.graphics.strokeCircle(position.x, position.y, 54 + pulse * 5);
    this.graphics.fillStyle(color, labelText === "ONLINE" ? 0.14 : 0.18);
    this.graphics.fillCircle(position.x, position.y, 48);
    this.drawGeneratedImage(
      labelText === "ONLINE" ? generatedTerrainAssets.onlineUpgradeRing : generatedTerrainAssets.reviewBundleCrate,
      position.x,
      labelText === "ONLINE" ? position.y : position.y + 2,
      labelText === "ONLINE" ? 92 : 82,
      labelText === "ONLINE" ? 0.58 : 0.64,
      2
    );
    this.graphics.lineStyle(2, 0xffffff, 0.16);
    this.graphics.lineBetween(position.x - 34, position.y, position.x + 34, position.y);
    this.graphics.lineBetween(position.x, position.y - 34, position.x, position.y + 34);
    this.addWorldLabel(position.x, position.y - 61, labelText, labelText === "ONLINE" ? "#c9f8c3" : "#ffe3a8", 6, "11px", "700");
  }

  private drawAgent(agent: AgentUnit, field: Playfield): void {
    const basePosition = this.agentPosition(agent, field);
    const bob = Math.sin(performance.now() / 430 + this.hash(agent.id) * 0.01) * 2.4;
    const x = basePosition.x;
    const y = basePosition.y + bob;
    const selected = commandStore.state.selectedAgentId === agent.id;
    const color = roleColors[agent.role] ?? 0xffffff;
    const statusGlow = agent.status === "needs_review" ? 0xf2be65 : agent.status === "reviewed" ? 0x8ee17e : color;
    this.drawMoveOrder(agent, field, color);
    this.graphics.fillStyle(0x000000, 0.3);
    this.graphics.fillEllipse(x + 3, y + 13, selected ? 42 : 32, selected ? 16 : 12);

    this.graphics.lineStyle(selected ? 3 : 1.5, selected ? 0xffffff : statusGlow, selected ? 1 : 0.78);
    this.graphics.strokeCircle(x, y, selected ? 22 : 17);
    this.graphics.lineStyle(1, statusGlow, 0.22);
    this.graphics.strokeCircle(x, y, selected ? 29 : 23);

    if (selected && this.focusBeacon?.agentId === agent.id) {
      const alpha = Math.max(0, (this.focusBeacon.until - performance.now()) / 1800);
      if (alpha > 0) {
        const pulse = 42 + Math.sin(performance.now() / 95) * 4;
        this.graphics.lineStyle(2, 0xffffff, alpha * 0.72);
        this.graphics.strokeCircle(x, y, pulse);
        this.graphics.lineStyle(3, statusGlow, alpha * 0.78);
        this.drawCornerBrackets(x, y, 58, 42);
      }
    }

    const hasGeneratedAsset = this.drawGeneratedImage(
      generatedAgentAssets[agent.role],
      x,
      y,
      selected ? 58 : 46,
      agent.status === "needs_review" ? 0.94 : 0.84,
      3
    );
    if (!hasGeneratedAsset) {
      this.graphics.fillStyle(color, agent.status === "needs_review" ? 0.92 : 0.76);
      this.drawAgentHull(agent.role, x, y);
      this.graphics.fillStyle(0x080a0d, 0.86);
      this.graphics.fillCircle(x, y, 5);
      this.graphics.fillStyle(0xffffff, 0.74);
      this.graphics.fillCircle(x + 1, y - 1, 2);
    }

    if (agent.status === "running") {
      this.graphics.lineStyle(1.5, color, 0.28 + Math.sin(performance.now() / 160) * 0.08);
      this.graphics.strokeCircle(x, y, 32 + Math.sin(performance.now() / 160) * 4);
      const map = commandStore.state.projectMap;
      const node = map?.nodes.find((candidate) => candidate.id === agent.nodeId);
      if (node) {
        const target = this.nodePosition(node, field);
        this.graphics.lineStyle(2, color, 0.52);
        this.graphics.lineBetween(x, y, target.x, target.y);
        this.graphics.fillStyle(color, 0.34);
        this.graphics.fillCircle((x + target.x) * 0.5, (y + target.y) * 0.5, 3 + Math.sin(performance.now() / 100) * 1.4);
      }
    }
    const siblings =
      commandStore.state.snapshot?.agents.filter((candidate) => candidate.projectId === agent.projectId && candidate.nodeId === agent.nodeId) ?? [];
    if (!selected && siblings.length > 1) {
      return;
    }
    this.addWorldLabel(x, y - 37, agent.name, "#eef7ef", 5, "12px");
  }

  private drawCornerBrackets(x: number, y: number, width: number, height: number): void {
    const left = x - width * 0.5;
    const right = x + width * 0.5;
    const top = y - height * 0.5;
    const bottom = y + height * 0.5;
    const size = 12;
    this.graphics.beginPath();
    this.graphics.moveTo(left, top + size);
    this.graphics.lineTo(left, top);
    this.graphics.lineTo(left + size, top);
    this.graphics.moveTo(right - size, top);
    this.graphics.lineTo(right, top);
    this.graphics.lineTo(right, top + size);
    this.graphics.moveTo(right, bottom - size);
    this.graphics.lineTo(right, bottom);
    this.graphics.lineTo(right - size, bottom);
    this.graphics.moveTo(left + size, bottom);
    this.graphics.lineTo(left, bottom);
    this.graphics.lineTo(left, bottom - size);
    this.graphics.strokePath();
  }

  private drawMoveOrder(agent: AgentUnit, field: Playfield, color: number): void {
    if (commandStore.state.selectedAgentId !== agent.id) {
      return;
    }
    const motion = this.agentViewMotion.get(agent.id);
    if (!motion?.manual) {
      return;
    }
    const from = {
      x: field.x + motion.current.x * field.width,
      y: field.y + motion.current.y * field.height
    };
    const to = {
      x: field.x + motion.target.x * field.width,
      y: field.y + motion.target.y * field.height
    };
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const markerAlpha = distance > 4 ? 0.62 : Math.max(0, (motion.markerUntil - performance.now()) / 900) * 0.48;
    if (markerAlpha <= 0) {
      return;
    }
    this.graphics.lineStyle(1.5, color, markerAlpha * 0.65);
    this.graphics.lineBetween(from.x, from.y, to.x, to.y);
    this.graphics.fillStyle(color, markerAlpha * 0.18);
    this.graphics.fillCircle(to.x, to.y, 18 + Math.sin(performance.now() / 180) * 2);
    this.graphics.lineStyle(2, color, markerAlpha);
    this.drawDiamond(to.x, to.y, 14, 9, false);
  }

  private drawAgentHull(role: string, x: number, y: number): void {
    if (role === "scout") {
      this.graphics.fillTriangle(x, y - 15, x + 16, y + 10, x - 16, y + 10);
      return;
    }
    if (role === "builder") {
      this.graphics.fillRoundedRect(x - 14, y - 12, 28, 24, 5);
      this.graphics.fillRect(x - 24, y - 3, 10, 6);
      this.graphics.fillRect(x + 14, y - 3, 10, 6);
      return;
    }
    if (role === "tester") {
      this.graphics.fillTriangle(x - 15, y + 12, x, y - 14, x + 15, y + 12);
      this.graphics.fillRect(x - 4, y - 20, 8, 10);
      return;
    }
    if (role === "reviewer") {
      this.graphics.fillEllipse(x, y, 31, 22);
      this.graphics.lineStyle(2, 0xffffff, 0.28);
      this.graphics.lineBetween(x - 13, y, x + 13, y);
      return;
    }
    if (role === "coordinator") {
      this.drawOctagon(x, y, 16, 14, true);
      return;
    }
    this.graphics.fillRoundedRect(x - 13, y - 10, 26, 20, 4);
  }

  private drawGeneratedImage(asset: GeneratedTexture | undefined, x: number, y: number, size: number, alpha: number, depth: number): boolean {
    if (!asset || !this.textures.exists(asset.key)) {
      return false;
    }
    const image = this.add.image(x, y, asset.key).setDisplaySize(size, size).setAlpha(alpha).setDepth(depth);
    image.setBlendMode(Phaser.BlendModes.NORMAL);
    if (asset.crop) {
      image.setCrop(asset.crop.x, asset.crop.y, asset.crop.width, asset.crop.height);
    }
    this.sprites.push(image);
    return true;
  }

  private drawCollisionLanes(field: Playfield): void {
    const map = commandStore.state.projectMap;
    if (!map) {
      return;
    }
    const collisionPaths = new Set(map.collisions.map((collision) => collision.relativePath));
    for (const node of this.visibleSites().filter((candidate) => collisionPaths.has(candidate.relativePath))) {
      const { x, y } = this.nodePosition(node, field);
      this.graphics.lineStyle(2, 0xe97776, 0.78);
      this.graphics.strokeCircle(x, y, 46);
      this.graphics.lineStyle(1, 0xe97776, 0.3);
      this.graphics.strokeCircle(x, y, 60);
      this.graphics.fillStyle(0xe97776, 0.16);
      this.graphics.fillTriangle(x, y - 56, x + 46, y + 34, x - 46, y + 34);
      this.drawGeneratedImage(generatedTerrainAssets.collisionWarning, x, y, 70, 0.72, 3);
    }
  }

  private drawMinimap(field: Playfield): void {
    const map = commandStore.state.projectMap;
    if (!map || field.width < 520) {
      return;
    }
    const w = 142;
    const h = 92;
    const x = field.right - w - 18;
    const y = field.bottom - h - 18;
    this.graphics.fillStyle(0x05080b, 0.76);
    this.graphics.fillRoundedRect(x, y, w, h, 5);
    this.graphics.lineStyle(1, 0x64d9e8, 0.32);
    this.graphics.strokeRoundedRect(x, y, w, h, 5);
    this.graphics.fillStyle(0x102026, 0.68);
    this.graphics.fillEllipse(x + w * 0.5, y + h * 0.52, w * 0.72, h * 0.58);
    for (const node of this.visibleSites()) {
      const site = this.siteForNode(node);
      const color = node.heat > 0 ? 0xf2be65 : site.color;
      this.graphics.fillStyle(color, node.heat > 0 ? 0.92 : 0.48);
      const point = this.normalizedNodePoint(node);
      this.graphics.fillCircle(x + point.x * w, y + point.y * h, site.kind === "resource" ? 2.8 : 2.2);
    }
    for (const building of map.buildings) {
      this.graphics.fillStyle(buildingAccent[building.relativePath] ?? 0xffffff, 0.75);
      const point = this.normalizedNodePoint(building);
      this.graphics.fillRect(x + point.x * w - 2, y + point.y * h - 2, 4, 4);
    }
    for (const agent of commandStore.state.snapshot?.agents.filter((unit) => unit.projectId === map.project.id) ?? []) {
      this.graphics.fillStyle(roleColors[agent.role] ?? 0xffffff, 1);
      const point = this.normalizedAgentPoint(agent);
      this.graphics.fillCircle(x + point.x * w, y + point.y * h, 3);
    }
  }

  private drawPad(x: number, y: number, radiusX: number, radiusY: number, color: number, alpha: number): void {
    this.graphics.fillStyle(0x0a1014, 0.92);
    this.drawDiamond(x, y, radiusX, radiusY, true);
    this.graphics.lineStyle(2, color, alpha);
    this.drawDiamond(x, y, radiusX, radiusY, false);
    this.graphics.lineStyle(1, 0xffffff, 0.12);
    this.graphics.lineBetween(x - radiusX * 0.58, y, x + radiusX * 0.58, y);
    this.graphics.lineBetween(x, y - radiusY * 0.58, x, y + radiusY * 0.58);
  }

  private drawFolderRegion(x: number, y: number, halfWidth: number, halfHeight: number): void {
    this.graphics.beginPath();
    this.graphics.moveTo(x - halfWidth, y - halfHeight * 0.34);
    this.graphics.lineTo(x - halfWidth * 0.44, y - halfHeight);
    this.graphics.lineTo(x + halfWidth, y - halfHeight);
    this.graphics.lineTo(x + halfWidth, y + halfHeight);
    this.graphics.lineTo(x - halfWidth, y + halfHeight);
    this.graphics.closePath();
    this.graphics.fillPath();
    this.graphics.strokePath();
    this.graphics.fillStyle(0x64d9e8, 0.12);
    this.graphics.fillRect(x - halfWidth * 0.7, y - halfHeight * 0.52, halfWidth * 1.3, 4);
  }

  private drawRune(x: number, y: number, halfWidth: number, halfHeight: number): void {
    this.graphics.beginPath();
    this.graphics.moveTo(x, y - halfHeight);
    this.graphics.lineTo(x + halfWidth, y);
    this.graphics.lineTo(x, y + halfHeight);
    this.graphics.lineTo(x - halfWidth, y);
    this.graphics.closePath();
    this.graphics.fillPath();
    this.graphics.strokePath();
  }

  private drawOctagon(x: number, y: number, halfWidth: number, halfHeight: number, fill: boolean): void {
    this.graphics.beginPath();
    this.graphics.moveTo(x - halfWidth * 0.52, y - halfHeight);
    this.graphics.lineTo(x + halfWidth * 0.52, y - halfHeight);
    this.graphics.lineTo(x + halfWidth, y - halfHeight * 0.36);
    this.graphics.lineTo(x + halfWidth, y + halfHeight * 0.36);
    this.graphics.lineTo(x + halfWidth * 0.52, y + halfHeight);
    this.graphics.lineTo(x - halfWidth * 0.52, y + halfHeight);
    this.graphics.lineTo(x - halfWidth, y + halfHeight * 0.36);
    this.graphics.lineTo(x - halfWidth, y - halfHeight * 0.36);
    this.graphics.closePath();
    if (fill) {
      this.graphics.fillPath();
    } else {
      this.graphics.strokePath();
    }
  }

  private drawDiamond(x: number, y: number, halfWidth: number, halfHeight: number, fill: boolean): void {
    this.graphics.beginPath();
    this.graphics.moveTo(x, y - halfHeight);
    this.graphics.lineTo(x + halfWidth, y);
    this.graphics.lineTo(x, y + halfHeight);
    this.graphics.lineTo(x - halfWidth, y);
    this.graphics.closePath();
    if (fill) {
      this.graphics.fillPath();
    } else {
      this.graphics.strokePath();
    }
  }

  private drawSelectionBrackets(x: number, y: number, halfWidth: number, halfHeight: number, color: number): void {
    const length = 13;
    this.graphics.lineStyle(2, color, 0.9);
    this.graphics.lineBetween(x - halfWidth, y - halfHeight, x - halfWidth + length, y - halfHeight);
    this.graphics.lineBetween(x - halfWidth, y - halfHeight, x - halfWidth, y - halfHeight + length);
    this.graphics.lineBetween(x + halfWidth, y - halfHeight, x + halfWidth - length, y - halfHeight);
    this.graphics.lineBetween(x + halfWidth, y - halfHeight, x + halfWidth, y - halfHeight + length);
    this.graphics.lineBetween(x - halfWidth, y + halfHeight, x - halfWidth + length, y + halfHeight);
    this.graphics.lineBetween(x - halfWidth, y + halfHeight, x - halfWidth, y + halfHeight - length);
    this.graphics.lineBetween(x + halfWidth, y + halfHeight, x + halfWidth - length, y + halfHeight);
    this.graphics.lineBetween(x + halfWidth, y + halfHeight, x + halfWidth, y + halfHeight - length);
  }

  private addWorldLabel(
    x: number,
    y: number,
    text: string,
    color: string,
    depth: number,
    fontSize: string,
    fontStyle = "600"
  ): void {
    const label = this.add
      .text(x, y, text, {
        color,
        fontFamily: "Avenir Next, Segoe UI, sans-serif",
        fontSize,
        fontStyle
      })
      .setOrigin(0.5, 0)
      .setDepth(depth);
    label.setShadow(0, 1, "#000000", 3, true, true);
    this.labels.push(label);
  }

  private nodeAt(x: number, y: number): WorkspaceNode | null {
    const map = commandStore.state.projectMap;
    if (!map) {
      return null;
    }
    const field = this.playfield(this.scale.width, this.scale.height);
    return (
      [...map.buildings, ...this.visibleSites()].find((node) => {
        const position = this.nodePosition(node, field);
        const dx = x - position.x;
        const dy = y - position.y;
        return Math.sqrt(dx * dx + dy * dy) < (node.kind === "building" ? 56 : 44);
      }) ?? null
    );
  }

  private agentAt(x: number, y: number): AgentUnit | null {
    const field = this.playfield(this.scale.width, this.scale.height);
    return (
      commandStore.state.snapshot?.agents.find((agent) => {
        if (agent.projectId !== commandStore.state.selectedProjectId) {
          return false;
        }
        const position = this.agentPosition(agent, field);
        const dx = x - position.x;
        const dy = y - position.y;
        return Math.sqrt(dx * dx + dy * dy) < 26;
      }) ?? null
    );
  }

  private moveSelectedAgentToPointer(pointer: Phaser.Input.Pointer): void {
    pointer.event?.preventDefault();
    this.moveSelectedAgentToWorldPoint(pointer.x, pointer.y);
  }

  private moveSelectedAgentToWorldPoint(x: number, y: number, logMove = true): void {
    const agent = commandStore.selectedAgent();
    if (!agent || agent.projectId !== commandStore.state.selectedProjectId) {
      return;
    }
    const field = this.playfield(this.scale.width, this.scale.height);
    if (x < field.x || x > field.right || y < field.y || y > field.bottom) {
      return;
    }
    this.setAgentMoveTarget(agent, {
      x: this.clampNormalized((x - field.x) / field.width),
      y: this.clampNormalized((y - field.y) / field.height)
    });
    const now = performance.now();
    if (logMove && now - this.lastManualMoveAt > 300) {
      commandStore.log(`$ move ${agent.name}`);
    }
    if (logMove) {
      this.lastManualMoveAt = now;
    }
  }

  private setAgentMoveTarget(agent: AgentUnit, target: Point): void {
    const motion = this.motionForAgent(agent, performance.now());
    motion.target = target;
    motion.manual = true;
    motion.markerUntil = performance.now() + 1200;
    this.agentViewMotion.set(agent.id, motion);
    this.redraw();
  }

  private updateAgentMotion(time: number): void {
    const projectId = commandStore.state.selectedProjectId;
    const visibleAgents = commandStore.state.snapshot?.agents.filter((agent) => agent.projectId === projectId) ?? [];
    const visibleIds = new Set(visibleAgents.map((agent) => agent.id));
    for (const id of this.agentViewMotion.keys()) {
      if (!visibleIds.has(id)) {
        this.agentViewMotion.delete(id);
      }
    }
    for (const agent of visibleAgents) {
      const motion = this.motionForAgent(agent, time);
      if (!motion.manual) {
        motion.target = this.baseNormalizedAgentPoint(agent);
      }
      const elapsed = Math.min(0.12, Math.max(0, (time - motion.lastUpdated) / 1000));
      motion.lastUpdated = time;
      const dx = motion.target.x - motion.current.x;
      const dy = motion.target.y - motion.current.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 0.002) {
        motion.current = { ...motion.target };
        continue;
      }
      const step = Math.min(distance, elapsed * 0.42);
      motion.current = {
        x: this.clampNormalized(motion.current.x + (dx / distance) * step),
        y: this.clampNormalized(motion.current.y + (dy / distance) * step)
      };
    }
  }

  private motionForAgent(agent: AgentUnit, time: number): AgentViewMotion {
    const existing = this.agentViewMotion.get(agent.id);
    if (existing) {
      return existing;
    }
    const base = this.baseNormalizedAgentPoint(agent);
    const motion = {
      current: { ...base },
      target: { ...base },
      manual: false,
      markerUntil: 0,
      lastUpdated: time
    };
    this.agentViewMotion.set(agent.id, motion);
    return motion;
  }

  private agentPosition(agent: AgentUnit, field: Playfield): Point {
    const point = this.normalizedAgentPoint(agent);
    let x = field.x + point.x * field.width;
    let y = field.y + point.y * field.height;
    const motion = this.agentViewMotion.get(agent.id);
    const siblings =
      commandStore.state.snapshot?.agents
        .filter((candidate) => candidate.projectId === agent.projectId && candidate.nodeId === agent.nodeId)
        .sort((left, right) => left.id.localeCompare(right.id)) ?? [];
    if (!motion?.manual && siblings.length > 1) {
      const index = siblings.findIndex((candidate) => candidate.id === agent.id);
      const angle = (Math.PI * 2 * Math.max(0, index)) / siblings.length;
      const offset = 18 + Math.min(10, siblings.length * 2);
      x += Math.cos(angle) * offset;
      y += Math.sin(angle) * offset;
    }
    return {
      x: Math.min(field.right - 26, Math.max(field.x + 26, x)),
      y: Math.min(field.bottom - 46, Math.max(field.y + 42, y))
    };
  }

  private nodePosition(node: WorkspaceNode, field: Playfield): Point {
    const point = this.normalizedNodePoint(node);
    return {
      x: field.x + point.x * field.width,
      y: field.y + point.y * field.height
    };
  }

  private normalizedNodePoint(node: WorkspaceNode): Point {
    if (node.kind === "building") {
      return buildingPositions[node.relativePath] ?? { x: node.x, y: node.y };
    }
    const site = this.siteForNode(node);
    return { x: site.x, y: site.y };
  }

  private normalizedAgentPoint(agent: AgentUnit): Point {
    const motion = this.agentViewMotion.get(agent.id);
    if (motion) {
      return motion.current;
    }
    return this.baseNormalizedAgentPoint(agent);
  }

  private baseNormalizedAgentPoint(agent: AgentUnit): Point {
    const map = commandStore.state.projectMap;
    const target = [...(map?.nodes ?? []), ...(map?.buildings ?? [])].find((node) => node.id === agent.nodeId);
    if (target && agent.status !== "queued" && agent.status !== "idle") {
      return this.normalizedNodePoint(target);
    }
    if (agent.status === "queued") {
      return buildingPositions["command-center"];
    }
    return { x: agent.x, y: agent.y };
  }

  private visibleSites(): WorkspaceNode[] {
    const map = commandStore.state.projectMap;
    if (!map) {
      return [];
    }
    const activeIds = new Set(
      commandStore.state.snapshot?.agents
        .filter((agent) => agent.projectId === map.project.id && agent.nodeId)
        .map((agent) => String(agent.nodeId)) ?? []
    );
    const byTemplate = new Map<number, WorkspaceNode>();
    for (const node of map.nodes) {
      const index = this.templateIndexForNode(node);
      if (!byTemplate.has(index) || activeIds.has(node.id)) {
        byTemplate.set(index, node);
      }
    }
    return Array.from(byTemplate.entries())
      .sort(([left], [right]) => left - right)
      .slice(0, 10)
      .map(([, node]) => node);
  }

  private siteForNode(node: WorkspaceNode): GameplaySiteTemplate {
    return gameplaySiteTemplates[this.templateIndexForNode(node)] ?? gameplaySiteTemplates[0];
  }

  private templateIndexForNode(node: WorkspaceNode): number {
    return Math.abs(this.hash(node.id || node.relativePath)) % gameplaySiteTemplates.length;
  }

  private biomeForProject(): BiomeTheme {
    const project = commandStore.state.projectMap?.project ?? commandStore.selectedProject();
    const profile = `${project?.id ?? ""} ${project?.name ?? ""} ${project?.path ?? ""} ${(project?.tags ?? []).join(" ")} ${
      project?.purpose ?? ""
    } ${project?.tone ?? ""}`.toLowerCase();
    const candidates: BiomeName[] = profile.match(/game|arcade|phaser|sprite|simulation|planet/)
      ? ["meadow", "coast", "alpine"]
      : profile.match(/business|commerce|customer|crm|sales|operations|ops|service|billing|payment/)
        ? ["alpine", "meadow", "badlands"]
        : profile.match(/lab|ai|agent|command|tool|experiment|automation/)
          ? ["volcanic", "coast", "alpine"]
          : profile.match(/personal|home|music|audio|health|family/)
            ? ["coast", "meadow", "frost"]
            : ["meadow", "coast", "badlands", "alpine", "volcanic", "frost"];
    const seed = Math.abs(this.hash(project?.id ?? (profile || "workspace")));
    return biomeThemes[candidates[seed % candidates.length] ?? "meadow"];
  }

  private projectSeed(offset: number): number {
    const project = commandStore.state.projectMap?.project ?? commandStore.selectedProject();
    return this.hash(`${project?.id ?? "workspace"}:${project?.path ?? "root"}:${offset}`);
  }

  private clampNormalized(value: number): number {
    return Math.min(0.96, Math.max(0.04, value));
  }

  private seeded(seed: number, scale: number): number {
    const value = Math.sin(seed * 12.9898) * 43758.5453;
    return (value - Math.floor(value)) * scale;
  }

  private hash(value: string): number {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(index);
      hash |= 0;
    }
    return hash;
  }
}
