import { describe, expect, test } from "vitest";

import type { CommandEvent, ProjectSector } from "../src/shared/types";
import { replayEvents } from "../server/snapshot";

const projects: ProjectSector[] = [
  {
    id: "demo",
    name: "Demo",
    status: "active",
    purpose: "Demo project",
    path: ".",
    tags: [],
    x: 0.5,
    y: 0.5,
    tone: "cyan"
  }
];

function event(type: CommandEvent["type"], payload: Record<string, unknown>): CommandEvent {
  return {
    id: `evt-${type}`,
    type,
    createdAt: "2026-05-05T00:00:00.000Z",
    payload
  };
}

describe("event replay", () => {
  test("replays agents, missions, reviews, permissions, and heatmap", () => {
    const snapshot = replayEvents(
      projects,
      [
        event("agent.spawned", {
          agent: {
            id: "agent-1",
            name: "Vector 01",
            role: "scout",
            status: "queued",
            projectId: "demo",
            missionId: "mission-1",
            nodeId: null,
            x: 0.1,
            y: 0.1,
            controlGroup: null,
            lastMessage: "Queued",
            createdAt: "now",
            updatedAt: "now"
          }
        }),
        event("agent.status", {
          agent: {
            id: "agent-1",
            name: "Vector 01",
            role: "scout",
            status: "needs_review",
            projectId: "demo",
            missionId: "mission-1",
            nodeId: "node-1",
            x: 0.5,
            y: 0.5,
            controlGroup: null,
            lastMessage: "Ready",
            createdAt: "now",
            updatedAt: "later"
          }
        }),
        event("heatmap.updated", {
          cell: {
            projectId: "demo",
            nodeId: "node-1",
            relativePath: "src",
            heat: 1,
            agentIds: ["agent-1"],
            updatedAt: "later"
          }
        })
      ],
      false
    );

    expect(snapshot.agents).toHaveLength(1);
    expect(snapshot.agents[0].status).toBe("needs_review");
    expect(snapshot.heatmap[0].relativePath).toBe("src");
    expect(snapshot.permissions[0].mode).toBe("read-only");
  });
});
