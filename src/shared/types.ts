export type AgentRole = "scout" | "builder" | "tester" | "reviewer" | "maintainer" | "coordinator";

export type AgentStatus = "idle" | "queued" | "running" | "blocked" | "needs_review" | "reviewed" | "failed" | "cancelled";

export type PermissionMode = "read-only" | "workspace-write" | "full-power";

export type WorkspaceNodeKind = "directory" | "file" | "building" | "worktree";

export type CommandEventType =
  | "project.updated"
  | "agent.spawned"
  | "agent.status"
  | "mission.updated"
  | "review.created"
  | "review.approved"
  | "heatmap.updated"
  | "chat.message"
  | "permission.changed";

export type ProjectSector = {
  id: string;
  name: string;
  status: string;
  purpose: string;
  path: string;
  tags: string[];
  x: number;
  y: number;
  tone: string;
};

export type WorkspaceImportResult = {
  rootPath: string;
  addedProjects: ProjectSector[];
  availableProjects: ProjectSector[];
  totalProjects: number;
};

export type WorkspaceImportPreview = {
  rootPath: string;
  availableProjects: ProjectSector[];
  newProjectCount: number;
  alreadyImportedCount: number;
  totalProjectsAfterImport: number;
};

export type WorkspaceNode = {
  id: string;
  projectId: string;
  name: string;
  relativePath: string;
  kind: WorkspaceNodeKind;
  x: number;
  y: number;
  size: number;
  heat: number;
  agentIds: string[];
  touchedBy: string[];
};

export type HeatmapCell = {
  projectId: string;
  nodeId: string;
  relativePath: string;
  heat: number;
  agentIds: string[];
  updatedAt: string;
};

export type GitSummary = {
  branch: string;
  changedFiles: number;
  added: number;
  modified: number;
  deleted: number;
  untracked: number;
};

export type ProjectMap = {
  project: ProjectSector;
  nodes: WorkspaceNode[];
  buildings: WorkspaceNode[];
  collisions: CollisionWarning[];
  git: GitSummary;
};

export type AgentUnit = {
  id: string;
  name: string;
  role: AgentRole;
  status: AgentStatus;
  projectId: string;
  missionId: string | null;
  nodeId: string | null;
  x: number;
  y: number;
  controlGroup: number | null;
  lastMessage: string;
  createdAt: string;
  updatedAt: string;
};

export type Mission = {
  id: string;
  projectId: string;
  title: string;
  goal: string;
  role: AgentRole;
  status: AgentStatus;
  agentId: string | null;
  campaignId: string | null;
  parentMissionId?: string | null;
  targetNodeId?: string | null;
  targetLabel?: string | null;
  targetPath?: string | null;
  expectedEvidence?: string[];
  autoVerify?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Campaign = {
  id: string;
  projectId: string;
  title: string;
  goal: string;
  missionIds: string[];
  status: AgentStatus;
  createdAt: string;
  updatedAt: string;
};

export type AgentJob = {
  id: string;
  agentId: string;
  missionId: string;
  provider: "fake" | "codex";
  permissionMode: PermissionMode;
  status: AgentStatus;
  command: string[];
  startedAt: string | null;
  completedAt: string | null;
};

export type ReviewBundle = {
  id: string;
  projectId: string;
  agentId: string;
  missionId: string;
  title: string;
  summary: string;
  touchedFiles: string[];
  diffSummary: string;
  commandOutput: string;
  commandsRun?: string[];
  evidence?: string[];
  expectedEvidence?: string[];
  risks?: string[];
  suggestedNextAction?: string;
  screenshots: string[];
  status: "pending" | "approved" | "ignored";
  createdAt: string;
  reviewedAt: string | null;
};

export type BoardReport = {
  projectId: string;
  title: string;
  summary: string;
  bullets: string[];
  nextActions: string[];
  createdAt: string;
};

export type PermissionGrant = {
  projectId: string;
  mode: PermissionMode;
  autonomousEnabled: boolean;
  fullPowerAllowed: boolean;
  updatedAt: string;
};

export type ChatMessage = {
  id: string;
  projectId: string | null;
  author: string;
  role: "commander" | "assistant" | "system" | "agent";
  content: string;
  createdAt: string;
};

export type CollisionWarning = {
  projectId: string;
  relativePath: string;
  agentIds: string[];
  severity: "info" | "warning" | "danger";
  message: string;
};

export type CommandEvent = {
  id: string;
  type: CommandEventType;
  createdAt: string;
  payload: Record<string, unknown>;
};

export type Snapshot = {
  projects: ProjectSector[];
  agents: AgentUnit[];
  missions: Mission[];
  campaigns: Campaign[];
  jobs: AgentJob[];
  reviews: ReviewBundle[];
  permissions: PermissionGrant[];
  heatmap: HeatmapCell[];
  chat: ChatMessage[];
  fullPowerAvailable: boolean;
  readOnlyLocked: boolean;
};

export type SpawnAgentRequest = {
  projectId: string;
  role: AgentRole;
  prompt: string;
  targetNodeId?: string;
  provider?: "fake" | "codex";
  permissionMode?: PermissionMode;
  autoVerify?: boolean;
  parentMissionId?: string;
  expectedEvidence?: string[];
};

export type CreateMissionRequest = {
  projectId: string;
  title?: string;
  goal: string;
  role?: AgentRole;
};

export type CreateCampaignRequest = {
  projectId: string;
  title?: string;
  goal: string;
};

export type ReviewFollowUpRequest = {
  role: AgentRole;
  goal: string;
};

export type PermissionRequest = {
  projectId: string;
  mode: PermissionMode;
  autonomousEnabled: boolean;
};

export type ImportWorkspaceRequest = {
  rootPath: string;
};

export const agentRoles: AgentRole[] = ["scout", "builder", "tester", "reviewer", "maintainer", "coordinator"];

export const attentionStatuses: AgentStatus[] = ["blocked", "needs_review", "failed"];
