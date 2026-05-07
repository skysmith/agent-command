import type { AgentRole } from "../shared/types";

export type GeneratedTexture = {
  key: string;
  url: string;
  crop?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

const assetUrl = (path: string): string => `/assets/generated/${path}`;

export const generatedBuildingAssets: Record<string, GeneratedTexture> = {
  "command-center": {
    key: "asset-building-command-center",
    url: assetUrl("runtime/buildings/building-command-center.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  "agent-barracks": {
    key: "asset-building-agent-barracks",
    url: assetUrl("runtime/buildings/building-agent-barracks.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  "git-bay": {
    key: "asset-building-git-bay",
    url: assetUrl("runtime/buildings/building-git-bay.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  terminal: {
    key: "asset-building-terminal-array",
    url: assetUrl("runtime/buildings/building-terminal-array.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  "review-lab": {
    key: "asset-building-review-lab",
    url: assetUrl("runtime/buildings/building-review-lab.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  scheduler: {
    key: "asset-building-scheduler-spire",
    url: assetUrl("runtime/buildings/building-scheduler-spire.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  "skill-forge": {
    key: "asset-building-skill-forge",
    url: assetUrl("runtime/buildings/building-skill-forge.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  "comms-tower": {
    key: "asset-building-comms-tower",
    url: assetUrl("runtime/buildings/building-comms-tower.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  "worktree-expansion-pad": {
    key: "asset-building-worktree-expansion-pad",
    url: assetUrl("runtime/buildings/building-worktree-expansion-pad.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  }
};

export const generatedAgentAssets: Record<AgentRole, GeneratedTexture> = {
  scout: {
    key: "asset-unit-scout-drone",
    url: assetUrl("runtime/agents/unit-scout-drone.png"),
    crop: { x: 0, y: 0, width: 384, height: 384 }
  },
  builder: {
    key: "asset-unit-builder-drone",
    url: assetUrl("runtime/agents/unit-builder-drone.png"),
    crop: { x: 0, y: 0, width: 384, height: 384 }
  },
  tester: {
    key: "asset-unit-tester-drone",
    url: assetUrl("runtime/agents/unit-tester-drone.png"),
    crop: { x: 0, y: 0, width: 384, height: 384 }
  },
  reviewer: {
    key: "asset-unit-reviewer-drone",
    url: assetUrl("runtime/agents/unit-reviewer-drone.png"),
    crop: { x: 0, y: 0, width: 384, height: 384 }
  },
  maintainer: {
    key: "asset-unit-maintainer-drone",
    url: assetUrl("runtime/agents/unit-maintainer-drone.png"),
    crop: { x: 0, y: 0, width: 384, height: 384 }
  },
  coordinator: {
    key: "asset-unit-coordinator-drone",
    url: assetUrl("runtime/agents/unit-coordinator-drone.png"),
    crop: { x: 0, y: 0, width: 384, height: 384 }
  }
};

export const generatedPlanetAssets = {
  folderGames: {
    key: "asset-planet-folder-games-star",
    url: assetUrl("runtime/project-planets/planet-folder-games-star.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  folderTools: {
    key: "asset-planet-folder-tools-star",
    url: assetUrl("runtime/project-planets/planet-folder-tools-star.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  projectLarge: {
    key: "asset-planet-project-large",
    url: assetUrl("runtime/project-planets/planet-project-large.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  projectMedium: {
    key: "asset-planet-project-medium",
    url: assetUrl("runtime/project-planets/planet-project-medium.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  projectSmall: {
    key: "asset-planet-project-small",
    url: assetUrl("runtime/project-planets/planet-project-small.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  docsMoon: {
    key: "asset-planet-docs-moon",
    url: assetUrl("runtime/project-planets/planet-docs-moon.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  serviceGasGiant: {
    key: "asset-planet-service-gas-giant",
    url: assetUrl("runtime/project-planets/planet-service-gas-giant.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  experimentalAsteroids: {
    key: "asset-planet-experimental-asteroids",
    url: assetUrl("runtime/project-planets/planet-experimental-asteroids.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  }
} satisfies Record<string, GeneratedTexture>;

export const generatedTerrainAssets = {
  folderRegion: {
    key: "asset-terrain-folder-region",
    url: assetUrl("runtime/map-terrain/terrain-folder-region.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  fileRune: {
    key: "asset-terrain-file-rune",
    url: assetUrl("runtime/map-terrain/terrain-file-rune.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  hotFileRune: {
    key: "asset-terrain-hot-file-rune",
    url: assetUrl("runtime/map-terrain/terrain-hot-file-rune.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  constructionScaffold: {
    key: "asset-terrain-construction-scaffold",
    url: assetUrl("runtime/map-terrain/terrain-construction-scaffold.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  onlineUpgradeRing: {
    key: "asset-terrain-online-upgrade-ring",
    url: assetUrl("runtime/map-terrain/terrain-online-upgrade-ring.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  reviewBundleCrate: {
    key: "asset-terrain-review-bundle-crate",
    url: assetUrl("runtime/map-terrain/terrain-review-bundle-crate.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  },
  collisionWarning: {
    key: "asset-terrain-collision-warning",
    url: assetUrl("runtime/map-terrain/terrain-collision-warning.png"),
    crop: { x: 0, y: 0, width: 512, height: 512 }
  }
} satisfies Record<string, GeneratedTexture>;

export const generatedPortraitUrls: Record<AgentRole | "comms", string> = {
  scout: assetUrl("portraits/portrait-scout.png"),
  builder: assetUrl("portraits/portrait-builder.png"),
  tester: assetUrl("portraits/portrait-tester.png"),
  reviewer: assetUrl("portraits/portrait-reviewer.png"),
  maintainer: assetUrl("portraits/portrait-maintainer.png"),
  coordinator: assetUrl("portraits/portrait-coordinator.png"),
  comms: assetUrl("portraits/portrait-comms-assistant.png")
};

type GeneratedCommandIconKey = AgentRole | "spawn" | "approve" | "autonomous" | "fullPower" | "heatmap";

export const generatedCommandIconUrls: Partial<Record<GeneratedCommandIconKey, string>> = {
  spawn: assetUrl("runtime/command-icons/icon-spawn-agent.png"),
  scout: assetUrl("runtime/command-icons/icon-scout-command.png"),
  builder: assetUrl("runtime/command-icons/icon-build-command.png"),
  tester: assetUrl("runtime/command-icons/icon-test-command.png"),
  reviewer: assetUrl("runtime/command-icons/icon-review-command.png"),
  approve: assetUrl("runtime/command-icons/icon-approve-review.png"),
  autonomous: assetUrl("runtime/command-icons/icon-autonomous-mode.png"),
  fullPower: assetUrl("runtime/command-icons/icon-full-power-locked.png"),
  heatmap: assetUrl("runtime/command-icons/icon-heatmap.png")
};
