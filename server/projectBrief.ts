import { access, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { ProjectMap, ProjectSector } from "../src/shared/types";
import { shouldIgnorePathSegment } from "./filters";
import { getGitSummary } from "./gitSummary";

const execFileAsync = promisify(execFile);
const readmeNames = ["README.md", "PROJECT.md", "AGENTS.md"];
const entryPointNames = ["src/main.ts", "src/index.ts", "src/App.tsx", "src/app.ts", "index.html", "server/index.ts", "package.json"];

export type ProjectBrief = {
  projectName: string;
  projectPath: string;
  readmeSummary: string;
  packageScripts: string[];
  gitLine: string;
  changedFiles: string[];
  topLevel: string[];
  entryPoints: string[];
  risks: string[];
  nextActions: string[];
};

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function trimLine(value: string, maxLength = 180): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}...` : cleaned;
}

async function readProjectSummary(projectPath: string): Promise<string> {
  for (const name of readmeNames) {
    const fullPath = path.join(projectPath, name);
    if (!(await exists(fullPath))) {
      continue;
    }
    const raw = await readFile(fullPath, "utf8").catch(() => "");
    const lines = raw
      .split("\n")
      .map((line) => line.replace(/^#+\s*/, "").trim())
      .filter((line) => line && !line.startsWith("```") && !line.startsWith("- "));
    const summary = lines.find((line) => line.length > 25) ?? lines[0];
    if (summary) {
      return `${name}: ${trimLine(summary)}`;
    }
  }
  return "No README, PROJECT, or AGENTS summary found.";
}

async function readPackageScripts(projectPath: string): Promise<string[]> {
  try {
    const raw = await readFile(path.join(projectPath, "package.json"), "utf8");
    const packageJson = JSON.parse(raw) as { scripts?: Record<string, string> };
    return Object.entries(packageJson.scripts ?? {})
      .slice(0, 8)
      .map(([name, script]) => `${name}: ${script}`);
  } catch {
    return [];
  }
}

async function listTopLevel(projectPath: string): Promise<string[]> {
  try {
    const entries = await readdir(projectPath, { withFileTypes: true });
    return entries
      .filter((entry) => !shouldIgnorePathSegment(entry.name))
      .sort((left, right) => Number(right.isDirectory()) - Number(left.isDirectory()) || left.name.localeCompare(right.name))
      .slice(0, 14)
      .map((entry) => `${entry.isDirectory() ? "dir" : "file"}:${entry.name}`);
  } catch {
    return [];
  }
}

async function findEntryPoints(projectPath: string, map: ProjectMap): Promise<string[]> {
  const candidates = new Set([...entryPointNames, ...map.nodes.filter((node) => node.kind === "file").map((node) => node.relativePath)]);
  const found: string[] = [];
  for (const candidate of candidates) {
    if (found.length >= 8) {
      break;
    }
    if (await exists(path.join(projectPath, candidate))) {
      found.push(candidate);
    }
  }
  return found;
}

async function changedFiles(projectPath: string): Promise<string[]> {
  try {
    const result = await execFileAsync("git", ["-C", projectPath, "status", "--short"], { timeout: 2000 });
    return result.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 12);
  } catch {
    return [];
  }
}

async function recentFiles(projectPath: string): Promise<string[]> {
  try {
    const entries = await readdir(projectPath, { withFileTypes: true });
    const stats = await Promise.all(
      entries
        .filter((entry) => !shouldIgnorePathSegment(entry.name))
        .map(async (entry) => {
          const info = await stat(path.join(projectPath, entry.name)).catch(() => null);
          return info ? { name: entry.name, mtime: info.mtimeMs } : null;
        })
    );
    return stats
      .filter((item): item is { name: string; mtime: number } => Boolean(item))
      .sort((left, right) => right.mtime - left.mtime)
      .slice(0, 5)
      .map((item) => item.name);
  } catch {
    return [];
  }
}

export async function createProjectBrief({
  workspaceRoot,
  project,
  map
}: {
  workspaceRoot: string;
  project: ProjectSector;
  map: ProjectMap;
}): Promise<ProjectBrief> {
  const projectPath = path.resolve(workspaceRoot, project.path);
  const [readmeSummary, packageScripts, git, changes, topLevel, entryPoints, recent] = await Promise.all([
    readProjectSummary(projectPath),
    readPackageScripts(projectPath),
    getGitSummary(projectPath),
    changedFiles(projectPath),
    listTopLevel(projectPath),
    findEntryPoints(projectPath, map),
    recentFiles(projectPath)
  ]);
  const risks = [
    git.changedFiles > 0 ? `${git.changedFiles} changed files are already present; review before approving generated work.` : "No git changes detected by the local scout.",
    map.collisions.length ? `${map.collisions.length} collision warnings are active.` : "No touched-file collision warnings.",
    packageScripts.length ? "Package scripts exist; tests/build can be verified from project metadata." : "No package scripts found; verification path may need manual discovery."
  ];
  const nextActions = [
    "Open Review Lab first if any bundle is pending.",
    entryPoints.length ? `Start inspection at ${entryPoints[0]}.` : "Ask Scout to inspect top-level folders for entry points.",
    packageScripts.some((script) => script.startsWith("test:") || script.startsWith("test")) ? "Ask Tester to run or explain the test script." : "Ask Tester to identify a safe verification command."
  ];

  return {
    projectName: project.name,
    projectPath: project.path,
    readmeSummary,
    packageScripts,
    gitLine: `${git.branch}: ${git.changedFiles} changed, ${git.untracked} untracked.`,
    changedFiles: changes.length ? changes : recent.map((file) => `recent ${file}`),
    topLevel,
    entryPoints,
    risks,
    nextActions
  };
}

export function briefToReviewText(brief: ProjectBrief): { summary: string; diffSummary: string; commandOutput: string } {
  const summary = [
    `${brief.projectName} scout brief.`,
    brief.readmeSummary,
    `Entry points: ${brief.entryPoints.length ? brief.entryPoints.join(", ") : "not found yet"}.`,
    `Next: ${brief.nextActions[0]}`
  ].join(" ");
  const diffSummary = [
    `Git: ${brief.gitLine}`,
    `Top level: ${brief.topLevel.slice(0, 8).join(", ") || "none"}`,
    `Risks: ${brief.risks.join(" ")}`
  ].join("\n");
  const commandOutput = [
    "$ agent-command scout-brief --read-only",
    `project: ${brief.projectName}`,
    `path: ${brief.projectPath}`,
    "",
    "summary:",
    `- ${brief.readmeSummary}`,
    "",
    "entry points:",
    ...(brief.entryPoints.length ? brief.entryPoints.map((entry) => `- ${entry}`) : ["- none found"]),
    "",
    "package scripts:",
    ...(brief.packageScripts.length ? brief.packageScripts.map((script) => `- ${script}`) : ["- none found"]),
    "",
    "changed or recent files:",
    ...(brief.changedFiles.length ? brief.changedFiles.map((file) => `- ${file}`) : ["- no local changes"]),
    "",
    "recommended next actions:",
    ...brief.nextActions.map((action) => `- ${action}`)
  ].join("\n");
  return { summary, diffSummary, commandOutput };
}
