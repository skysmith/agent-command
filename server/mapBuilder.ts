import { readdir, stat } from "node:fs/promises";
import type { Dirent } from "node:fs";
import path from "node:path";

import type { AgentUnit, CollisionWarning, HeatmapCell, ProjectMap, ProjectSector, WorkspaceNode } from "../src/shared/types";
import { shouldIgnorePathSegment } from "./filters";
import { getGitSummary } from "./gitSummary";
import { slugify, stableNumber } from "./ids";

const buildingNames = [
  ["command-center", "Command Center"],
  ["agent-barracks", "Agent Barracks"],
  ["git-bay", "Git Bay"],
  ["terminal", "Terminal"],
  ["review-lab", "Review Lab"],
  ["scheduler", "Scheduler"],
  ["skill-forge", "Skill/Plugin Forge"],
  ["comms-tower", "Comms Tower"]
] as const;

const workspaceRootEntries = new Set(["wiki", "system", "scripts", "automations", "business", "personal", "lab", "AGENTS.md", "README.md", "PROJECT.md"]);

const workspaceRootOrder = ["wiki", "system", "scripts", "automations", "business", "personal", "lab", "AGENTS.md", "README.md", "PROJECT.md"];

function nodePosition(seed: string, index: number, total: number): { x: number; y: number } {
  const angle = (Math.PI * 2 * index) / Math.max(total, 1) + stableNumber(seed) * 1.7;
  const ring = 0.22 + (index % 3) * 0.12 + stableNumber(`${seed}:ring`) * 0.04;
  const x = 0.5 + Math.cos(angle) * ring;
  const y = 0.53 + Math.sin(angle) * ring * 0.78;
  return {
    x: Math.min(0.88, Math.max(0.12, x)),
    y: Math.min(0.78, Math.max(0.2, y))
  };
}

function buildBuildings(projectId: string): WorkspaceNode[] {
  return buildingNames.map(([id, name], index) => ({
    id: `${projectId}:building:${id}`,
    projectId,
    name,
    relativePath: id,
    kind: "building",
    x: 0.12 + (index % 4) * 0.14,
    y: index < 4 ? 0.14 : 0.8,
    size: 1.1,
    heat: 0,
    agentIds: [],
    touchedBy: []
  }));
}

async function listProjectNodes(project: ProjectSector, absoluteProjectPath: string, heatmap: HeatmapCell[]): Promise<WorkspaceNode[]> {
  let entries: Dirent[];
  try {
    entries = await readdir(absoluteProjectPath, { withFileTypes: true });
  } catch {
    entries = [];
  }

  const isWorkspaceRoot = project.path === ".";
  const visible = entries
    .filter((entry) => !shouldIgnorePathSegment(entry.name))
    .filter((entry) => !isWorkspaceRoot || workspaceRootEntries.has(entry.name))
    .sort((a, b) => {
      if (isWorkspaceRoot) {
        const left = workspaceRootOrder.indexOf(a.name);
        const right = workspaceRootOrder.indexOf(b.name);
        return (left === -1 ? 99 : left) - (right === -1 ? 99 : right) || a.name.localeCompare(b.name);
      }
      return Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name);
    })
    .slice(0, 36);

  const nodes: WorkspaceNode[] = [];
  for (let index = 0; index < visible.length; index += 1) {
    const entry = visible[index];
    const relativePath = entry.name;
    const fullPath = path.join(absoluteProjectPath, relativePath);
    let size = entry.isDirectory() ? 1.05 : 0.72;
    try {
      const info = await stat(fullPath);
      size += Math.min(0.45, Math.log10(Math.max(1, info.size)) / 16);
    } catch {
      // Keep default size.
    }
    const matchingHeat = heatmap.find((cell) => cell.projectId === project.id && cell.relativePath === relativePath);
    const position = nodePosition(`${project.id}:${relativePath}`, index, visible.length);
    nodes.push({
      id: `${project.id}:node:${slugify(relativePath) || index}`,
      projectId: project.id,
      name: entry.name,
      relativePath,
      kind: entry.isDirectory() ? "directory" : "file",
      x: position.x,
      y: position.y,
      size,
      heat: matchingHeat?.heat ?? 0,
      agentIds: matchingHeat?.agentIds ?? [],
      touchedBy: matchingHeat?.agentIds ?? []
    });
  }
  return nodes;
}

export function collisionWarnings(projectId: string, heatmap: HeatmapCell[]): CollisionWarning[] {
  return heatmap
    .filter((cell) => cell.projectId === projectId && cell.agentIds.length > 1)
    .map((cell) => ({
      projectId,
      relativePath: cell.relativePath,
      agentIds: cell.agentIds,
      severity: cell.agentIds.length > 2 ? "danger" : "warning",
      message: `${cell.agentIds.length} agents have touched ${cell.relativePath}. Review the bundle before merging.`
    }));
}

export async function buildProjectMap({
  workspaceRoot,
  project,
  heatmap,
  agents
}: {
  workspaceRoot: string;
  project: ProjectSector;
  heatmap: HeatmapCell[];
  agents: AgentUnit[];
}): Promise<ProjectMap> {
  const absoluteProjectPath = path.resolve(workspaceRoot, project.path);
  const [nodes, git] = await Promise.all([
    listProjectNodes(project, absoluteProjectPath, heatmap),
    getGitSummary(absoluteProjectPath)
  ]);
  const buildings = buildBuildings(project.id);
  const hydratedNodes = nodes.map((node) => {
    const touchingAgents = agents.filter((agent) => agent.projectId === project.id && agent.nodeId === node.id).map((agent) => agent.id);
    return {
      ...node,
      agentIds: Array.from(new Set([...node.agentIds, ...touchingAgents])),
      touchedBy: Array.from(new Set([...node.touchedBy, ...touchingAgents]))
    };
  });

  return {
    project,
    nodes: hydratedNodes,
    buildings,
    git,
    collisions: collisionWarnings(project.id, heatmap)
  };
}
