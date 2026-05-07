import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type {
  AgentJob,
  AgentRole,
  AgentUnit,
  BoardReport,
  Campaign,
  ChatMessage,
  CommandEvent,
  CreateCampaignRequest,
  CreateMissionRequest,
  HeatmapCell,
  Mission,
  PermissionGrant,
  PermissionMode,
  ProjectMap,
  ProjectSector,
  ReviewBundle,
  Snapshot,
  SpawnAgentRequest,
  WorkspaceImportPreview,
  WorkspaceImportResult,
  WorkspaceNode
} from "../src/shared/types";
import { buildCodexCommand } from "./codexPolicy";
import { discoverProjects, discoverProjectsFromFolder, findWorkspaceRoot } from "./discovery";
import { EventStore } from "./eventStore";
import { chooseTargetNode, createAgentName, createReviewBundle, roleLabel } from "./fakeProvider";
import { makeId, nowIso } from "./ids";
import { buildProjectMap } from "./mapBuilder";
import { briefToReviewText, createProjectBrief } from "./projectBrief";
import { replayEvents } from "./snapshot";

type ServiceOptions = {
  cwd: string;
  eventPath?: string;
  provider?: "fake" | "codex";
  fakeDelayMs?: number;
  readOnlyLocked?: boolean;
  onEvent?: (event: CommandEvent) => void;
  importsPath?: string;
};

const roleSequence: AgentRole[] = ["scout", "builder", "tester", "reviewer"];
const terminalStatuses = new Set(["cancelled", "reviewed", "failed"] as const);

export class AgentCommandService {
  readonly cwd: string;
  readonly eventStore: EventStore;
  readonly provider: "fake" | "codex";
  readonly fakeDelayMs: number;
  readonly fullPowerAvailable: boolean;
  readonly readOnlyLocked: boolean;
  private workspaceRoot = "";
  private projects: ProjectSector[] = [];
  private onEvent: (event: CommandEvent) => void;
  private pendingFakeJobs = new Set<Promise<void>>();
  private importsPath: string;
  private importedRoots: string[] = [];

  constructor(options: ServiceOptions) {
    this.cwd = options.cwd;
    this.provider = options.provider ?? (process.env.AGENT_COMMAND_PROVIDER === "codex" ? "codex" : "fake");
    this.fakeDelayMs = options.fakeDelayMs ?? Number.parseInt(process.env.AGENT_COMMAND_FAKE_DELAY_MS ?? "9000", 10);
    this.readOnlyLocked = options.readOnlyLocked ?? process.env.AGENT_COMMAND_ENABLE_WRITES !== "1";
    this.fullPowerAvailable = !this.readOnlyLocked && process.env.AGENT_COMMAND_ALLOW_FULL_POWER === "1";
    this.eventStore = new EventStore(options.eventPath ?? path.join(this.cwd, ".agent-command", "events.jsonl"));
    this.importsPath = options.importsPath ?? path.join(path.dirname(this.eventStore.eventPath), "imported-workspaces.json");
    this.onEvent = options.onEvent ?? (() => {});
  }

  async init(): Promise<void> {
    this.workspaceRoot = await findWorkspaceRoot(this.cwd);
    this.projects = await discoverProjects(this.workspaceRoot);
    await this.loadImportedWorkspaces();
    await this.eventStore.load();
  }

  async drainFakeJobs(): Promise<void> {
    while (this.pendingFakeJobs.size) {
      await Promise.all([...this.pendingFakeJobs]);
    }
  }

  async emit(type: CommandEvent["type"], payload: Record<string, unknown>): Promise<CommandEvent> {
    const event = await this.eventStore.append(type, payload);
    this.onEvent(event);
    return event;
  }

  getSnapshot(): Snapshot {
    return this.applyReadOnlyLock(replayEvents(this.projects, this.eventStore.all(), this.fullPowerAvailable));
  }

  getProjects(): ProjectSector[] {
    return this.projects;
  }

  private mergeProjects(projects: ProjectSector[]): ProjectSector[] {
    const byKey = new Map<string, ProjectSector>();
    for (const project of this.projects) {
      byKey.set(this.absoluteProjectPath(project), project);
    }
    const added: ProjectSector[] = [];
    for (const project of projects) {
      const key = this.absoluteProjectPath(project);
      if (!byKey.has(key)) {
        byKey.set(key, project);
        added.push(project);
      }
    }
    this.projects = Array.from(byKey.values());
    return added;
  }

  private absoluteProjectPath(project: ProjectSector): string {
    return path.isAbsolute(project.path) ? path.resolve(project.path) : path.resolve(this.workspaceRoot, project.path);
  }

  private async loadImportedWorkspaces(): Promise<void> {
    try {
      const raw = await readFile(this.importsPath, "utf8");
      const parsed = JSON.parse(raw) as { roots?: unknown };
      const roots = Array.isArray(parsed.roots) ? parsed.roots.filter((root): root is string => typeof root === "string") : [];
      this.importedRoots = Array.from(new Set(roots.map((root) => path.resolve(root))));
      for (const root of this.importedRoots) {
        try {
          this.mergeProjects(await discoverProjectsFromFolder(root));
        } catch {
          // Imported folders are local convenience state. Missing folders should not block boot.
        }
      }
    } catch {
      this.importedRoots = [];
    }
  }

  private async saveImportedWorkspaces(): Promise<void> {
    await mkdir(path.dirname(this.importsPath), { recursive: true });
    await writeFile(this.importsPath, `${JSON.stringify({ roots: this.importedRoots }, null, 2)}\n`, "utf8");
  }

  async importWorkspaceFolder(rootPath: string): Promise<WorkspaceImportResult> {
    const resolvedRoot = path.resolve(rootPath.trim());
    const discovered = await discoverProjectsFromFolder(resolvedRoot);
    const addedProjects = this.mergeProjects(discovered);
    this.importedRoots = Array.from(new Set([...this.importedRoots, resolvedRoot]));
    await this.saveImportedWorkspaces();
    await this.emit("project.updated", {
      importedRoot: resolvedRoot,
      addedProjects,
      totalProjects: this.projects.length,
      projects: this.projects
    });
    await this.addChat({
      projectId: null,
      author: "Comms Router",
      role: "assistant",
      content: `Imported ${addedProjects.length} new project sectors from ${path.basename(resolvedRoot) || resolvedRoot}. Review the galaxy, then enter a project board.`
    });
    return {
      rootPath: resolvedRoot,
      addedProjects,
      availableProjects: discovered,
      totalProjects: this.projects.length
    };
  }

  async previewWorkspaceFolder(rootPath: string): Promise<WorkspaceImportPreview> {
    const resolvedRoot = path.resolve(rootPath.trim());
    const discovered = await discoverProjectsFromFolder(resolvedRoot);
    const existingPaths = new Set(this.projects.map((project) => this.absoluteProjectPath(project)));
    const newProjectCount = discovered.filter((project) => !existingPaths.has(this.absoluteProjectPath(project))).length;
    return {
      rootPath: resolvedRoot,
      availableProjects: discovered,
      newProjectCount,
      alreadyImportedCount: discovered.length - newProjectCount,
      totalProjectsAfterImport: this.projects.length + newProjectCount
    };
  }

  async loadDemoWorkspace(): Promise<WorkspaceImportResult> {
    const root = path.join(path.dirname(this.eventStore.eventPath), "demo-workspace");
    await mkdir(path.join(root, "sample-game", "src"), { recursive: true });
    await mkdir(path.join(root, "review-lab", "docs"), { recursive: true });
    await mkdir(path.join(root, "ops-console"), { recursive: true });
    await writeFile(
      path.join(root, "sample-game", "package.json"),
      `${JSON.stringify({ scripts: { dev: "vite", test: "vitest run" }, dependencies: { phaser: "^3.90.0" } }, null, 2)}\n`,
      "utf8"
    );
    await writeFile(
      path.join(root, "sample-game", "README.md"),
      "# Sample Game\n\nSynthetic browser game project used for Agent Command onboarding and smoke tests.\n",
      "utf8"
    );
    await writeFile(path.join(root, "sample-game", "src", "index.ts"), "export const demo = 'agent-command';\n", "utf8");
    await writeFile(
      path.join(root, "review-lab", "README.md"),
      "# Review Lab\n\nSynthetic review-bundle workspace for trying approval and follow-up flows.\n",
      "utf8"
    );
    await writeFile(path.join(root, "review-lab", "docs", "bundle.md"), "# Demo Bundle\n\nApprove, ask tester, or explain more.\n", "utf8");
    await writeFile(
      path.join(root, "ops-console", "README.md"),
      "# Ops Console\n\nSynthetic command-core project for safe routing, setup, and reset practice.\n",
      "utf8"
    );
    return this.importWorkspaceFolder(root);
  }

  async resetSession(): Promise<Snapshot> {
    await this.eventStore.clear();
    return this.getSnapshot();
  }

  private projectOrThrow(projectId: string): ProjectSector {
    const project = this.projects.find((candidate) => candidate.id === projectId);
    if (!project) {
      throw new Error("Project sector was not found.");
    }
    return project;
  }

  private missionOrThrow(missionId: string): Mission {
    const mission = this.getSnapshot().missions.find((candidate) => candidate.id === missionId);
    if (!mission) {
      throw new Error("Mission was not found.");
    }
    return mission;
  }

  permissionFor(projectId: string): PermissionGrant {
    if (this.readOnlyLocked) {
      return {
        projectId,
        mode: "read-only",
        autonomousEnabled: false,
        fullPowerAllowed: false,
        updatedAt: nowIso()
      };
    }
    const snapshot = this.getSnapshot();
    return (
      snapshot.permissions.find((permission) => permission.projectId === projectId) ?? {
        projectId,
        mode: "read-only",
        autonomousEnabled: false,
        fullPowerAllowed: this.fullPowerAvailable,
        updatedAt: nowIso()
      }
    );
  }

  async getProjectMap(projectId: string): Promise<ProjectMap> {
    const project = this.projectOrThrow(projectId);
    const snapshot = this.getSnapshot();
    return buildProjectMap({
      workspaceRoot: this.workspaceRoot,
      project,
      heatmap: snapshot.heatmap,
      agents: snapshot.agents
    });
  }

  async createBoardReport(projectId: string): Promise<BoardReport> {
    const project = this.projectOrThrow(projectId);
    const snapshot = this.getSnapshot();
    const map = await this.getProjectMap(projectId);
    const brief = await createProjectBrief({ workspaceRoot: this.workspaceRoot, project, map });
    const agents = snapshot.agents.filter((agent) => agent.projectId === projectId);
    const missions = snapshot.missions.filter((mission) => mission.projectId === projectId);
    const pendingReviews = snapshot.reviews.filter((review) => review.projectId === projectId && review.status === "pending");
    const permission = this.permissionFor(projectId);
    const openMissions = missions.filter((mission) => !terminalStatuses.has(mission.status as "cancelled" | "reviewed" | "failed"));
    const activeAgents = agents.filter((agent) => agent.status === "queued" || agent.status === "running" || agent.status === "needs_review");
    const hotNodes = map.nodes
      .slice()
      .sort((left, right) => right.heat - left.heat)
      .slice(0, 3)
      .filter((node) => node.heat > 0);
    const summary = `${project.name} is in ${permission.mode} mode with ${agents.length} units, ${openMissions.length} open missions, and ${pendingReviews.length} pending review bundles.`;
    const bullets = [
      `Path: ${project.path}`,
      brief.readmeSummary,
      `Git: ${brief.gitLine}`,
      brief.entryPoints.length ? `Start points: ${brief.entryPoints.slice(0, 4).join(", ")}.` : "Start points: not found yet.",
      brief.packageScripts.length ? `Scripts: ${brief.packageScripts.slice(0, 4).join(" | ")}.` : "Scripts: none found.",
      `Map: ${map.nodes.length} playable sites, ${map.buildings.length} structures, ${map.collisions.length} collision warnings.`,
      activeAgents.length
        ? `Active units: ${activeAgents.map((agent) => `${agent.name} (${agent.status.replace(/_/g, " ")})`).slice(0, 4).join(", ")}.`
        : "Active units: none right now.",
      pendingReviews.length
        ? `Review Lab: ${pendingReviews[0].title} is waiting.`
        : "Review Lab: no pending bundles.",
      hotNodes.length ? `Hot sites: ${hotNodes.map((node) => `${node.name} heat ${node.heat}`).join(", ")}.` : "Hot sites: no touched-file heat yet."
    ];
    const nextActions = [
      pendingReviews.length ? "Open Review Lab and approve, test, or send a follow-up." : "Ask Scout for a read-only structure pass.",
      openMissions.some((mission) => mission.status === "running") ? "Wait for the running unit or cycle attention with [ / ]." : "Queue the next small mission from Comms.",
      ...brief.nextActions,
      map.git.changedFiles ? "Use Git tab before approving any write-capable work." : "Use a Scout pass to create the first evidence bundle."
    ];
    const report: BoardReport = {
      projectId,
      title: `${project.name} board report`,
      summary,
      bullets,
      nextActions,
      createdAt: nowIso()
    };

    await this.addChat({
      projectId,
      author: "Comms Router",
      role: "assistant",
      content: `Board report: ${summary} Next: ${nextActions[0]}`
    });
    return report;
  }

  async setPermission({
    projectId,
    mode,
    autonomousEnabled
  }: {
    projectId: string;
    mode: PermissionMode;
    autonomousEnabled: boolean;
  }): Promise<PermissionGrant> {
    this.projectOrThrow(projectId);
    if (this.readOnlyLocked) {
      const permission: PermissionGrant = {
        projectId,
        mode: "read-only",
        autonomousEnabled: false,
        fullPowerAllowed: false,
        updatedAt: nowIso()
      };
      await this.emit("permission.changed", { permission });
      await this.addChat({
        projectId,
        author: "Command Relay",
        role: "system",
        content: "Read-only lock is active for this development session. Write and full-power modes are disabled."
      });
      return permission;
    }
    if (mode === "full-power" && !this.fullPowerAvailable) {
      throw new Error("Full-power mode requires AGENT_COMMAND_ALLOW_FULL_POWER=1.");
    }
    const permission: PermissionGrant = {
      projectId,
      mode: autonomousEnabled ? mode : "read-only",
      autonomousEnabled,
      fullPowerAllowed: this.fullPowerAvailable,
      updatedAt: nowIso()
    };
    await this.emit("permission.changed", { permission });
    await this.addChat({
      projectId,
      author: "Command Relay",
      role: "system",
      content: autonomousEnabled
        ? `Autonomous mode is now ${permission.mode}.`
        : "Autonomous mode disabled. New work returns to read-only scouting."
    });
    return permission;
  }

  private applyReadOnlyLock(snapshot: Snapshot): Snapshot {
    if (!this.readOnlyLocked) {
      return {
        ...snapshot,
        fullPowerAvailable: this.fullPowerAvailable,
        readOnlyLocked: false
      };
    }
    return {
      ...snapshot,
      fullPowerAvailable: false,
      readOnlyLocked: true,
      permissions: snapshot.permissions.map((permission) => ({
        ...permission,
        mode: "read-only",
        autonomousEnabled: false,
        fullPowerAllowed: false
      })),
      jobs: snapshot.jobs.map((job) => ({
        ...job,
        permissionMode: "read-only"
      }))
    };
  }

  async addChat(input: Omit<ChatMessage, "id" | "createdAt">): Promise<ChatMessage> {
    const message: ChatMessage = {
      id: makeId("chat"),
      createdAt: nowIso(),
      ...input
    };
    await this.emit("chat.message", { message });
    return message;
  }

  async createMission(request: CreateMissionRequest): Promise<Mission> {
    this.projectOrThrow(request.projectId);
    const mission: Mission = {
      id: makeId("mission"),
      projectId: request.projectId,
      title: request.title?.trim() || `${roleLabel(request.role ?? "scout")} task`,
      goal: request.goal.trim(),
      role: request.role ?? "scout",
      status: "queued",
      agentId: null,
      campaignId: null,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    await this.emit("mission.updated", { mission });
    await this.addChat({
      projectId: request.projectId,
      author: "Command Assistant",
      role: "assistant",
      content: `Queued mission: ${mission.title}.`
    });
    return mission;
  }

  async createCampaign(request: CreateCampaignRequest): Promise<Campaign> {
    this.projectOrThrow(request.projectId);
    const campaign: Campaign = {
      id: makeId("campaign"),
      projectId: request.projectId,
      title: request.title?.trim() || "Broad objective campaign",
      goal: request.goal.trim(),
      missionIds: [],
      status: "queued",
      createdAt: nowIso(),
      updatedAt: nowIso()
    };

    for (const role of roleSequence) {
      const mission: Mission = {
        id: makeId("mission"),
        projectId: request.projectId,
        title: `${roleLabel(role)} pass`,
        goal: `${request.goal.trim()} (${roleLabel(role)} lane)`,
        role,
        status: "queued",
        agentId: null,
        campaignId: campaign.id,
        createdAt: nowIso(),
        updatedAt: nowIso()
      };
      campaign.missionIds.push(mission.id);
      await this.emit("mission.updated", { mission, campaign: { ...campaign, updatedAt: nowIso() } });
    }

    await this.addChat({
      projectId: request.projectId,
      author: "Command Assistant",
      role: "assistant",
      content: `Campaign decomposed into ${campaign.missionIds.length} lanes: scout, build, test, review.`
    });
    return campaign;
  }

  async cancelMission(missionId: string): Promise<Mission> {
    const mission = this.missionOrThrow(missionId);
    const snapshot = this.getSnapshot();
    const cancelled: Mission = {
      ...mission,
      status: "cancelled",
      updatedAt: nowIso()
    };
    const job = snapshot.jobs.find((candidate) => candidate.missionId === mission.id);
    const agent = mission.agentId ? snapshot.agents.find((candidate) => candidate.id === mission.agentId) : null;

    await this.emit("mission.updated", {
      mission: cancelled,
      ...(job ? { job: { ...job, status: "cancelled", completedAt: nowIso() } } : {})
    });
    if (agent) {
      await this.emit("agent.status", {
        agent: {
          ...agent,
          status: "cancelled",
          lastMessage: "Mission cancelled by commander.",
          updatedAt: nowIso()
        }
      });
    }
    await this.addChat({
      projectId: mission.projectId,
      author: "Comms Router",
      role: "assistant",
      content: `Cancelled mission: ${mission.title}.`
    });
    return cancelled;
  }

  async retryMission(missionId: string): Promise<AgentUnit> {
    const mission = this.missionOrThrow(missionId);
    const agent = await this.spawnAgent({
      projectId: mission.projectId,
      role: mission.role,
      prompt: `Retry "${mission.goal}". Keep it read-only unless the project permission lane explicitly allows more.`
    });
    await this.addChat({
      projectId: mission.projectId,
      author: "Comms Router",
      role: "assistant",
      content: `Retry launched for ${mission.title} as ${agent.name}.`
    });
    return agent;
  }

  private createReadOnlyScoutPrompt(project: ProjectSector, map: ProjectMap, target: WorkspaceNode | null): string {
    const targetLine = target
      ? `Selected board target: ${target.kind} ${target.relativePath || target.name}.`
      : "Selected board target: none; orient around the whole project.";
    return [
      "You are a Scout unit inside Agent Command.",
      "Operate strictly read-only. Do not edit files, create files, run formatters, stage git changes, or mutate the workspace.",
      targetLine,
      `Project: ${project.name}`,
      `Workspace path: ${project.path}`,
      `Visible map: ${map.nodes.length} playable sites, ${map.buildings.length} structures, ${map.collisions.length} collision warnings.`,
      "",
      "Inspect only local project context. Return a concise review bundle with these exact sections:",
      "1. What this project appears to be.",
      "2. Key folders/files and likely entry points.",
      "3. Available package scripts or verification commands.",
      "4. Current git/change risk.",
      "5. Recommended next 3 tasks for Builder, Tester, or Reviewer units.",
      "",
      "Keep the answer practical for a commander deciding what to do next."
    ].join("\n");
  }

  private targetLabel(target: WorkspaceNode | null): string | null {
    if (!target) {
      return null;
    }
    return target.kind === "building" ? target.name : target.relativePath || target.name;
  }

  private expectedEvidenceFor({
    role,
    permissionMode,
    target,
    autoVerify
  }: {
    role: AgentRole;
    permissionMode: PermissionMode;
    target: WorkspaceNode | null;
    autoVerify: boolean;
  }): string[] {
    const targetLine = target
      ? `Evidence is scoped to ${target.kind} ${this.targetLabel(target) ?? target.name}.`
      : "Evidence explains the whole selected project.";
    const common = [
      targetLine,
      `Permission lane is ${permissionMode}; call out anything that could not be done in that lane.`,
      "Plain-English summary of what was learned or changed."
    ];
    if (role === "scout") {
      return [...common, "Entry points, test/build commands, risks, and recommended next tasks."];
    }
    if (role === "tester") {
      return [...common, "Verification command or inspection used.", "Pass/fail verdict with follow-up if blocked."];
    }
    if (role === "reviewer") {
      return [...common, "Approval risk, touched files, and whether another pass is needed."];
    }
    const followUp = autoVerify ? "A Tester unit will verify this bundle after the worker finishes." : "Manual tester follow-up may be requested from Review Lab.";
    return [...common, "Touched files, diff or candidate behavior, and command output.", followUp];
  }

  private async launchAutoTester({
    mission,
    agent,
    job,
    review
  }: {
    mission: Mission;
    agent: AgentUnit;
    job: AgentJob;
    review: ReviewBundle;
  }): Promise<void> {
    if (!mission.autoVerify || agent.role === "tester" || agent.role === "reviewer") {
      return;
    }
    const currentMission = this.getSnapshot().missions.find((candidate) => candidate.id === mission.id);
    if (currentMission?.status === "cancelled") {
      return;
    }
    const verifier = await this.spawnAgent({
      projectId: mission.projectId,
      role: "tester",
      prompt: [
        `Verify ${agent.name}'s bundle for "${mission.title}".`,
        `Original goal: ${mission.goal}`,
        `Review summary: ${review.summary}`,
        "Stay read-only. Return a clear pass/fail verdict, evidence checked, and follow-up recommendation."
      ].join("\n"),
      targetNodeId: mission.targetNodeId ?? agent.nodeId ?? undefined,
      provider: job.provider,
      permissionMode: "read-only",
      parentMissionId: mission.id,
      expectedEvidence: [
        "Pass/fail verdict for the parent bundle.",
        "Verification command output or read-only inspection notes.",
        "Recommended approve/follow-up decision."
      ]
    });
    await this.addChat({
      projectId: mission.projectId,
      author: "Comms Router",
      role: "assistant",
      content: `${verifier.name} auto-launched to verify ${agent.name}'s bundle before approval.`
    });
  }

  async spawnReadOnlyScout({
    projectId,
    targetNodeId,
    provider = "codex"
  }: {
    projectId: string;
    targetNodeId?: string;
    provider?: "fake" | "codex";
  }): Promise<AgentUnit> {
    const project = this.projectOrThrow(projectId);
    const map = await this.getProjectMap(projectId);
    const target = targetNodeId
      ? [...map.nodes, ...map.buildings].find((node) => node.id === targetNodeId) ?? null
      : null;
    return this.spawnAgent({
      projectId,
      role: "scout",
      prompt: this.createReadOnlyScoutPrompt(project, map, target),
      targetNodeId: target?.id,
      provider,
      permissionMode: "read-only"
    });
  }

  async spawnAgent(request: SpawnAgentRequest): Promise<AgentUnit> {
    const project = this.projectOrThrow(request.projectId);
    const snapshot = this.getSnapshot();
    const projectMap = await this.getProjectMap(request.projectId);
    const candidateTargets = [...projectMap.nodes, ...projectMap.buildings];
    const requestedNode = request.targetNodeId
      ? candidateTargets.find((node) => node.id === request.targetNodeId)
      : null;
    const targetNode = requestedNode ?? chooseTargetNode(projectMap, request.role);
    const projectPermission = this.permissionFor(request.projectId);
    const permission: PermissionGrant =
      request.permissionMode === "read-only"
        ? {
            ...projectPermission,
            mode: "read-only",
            autonomousEnabled: false,
            updatedAt: nowIso()
          }
        : projectPermission;
    const provider = request.provider ?? this.provider;
    const agentCount = snapshot.agents.filter((agent) => agent.role === request.role).length;
    const autoVerify = Boolean(request.autoVerify && request.role !== "tester" && request.role !== "reviewer");
    const expectedEvidence = request.expectedEvidence ?? this.expectedEvidenceFor({
      role: request.role,
      permissionMode: permission.mode,
      target: targetNode,
      autoVerify
    });
    const mission: Mission = {
      id: makeId("mission"),
      projectId: request.projectId,
      title: `${roleLabel(request.role)} mission${targetNode ? `: ${this.targetLabel(targetNode) ?? targetNode.name}` : ""}`,
      goal: request.prompt.trim() || `Run a ${request.role} pass on ${project.name}.`,
      role: request.role,
      status: "queued",
      agentId: null,
      campaignId: null,
      parentMissionId: request.parentMissionId ?? null,
      targetNodeId: targetNode?.id ?? null,
      targetLabel: this.targetLabel(targetNode),
      targetPath: targetNode?.relativePath ?? null,
      expectedEvidence,
      autoVerify,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    const agent: AgentUnit = {
      id: makeId("agent"),
      name: createAgentName(request.role, agentCount),
      role: request.role,
      status: "queued",
      projectId: request.projectId,
      missionId: mission.id,
      nodeId: targetNode?.id ?? null,
      x: 0.12,
      y: 0.14,
      controlGroup: null,
      lastMessage: "Queued at Command Center.",
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    mission.agentId = agent.id;
    const codex = buildCodexCommand({
      workspaceRoot: this.workspaceRoot,
      projectPath: project.path,
      mode: permission.mode,
      allowFullPower: this.fullPowerAvailable,
      model: process.env.AGENT_COMMAND_CODEX_MODEL,
      bin: process.env.AGENT_COMMAND_CODEX_BIN ?? "codex"
    });
    const job: AgentJob = {
      id: makeId("job"),
      agentId: agent.id,
      missionId: mission.id,
      provider,
      permissionMode: permission.mode,
      status: "queued",
      command: provider === "codex" ? [codex.bin, ...codex.args] : ["agent-command", "fake-provider", "--role", request.role],
      startedAt: null,
      completedAt: null
    };

    await this.emit("agent.spawned", { agent });
    await this.emit("mission.updated", { mission, job });
    await this.addChat({
      projectId: request.projectId,
      author: "Command Assistant",
      role: "assistant",
      content: `${agent.name} spawned as ${roleLabel(agent.role)} for ${mission.targetLabel ?? project.name}. Permission lane: ${permission.mode}. Evidence owed: ${expectedEvidence[0]}`
    });

    if (provider === "codex" && codex.blocked) {
      await this.failAgent(agent, mission, job, codex.blocker ?? "Codex command blocked.");
    } else if (provider === "codex") {
      void this.runCodexJob({ agent, mission, job, command: codex, prompt: request.prompt, projectMap });
    } else {
      void this.runFakeJob({ agent, mission, job, projectMap });
    }

    return agent;
  }

  private async failAgent(agent: AgentUnit, mission: Mission, job: AgentJob, message: string): Promise<void> {
    const failedAgent = { ...agent, status: "failed" as const, lastMessage: message, updatedAt: nowIso() };
    const failedMission = { ...mission, status: "failed" as const, updatedAt: nowIso() };
    const failedJob = { ...job, status: "failed" as const, completedAt: nowIso() };
    await this.emit("agent.status", { agent: failedAgent });
    await this.emit("mission.updated", { mission: failedMission, job: failedJob });
    await this.addChat({ projectId: agent.projectId, author: failedAgent.name, role: "agent", content: message });
  }

  private async runFakeJob({
    agent,
    mission,
    job,
    projectMap
  }: {
    agent: AgentUnit;
    mission: Mission;
    job: AgentJob;
    projectMap: ProjectMap;
  }): Promise<void> {
    const targetNode = [...projectMap.nodes, ...projectMap.buildings].find((node) => node.id === agent.nodeId) ?? projectMap.nodes[0] ?? null;
    const runningAgent = {
      ...agent,
      status: "running" as const,
      x: targetNode?.x ?? 0.5,
      y: targetNode?.y ?? 0.5,
      lastMessage: targetNode ? `Working near ${targetNode.name}.` : "Project map is sparse; running from Command Center.",
      updatedAt: nowIso()
    };
    await this.emit("agent.status", { agent: runningAgent });
    await this.emit("mission.updated", {
      mission: { ...mission, status: "running", updatedAt: nowIso() },
      job: { ...job, status: "running", startedAt: nowIso() }
    });

    const pending = new Promise<void>((resolve) => {
      setTimeout(() => {
        this.completeFakeJob(
          runningAgent,
          mission,
          job,
          projectMap,
          targetNode?.kind !== "building" && targetNode?.relativePath ? [targetNode.relativePath] : []
        )
          .catch((error) => {
            console.error("Fake provider job failed", error);
          })
          .finally(resolve);
      }, this.fakeDelayMs);
    });
    this.pendingFakeJobs.add(pending);
    void pending.finally(() => {
      this.pendingFakeJobs.delete(pending);
    });
  }

  private async completeFakeJob(agent: AgentUnit, mission: Mission, job: AgentJob, projectMap: ProjectMap, touchedFiles: string[]): Promise<void> {
    const currentMission = this.getSnapshot().missions.find((candidate) => candidate.id === mission.id);
    if (currentMission?.status === "cancelled") {
      return;
    }
    const brief = agent.role === "scout"
      ? await createProjectBrief({ workspaceRoot: this.workspaceRoot, project: this.projectOrThrow(mission.projectId), map: projectMap })
      : null;
    const briefText = brief ? briefToReviewText(brief) : null;
    const review = createReviewBundle({
      agent,
      mission,
      touchedFiles: touchedFiles.length ? touchedFiles : brief?.entryPoints.slice(0, 2) ?? [],
      summary: briefText?.summary,
      diffSummary: briefText?.diffSummary,
      commandOutput: briefText?.commandOutput,
      commandsRun: brief ? ["agent-command scout-brief --read-only"] : undefined,
      evidence: brief
        ? [
            brief.readmeSummary,
            brief.entryPoints.length ? `Entry points: ${brief.entryPoints.join(", ")}` : "No entry points found yet.",
            brief.packageScripts.length ? `Scripts: ${brief.packageScripts.join(" | ")}` : "No package scripts found."
          ]
        : undefined,
      risks: brief?.risks,
      suggestedNextAction: brief?.nextActions[0]
    });
    const needsReviewAgent = {
      ...agent,
      status: "needs_review" as const,
      lastMessage: "Candidate bundle ready for review.",
      updatedAt: nowIso()
    };
    const needsReviewMission = { ...mission, status: "needs_review" as const, updatedAt: nowIso() };
    const completedJob = { ...job, status: "needs_review" as const, completedAt: nowIso() };

    await this.emit("agent.status", { agent: needsReviewAgent });
    await this.emit("mission.updated", { mission: needsReviewMission, job: completedJob });
    await this.emit("review.created", { review });
    for (const relativePath of touchedFiles) {
      const current = this.getSnapshot().heatmap.find((cell) => cell.projectId === mission.projectId && cell.relativePath === relativePath);
      const cell: HeatmapCell = {
        projectId: mission.projectId,
        nodeId: `${mission.projectId}:node:${relativePath}`,
        relativePath,
        heat: (current?.heat ?? 0) + 1,
        agentIds: Array.from(new Set([...(current?.agentIds ?? []), agent.id])),
        updatedAt: nowIso()
      };
      await this.emit("heatmap.updated", { cell });
    }
    await this.addChat({
      projectId: mission.projectId,
      author: agent.name,
      role: "agent",
      content: `${review.title} is ready. Review required before anything is treated as applied.`
    });
    await this.addChat({
      projectId: mission.projectId,
      author: "Comms Router",
      role: "assistant",
      content: `${agent.name} finished ${mission.title}. Review bundle waiting in the Review Lab.`
    });
    await this.launchAutoTester({ mission, agent: needsReviewAgent, job: completedJob, review });
  }

  private async runCodexJob({
    agent,
    mission,
    job,
    command,
    prompt
  }: {
    agent: AgentUnit;
    mission: Mission;
    job: AgentJob;
    command: { bin: string; args: string[]; cwd: string };
    prompt: string;
    projectMap: ProjectMap;
  }): Promise<void> {
    const runningAgent = { ...agent, status: "running" as const, lastMessage: "Local Codex job running.", updatedAt: nowIso() };
    await this.emit("agent.status", { agent: runningAgent });
    await this.emit("mission.updated", {
      mission: { ...mission, status: "running", updatedAt: nowIso() },
      job: { ...job, status: "running", startedAt: nowIso() }
    });

    const child = spawn(command.bin, command.args, {
      cwd: command.cwd,
      env: { ...process.env, NO_COLOR: "1" },
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.stdin.end(prompt || mission.goal);
    child.on("close", (code) => {
      if (code !== 0) {
        void this.failAgent(runningAgent, mission, job, stderr.trim() || `Codex exited with ${code}.`);
        return;
      }
      const output = stdout.trim();
      const review: ReviewBundle = {
        id: makeId("review"),
        projectId: mission.projectId,
        agentId: agent.id,
        missionId: mission.id,
        title: agent.role === "scout" && job.permissionMode === "read-only" ? `Read-only Scout bundle: ${mission.title}` : `Codex bundle: ${mission.title}`,
        summary: output.slice(0, 900) || "Codex completed without a text summary.",
        touchedFiles: [],
        diffSummary: job.permissionMode === "read-only" ? "Read-only scout job; no workspace writes were allowed." : "Inspect git status for exact changes before approval.",
        commandOutput: output,
        commandsRun: [[command.bin, ...command.args].join(" ")],
        evidence: output ? ["Codex returned a text bundle.", "Command completed with exit code 0."] : ["Command completed with exit code 0 but no text output."],
        expectedEvidence: mission.expectedEvidence,
        risks: job.permissionMode === "read-only"
          ? ["Read-only sandbox was requested; verify no unexpected git changes before trusting downstream work."]
          : ["Write-capable Codex job may have changed files; inspect Git tab before approval."],
        suggestedNextAction: agent.role === "scout" ? "Assign one small Builder or Tester follow-up from the scout recommendations." : "Inspect the bundle, then approve or request a focused follow-up.",
        screenshots: [],
        status: "pending",
        createdAt: nowIso(),
        reviewedAt: null
      };
      void this.emit("review.created", { review });
      void this.emit("agent.status", {
        agent: { ...runningAgent, status: "needs_review", lastMessage: "Codex bundle ready for review.", updatedAt: nowIso() }
      });
      void this.emit("mission.updated", {
        mission: { ...mission, status: "needs_review", updatedAt: nowIso() },
        job: { ...job, status: "needs_review", completedAt: nowIso() }
      });
      void this.addChat({
        projectId: mission.projectId,
        author: "Comms Router",
        role: "assistant",
        content: `${agent.name} finished ${mission.title}. Codex bundle waiting in the Review Lab.`
      });
      void this.launchAutoTester({
        mission,
        agent: { ...runningAgent, status: "needs_review", lastMessage: "Codex bundle ready for review.", updatedAt: nowIso() },
        job: { ...job, status: "needs_review", completedAt: nowIso() },
        review
      });
    });
  }

  async approveReview(reviewId: string): Promise<ReviewBundle> {
    const snapshot = this.getSnapshot();
    const review = snapshot.reviews.find((candidate) => candidate.id === reviewId);
    if (!review) {
      throw new Error("Review bundle was not found.");
    }
    const approved: ReviewBundle = {
      ...review,
      status: "approved",
      reviewedAt: nowIso()
    };
    await this.emit("review.approved", { review: approved });
    const agent = snapshot.agents.find((candidate) => candidate.id === approved.agentId);
    const mission = snapshot.missions.find((candidate) => candidate.id === approved.missionId);
    const job = snapshot.jobs.find((candidate) => candidate.agentId === approved.agentId && candidate.missionId === approved.missionId);
    if (agent) {
      await this.emit("agent.status", {
        agent: {
          ...agent,
          status: "reviewed",
          lastMessage: "Upgrade approved and online.",
          updatedAt: nowIso()
        }
      });
    }
    if (mission) {
      await this.emit("mission.updated", {
        mission: { ...mission, status: "reviewed", updatedAt: nowIso() },
        ...(job ? { job: { ...job, status: "reviewed", completedAt: nowIso() } } : {})
      });
    }
    await this.addChat({
      projectId: approved.projectId,
      author: "Review Lab",
      role: "system",
      content: `Approved review bundle: ${approved.title}.`
    });
    return approved;
  }

  async createReviewFollowUp(reviewId: string, role: AgentRole, goal: string): Promise<AgentUnit> {
    const snapshot = this.getSnapshot();
    const review = snapshot.reviews.find((candidate) => candidate.id === reviewId);
    if (!review) {
      throw new Error("Review bundle was not found.");
    }
    const touchedFile = review.touchedFiles[0];
    const projectMap = await this.getProjectMap(review.projectId);
    const targetNode = touchedFile ? projectMap.nodes.find((node) => node.relativePath === touchedFile) : null;
    const agent = await this.spawnAgent({
      projectId: review.projectId,
      role,
      prompt: `${goal.trim() || `Follow up on ${review.title}`}. Use this review as evidence: ${review.summary}`,
      targetNodeId: targetNode?.id
    });
    await this.addChat({
      projectId: review.projectId,
      author: "Comms Router",
      role: "assistant",
      content: `${agent.name} is following up on ${review.title}.`
    });
    return agent;
  }
}
