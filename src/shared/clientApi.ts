import type {
  AgentRole,
  AgentUnit,
  BoardReport,
  Campaign,
  ChatMessage,
  CommandEvent,
  CreateCampaignRequest,
  Mission,
  PermissionGrant,
  PermissionMode,
  ProjectMap,
  ProjectSector,
  ReviewBundle,
  Snapshot,
  WorkspaceImportPreview,
  WorkspaceImportResult
} from "./types";

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    }
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `Request failed: ${response.status}`);
  }
  return data;
}

export async function fetchProjects(): Promise<{ projects: ProjectSector[]; snapshot: Snapshot }> {
  return json("/api/projects");
}

export async function importWorkspaceFolder(rootPath: string): Promise<{ result: WorkspaceImportResult; projects: ProjectSector[]; snapshot: Snapshot }> {
  return json("/api/workspaces/import", {
    method: "POST",
    body: JSON.stringify({ rootPath })
  });
}

export async function previewWorkspaceFolder(rootPath: string): Promise<{ preview: WorkspaceImportPreview }> {
  return json("/api/workspaces/preview", {
    method: "POST",
    body: JSON.stringify({ rootPath })
  });
}

export async function loadDemoWorkspace(): Promise<{ result: WorkspaceImportResult; projects: ProjectSector[]; snapshot: Snapshot }> {
  return json("/api/demo/workspace", {
    method: "POST"
  });
}

export async function fetchSnapshot(): Promise<Snapshot> {
  return json("/api/agents");
}

export async function fetchProjectMap(projectId: string): Promise<ProjectMap> {
  const data = await json<{ map: ProjectMap }>(`/api/projects/${encodeURIComponent(projectId)}/map`);
  return data.map;
}

export async function createBoardReport(projectId: string): Promise<BoardReport> {
  const data = await json<{ report: BoardReport }>(`/api/projects/${encodeURIComponent(projectId)}/board-report`, {
    method: "POST"
  });
  return data.report;
}

export async function spawnAgent(
  projectId: string,
  role: AgentRole,
  prompt: string,
  targetNodeId?: string,
  options: { autoVerify?: boolean } = {}
): Promise<AgentUnit> {
  const data = await json<{ agent: AgentUnit }>("/api/agents/spawn", {
    method: "POST",
    body: JSON.stringify({ projectId, role, prompt, targetNodeId, autoVerify: options.autoVerify })
  });
  return data.agent;
}

export async function spawnReadOnlyScout(projectId: string, targetNodeId?: string): Promise<AgentUnit> {
  const data = await json<{ agent: AgentUnit }>("/api/agents/read-only-scout", {
    method: "POST",
    body: JSON.stringify({ projectId, targetNodeId })
  });
  return data.agent;
}

export async function createMission(projectId: string, goal: string, role: AgentRole = "scout"): Promise<Mission> {
  const data = await json<{ mission: Mission }>("/api/missions", {
    method: "POST",
    body: JSON.stringify({ projectId, goal, role })
  });
  return data.mission;
}

export async function cancelMission(missionId: string): Promise<Mission> {
  const data = await json<{ mission: Mission }>(`/api/missions/${encodeURIComponent(missionId)}/cancel`, {
    method: "POST"
  });
  return data.mission;
}

export async function retryMission(missionId: string): Promise<AgentUnit> {
  const data = await json<{ agent: AgentUnit }>(`/api/missions/${encodeURIComponent(missionId)}/retry`, {
    method: "POST"
  });
  return data.agent;
}

export async function createCampaign(request: CreateCampaignRequest): Promise<Campaign> {
  const data = await json<{ campaign: Campaign }>("/api/campaigns", {
    method: "POST",
    body: JSON.stringify(request)
  });
  return data.campaign;
}

export async function approveReview(reviewId: string): Promise<ReviewBundle> {
  const data = await json<{ review: ReviewBundle }>(`/api/reviews/${encodeURIComponent(reviewId)}/approve`, {
    method: "POST"
  });
  return data.review;
}

export async function createReviewFollowUp(reviewId: string, role: AgentRole, goal: string): Promise<AgentUnit> {
  const data = await json<{ agent: AgentUnit }>(`/api/reviews/${encodeURIComponent(reviewId)}/follow-up`, {
    method: "POST",
    body: JSON.stringify({ role, goal })
  });
  return data.agent;
}

export async function setPermission(projectId: string, mode: PermissionMode, autonomousEnabled: boolean): Promise<PermissionGrant> {
  const data = await json<{ permission: PermissionGrant }>("/api/permissions/autonomous-mode", {
    method: "POST",
    body: JSON.stringify({ projectId, mode, autonomousEnabled })
  });
  return data.permission;
}

export async function sendChat(projectId: string | null, content: string): Promise<ChatMessage> {
  const data = await json<{ message: ChatMessage }>("/api/chat", {
    method: "POST",
    body: JSON.stringify({ projectId, content, author: "Commander" })
  });
  return data.message;
}

export async function resetDevState(): Promise<Snapshot> {
  const data = await json<{ snapshot: Snapshot }>("/api/dev/reset", {
    method: "POST"
  });
  return data.snapshot;
}

export function connectEvents(onEvent: (event: CommandEvent) => void): WebSocket {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(`${protocol}//${window.location.host}/events`);
  socket.addEventListener("open", () => {
    socket.send(
      JSON.stringify({
        type: "presence",
        name: `Commander ${Math.floor(Math.random() * 90 + 10)}`
      })
    );
  });
  socket.addEventListener("message", (message) => {
    try {
      onEvent(JSON.parse(String(message.data)) as CommandEvent);
    } catch {
      // Ignore malformed local events.
    }
  });
  return socket;
}
