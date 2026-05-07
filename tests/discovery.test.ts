import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";

import { discoverProjectsFromFolder, parseProjectIndex } from "../server/discovery";
import { shouldIgnorePathSegment } from "../server/filters";

describe("project discovery", () => {
  test("parses workspace PROJECT_INDEX sections", () => {
    const projects = parseProjectIndex(`
## lab

### games lab workspace
- Path: \`lab/games\`
- Status: active
- Purpose: Browser game experiments
- Tags: \`games\`, \`browser\`

### ops desk
- Path: \`work/ops-desk\`
- Status: exploratory
- Purpose: Local-first operations desk
- Tags: \`operations\`, \`agents\`
`);

    expect(projects).toEqual([
      expect.objectContaining({
        id: "games-lab-workspace",
        path: "lab/games",
        status: "active",
        tags: ["games", "browser"]
      }),
      expect.objectContaining({
        id: "ops-desk",
        purpose: "Local-first operations desk"
      })
    ]);
  });

  test("filters dependency, cache, and secret-bearing paths", () => {
    expect(shouldIgnorePathSegment("node_modules")).toBe(true);
    expect(shouldIgnorePathSegment(".git")).toBe(true);
    expect(shouldIgnorePathSegment("dist")).toBe(true);
    expect(shouldIgnorePathSegment(".env.local")).toBe(true);
    expect(shouldIgnorePathSegment("deploy-token.json")).toBe(true);
    expect(shouldIgnorePathSegment("src")).toBe(false);
  });

  test("imports a projects folder into public-safe sectors", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "agent-command-import-"));
    await mkdir(path.join(root, "sample-game", "src"), { recursive: true });
    await mkdir(path.join(root, "node_modules", "ignored"), { recursive: true });
    await writeFile(path.join(root, "sample-game", "package.json"), JSON.stringify({ scripts: { test: "vitest run" } }));
    await writeFile(path.join(root, "sample-game", "README.md"), "# Sample Game\n\nPlayable demo project for tests.\n");

    const projects = await discoverProjectsFromFolder(root);

    expect(projects).toContainEqual(
      expect.objectContaining({
        name: "sample game",
        path: path.join(root, "sample-game"),
        tags: expect.arrayContaining(["imported", "games"])
      })
    );
    expect(projects.some((project) => project.path.includes("node_modules"))).toBe(false);
  });
});
