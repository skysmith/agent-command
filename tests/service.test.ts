import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { AgentCommandService } from "../server/service";

let tempRoot = "";
const activeServices: AgentCommandService[] = [];

function createService(options: ConstructorParameters<typeof AgentCommandService>[0]): AgentCommandService {
  const service = new AgentCommandService(options);
  activeServices.push(service);
  return service;
}

async function makeWorkspace(): Promise<string> {
  tempRoot = await mkdtemp(path.join(os.tmpdir(), "agent-command-"));
  await mkdir(path.join(tempRoot, "system"), { recursive: true });
  await mkdir(path.join(tempRoot, "demo", "src"), { recursive: true });
  await writeFile(
    path.join(tempRoot, "system", "PROJECT_INDEX.md"),
    `# index

### demo project
- Path: \`demo\`
- Status: active
- Purpose: Demo project
- Tags: \`demo\`
`
  );
  await writeFile(path.join(tempRoot, "demo", "src", "index.ts"), "export const demo = true;\n");
  await writeFile(
    path.join(tempRoot, "demo", "README.md"),
    "# Demo project\n\nDemo project verifies the Agent Command scout briefing loop for tests.\n"
  );
  await writeFile(
    path.join(tempRoot, "demo", "package.json"),
    JSON.stringify({ scripts: { test: "vitest run", build: "tsc --noEmit" } }, null, 2)
  );
  return tempRoot;
}

async function waitFor(assertion: () => boolean, timeoutMs = 1200): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (assertion()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("Timed out waiting for service state.");
}

afterEach(async () => {
  await Promise.all(activeServices.map((service) => service.drainFakeJobs()));
  activeServices.length = 0;
  if (tempRoot) {
    await rm(tempRoot, { recursive: true, force: true });
  }
  tempRoot = "";
});

describe("agent command service", () => {
  test("adds a playable workspace root command-core project", async () => {
    const workspace = await makeWorkspace();
    await mkdir(path.join(workspace, "wiki"), { recursive: true });
    await mkdir(path.join(workspace, "scripts"), { recursive: true });
    await mkdir(path.join(workspace, ".local"), { recursive: true });
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl")
    });
    await service.init();

    expect(service.getProjects()).toContainEqual(
      expect.objectContaining({
        id: "workspace",
        name: "Workspace Root",
        path: ".",
        tags: expect.arrayContaining(["command-core", "wiki", "system"])
      })
    );

    const map = await service.getProjectMap("workspace");
    expect(map.nodes.map((node) => node.relativePath)).toEqual(expect.arrayContaining(["wiki", "system", "scripts"]));
    expect(map.nodes.map((node) => node.relativePath)).not.toContain(".local");
  });

  test("fake provider walks a spawned agent to a review bundle", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl"),
      fakeDelayMs: 1
    });
    await service.init();
    const [project] = service.getProjects();

    await service.spawnAgent({
      projectId: project.id,
      role: "scout",
      prompt: "inspect the demo project"
    });

    await waitFor(() => {
      const snapshot = service.getSnapshot();
      return snapshot.reviews.length === 1 && snapshot.heatmap.length >= 1;
    });
    const snapshot = service.getSnapshot();

    expect(snapshot.agents[0].status).toBe("needs_review");
    expect(snapshot.missions[0].status).toBe("needs_review");
    expect(snapshot.reviews).toHaveLength(1);
    expect(snapshot.reviews[0].summary).toContain("Demo project");
    expect(snapshot.reviews[0].commandOutput).toContain("src/index.ts");
    expect(snapshot.reviews[0].commandsRun).toContain("agent-command scout-brief --read-only");
    expect(snapshot.reviews[0].suggestedNextAction).toBeTruthy();
    expect(snapshot.heatmap.length).toBeGreaterThanOrEqual(1);
  });

  test("board report summarizes the selected project", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl")
    });
    await service.init();
    const [project] = service.getProjects();

    const report = await service.createBoardReport(project.id);

    expect(report.summary).toContain(project.name);
    expect(report.bullets.join("\n")).toContain("Git:");
    expect(report.bullets.join("\n")).toContain("Scripts:");
    expect(service.getSnapshot().chat.at(-1)?.content).toContain("Board report:");
  });

  test("imports a local folder and exposes new star-map sectors", async () => {
    const workspace = await makeWorkspace();
    const importedRoot = path.join(workspace, "external-projects");
    await mkdir(path.join(importedRoot, "sample-tool", "src"), { recursive: true });
    await writeFile(path.join(importedRoot, "sample-tool", "package.json"), JSON.stringify({ scripts: { build: "tsc --noEmit" } }));
    await writeFile(path.join(importedRoot, "sample-tool", "README.md"), "# Sample Tool\n\nImported tool project for star-map setup.\n");
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl")
    });
    await service.init();

    const result = await service.importWorkspaceFolder(importedRoot);

    expect(result.addedProjects).toContainEqual(
      expect.objectContaining({
        name: "sample tool",
        path: path.join(importedRoot, "sample-tool")
      })
    );
    expect(service.getProjects().some((project) => project.name === "sample tool")).toBe(true);
    expect(service.getSnapshot().chat.at(-1)?.content).toContain("Imported");
  });

  test("previews an import without mutating project state", async () => {
    const workspace = await makeWorkspace();
    const importedRoot = path.join(workspace, "external-preview");
    await mkdir(path.join(importedRoot, "sample-tool", "src"), { recursive: true });
    await writeFile(path.join(importedRoot, "sample-tool", "package.json"), JSON.stringify({ scripts: { build: "tsc --noEmit" } }));
    await writeFile(path.join(importedRoot, "sample-tool", "README.md"), "# Sample Tool\n\nPreview-only project.\n");
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl")
    });
    await service.init();
    const beforeProjectCount = service.getProjects().length;

    const preview = await service.previewWorkspaceFolder(importedRoot);

    expect(preview.availableProjects).toContainEqual(expect.objectContaining({ name: "sample tool" }));
    expect(preview.newProjectCount).toBe(1);
    expect(preview.totalProjectsAfterImport).toBe(beforeProjectCount + 1);
    expect(service.getProjects()).toHaveLength(beforeProjectCount);
    expect(service.getSnapshot().chat).toHaveLength(0);
  });

  test("loads a synthetic demo workspace for first-run onboarding", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl")
    });
    await service.init();

    const result = await service.loadDemoWorkspace();

    expect(result.availableProjects.map((project) => project.name)).toEqual(expect.arrayContaining(["sample game", "review lab", "ops console"]));
    expect(result.rootPath).toContain("demo-workspace");
    expect(service.getProjects().some((project) => project.name === "sample game")).toBe(true);
  });

  test("dev reset clears durable event snapshots", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl"),
      fakeDelayMs: 1
    });
    await service.init();
    const [project] = service.getProjects();
    await service.spawnAgent({ projectId: project.id, role: "builder", prompt: "make something fake" });
    await waitFor(() => service.getSnapshot().reviews.length === 1);

    const snapshot = await service.resetSession();

    expect(snapshot.agents).toHaveLength(0);
    expect(snapshot.missions).toHaveLength(0);
    expect(snapshot.reviews).toHaveLength(0);
    expect(snapshot.chat).toHaveLength(0);
  });

  test("real scout lane can be forced into read-only mode while tested with fake provider", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl"),
      fakeDelayMs: 1,
      readOnlyLocked: false
    });
    await service.init();
    const [project] = service.getProjects();
    await service.setPermission({ projectId: project.id, mode: "workspace-write", autonomousEnabled: true });

    const agent = await service.spawnReadOnlyScout({ projectId: project.id, provider: "fake" });
    await waitFor(() => service.getSnapshot().reviews.length === 1);
    const snapshot = service.getSnapshot();

    expect(agent.role).toBe("scout");
    expect(snapshot.jobs.at(-1)?.permissionMode).toBe("read-only");
    expect(snapshot.missions.at(-1)?.goal).toContain("Operate strictly read-only");
    expect(snapshot.reviews.at(-1)?.commandOutput).toContain("agent-command scout-brief --read-only");
  });

  test("mission cancel prevents fake completion from creating a review", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl"),
      fakeDelayMs: 20
    });
    await service.init();
    const [project] = service.getProjects();
    const agent = await service.spawnAgent({ projectId: project.id, role: "builder", prompt: "cancel me" });

    await service.cancelMission(agent.missionId ?? "");
    await new Promise((resolve) => setTimeout(resolve, 50));

    const snapshot = service.getSnapshot();
    expect(snapshot.missions.find((mission) => mission.id === agent.missionId)?.status).toBe("cancelled");
    expect(snapshot.reviews).toHaveLength(0);
  });

  test("review follow-up launches a new evidence worker", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl"),
      fakeDelayMs: 1
    });
    await service.init();
    const [project] = service.getProjects();
    await service.spawnAgent({ projectId: project.id, role: "scout", prompt: "make evidence" });
    await waitFor(() => service.getSnapshot().reviews.length === 1);
    const review = service.getSnapshot().reviews[0];

    const agent = await service.createReviewFollowUp(review.id, "tester", "verify the bundle");
    await waitFor(() => service.getSnapshot().reviews.length === 2);

    expect(agent.role).toBe("tester");
    expect(service.getSnapshot().agents).toHaveLength(2);
  });

  test("campaign decomposition creates four child missions", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl")
    });
    await service.init();
    const [project] = service.getProjects();

    const campaign = await service.createCampaign({
      projectId: project.id,
      goal: "make the prototype sturdier"
    });

    const snapshot = service.getSnapshot();
    expect(campaign.missionIds).toHaveLength(4);
    expect(snapshot.missions.map((mission) => mission.role)).toEqual(["scout", "builder", "tester", "reviewer"]);
  });

  test("spawned agents can target a selected gameplay-backed node", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl"),
      fakeDelayMs: 1
    });
    await service.init();
    const [project] = service.getProjects();
    const map = await service.getProjectMap(project.id);
    const target = map.nodes.find((node) => node.relativePath === "src/index.ts") ?? map.nodes[0];

    await service.spawnAgent({
      projectId: project.id,
      role: "builder",
      prompt: "build the selected upgrade",
      targetNodeId: target.id
    });
    await waitFor(() => service.getSnapshot().reviews.length === 1);

    expect(service.getSnapshot().agents[0].nodeId).toBe(target.id);
  });

  test("routed worker missions carry an evidence contract and auto-launch a read-only tester", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl"),
      fakeDelayMs: 1
    });
    await service.init();
    const [project] = service.getProjects();
    const map = await service.getProjectMap(project.id);
    const target = map.buildings.find((node) => node.relativePath === "terminal") ?? map.nodes[0];

    const worker = await service.spawnAgent({
      projectId: project.id,
      role: "builder",
      prompt: "Improve the selected gameplay site",
      targetNodeId: target.id,
      autoVerify: true
    });

    await waitFor(() => service.getSnapshot().reviews.length === 2);
    const snapshot = service.getSnapshot();
    const workerMission = snapshot.missions.find((mission) => mission.id === worker.missionId);
    const testerMission = snapshot.missions.find((mission) => mission.parentMissionId === workerMission?.id);
    const tester = snapshot.agents.find((agent) => agent.role === "tester");
    const testerJob = snapshot.jobs.find((job) => job.agentId === tester?.id);

    expect(workerMission?.targetNodeId).toBe(target.id);
    expect(workerMission?.targetLabel).toBe(target.name);
    expect(workerMission?.expectedEvidence?.join("\n")).toContain("Touched files");
    expect(workerMission?.autoVerify).toBe(true);
    expect(testerMission?.targetNodeId).toBe(target.id);
    expect(testerMission?.expectedEvidence?.join("\n")).toContain("Pass/fail verdict");
    expect(testerJob?.permissionMode).toBe("read-only");
  });

  test("read-only lock forces autonomous permission requests back to read-only", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl")
    });
    await service.init();
    const [project] = service.getProjects();

    const permission = await service.setPermission({
      projectId: project.id,
      mode: "workspace-write",
      autonomousEnabled: true
    });
    await service.spawnAgent({ projectId: project.id, role: "builder", prompt: "try a write-capable task" });

    const snapshot = service.getSnapshot();
    expect(snapshot.readOnlyLocked).toBe(true);
    expect(permission.mode).toBe("read-only");
    expect(permission.autonomousEnabled).toBe(false);
    expect(snapshot.permissions[0].mode).toBe("read-only");
    expect(snapshot.permissions[0].autonomousEnabled).toBe(false);
    expect(snapshot.jobs[0].permissionMode).toBe("read-only");
  });

  test("workspace-write remains available only when read-only lock is explicitly disabled", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl"),
      readOnlyLocked: false
    });
    await service.init();
    const [project] = service.getProjects();

    const permission = await service.setPermission({
      projectId: project.id,
      mode: "workspace-write",
      autonomousEnabled: true
    });

    const snapshot = service.getSnapshot();
    expect(snapshot.readOnlyLocked).toBe(false);
    expect(permission.mode).toBe("workspace-write");
    expect(snapshot.permissions[0].mode).toBe("workspace-write");
  });

  test("review approval records approved state", async () => {
    const workspace = await makeWorkspace();
    const service = createService({
      cwd: workspace,
      eventPath: path.join(workspace, ".agent-command", "events.jsonl"),
      fakeDelayMs: 1
    });
    await service.init();
    const [project] = service.getProjects();
    await service.spawnAgent({ projectId: project.id, role: "tester", prompt: "test it" });
    await waitFor(() => service.getSnapshot().reviews.length === 1);
    const review = service.getSnapshot().reviews[0];

    await service.approveReview(review.id);

    expect(service.getSnapshot().reviews[0].status).toBe("approved");
  });
});
