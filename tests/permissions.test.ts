import { describe, expect, test } from "vitest";

import { buildCodexCommand } from "../server/codexPolicy";

describe("codex permission policy", () => {
  const workspaceRoot = "/tmp/workspace";

  test("builds read-only command scoped to project", () => {
    const command = buildCodexCommand({
      workspaceRoot,
      projectPath: "lab/games/demo",
      mode: "read-only",
      allowFullPower: false
    });

    expect(command.blocked).toBe(false);
    expect(command.cwd).toBe("/tmp/workspace/lab/games/demo");
    expect(command.args).toContain("read-only");
    expect(command.args).toContain("--cd");
  });

  test("builds workspace-write autonomous command", () => {
    const command = buildCodexCommand({
      workspaceRoot,
      projectPath: "lab/games/demo",
      mode: "workspace-write",
      allowFullPower: false
    });

    expect(command.blocked).toBe(false);
    expect(command.args).toContain("workspace-write");
    expect(command.args).toContain("never");
  });

  test("blocks full power unless explicitly allowed", () => {
    const blocked = buildCodexCommand({
      workspaceRoot,
      projectPath: "lab/games/demo",
      mode: "full-power",
      allowFullPower: false
    });
    const allowed = buildCodexCommand({
      workspaceRoot,
      projectPath: "lab/games/demo",
      mode: "full-power",
      allowFullPower: true
    });

    expect(blocked.blocked).toBe(true);
    expect(allowed.blocked).toBe(false);
    expect(allowed.args).toContain("--dangerously-bypass-approvals-and-sandbox");
  });

  test("rejects project paths outside the workspace root", () => {
    expect(() =>
      buildCodexCommand({
        workspaceRoot,
        projectPath: "../outside",
        mode: "read-only",
        allowFullPower: false
      })
    ).toThrow(/inside the workspace/);
  });

  test("allows explicitly imported absolute project paths", () => {
    const command = buildCodexCommand({
      workspaceRoot,
      projectPath: "/tmp/imported-demo",
      mode: "read-only",
      allowFullPower: false
    });

    expect(command.blocked).toBe(false);
    expect(command.cwd).toBe("/tmp/imported-demo");
  });
});
