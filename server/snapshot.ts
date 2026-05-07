import type {
  AgentJob,
  AgentUnit,
  Campaign,
  ChatMessage,
  CommandEvent,
  HeatmapCell,
  Mission,
  PermissionGrant,
  ProjectSector,
  ReviewBundle,
  Snapshot
} from "../src/shared/types";

export type MutableSnapshot = Snapshot;

function defaultSnapshot(projects: ProjectSector[], fullPowerAvailable: boolean): Snapshot {
  return {
    projects,
    agents: [],
    missions: [],
    campaigns: [],
    jobs: [],
    reviews: [],
    permissions: projects.map((project) => ({
      projectId: project.id,
      mode: "read-only",
      autonomousEnabled: false,
      fullPowerAllowed: fullPowerAvailable,
      updatedAt: new Date(0).toISOString()
    })),
    heatmap: [],
    chat: [],
    fullPowerAvailable,
    readOnlyLocked: false
  };
}

function upsertById<T extends { id: string }>(items: T[], next: T): T[] {
  const index = items.findIndex((item) => item.id === next.id);
  if (index < 0) {
    return [...items, next];
  }
  return [...items.slice(0, index), next, ...items.slice(index + 1)];
}

function upsertLifecycle<T extends { id: string; status: string }>(items: T[], next: T): T[] {
  const index = items.findIndex((item) => item.id === next.id);
  if (index < 0) {
    return [...items, next];
  }
  if (items[index].status === "cancelled" && next.status !== "cancelled") {
    return items;
  }
  return [...items.slice(0, index), next, ...items.slice(index + 1)];
}

function upsertPermission(items: PermissionGrant[], next: PermissionGrant): PermissionGrant[] {
  const index = items.findIndex((item) => item.projectId === next.projectId);
  if (index < 0) {
    return [...items, next];
  }
  return [...items.slice(0, index), next, ...items.slice(index + 1)];
}

function upsertHeat(items: HeatmapCell[], next: HeatmapCell): HeatmapCell[] {
  const index = items.findIndex((item) => item.projectId === next.projectId && item.relativePath === next.relativePath);
  if (index < 0) {
    return [...items, next];
  }
  return [...items.slice(0, index), next, ...items.slice(index + 1)];
}

export function replayEvents(projects: ProjectSector[], events: CommandEvent[], fullPowerAvailable: boolean): Snapshot {
  let snapshot = defaultSnapshot(projects, fullPowerAvailable);

  for (const event of events) {
    if (event.type === "agent.spawned" || event.type === "agent.status") {
      snapshot = {
        ...snapshot,
        agents: upsertLifecycle(snapshot.agents, event.payload.agent as AgentUnit)
      };
    } else if (event.type === "mission.updated") {
      snapshot = {
        ...snapshot,
        missions: upsertLifecycle(snapshot.missions, event.payload.mission as Mission)
      };
      if (event.payload.campaign) {
        snapshot = {
          ...snapshot,
          campaigns: upsertById(snapshot.campaigns, event.payload.campaign as Campaign)
        };
      }
      if (event.payload.job) {
        snapshot = {
          ...snapshot,
          jobs: upsertLifecycle(snapshot.jobs, event.payload.job as AgentJob)
        };
      }
    } else if (event.type === "review.created") {
      snapshot = {
        ...snapshot,
        reviews: upsertById(snapshot.reviews, event.payload.review as ReviewBundle)
      };
    } else if (event.type === "review.approved") {
      snapshot = {
        ...snapshot,
        reviews: upsertById(snapshot.reviews, event.payload.review as ReviewBundle)
      };
    } else if (event.type === "permission.changed") {
      snapshot = {
        ...snapshot,
        permissions: upsertPermission(snapshot.permissions, event.payload.permission as PermissionGrant)
      };
    } else if (event.type === "heatmap.updated") {
      snapshot = {
        ...snapshot,
        heatmap: upsertHeat(snapshot.heatmap, event.payload.cell as HeatmapCell)
      };
    } else if (event.type === "chat.message") {
      snapshot = {
        ...snapshot,
        chat: upsertById(snapshot.chat, event.payload.message as ChatMessage).slice(-80)
      };
    }
  }

  return snapshot;
}
