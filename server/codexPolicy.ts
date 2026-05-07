import path from "node:path";

import type { PermissionMode } from "../src/shared/types";

export type CodexCommandPolicy = {
  bin: string;
  args: string[];
  cwd: string;
  blocked: boolean;
  blocker: string | null;
};

export function resolveProjectPath(workspaceRoot: string, projectPath: string): string {
  if (path.isAbsolute(projectPath)) {
    return path.resolve(projectPath);
  }
  const resolved = path.resolve(workspaceRoot, projectPath);
  const normalizedRoot = path.resolve(workspaceRoot);
  if (!resolved.startsWith(normalizedRoot)) {
    throw new Error("Project path must stay inside the workspace root.");
  }
  return resolved;
}

export function buildCodexCommand({
  workspaceRoot,
  projectPath,
  mode,
  allowFullPower,
  model,
  bin = "codex"
}: {
  workspaceRoot: string;
  projectPath: string;
  mode: PermissionMode;
  allowFullPower: boolean;
  model?: string | null;
  bin?: string;
}): CodexCommandPolicy {
  const cwd = resolveProjectPath(workspaceRoot, projectPath);

  if (mode === "full-power" && !allowFullPower) {
    return {
      bin,
      cwd,
      args: [],
      blocked: true,
      blocker: "Full-power mode requires AGENT_COMMAND_ALLOW_FULL_POWER=1."
    };
  }

  const args =
    mode === "full-power"
      ? [
          "exec",
          "--color",
          "never",
          "--dangerously-bypass-approvals-and-sandbox",
          "--cd",
          cwd,
          "--skip-git-repo-check",
          "--ephemeral",
          ...(model ? ["--model", model] : []),
          "-"
        ]
      : [
          "exec",
          "--color",
          "never",
          "--sandbox",
          mode,
          "--ask-for-approval",
          "never",
          "--cd",
          cwd,
          "--skip-git-repo-check",
          "--ephemeral",
          ...(model ? ["--model", model] : []),
          "-"
        ];

  return {
    bin,
    args,
    cwd,
    blocked: false,
    blocker: null
  };
}
