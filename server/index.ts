import http from "node:http";
import { URL } from "node:url";
import { WebSocketServer } from "ws";

import { agentRoles } from "../src/shared/types";
import type { AgentRole, CommandEvent, PermissionMode } from "../src/shared/types";
import { AgentCommandService } from "./service";

const port = Number.parseInt(process.env.AGENT_COMMAND_SERVICE_PORT ?? "3228", 10);
const sockets = new Set<import("ws").WebSocket>();

function sendJson(response: http.ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  response.end(JSON.stringify(body));
}

function broadcast(event: CommandEvent): void {
  const payload = JSON.stringify(event);
  for (const socket of sockets) {
    if (socket.readyState === socket.OPEN) {
      socket.send(payload);
    }
  }
}

async function readJson(request: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function parseRole(value: unknown, fallback: AgentRole = "scout"): AgentRole {
  return typeof value === "string" && agentRoles.includes(value as AgentRole) ? (value as AgentRole) : fallback;
}

function parsePermissionMode(value: unknown): PermissionMode {
  if (value === "workspace-write" || value === "full-power") {
    return value;
  }
  return "read-only";
}

const service = new AgentCommandService({
  cwd: process.cwd(),
  onEvent: broadcast
});
await service.init();

const server = http.createServer(async (request, response) => {
  try {
    if (!request.url) {
      sendJson(response, 404, { error: "Not found" });
      return;
    }
    if (request.method === "OPTIONS") {
      sendJson(response, 204, {});
      return;
    }

    const url = new URL(request.url, `http://${request.headers.host ?? "127.0.0.1"}`);
    const parts = url.pathname.split("/").filter(Boolean);

    if (request.method === "GET" && url.pathname === "/api/projects") {
      sendJson(response, 200, { projects: service.getProjects(), snapshot: service.getSnapshot() });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/workspaces/import") {
      const body = await readJson(request);
      const result = await service.importWorkspaceFolder(String(body.rootPath ?? ""));
      sendJson(response, 200, { result, projects: service.getProjects(), snapshot: service.getSnapshot() });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/workspaces/preview") {
      const body = await readJson(request);
      const preview = await service.previewWorkspaceFolder(String(body.rootPath ?? ""));
      sendJson(response, 200, { preview });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/demo/workspace") {
      const result = await service.loadDemoWorkspace();
      sendJson(response, 200, { result, projects: service.getProjects(), snapshot: service.getSnapshot() });
      return;
    }

    if (request.method === "GET" && parts[0] === "api" && parts[1] === "projects" && parts[3] === "map") {
      const map = await service.getProjectMap(decodeURIComponent(parts[2]));
      sendJson(response, 200, { map });
      return;
    }

    if (request.method === "POST" && parts[0] === "api" && parts[1] === "projects" && parts[3] === "board-report") {
      const report = await service.createBoardReport(decodeURIComponent(parts[2]));
      sendJson(response, 200, { report });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/agents") {
      sendJson(response, 200, service.getSnapshot());
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/agents/spawn") {
      const body = await readJson(request);
      const agent = await service.spawnAgent({
        projectId: String(body.projectId ?? ""),
        role: parseRole(body.role),
        prompt: String(body.prompt ?? ""),
        targetNodeId: typeof body.targetNodeId === "string" ? body.targetNodeId : undefined,
        provider: body.provider === "codex" ? "codex" : body.provider === "fake" ? "fake" : undefined,
        autoVerify: Boolean(body.autoVerify)
      });
      sendJson(response, 200, { agent });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/agents/read-only-scout") {
      const body = await readJson(request);
      const agent = await service.spawnReadOnlyScout({
        projectId: String(body.projectId ?? ""),
        targetNodeId: typeof body.targetNodeId === "string" ? body.targetNodeId : undefined
      });
      sendJson(response, 200, { agent });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/missions") {
      const body = await readJson(request);
      const mission = await service.createMission({
        projectId: String(body.projectId ?? ""),
        title: typeof body.title === "string" ? body.title : undefined,
        goal: String(body.goal ?? ""),
        role: typeof body.role === "string" ? parseRole(body.role) : undefined
      });
      sendJson(response, 200, { mission });
      return;
    }

    if (request.method === "POST" && parts[0] === "api" && parts[1] === "missions" && parts[3] === "cancel") {
      const mission = await service.cancelMission(decodeURIComponent(parts[2]));
      sendJson(response, 200, { mission });
      return;
    }

    if (request.method === "POST" && parts[0] === "api" && parts[1] === "missions" && parts[3] === "retry") {
      const agent = await service.retryMission(decodeURIComponent(parts[2]));
      sendJson(response, 200, { agent });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/campaigns") {
      const body = await readJson(request);
      const campaign = await service.createCampaign({
        projectId: String(body.projectId ?? ""),
        title: typeof body.title === "string" ? body.title : undefined,
        goal: String(body.goal ?? "")
      });
      sendJson(response, 200, { campaign });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/reviews") {
      sendJson(response, 200, { reviews: service.getSnapshot().reviews });
      return;
    }

    if (request.method === "POST" && parts[0] === "api" && parts[1] === "reviews" && parts[3] === "approve") {
      const review = await service.approveReview(decodeURIComponent(parts[2]));
      sendJson(response, 200, { review });
      return;
    }

    if (request.method === "POST" && parts[0] === "api" && parts[1] === "reviews" && parts[3] === "follow-up") {
      const body = await readJson(request);
      const agent = await service.createReviewFollowUp(decodeURIComponent(parts[2]), parseRole(body.role), String(body.goal ?? ""));
      sendJson(response, 200, { agent });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/permissions/autonomous-mode") {
      const body = await readJson(request);
      const permission = await service.setPermission({
        projectId: String(body.projectId ?? ""),
        mode: parsePermissionMode(body.mode),
        autonomousEnabled: Boolean(body.autonomousEnabled)
      });
      sendJson(response, 200, { permission });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/chat") {
      const body = await readJson(request);
      const message = await service.addChat({
        projectId: typeof body.projectId === "string" ? body.projectId : null,
        author: typeof body.author === "string" ? body.author : "Commander",
        role: "commander",
        content: String(body.content ?? "")
      });
      sendJson(response, 200, { message });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/dev/reset") {
      const snapshot = await service.resetSession();
      sendJson(response, 200, { snapshot });
      return;
    }

    sendJson(response, 404, { error: "Not found" });
  } catch (error) {
    sendJson(response, 400, { error: error instanceof Error ? error.message : "Request failed" });
  }
});

const wss = new WebSocketServer({ server, path: "/events" });
wss.on("connection", (socket) => {
  sockets.add(socket);
  socket.send(JSON.stringify({ id: "snapshot", type: "project.updated", createdAt: new Date().toISOString(), payload: { snapshot: service.getSnapshot() } }));
  socket.on("message", (raw) => {
    try {
      const parsed = JSON.parse(String(raw)) as { type?: string; name?: string };
      if (parsed.type === "presence") {
        // Presence is local browser-tab bookkeeping, not command chat.
      }
    } catch {
      // Presence pings are best-effort.
    }
  });
  socket.on("close", () => sockets.delete(socket));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Agent Command service listening on http://127.0.0.1:${port}`);
});
