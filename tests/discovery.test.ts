import { describe, expect, test } from "vitest";

import { parseProjectIndex } from "../server/discovery";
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
});
