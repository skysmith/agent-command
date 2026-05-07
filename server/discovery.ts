import { access, readFile } from "node:fs/promises";
import path from "node:path";

import type { ProjectSector } from "../src/shared/types";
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
