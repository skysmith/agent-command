import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { GitSummary } from "../src/shared/types";

const execFileAsync = promisify(execFile);

export async function getGitSummary(cwd: string): Promise<GitSummary> {
  try {
    const [branchResult, statusResult] = await Promise.all([
      execFileAsync("git", ["-C", cwd, "branch", "--show-current"], { timeout: 2000 }),
      execFileAsync("git", ["-C", cwd, "status", "--short"], { timeout: 2000 })
    ]);
    const lines = statusResult.stdout.split("\n").filter(Boolean);
    return {
      branch: branchResult.stdout.trim() || "detached",
      changedFiles: lines.length,
      added: lines.filter((line) => line.trimStart().startsWith("A")).length,
      modified: lines.filter((line) => line.trimStart().startsWith("M") || line.startsWith(" M")).length,
      deleted: lines.filter((line) => line.trimStart().startsWith("D") || line.startsWith(" D")).length,
      untracked: lines.filter((line) => line.startsWith("??")).length
    };
  } catch {
    return {
      branch: "not-git",
      changedFiles: 0,
      added: 0,
      modified: 0,
      deleted: 0,
      untracked: 0
    };
  }
}
