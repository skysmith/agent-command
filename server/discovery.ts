import { access, readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

import type { ProjectSector } from "../src/shared/types";
import { shouldIgnorePathSegment } from "./filters";
import { slugify, stableNumber } from "./ids";

type ParsedProject = Omit<ProjectSector, "x" | "y" | "tone">;

const tonePalette = ["cyan", "amber", "green", "rose", "violet", "steel", "sun"];

const workspaceRootProject: ParsedProject = {
  id: "workspace",
  name: "Workspace Root",
  status: "active",
  purpose: "Playable command-core map for wiki, system docs, scripts, automations, and workspace-level coordination.",
  path: ".",
  tags: ["workspace", "command-core", "wiki", "system", "scripts", "automations"]
};

const projectMarkerFiles = [
  "package.json",
  "vite.config.ts",
  "vite.config.js",
  "tsconfig.json",
  "pyproject.toml",
  "Cargo.toml",
  "go.mod",
  "README.md",
  "PROJECT.md"
];

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function findWorkspaceRoot(startDir: string): Promise<string> {
  let current = path.resolve(startDir);
  for (let depth = 0; depth < 8; depth += 1) {
    if (await exists(path.join(current, "system", "PROJECT_INDEX.md"))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return path.resolve(startDir);
}

function valueFromLine(line: string, label: string): string | null {
  const pattern = new RegExp("^- " + label + ":\\s+(.+)$");
  const match = line.match(pattern);
  return match?.[1]?.replace(/`/g, "").trim() || null;
}

function parseTags(line: string): string[] {
  const raw = valueFromLine(line, "Tags");
  return raw
    ? raw
        .split(",")
        .map((tag) => tag.replace(/`/g, "").trim())
        .filter(Boolean)
    : [];
}

export function parseProjectIndex(markdown: string): ParsedProject[] {
  const projects: ParsedProject[] = [];
  const lines = markdown.split("\n");
  let current: Partial<ParsedProject> | null = null;

  for (const line of lines) {
    const heading = line.match(/^###\s+(.+)$/);
    if (heading) {
      if (current?.path) {
        projects.push({
          id: current.id ?? slugify(current.name ?? current.path),
          name: current.name ?? heading[1],
          status: current.status ?? "unknown",
          purpose: current.purpose ?? "",
          path: current.path,
          tags: current.tags ?? []
        });
      }
      current = {
        id: slugify(heading[1]),
        name: heading[1],
        status: "unknown",
        purpose: "",
        tags: []
      };
      continue;
    }

    if (!current) {
      continue;
    }

    const projectPath = valueFromLine(line, "Path");
    const status = valueFromLine(line, "Status");
    const purpose = valueFromLine(line, "Purpose");

    if (projectPath) {
      current.path = projectPath;
    } else if (status) {
      current.status = status;
    } else if (purpose) {
      current.purpose = purpose;
    } else if (line.startsWith("- Tags:")) {
      current.tags = parseTags(line);
    }
  }

  if (current?.path) {
    projects.push({
      id: current.id ?? slugify(current.name ?? current.path),
      name: current.name ?? current.path,
      status: current.status ?? "unknown",
      purpose: current.purpose ?? "",
      path: current.path,
      tags: current.tags ?? []
    });
  }

  return projects;
}

function withMapPlacement(project: ParsedProject, index: number, total: number): ProjectSector {
  const orbit = 0.24 + (index % 4) * 0.11;
  const angle = (Math.PI * 2 * index) / Math.max(total, 1) + stableNumber(project.id) * 0.5;
  const jitter = (stableNumber(`${project.id}:jitter`) - 0.5) * 0.08;
  const x = 0.5 + Math.cos(angle) * (orbit + jitter);
  const y = 0.5 + Math.sin(angle) * (orbit + jitter) * 0.72;
  return {
    ...project,
    x: Math.min(0.9, Math.max(0.08, x)),
    y: Math.min(0.88, Math.max(0.14, y)),
    tone: tonePalette[index % tonePalette.length]
  };
}

function hashSuffix(value: string): string {
  return Math.floor(stableNumber(value) * 0xffffff)
    .toString(36)
    .padStart(4, "0")
    .slice(0, 5);
}

async function markerScore(directory: string): Promise<number> {
  const checks = await Promise.all(projectMarkerFiles.map((file) => exists(path.join(directory, file))));
  const markerCount = checks.filter(Boolean).length;
  const hasGit = await exists(path.join(directory, ".git"));
  const hasSrc = await exists(path.join(directory, "src"));
  return markerCount * 2 + (hasGit ? 3 : 0) + (hasSrc ? 1 : 0);
}

async function safeDirectoryNames(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => !shouldIgnorePathSegment(name) && !name.startsWith("."))
      .sort((left, right) => left.localeCompare(right));
  } catch {
    return [];
  }
}

function inferredTags(projectPath: string): string[] {
  const profile = projectPath.toLowerCase();
  const tags = new Set<string>(["imported"]);
  if (/game|arcade|phaser|rts|sprite|simulation|play/.test(profile)) {
    tags.add("games");
  }
  if (/docs?|readme|wiki|book|content/.test(profile)) {
    tags.add("docs");
  }
  if (/api|server|service|backend/.test(profile)) {
    tags.add("service");
  }
  if (/web|ui|client|frontend|vite|react/.test(profile)) {
    tags.add("frontend");
  }
  if (/tool|script|automation|agent|ai/.test(profile)) {
    tags.add("tools");
  }
  return Array.from(tags);
}

async function projectPurpose(directory: string, displayName: string): Promise<string> {
  try {
    const readme = await readFile(path.join(directory, "README.md"), "utf8");
    const firstParagraph = readme
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))[0];
    if (firstParagraph) {
      return firstParagraph.slice(0, 180);
    }
  } catch {
    // Fall through to a synthetic public-safe purpose.
  }
  return `Imported local project sector for ${displayName}.`;
}

async function parsedProjectFromDirectory(directory: string, importedRoot: string): Promise<ParsedProject> {
  const absolutePath = path.resolve(directory);
  const name = path.basename(absolutePath) || "Imported Workspace";
  const relativeFromRoot = path.relative(importedRoot, absolutePath);
  const displayPath = relativeFromRoot && !relativeFromRoot.startsWith("..") ? relativeFromRoot : absolutePath;
  const score = await markerScore(absolutePath);
  return {
    id: `imported-${slugify(displayPath || name)}-${hashSuffix(absolutePath)}`,
    name: name.replace(/[-_]+/g, " "),
    status: score >= 4 ? "active" : "imported",
    purpose: await projectPurpose(absolutePath, name),
    path: absolutePath,
    tags: inferredTags(`${displayPath} ${name}`)
  };
}

export async function discoverProjectsFromFolder(rootPath: string): Promise<ProjectSector[]> {
  const importedRoot = path.resolve(rootPath);
  const rootInfo = await stat(importedRoot);
  if (!rootInfo.isDirectory()) {
    throw new Error("Imported workspace path must be a directory.");
  }

  const indexPath = path.join(importedRoot, "system", "PROJECT_INDEX.md");
  if (await exists(indexPath)) {
    const markdown = await readFile(indexPath, "utf8");
    const parsed = parseProjectIndex(markdown).map((project) => ({
      ...project,
      id: `imported-${project.id}-${hashSuffix(path.join(importedRoot, project.path))}`,
      path: path.resolve(importedRoot, project.path),
      tags: Array.from(new Set([...project.tags, "imported"]))
    }));
    if (parsed.length > 0) {
      return parsed.map((project, index) => withMapPlacement(project, index, parsed.length));
    }
  }

  const candidates = new Map<string, number>();
  const queue: Array<{ directory: string; depth: number }> = [{ directory: importedRoot, depth: 0 }];
  while (queue.length && candidates.size < 60) {
    const item = queue.shift();
    if (!item) {
      break;
    }
    const score = await markerScore(item.directory);
    if (score > 0) {
      candidates.set(item.directory, score);
    }
    if (item.depth >= 2) {
      continue;
    }
    const children = await safeDirectoryNames(item.directory);
    for (const child of children.slice(0, 40)) {
      queue.push({ directory: path.join(item.directory, child), depth: item.depth + 1 });
    }
  }

  if (candidates.size <= 1) {
    const children = await safeDirectoryNames(importedRoot);
    for (const child of children.slice(0, 24)) {
      const childPath = path.join(importedRoot, child);
      if (!candidates.has(childPath)) {
        candidates.set(childPath, 0);
      }
    }
  }

  const directories = Array.from(candidates.entries())
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, 48)
    .map(([directory]) => directory);
  const parsed = await Promise.all(directories.map((directory) => parsedProjectFromDirectory(directory, importedRoot)));
  return parsed.map((project, index) => withMapPlacement(project, index, parsed.length));
}

export async function discoverProjects(workspaceRoot: string): Promise<ProjectSector[]> {
  const indexPath = path.join(workspaceRoot, "system", "PROJECT_INDEX.md");
  try {
    const markdown = await readFile(indexPath, "utf8");
    const parsed = parseProjectIndex(markdown);
    if (parsed.length > 0) {
      const withWorkspace = parsed.some((project) => project.id === workspaceRootProject.id)
        ? parsed
        : [...parsed, workspaceRootProject];
      return withWorkspace.map((project, index) => withMapPlacement(project, index, withWorkspace.length));
    }
  } catch {
    // Fall through to public sample sectors.
  }

  const fallback: ParsedProject[] = [
    {
      id: "sample-app",
      name: "Sample App",
      status: "active",
      purpose: "A placeholder project used when no workspace index is available.",
      path: ".",
      tags: ["sample", "local"]
    },
    {
      id: "docs-colony",
      name: "Docs Colony",
      status: "exploratory",
      purpose: "A small documentation sector for dry-run missions.",
      path: "docs",
      tags: ["docs"]
    }
  ];

  const withWorkspace = [...fallback, workspaceRootProject];
  return withWorkspace.map((project, index) => withMapPlacement(project, index, withWorkspace.length));
}
