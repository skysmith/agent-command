import Phaser from "phaser";

import { commandStore } from "../../game/clientStore";
import { generatedPlanetAssets } from "../../game/generatedAssets";
import type { GeneratedTexture } from "../../game/generatedAssets";
import type { ProjectSector } from "../../shared/types";

const toneColors: Record<string, number> = {
  cyan: 0x64d9e8,
  amber: 0xf2be65,
  green: 0x8ee17e,
  rose: 0xe97776,
  violet: 0xb59cff,
  steel: 0x9badb4,
  sun: 0xf8dc7a
};

type StrategicSystemId = "business" | "games" | "personal" | "creative" | "lab" | "command-core";

type StrategicSystem = {
  id: StrategicSystemId;
  label: string;
  subtitle: string;
  tone: string;
  x: number;
  y: number;
  arm: number;
};

type Point = {
  x: number;
  y: number;
};

type GalaxyNode = {
  id: string;
  label: string;
  path: string[];
  kind: "folder" | "project";
  projects: ProjectSector[];
  project: ProjectSector | null;
  tone: string;
  scope: number;
  systemId: StrategicSystemId | null;
};

const strategicSystems: Record<StrategicSystemId, StrategicSystem> = {
  business: {
    id: "business",
    label: "Business",
    subtitle: "Operating tools, customer work, commerce, and analytics",
    tone: "amber",
    x: 0.68,
    y: 0.34,
    arm: 0
  },
  games: {
    id: "games",
    label: "Games",
    subtitle: "Playable worlds and interactive experiments",
    tone: "sun",
    x: 0.45,
    y: 0.28,
    arm: 1
  },
  personal: {
    id: "personal",
    label: "Personal",
    subtitle: "Home, finance, health, communication",
    tone: "green",
    x: 0.32,
    y: 0.57,
    arm: 2
  },
  creative: {
    id: "creative",
    label: "Creative",
    subtitle: "Books, music, image, media workflows",
    tone: "violet",
    x: 0.54,
    y: 0.71,
    arm: 1
  },
  lab: {
    id: "lab",
    label: "Lab",
    subtitle: "AI, hardware, vendor, scratchpad energy",
    tone: "cyan",
    x: 0.76,
    y: 0.57,
    arm: 0
  },
  "command-core": {
    id: "command-core",
    label: "Command Core",
    subtitle: "Wiki, system, scripts, automations",
    tone: "steel",
    x: 0.52,
    y: 0.5,
    arm: 3
  }
};

const rootSystemOrder: StrategicSystemId[] = ["games", "business", "personal", "creative", "lab"];

export class StarMapScene extends Phaser.Scene {
  private graphics!: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];
  private sprites: Phaser.GameObjects.Image[] = [];
  private labelBounds: Phaser.Geom.Rectangle[] = [];
  private currentPath: string[] = [];
  private lastAnimatedRedraw = 0;

  constructor() {
    super("StarMapScene");
  }

  preload(): void {
    for (const asset of Object.values(generatedPlanetAssets)) {
      if (!this.textures.exists(asset.key)) {
        this.load.image(asset.key, asset.url);
      }
    }
  }

  create(): void {
    this.graphics = this.add.graphics();
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      const node = this.nodeAt(pointer.x, pointer.y);
      if (!node) {
        return;
      }
      if (node.kind === "project" && node.project) {
        void commandStore.selectProject(node.project.id).then(() => this.scene.start("ProjectMapScene"));
        return;
      }
      this.currentPath = node.path;
      this.redraw();
    });
    commandStore.on("change", this.redraw);
    this.scale.on("resize", this.handleViewportChanged);
    window.addEventListener("agent-command:layout-changed", this.handleViewportChanged);
    window.addEventListener("agent-command:open-starmap", this.openStarmap);
    window.addEventListener("agent-command:open-project-map", this.openProjectMap);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.redraw();
  }

  update(time: number): void {
    if (time - this.lastAnimatedRedraw > 160) {
      this.lastAnimatedRedraw = time;
      this.redraw();
    }
  }

  shutdown(): void {
    this.input.off("pointerdown");
    commandStore.off("change", this.redraw);
    this.scale.off("resize", this.handleViewportChanged);
    window.removeEventListener("agent-command:layout-changed", this.handleViewportChanged);
    window.removeEventListener("agent-command:open-starmap", this.openStarmap);
    window.removeEventListener("agent-command:open-project-map", this.openProjectMap);
    this.labels.forEach((label) => label.destroy());
    this.sprites.forEach((sprite) => sprite.destroy());
    this.labels = [];
    this.sprites = [];
  }

  private openStarmap = (): void => {
    if (this.scene.isActive("ProjectMapScene")) {
      this.scene.stop("ProjectMapScene");
      this.scene.start("StarMapScene");
      return;
    }
    if (this.currentPath.length > 0) {
      this.currentPath = [];
      this.redraw();
    }
  };

  private handleViewportChanged = (): void => {
    this.redraw();
  };

  private openProjectMap = (): void => {
    this.scene.start("ProjectMapScene");
  };

  private redraw = (): void => {
    if (!this.graphics) {
      return;
    }
    const width = this.scale.width;
    const height = this.scale.height;
    this.graphics.clear();
    this.labels.forEach((label) => label.destroy());
    this.sprites.forEach((sprite) => sprite.destroy());
    this.labels = [];
    this.sprites = [];
    this.labelBounds = [];

    this.drawBackdrop(width, height);
    const nodes = this.visibleNodes();
    this.drawCurrentSystem(nodes, width, height);

    const system = this.currentSystem();
    const titleText = system ? `${system.label} System` : "Workspace Galaxy";
    const subtitleText = system
      ? `${nodes.length + (this.centerNode() ? 1 : 0)} local bodies - ${system.subtitle}`
      : `${nodes.length + 1} strategic systems`;
    const title = this.add
      .text(40, 96, titleText, {
        color: "#eef7ef",
        fontFamily: "Avenir Next, Segoe UI, sans-serif",
        fontSize: "24px",
        fontStyle: "700"
      })
      .setDepth(4);
    const subtitle = this.add
      .text(42, 126, subtitleText, {
        color: "#9badb4",
        fontFamily: "Avenir Next, Segoe UI, sans-serif",
        fontSize: "14px"
      })
      .setDepth(4);
    this.labels.push(title, subtitle);
  };

  private drawBackdrop(width: number, height: number): void {
    this.graphics.fillStyle(0x05070a, 1);
    this.graphics.fillRect(0, 0, width, height);
    const center = this.playCenter(width, height);
    if (this.currentPath.length === 0) {
      this.drawSpiralArms(width, height, center);
    } else {
      this.drawSystemDust(width, height, center);
    }

    for (let index = 0; index < 150; index += 1) {
      const x = ((Math.sin(index * 63.3) * 10000) % 1) * width;
      const y = ((Math.sin((index + 17) * 21.7) * 10000) % 1) * height;
      const alpha = 0.16 + (index % 7) * 0.045;
      this.graphics.fillStyle(index % 11 === 0 ? 0xf2be65 : 0xeef7ef, alpha);
      this.graphics.fillCircle((x + width) % width, (y + height) % height, 0.8 + (index % 3) * 0.35);
    }
  }

  private drawSpiralArms(width: number, height: number, center: Point): void {
    const time = performance.now();
    for (let arm = 0; arm < 4; arm += 1) {
      const color = arm % 2 === 0 ? 0x64d9e8 : 0xf2be65;
      for (let step = 0; step < 80; step += 1) {
        const progress = step / 80;
        const angle = arm * (Math.PI / 2) + progress * Math.PI * 1.18 + 0.18;
        const radius = 58 + progress * Math.min(width, height) * 0.52;
        const x = center.x + Math.cos(angle) * radius;
        const y = center.y + Math.sin(angle) * radius * 0.62;
        const alpha = (1 - progress) * 0.09 + Math.sin(time / 900 + step) * 0.008;
        this.graphics.fillStyle(color, Math.max(0.01, alpha));
        this.graphics.fillCircle(x, y, 3.8 + progress * 7);
      }
    }
  }

  private drawSystemDust(width: number, height: number, center: Point): void {
    const color = toneColors[this.currentSystem()?.tone ?? "cyan"] ?? 0x64d9e8;
    this.graphics.lineStyle(1, color, 0.08);
    this.graphics.strokeCircle(center.x, center.y, 118);
    this.graphics.strokeCircle(center.x, center.y, 212);
    this.graphics.strokeCircle(center.x, center.y, 306);
  }

  private drawCurrentSystem(nodes: GalaxyNode[], width: number, height: number): void {
    const center = this.playCenter(width, height);
    const centerNode = this.centerNode();
    const system = this.currentSystem();
    const title = centerNode?.label ?? system?.label ?? "Command Core";
    const color = toneColors[centerNode?.tone ?? system?.tone ?? "steel"] ?? 0x64d9e8;

    if (this.currentPath.length === 0 || system?.id === "command-core") {
      this.drawBlackHole(center, color, this.currentPath.length === 0 ? 1.08 : 0.92);
    } else {
      this.drawSystemStar(center, 48, color, system?.id ?? "system");
      this.graphics.lineStyle(1, color, 0.22);
      this.graphics.strokeCircle(center.x, center.y, 92);
      this.graphics.strokeCircle(center.x, center.y, 176);
      this.graphics.strokeCircle(center.x, center.y, 260);
    }

    const label = this.add
      .text(center.x, center.y - 86, title, {
        color: "#ffffff",
        fontFamily: "Avenir Next, Segoe UI, sans-serif",
        fontSize: "20px",
        fontStyle: "700"
      })
      .setOrigin(0.5, 0.5)
      .setDepth(5);
    const sublabel = this.add
      .text(center.x, center.y - 62, this.centerSubtitle(), {
        color: "#9badb4",
        fontFamily: "Avenir Next, Segoe UI, sans-serif",
        fontSize: "11px"
      })
      .setOrigin(0.5, 0.5)
      .setDepth(5);
    this.labels.push(label, sublabel);
    this.labelBounds.push(new Phaser.Geom.Rectangle(center.x - 118, center.y - 104, 236, 62));

    for (let index = 0; index < nodes.length; index += 1) {
      this.drawNode(nodes[index], index, nodes.length, width, height, center);
    }
  }

  private drawBlackHole(center: Point, color: number, scale: number): void {
    const time = performance.now();
    this.graphics.fillStyle(0x020203, 0.88);
    this.graphics.fillCircle(center.x, center.y, 76 * scale);
    this.graphics.lineStyle(3, 0xf2be65, 0.26);
    this.drawRotatedEllipse(center.x, center.y, 120 * scale, 30 * scale, -0.16 + Math.sin(time / 1600) * 0.035);
    this.graphics.lineStyle(5, 0xffcf78, 0.32);
    this.drawRotatedEllipse(center.x, center.y + 2, 94 * scale, 22 * scale, 0.16 + Math.sin(time / 1900) * 0.025);
    this.graphics.lineStyle(2, 0xffffff, 0.18);
    this.drawRotatedEllipse(center.x, center.y - 1, 70 * scale, 16 * scale, -0.1);
    this.graphics.fillStyle(0x000000, 1);
    this.graphics.fillCircle(center.x, center.y, 38 * scale);
    this.graphics.lineStyle(2, color, 0.3 + Math.sin(time / 520) * 0.06);
    this.graphics.strokeCircle(center.x, center.y, 48 * scale);
    this.graphics.fillStyle(0xffffff, 0.08);
    this.graphics.fillCircle(center.x - 16 * scale, center.y - 18 * scale, 5 * scale);
  }

  private drawSystemStar(center: Point, radius: number, color: number, seed: string): void {
    const time = performance.now();
    const pulse = 0.5 + Math.sin(time / 760 + this.stableUnit(seed) * Math.PI * 2) * 0.5;
    this.graphics.fillStyle(color, 0.08);
    this.graphics.fillCircle(center.x, center.y, radius * 2.3);
    this.graphics.fillStyle(color, 0.2 + pulse * 0.1);
    this.graphics.fillCircle(center.x, center.y, radius * 1.35);
    this.graphics.fillStyle(0xffffff, 0.9);
    this.graphics.fillCircle(center.x, center.y, radius * 0.45);
    this.graphics.lineStyle(2, color, 0.46);
    this.graphics.strokeCircle(center.x, center.y, radius * 0.9 + pulse * 4);
  }

  private drawRotatedEllipse(x: number, y: number, radiusX: number, radiusY: number, rotation: number): void {
    const points = 72;
    this.graphics.beginPath();
    for (let index = 0; index <= points; index += 1) {
      const angle = (Math.PI * 2 * index) / points;
      const localX = Math.cos(angle) * radiusX;
      const localY = Math.sin(angle) * radiusY;
      const px = x + localX * Math.cos(rotation) - localY * Math.sin(rotation);
      const py = y + localX * Math.sin(rotation) + localY * Math.cos(rotation);
      if (index === 0) {
        this.graphics.moveTo(px, py);
      } else {
        this.graphics.lineTo(px, py);
      }
    }
    this.graphics.strokePath();
  }

  private drawNode(node: GalaxyNode, index: number, total: number, width: number, height: number, center: Point): void {
    const position = this.nodePosition(node, index, total, width, height, center);
    const color = toneColors[node.tone] ?? 0x64d9e8;
    const selected = node.project?.id === commandStore.state.selectedProjectId;
    const radius = node.kind === "folder" ? 19 + Math.min(20, Math.sqrt(node.scope) * 4.6) : 12 + Math.min(18, Math.sqrt(node.scope) * 3.3);

    if (this.currentPath.length > 0) {
      this.graphics.lineStyle(1, color, node.kind === "folder" ? 0.24 : 0.14);
      this.graphics.lineBetween(center.x, center.y, position.x, position.y);
    }

    if (node.kind === "folder" && this.currentPath.length === 0) {
      this.drawSystemStar(position, radius, color, node.id);
    } else {
      this.graphics.lineStyle(selected ? 3 : 1.5, selected ? 0xffffff : color, selected ? 0.95 : 0.48);
      this.graphics.strokeCircle(position.x, position.y, radius + 8);
      const planetAsset = this.assetForNode(node);
      if (planetAsset) {
        this.drawGeneratedPlanet(planetAsset, position.x, position.y, (radius + 14) * 2, selected ? 0.8 : 0.6, selected ? 3 : 2);
      } else {
        this.graphics.fillStyle(color, selected ? 0.96 : 0.7);
        this.graphics.fillCircle(position.x, position.y, radius);
        this.graphics.fillStyle(0xffffff, 0.28);
        this.graphics.fillCircle(position.x - radius * 0.26, position.y - radius * 0.28, Math.max(2, radius * 0.26));
      }
      if (this.currentPath.length > 0 && node.kind === "project") {
        this.drawMoons(node, position, radius, color);
      }
    }

    this.addLabel({
      text: node.label,
      subtext: node.kind === "folder" ? `${node.projects.length} projects` : node.project?.status ?? "project",
      x: position.x + radius + 10,
      y: position.y - 9,
      priority: selected || this.currentPath.length === 0 || total <= 12 || node.scope >= 10
    });
  }

  private drawMoons(node: GalaxyNode, position: Point, radius: number, color: number): void {
    const moonCount = Math.min(3, Math.max(1, Math.floor(node.scope / 6)));
    const time = performance.now();
    for (let index = 0; index < moonCount; index += 1) {
      const angle = this.stableUnit(`${node.id}:moon:${index}`) * Math.PI * 2 + time / (2600 + index * 700);
      const orbit = radius + 16 + index * 8;
      const x = position.x + Math.cos(angle) * orbit;
      const y = position.y + Math.sin(angle) * orbit * 0.55;
      this.graphics.lineStyle(1, color, 0.07);
      this.graphics.strokeEllipse(position.x, position.y, orbit * 2, orbit * 1.1);
      this.graphics.fillStyle(index % 2 === 0 ? 0xd9e8e3 : color, 0.72);
      this.graphics.fillCircle(x, y, 2.4 + index * 0.7);
    }
  }

  private addLabel({ text, subtext, x, y, priority }: { text: string; subtext: string; x: number; y: number; priority: boolean }): void {
    const bounds = new Phaser.Geom.Rectangle(x, y - 4, Math.min(210, text.length * 8 + 42), 38);
    const overlaps = this.labelBounds.some((existing) => Phaser.Geom.Intersects.RectangleToRectangle(existing, bounds));
    if (!priority && overlaps) {
      return;
    }
    this.labelBounds.push(bounds);
    const label = this.add
      .text(x, y, text, {
        color: priority ? "#ffffff" : "#d9e8e3",
        fontFamily: "Avenir Next, Segoe UI, sans-serif",
        fontSize: priority ? "14px" : "12px",
        fontStyle: priority ? "700" : "500"
      })
      .setDepth(priority ? 5 : 3);
    const badge = this.add
      .text(x, y + 16, subtext, {
        color: "#9badb4",
        fontFamily: "Avenir Next, Segoe UI, sans-serif",
        fontSize: "10px"
      })
      .setDepth(priority ? 5 : 3);
    this.labels.push(label, badge);
  }

  private nodeAt(x: number, y: number): GalaxyNode | null {
    const width = this.scale.width;
    const height = this.scale.height;
    const center = this.playCenter(width, height);
    const centerNode = this.centerNode();
    if (centerNode && this.distanceTo(x, y, center) < 78) {
      return centerNode;
    }
    const nodes = this.visibleNodes();
    return nodes.find((node, index) => this.distanceTo(x, y, this.nodePosition(node, index, nodes.length, width, height, center)) < 48) ?? null;
  }

  private centerNode(): GalaxyNode | null {
    const system = this.currentSystem();
    if (!system) {
      return this.systemNode("command-core");
    }
    if (system.id === "command-core") {
      const workspace = this.workspaceProject();
      return workspace ? this.projectNode(workspace, "command-core") : null;
    }
    return null;
  }

  private centerSubtitle(): string {
    const system = this.currentSystem();
    if (!system) {
      return "click for wiki, system, scripts";
    }
    if (system.id === "command-core") {
      return "click center to open workspace root";
    }
    return system.subtitle;
  }

  private assetForNode(node: GalaxyNode): GeneratedTexture | null {
    if (node.kind === "folder") {
      return node.systemId === "lab" ? generatedPlanetAssets.experimentalAsteroids : generatedPlanetAssets.folderGames;
    }
    const profile = `${node.label} ${node.project?.path ?? ""} ${node.project?.tags.join(" ") ?? ""}`.toLowerCase();
    if (/\b(doc|docs|wiki|readme|system)\b/.test(profile)) {
      return generatedPlanetAssets.docsMoon;
    }
    if (/\b(api|server|service|backend|worker|platform)\b/.test(profile)) {
      return generatedPlanetAssets.serviceGasGiant;
    }
    if (/\b(experiment|experimental|prototype|lab|scratch)\b/.test(profile)) {
      return generatedPlanetAssets.experimentalAsteroids;
    }
    if (node.scope <= 4) {
      return generatedPlanetAssets.projectSmall;
    }
    return node.scope >= 10 ? generatedPlanetAssets.projectLarge : generatedPlanetAssets.projectMedium;
  }

  private drawGeneratedPlanet(asset: GeneratedTexture, x: number, y: number, size: number, alpha: number, depth: number): void {
    if (!this.textures.exists(asset.key)) {
      return;
    }
    const image = this.add.image(x, y, asset.key).setDisplaySize(size, size).setAlpha(alpha).setDepth(depth);
    image.setBlendMode(Phaser.BlendModes.NORMAL);
    if (asset.crop) {
      image.setCrop(asset.crop.x, asset.crop.y, asset.crop.width, asset.crop.height);
    }
    this.sprites.push(image);
  }

  private visibleNodes(): GalaxyNode[] {
    const system = this.currentSystem();
    if (!system) {
      return rootSystemOrder.map((systemId) => this.systemNode(systemId));
    }

    return this.projectsForSystem(system.id)
      .filter((project) => !(system.id === "command-core" && project.id === "workspace"))
      .map((project) => this.projectNode(project, system.id))
      .sort((left, right) => this.systemProjectWeight(right.project, system.id) - this.systemProjectWeight(left.project, system.id));
  }

  private systemNode(systemId: StrategicSystemId): GalaxyNode {
    const system = strategicSystems[systemId];
    const projects = this.projectsForSystem(systemId);
    return {
      id: `system:${system.id}`,
      label: system.label,
      path: [system.id],
      kind: "folder",
      projects,
      project: null,
      tone: system.tone,
      scope: Math.max(6, this.scopeForProjects(projects)),
      systemId
    };
  }

  private projectNode(project: ProjectSector, systemId: StrategicSystemId | null): GalaxyNode {
    return {
      id: `project:${project.id}:${systemId ?? "primary"}`,
      label: project.name,
      path: [systemId ?? this.primarySystemForProject(project)],
      kind: "project",
      projects: [project],
      project,
      tone: project.tone,
      scope: this.scopeForProject(project, systemId ?? this.primarySystemForProject(project)),
      systemId
    };
  }

  private projectsForSystem(systemId: StrategicSystemId): ProjectSector[] {
    return commandStore.state.projects.filter((project) => this.systemsForProject(project).includes(systemId));
  }

  private systemsForProject(project: ProjectSector): StrategicSystemId[] {
    const profile = this.projectProfile(project);
    const systems = new Set<StrategicSystemId>([this.primarySystemForProject(project)]);
    if (/music|media|image|ai-art|art|book|illustration|creative|audio/.test(profile)) {
      systems.add("creative");
    }
    if (this.isCommandCoreProject(project) || /agent-command/.test(profile)) {
      systems.add("command-core");
    }
    if (/lab\/games|arcade|game|games|phaser|rts|runner|dice|sprite|simulation|playable/.test(profile)) {
      systems.add("games");
    }
    return Array.from(systems);
  }

  private primarySystemForProject(project: ProjectSector): StrategicSystemId {
    const profile = this.projectProfile(project);
    if (this.isCommandCoreProject(project)) {
      return "command-core";
    }
    if (/lab\/games|arcade|agent-command|game|games|phaser|rts|runner|dice|sprite|simulation|playable/.test(profile)) {
      return "games";
    }
    if (/^(business|work|ops)\//.test(project.path) || /commerce|inventory|billing|payment|customer|crm|sales|operations|ops|service/.test(profile)) {
      return "business";
    }
    if (/music|media|image|ai-art|art|book|illustration|creative|audio/.test(profile)) {
      return "creative";
    }
    if (/^personal\//.test(project.path) || /finance|health|home|journal|personal|family/.test(profile)) {
      return "personal";
    }
    return "lab";
  }

  private isCommandCoreProject(project: ProjectSector): boolean {
    return project.id === "workspace" || project.path === "." || /^(system|wiki|scripts)(\/|$)/.test(project.path);
  }

  private currentSystem(): StrategicSystem | null {
    const id = this.currentPath[0] as StrategicSystemId | undefined;
    return id ? strategicSystems[id] ?? null : null;
  }

  private workspaceProject(): ProjectSector | null {
    return commandStore.state.projects.find((project) => project.id === "workspace" || project.path === ".") ?? null;
  }

  private scopeForProject(project: ProjectSector, systemId?: StrategicSystemId): number {
    const profile = this.projectProfile(project);
    const statusWeight = project.status === "active" ? 3 : project.status === "exploratory" ? 2 : project.status === "planning" ? 2 : 1;
    let bonus = 0;
    if (systemId === "games" && /arcade|agent-command|game|phaser|rts|sprite|simulation|playable/.test(profile)) {
      bonus += 7;
    }
    if (systemId === "business" && /commerce|customer|crm|operations|ops|service|billing|payment/.test(profile)) {
      bonus += 5;
    }
    if (systemId === "command-core" && project.id === "workspace") {
      bonus += 9;
    }
    return Math.max(1, project.tags.length + statusWeight + Math.min(4, this.pathParts(project).length) + bonus);
  }

  private scopeForProjects(projects: ProjectSector[]): number {
    return projects.reduce((total, project) => total + this.scopeForProject(project, this.primarySystemForProject(project)), 0);
  }

  private systemProjectWeight(project: ProjectSector | null, systemId: StrategicSystemId): number {
    if (!project) {
      return 0;
    }
    return this.scopeForProject(project, systemId) * 10 + (project.status === "active" ? 4 : 0) + this.stableUnit(project.id);
  }

  private projectProfile(project: ProjectSector): string {
    return `${project.id} ${project.name} ${project.path} ${project.purpose} ${project.tags.join(" ")}`.toLowerCase();
  }

  private pathParts(project: ProjectSector): string[] {
    return project.path === "." ? ["workspace"] : project.path.split("/").filter(Boolean);
  }

  private playWidth(width: number): number {
    if (width <= 980 || document.body.dataset.panelMode === "compact") {
      return width;
    }
    return width - Math.min(390, Math.max(340, width * 0.22 + 60));
  }

  private playCenter(width: number, height: number): Point {
    return {
      x: this.playWidth(width) * 0.53,
      y: height * 0.52
    };
  }

  private nodePosition(node: GalaxyNode, index: number, total: number, width: number, height: number, center: Point): Point {
    const playWidth = this.playWidth(width);
    if (this.currentPath.length === 0 && node.systemId) {
      const system = strategicSystems[node.systemId];
      const wobble = this.stableUnit(node.id) * 0.035;
      return {
        x: Math.min(playWidth - 126, Math.max(74, playWidth * (system.x + wobble))),
        y: Math.min(height - 150, Math.max(178, height * (system.y - wobble * 0.7)))
      };
    }

    const perRing = total > 14 ? 8 : total > 8 ? 7 : Math.max(5, total);
    const ringIndex = Math.floor(index / perRing);
    const localIndex = index % perRing;
    const radiusBias = node.kind === "project" ? Math.min(48, node.scope * 3.2) : 0;
    const ring = 172 + ringIndex * 94 + radiusBias;
    const angle = (Math.PI * 2 * localIndex) / perRing - Math.PI / 2 + ringIndex * 0.34 + this.stableUnit(node.id) * 0.18;
    return {
      x: Math.min(playWidth - 126, Math.max(74, center.x + Math.cos(angle) * ring)),
      y: Math.min(height - 150, Math.max(178, center.y + Math.sin(angle) * ring * 0.72))
    };
  }

  private stableUnit(value: string): number {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967295;
  }

  private distanceTo(x: number, y: number, point: Point): number {
    const dx = x - point.x;
    const dy = y - point.y;
    return Math.sqrt(dx * dx + dy * dy);
  }
}
