import type { AgentRole, AgentUnit, Mission, ProjectMap, ReviewBundle } from "../src/shared/types";
import { makeId, nowIso } from "./ids";

export function roleLabel(role: AgentRole): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export function createAgentName(role: AgentRole, existingCount: number): string {
  const callsigns: Record<AgentRole, string[]> = {
    scout: ["Vector", "Lumen", "Echo"],
    builder: ["Forge", "Kepler", "Patch"],
    tester: ["Gauge", "Beacon", "Trace"],
    reviewer: ["Prism", "Harbor", "Lint"],
    maintainer: ["Atlas", "Mender", "Anchor"],
    coordinator: ["Relay", "Cobalt", "Vega"]
  };
  const pool = callsigns[role];
  return `${pool[existingCount % pool.length]} ${String(existingCount + 1).padStart(2, "0")}`;
}

export function chooseTargetNode(projectMap: ProjectMap, role: AgentRole): ProjectMap["nodes"][number] | null {
  if (projectMap.nodes.length === 0) {
    return null;
  }
  const directory = projectMap.nodes.find((node) => node.kind === "directory");
  const file = projectMap.nodes.find((node) => node.kind === "file");
  if (role === "tester" || role === "reviewer") {
    return file ?? directory ?? projectMap.nodes[0];
  }
  return directory ?? file ?? projectMap.nodes[0];
}

export function createReviewBundle({
  agent,
  mission,
  touchedFiles,
  summary,
  diffSummary,
  commandOutput,
  commandsRun,
  evidence,
  risks,
  suggestedNextAction
}: {
  agent: AgentUnit;
  mission: Mission;
  touchedFiles: string[];
  summary?: string;
  diffSummary?: string;
  commandOutput?: string;
  commandsRun?: string[];
  evidence?: string[];
  risks?: string[];
  suggestedNextAction?: string;
}): ReviewBundle {
  const role = roleLabel(agent.role);
  const defaultEvidence = touchedFiles.length
    ? touchedFiles.map((file) => `${role} inspected ${file}`)
    : [`${role} inspected the available project map`];
  const defaultRisks = [
    "Fake provider did not modify files.",
    touchedFiles.length ? "Treat touched files as focus areas, not confirmed diffs." : "No file target was available for this pass."
  ];
  return {
    id: makeId("review"),
    projectId: mission.projectId,
    agentId: agent.id,
    missionId: mission.id,
    title: `${role} bundle: ${mission.title}`,
    summary:
      summary ??
      `${agent.name} completed a fake-provider ${agent.role} pass for "${mission.goal}". The bundle is evidence-only and ready for commander review.`,
    touchedFiles,
    diffSummary:
      diffSummary ??
      (touchedFiles.length
        ? `Evidence gathered around ${touchedFiles.join(", ")}. No file writes were performed by the fake provider.`
        : "No project files were available, so the bundle contains only mission notes."),
    commandOutput:
      commandOutput ??
      [
        `$ agent-command fake-provider --role ${agent.role}`,
        "mode: read-only simulation",
        mission.targetLabel ? `target: ${mission.targetLabel}` : "target: auto",
        mission.expectedEvidence?.length ? `expected evidence: ${mission.expectedEvidence.join(" | ")}` : "expected evidence: standard review bundle",
        "scouting project map...",
        "checking collision lanes...",
        "writing candidate review bundle...",
        "status: needs_review"
      ].join("\n"),
    commandsRun: commandsRun ?? [`agent-command fake-provider --role ${agent.role}`],
    evidence: evidence ?? defaultEvidence,
    expectedEvidence: mission.expectedEvidence,
    risks: risks ?? defaultRisks,
    suggestedNextAction:
      suggestedNextAction ??
      (agent.role === "tester"
        ? "Open the evidence, then run a real verification command when ready."
        : agent.role === "scout"
          ? "Use this orientation to assign one small Builder or Tester task."
          : "Inspect the bundle and either approve it or send a focused follow-up."),
    screenshots: [],
    status: "pending",
    createdAt: nowIso(),
    reviewedAt: null
  };
}
