import {
  approveReview,
  cancelMission,
  connectEvents,
  createBoardReport,
  createCampaign,
  createMission,
  createReviewFollowUp,
  fetchProjectMap,
  fetchProjects,
  fetchSnapshot,
  importWorkspaceFolder as importWorkspaceFolderApi,
  loadDemoWorkspace as loadDemoWorkspaceApi,
  previewWorkspaceFolder as previewWorkspaceFolderApi,
  resetDevState as resetDevStateApi,
  retryMission,
  sendChat,
  setPermission,
  spawnAgent,
  spawnReadOnlyScout as spawnReadOnlyScoutApi
} from "../shared/clientApi";
import type {
  AgentRole,
  AgentUnit,
  BoardReport,
  CommandEvent,
  Mission,
  PermissionMode,
  ProjectMap,
  ProjectSector,
  ReviewBundle,
  Snapshot,
  WorkspaceImportPreview,
  WorkspaceImportResult,
  WorkspaceNode
} from "../shared/types";
import { attentionStatuses } from "../shared/types";

export type StoreState = {
  loading: boolean;
  error: string;
  projects: ProjectSector[];
  snapshot: Snapshot | null;
  selectedProjectId: string | null;
  selectedAgentId: string | null;
  selectedNodeId: string | null;
  projectMap: ProjectMap | null;
  boardReport: BoardReport | null;
  commandLog: string[];
  controlGroups: Record<number, string>;
  pendingRoute: RouterPlan | null;
};

type StoreEvent = "change" | "project-map" | "event";

export type RouterOutcome = {
  kind: "campaign" | "spawn" | "queue";
  role?: AgentRole;
  goal: string;
  confirmation: string;
};

export type RouterPlan = {
  kind: "campaign" | "spawn";
  projectId: string;
  projectName: string;
  role: AgentRole;
  goal: string;
  targetNodeId?: string;
  targetLabel: string;
  permissionMode: PermissionMode;
  autoVerify: boolean;
  confirmation: string;
  expectedEvidence: string[];
};

function roleName(role: AgentRole): string {
  return role[0].toUpperCase() + role.slice(1);
}

class ClientStore extends EventTarget {
  state: StoreState = {
    loading: true,
    error: "",
    projects: [],
    snapshot: null,
    selectedProjectId: null,
    selectedAgentId: null,
    selectedNodeId: null,
    projectMap: null,
    boardReport: null,
    commandLog: ["$ agent-command boot", "connecting to local service..."],
    controlGroups: {},
    pendingRoute: null
  };

  private socket: WebSocket | null = null;
  private reportedProjectIds = new Set<string>();

  on(type: StoreEvent, listener: EventListener): void {
    this.addEventListener(type, listener);
  }

  off(type: StoreEvent, listener: EventListener): void {
    this.removeEventListener(type, listener);
  }

  private setState(patch: Partial<StoreState>): void {
    this.state = { ...this.state, ...patch };
    this.dispatchEvent(new Event("change"));
  }

  private pushLog(line: string): void {
    this.setState({
      commandLog: [...this.state.commandLog, line].slice(-80)
    });
  }

  log(line: string): void {
    this.pushLog(line);
  }

  async boot(): Promise<void> {
    try {
      const { projects, snapshot } = await fetchProjects();
      const selectedProjectId = projects.find((project) => project.id === "agent-command")?.id ?? projects[0]?.id ?? null;
      this.setState({ projects, snapshot, selectedProjectId, loading: false });
      if (selectedProjectId) {
        await this.selectProject(selectedProjectId);
      }
      this.socket = connectEvents((event) => void this.handleEvent(event));
      window.setInterval(() => void this.refreshSnapshot(), 5000);
    } catch (error) {
      this.setState({ loading: false, error: error instanceof Error ? error.message : "Boot failed" });
    }
  }

  async refreshSnapshot(): Promise<void> {
    const snapshot = await fetchSnapshot();
    this.setState({ snapshot, projects: snapshot.projects });
    if (this.state.selectedProjectId) {
      this.setState({ projectMap: await fetchProjectMap(this.state.selectedProjectId) });
      this.dispatchEvent(new Event("project-map"));
    }
  }

  async selectProject(projectId: string): Promise<void> {
    const projectMap = await fetchProjectMap(projectId);
    this.setState({
      selectedProjectId: projectId,
      projectMap,
      selectedNodeId: null,
      selectedAgentId: null,
      boardReport: null
    });
    this.pushLog(`$ jump ${projectMap.project.name}`);
    this.dispatchEvent(new Event("project-map"));
    if (!this.reportedProjectIds.has(projectId)) {
      this.reportedProjectIds.add(projectId);
      void this.requestBoardReport("start-here");
    }
  }

  selectAgent(agentId: string | null): void {
    const agent = this.state.snapshot?.agents.find((candidate) => candidate.id === agentId) ?? null;
    this.setState({
      selectedAgentId: agentId,
      selectedNodeId: agent?.nodeId ?? this.state.selectedNodeId
    });
    if (agent) {
      this.pushLog(`$ select ${agent.name}`);
    }
  }

  async focusAgent(agentId: string | null): Promise<void> {
    if (!agentId) {
      this.selectAgent(null);
      return;
    }
    const agent = this.state.snapshot?.agents.find((candidate) => candidate.id === agentId);
    if (!agent) {
      return;
    }
    let projectMap = this.state.projectMap;
    if (this.state.selectedProjectId !== agent.projectId || !projectMap) {
      projectMap = await fetchProjectMap(agent.projectId);
      this.pushLog(`$ jump ${projectMap.project.name}`);
    }
    const mission = this.state.snapshot?.missions.find((candidate) => candidate.id === agent.missionId);
    this.setState({
      selectedProjectId: agent.projectId,
      projectMap,
      selectedAgentId: agent.id,
      selectedNodeId: agent.nodeId ?? mission?.targetNodeId ?? null
    });
    this.pushLog(`$ focus ${agent.name}`);
    this.dispatchEvent(new Event("project-map"));
    window.dispatchEvent(new CustomEvent("agent-command:open-project-map"));
    window.dispatchEvent(new CustomEvent("agent-command:focus-agent", { detail: { agentId: agent.id } }));
  }

  selectNode(nodeId: string | null): void {
    this.setState({ selectedNodeId: nodeId });
  }

  selectNodeByRelativePath(relativePath: string): boolean {
    const node = this.state.projectMap?.nodes.find((candidate) => candidate.relativePath === relativePath);
    if (!node) {
      return false;
    }
    this.selectNode(node.id);
    this.pushLog(`$ inspect ${node.relativePath}`);
    return true;
  }

  selectedProject(): ProjectSector | null {
    return this.state.projects.find((project) => project.id === this.state.selectedProjectId) ?? null;
  }

  selectedAgent(): AgentUnit | null {
    return this.state.snapshot?.agents.find((agent) => agent.id === this.state.selectedAgentId) ?? null;
  }

  selectedNode(): WorkspaceNode | null {
    return this.selectedNodeById(this.state.selectedNodeId);
  }

  selectedNodeById(nodeId: string | null | undefined): WorkspaceNode | null {
    return (
      [...(this.state.projectMap?.buildings ?? []), ...(this.state.projectMap?.nodes ?? [])].find(
        (node) => node.id === nodeId
      ) ?? null
    );
  }

  pendingReviews(): ReviewBundle[] {
    return this.state.snapshot?.reviews.filter((review) => review.status === "pending") ?? [];
  }

  permissionMode(): PermissionMode {
    const projectId = this.state.selectedProjectId;
    return (
      this.state.snapshot?.permissions.find((permission) => permission.projectId === projectId)?.mode ??
      "read-only"
    );
  }

  autonomousEnabled(): boolean {
    const projectId = this.state.selectedProjectId;
    return Boolean(this.state.snapshot?.permissions.find((permission) => permission.projectId === projectId)?.autonomousEnabled);
  }

  fullPowerAvailable(): boolean {
    return Boolean(this.state.snapshot?.fullPowerAvailable);
  }

  readOnlyLocked(): boolean {
    return this.state.snapshot?.readOnlyLocked ?? true;
  }

  async spawn(role: AgentRole): Promise<AgentUnit | null> {
    if (!this.state.selectedProjectId) {
      return null;
    }
    const project = this.selectedProject();
    const prompt = `Run a ${role} pass for ${project?.name ?? "this project"} and prepare a review bundle.`;
    return this.spawnForPrompt(role, prompt);
  }

  private explicitTargetNodeId(targetNodeId?: string): string | undefined {
    if (targetNodeId) {
      return targetNodeId;
    }
    const selected = this.selectedNode();
    return selected?.id;
  }

  private contextForTarget(targetNodeId?: string): string {
    const target = targetNodeId
      ? [...(this.state.projectMap?.buildings ?? []), ...(this.state.projectMap?.nodes ?? [])].find((node) => node.id === targetNodeId)
      : null;
    const project = this.selectedProject();
    const lines = [
      project ? `Board project: ${project.name} (${project.path}).` : "",
      target ? `Selected board target: ${target.kind} ${target.relativePath || target.name}.` : "Selected board target: whole project."
    ].filter(Boolean);
    return lines.length ? `Agent Command board context:\n${lines.join("\n")}` : "";
  }

  private async spawnForPrompt(role: AgentRole, prompt: string, targetNodeId?: string, options: { autoVerify?: boolean } = {}): Promise<AgentUnit | null> {
    if (!this.state.selectedProjectId) {
      return null;
    }
    const project = this.selectedProject();
    const resolvedTargetNodeId = this.explicitTargetNodeId(targetNodeId);
    const context = this.contextForTarget(resolvedTargetNodeId);
    const agent = await spawnAgent(
      this.state.selectedProjectId,
      role,
      context ? `${prompt.trim()}\n\n${context}` : prompt,
      resolvedTargetNodeId,
      options
    );
    this.selectAgent(agent.id);
    this.pushLog(`$ spawn ${role} --project ${project?.name ?? this.state.selectedProjectId}`);
    await this.refreshSnapshot();
    window.dispatchEvent(new CustomEvent("agent-command:open-project-map"));
    return agent;
  }

  private async applyWorkspaceImportResult(result: WorkspaceImportResult, projects: ProjectSector[], snapshot: Snapshot): Promise<void> {
    const importedProjectIds = new Set(result.availableProjects.map((project) => project.id));
    const selectedProjectId =
      result.addedProjects[0]?.id ??
      projects.find((project) => importedProjectIds.has(project.id))?.id ??
      this.state.selectedProjectId ??
      projects[0]?.id ??
      null;
    this.setState({
      projects,
      snapshot,
      selectedProjectId,
      selectedAgentId: null,
      selectedNodeId: null,
      pendingRoute: null,
      boardReport: null
    });
    if (selectedProjectId) {
      this.setState({ projectMap: await fetchProjectMap(selectedProjectId) });
      this.dispatchEvent(new Event("project-map"));
    }
    this.pushLog(`$ import-workspace ${result.rootPath}`);
    window.dispatchEvent(new CustomEvent("agent-command:open-starmap"));
  }

  async previewWorkspaceFolder(rootPath: string): Promise<WorkspaceImportPreview | null> {
    const cleanPath = rootPath.trim();
    if (!cleanPath) {
      return null;
    }
    const { preview } = await previewWorkspaceFolderApi(cleanPath);
    this.pushLog(`$ preview-workspace ${preview.rootPath}`);
    return preview;
  }

  async importWorkspaceFolder(rootPath: string): Promise<WorkspaceImportResult | null> {
    const cleanPath = rootPath.trim();
    if (!cleanPath) {
      return null;
    }
    const { result, projects, snapshot } = await importWorkspaceFolderApi(cleanPath);
    await this.applyWorkspaceImportResult(result, projects, snapshot);
    return result;
  }

  async loadDemoWorkspace(): Promise<WorkspaceImportResult> {
    const { result, projects, snapshot } = await loadDemoWorkspaceApi();
    await this.applyWorkspaceImportResult(result, projects, snapshot);
    this.pushLog("$ load-demo-workspace");
    return result;
  }

  async requestBoardReport(source: "manual" | "start-here" = "manual"): Promise<BoardReport | null> {
    if (!this.state.selectedProjectId) {
      return null;
    }
    const report = await createBoardReport(this.state.selectedProjectId);
    this.setState({ boardReport: report });
    this.pushLog(source === "start-here" ? `$ start-here ${report.projectId}` : `$ board-report ${report.projectId}`);
    await this.refreshSnapshot();
    return report;
  }

  async spawnReadOnlyScout(): Promise<AgentUnit | null> {
    if (!this.state.selectedProjectId) {
      return null;
    }
    const targetNodeId = this.explicitTargetNodeId();
    const agent = await spawnReadOnlyScoutApi(this.state.selectedProjectId, targetNodeId);
    this.selectAgent(agent.id);
    this.pushLog(`$ scout --real --read-only${targetNodeId ? " --selected-site" : ""}`);
    await this.refreshSnapshot();
    window.dispatchEvent(new CustomEvent("agent-command:open-project-map"));
    return agent;
  }

  async resetDevState(): Promise<void> {
    const snapshot = await resetDevStateApi();
    this.reportedProjectIds.clear();
    this.setState({
      snapshot,
      selectedAgentId: null,
      selectedNodeId: null,
      boardReport: null,
      commandLog: ["$ agent-command boot", "$ dev-reset"]
    });
    if (this.state.selectedProjectId) {
      this.setState({ projectMap: await fetchProjectMap(this.state.selectedProjectId) });
      this.dispatchEvent(new Event("project-map"));
    }
  }

  async launchCampaign(goal: string): Promise<void> {
    if (!this.state.selectedProjectId || !goal.trim()) {
      return;
    }
    await createCampaign({ projectId: this.state.selectedProjectId, goal: goal.trim() });
    this.pushLog(`$ campaign "${goal.trim()}"`);
    await this.refreshSnapshot();
    window.dispatchEvent(new CustomEvent("agent-command:open-project-map"));
  }

  async assignTask(goal: string): Promise<void> {
    if (!this.state.selectedProjectId || !goal.trim()) {
      return;
    }
    const role = this.selectedAgent()?.role ?? this.roleForGoal(goal);
    const node = this.selectedNode();
    const prompt = `${goal.trim()}. Visualize the work as a project-base ${role === "builder" ? "build" : "upgrade"} task.`;
    const agent = await this.spawnForPrompt(role, prompt, node?.id, { autoVerify: role !== "tester" && role !== "reviewer" });
    if (!agent) {
      return;
    }
    this.pushLog(`$ assign ${role} "${goal.trim()}"${node ? ` --site ${node.name}` : ""} --auto-test`);
  }

  async queueQuest(goal: string, role: AgentRole = "scout"): Promise<Mission | null> {
    if (!this.state.selectedProjectId) {
      return null;
    }
    const mission = await createMission(this.state.selectedProjectId, goal, role);
    this.pushLog(`$ quest ${role} "${goal}"`);
    await this.refreshSnapshot();
    return mission;
  }

  proposeRoute(content: string): RouterPlan | null {
    const goal = content.trim();
    if (!goal) {
      return null;
    }
    const project = this.selectedProject();
    if (!this.state.selectedProjectId || !project) {
      return null;
    }
    const node = this.selectedNode();
    if (/^\/?campaign\b/i.test(goal)) {
      const campaignGoal = goal.replace(/^\/?campaign\b/i, "").trim() || goal;
      const plan: RouterPlan = {
        kind: "campaign",
        projectId: project.id,
        projectName: project.name,
        role: "coordinator",
        goal: campaignGoal,
        targetNodeId: node?.id,
        targetLabel: node?.relativePath || node?.name || "whole project",
        permissionMode: this.permissionMode(),
        autoVerify: true,
        expectedEvidence: [
          "Scout lane maps the project and risks.",
          "Builder lane proposes the smallest useful change.",
          "Tester lane verifies behavior.",
          "Reviewer lane prepares approval notes."
        ],
        confirmation: `Campaign for ${project.name}: split into scout, build, test, and review lanes.`
      };
      this.setState({ pendingRoute: plan });
      this.pushLog(`$ plan campaign "${campaignGoal}"`);
      return plan;
    }
    const role = this.roleForGoal(goal);
    const autoVerify = role !== "tester" && role !== "reviewer";
    const plan: RouterPlan = {
      kind: "spawn",
      projectId: project.id,
      projectName: project.name,
      role,
      goal,
      targetNodeId: node?.id,
      targetLabel: node?.relativePath || node?.name || "whole project",
      permissionMode: this.permissionMode(),
      autoVerify,
      expectedEvidence: [
        `${roleName(role)} summary of what was learned or changed.`,
        node ? `Evidence scoped to ${node.kind} ${node.relativePath || node.name}.` : "Evidence scoped to the whole selected project.",
        "Files, commands, risks, and recommended next action."
      ],
      confirmation: `I heard: ${roleName(role)} mission on ${project.name}, target ${node?.relativePath || node?.name || "whole project"}, ${this.permissionMode()} mode${autoVerify ? ", with Tester verification after the unit finishes" : ""}.`
    };
    this.setState({ pendingRoute: plan });
    this.pushLog(`$ plan ${role} "${goal}"`);
    return plan;
  }

  updatePendingRoute(patch: Partial<Pick<RouterPlan, "role" | "goal" | "targetNodeId" | "targetLabel" | "autoVerify">>): void {
    const current = this.state.pendingRoute;
    if (!current) {
      return;
    }
    const hasTargetPatch = Object.prototype.hasOwnProperty.call(patch, "targetNodeId");
    const targetNodeId = hasTargetPatch ? patch.targetNodeId : current.targetNodeId;
    const target = targetNodeId ? this.selectedNodeById(targetNodeId) : null;
    const role = patch.role ?? current.role;
    const targetLabel = patch.targetLabel ?? (target ? target.relativePath || target.name : "whole project");
    const autoVerify = patch.autoVerify ?? current.autoVerify;
    const next: RouterPlan = {
      ...current,
      ...patch,
      role,
      targetNodeId,
      targetLabel,
      autoVerify,
      expectedEvidence: [
        `${roleName(role)} summary of what was learned or changed.`,
        target ? `Evidence scoped to ${target.kind} ${target.relativePath || target.name}.` : "Evidence scoped to the whole selected project.",
        "Files, commands, risks, and recommended next action."
      ],
      confirmation:
        current.kind === "campaign"
          ? `Campaign for ${current.projectName}: split into scout, build, test, and review lanes.`
          : `I heard: ${roleName(role)} mission on ${current.projectName}, target ${targetLabel}, ${current.permissionMode} mode${autoVerify ? ", with Tester verification after the unit finishes" : ""}.`
    };
    this.setState({ pendingRoute: next });
    this.pushLog(`$ route-edit ${role} "${next.goal}"`);
  }

  discardRoute(): void {
    this.setState({ pendingRoute: null });
    this.pushLog("$ route-dismissed");
  }

  async confirmRoute(): Promise<RouterOutcome | null> {
    const plan = this.state.pendingRoute;
    if (!plan) {
      return null;
    }
    if (this.state.selectedProjectId !== plan.projectId) {
      await this.selectProject(plan.projectId);
    }
    this.setState({ pendingRoute: null });
    if (plan.kind === "campaign") {
      await this.launchCampaign(plan.goal);
      return {
        kind: "campaign",
        role: plan.role,
        goal: plan.goal,
        confirmation: "Campaign queued into scout, build, test, and review lanes."
      };
    }
    await sendChat(plan.projectId, plan.goal);
    const agent = await this.spawnForPrompt(
      plan.role,
      `${plan.goal}. Run in ${plan.permissionMode} mode and prepare a review bundle with evidence.`,
      plan.targetNodeId,
      { autoVerify: plan.autoVerify }
    );
    return {
      kind: agent ? "spawn" : "queue",
      role: plan.role,
      goal: plan.goal,
      confirmation: agent
        ? `Queued ${roleName(plan.role)} ${agent.name} in ${plan.permissionMode} mode${plan.autoVerify ? " with an automatic Tester follow-up" : ""}.`
        : `Queued a ${roleName(plan.role)} mission in ${plan.permissionMode} mode.`
    };
  }

  async chat(content: string): Promise<RouterOutcome | null> {
    const plan = this.proposeRoute(content);
    if (!plan) {
      return null;
    }
    return this.confirmRoute();
  }

  private roleForGoal(goal: string): AgentRole {
    if (/^(what|where|who|why|how|tell me|show me)\b/i.test(goal) || /\b(looking at|can you see|what are we)\b/i.test(goal)) {
      return "scout";
    }
    if (/\b(test|qa|verify|validate|check)\b/i.test(goal)) {
      return "tester";
    }
    if (/\b(review|approve|audit|inspect diff)\b/i.test(goal)) {
      return "reviewer";
    }
    if (/\b(scan|scout|map|explore|research|inspect)\b/i.test(goal)) {
      return "scout";
    }
    if (/\b(maintain|cleanup|refactor|docs?|stale)\b/i.test(goal)) {
      return "maintainer";
    }
    return "builder";
  }

  async approve(reviewId: string): Promise<void> {
    await approveReview(reviewId);
    this.pushLog(`$ approve-review ${reviewId}`);
    await this.refreshSnapshot();
  }

  async cancelMission(missionId: string): Promise<void> {
    await cancelMission(missionId);
    this.pushLog(`$ cancel-mission ${missionId}`);
    await this.refreshSnapshot();
  }

  async retryMission(missionId: string): Promise<void> {
    const agent = await retryMission(missionId);
    this.selectAgent(agent.id);
    this.pushLog(`$ retry-mission ${missionId}`);
    await this.refreshSnapshot();
    window.dispatchEvent(new CustomEvent("agent-command:open-project-map"));
  }

  async followUpMission(missionId: string, role: AgentRole): Promise<void> {
    const mission = this.state.snapshot?.missions.find((candidate) => candidate.id === missionId);
    if (!mission) {
      return;
    }
    const prompt = `Follow up on "${mission.goal}" from ${mission.title}. Prepare evidence and next steps.`;
    const agent = await this.spawnForPrompt(role, prompt);
    if (agent) {
      this.pushLog(`$ follow-up ${role} --mission ${missionId}`);
    }
  }

  async followUpReview(reviewId: string, role: AgentRole, goal: string): Promise<void> {
    const agent = await createReviewFollowUp(reviewId, role, goal);
    this.selectAgent(agent.id);
    this.pushLog(`$ review-follow-up ${role} ${reviewId}`);
    await this.refreshSnapshot();
    window.dispatchEvent(new CustomEvent("agent-command:open-project-map"));
  }

  async toggleAutonomous(): Promise<void> {
    if (!this.state.selectedProjectId) {
      return;
    }
    if (this.readOnlyLocked()) {
      this.pushLog("$ read-only lock active");
      await setPermission(this.state.selectedProjectId, "read-only", false);
      await this.refreshSnapshot();
      return;
    }
    const nextEnabled = !this.autonomousEnabled();
    await setPermission(this.state.selectedProjectId, nextEnabled ? "workspace-write" : "read-only", nextEnabled);
    this.pushLog(nextEnabled ? "$ permission workspace-write" : "$ permission read-only");
    await this.refreshSnapshot();
  }

  async toggleFullPower(): Promise<void> {
    if (this.readOnlyLocked()) {
      this.pushLog("$ full-power blocked: read-only lock active");
      return;
    }
    if (!this.state.selectedProjectId || !this.fullPowerAvailable()) {
      this.pushLog("$ full-power blocked: AGENT_COMMAND_ALLOW_FULL_POWER is not set");
      return;
    }
    const isFull = this.permissionMode() === "full-power";
    await setPermission(this.state.selectedProjectId, isFull ? "workspace-write" : "full-power", true);
    this.pushLog(isFull ? "$ permission workspace-write" : "$ permission full-power");
    await this.refreshSnapshot();
  }

  cycleAttention(direction: 1 | -1): void {
    const agents = this.state.snapshot?.agents.filter((agent) => attentionStatuses.includes(agent.status)) ?? [];
    if (!agents.length) {
      this.pushLog("$ cycle-attention: no blocked or review-needed agents");
      return;
    }
    const currentIndex = agents.findIndex((agent) => agent.id === this.state.selectedAgentId);
    const nextIndex = currentIndex < 0 ? 0 : (currentIndex + direction + agents.length) % agents.length;
    void this.focusAgent(agents[nextIndex].id);
  }

  selectControlGroup(index: number): void {
    const agentId = this.state.controlGroups[index];
    if (agentId) {
      void this.focusAgent(agentId);
    }
  }

  assignControlGroup(index: number): void {
    if (!this.state.selectedAgentId) {
      return;
    }
    this.setState({
      controlGroups: {
        ...this.state.controlGroups,
        [index]: this.state.selectedAgentId
      }
    });
    this.pushLog(`$ bind-control-group ${index}`);
  }

  private async handleEvent(event: CommandEvent): Promise<void> {
    if (event.id !== "snapshot") {
      this.pushLog(`event:${event.type}`);
    }
    this.dispatchEvent(new CustomEvent("event", { detail: event }));
    await this.refreshSnapshot();
  }
}

export const commandStore = new ClientStore();
