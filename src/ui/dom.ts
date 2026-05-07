import { commandStore, type RouterOutcome, type RouterPlan } from "../game/clientStore";
import { generatedCommandIconUrls, generatedPortraitUrls } from "../game/generatedAssets";
import { agentRoles, type AgentJob, type AgentRole, type AgentStatus, type AgentUnit, type BoardReport, type ChatMessage, type CommandEvent, type Mission, type ReviewBundle, type WorkspaceImportPreview, type WorkspaceNode } from "../shared/types";

type SpeechRecognitionResultLike = ArrayLike<{ transcript: string }> & {
  isFinal?: boolean;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { resultIndex?: number; results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const $ = <T extends HTMLElement>(selector: string): T => {
  const node = document.querySelector<T>(selector);
  if (!node) {
    throw new Error(`Missing DOM node ${selector}`);
  }
  return node;
};

const elements = {
  sectorTitle: $("#sector-title"),
  agentCount: $("#agent-count"),
  missionCount: $("#mission-count"),
  reviewCount: $("#review-count"),
  boardReportOverlay: $("#board-report-overlay"),
  rosterList: $("#roster-list"),
  missionList: $("#mission-list"),
  chatLog: $("#chat-log"),
  commsConfirmation: $("#comms-confirmation"),
  importSummary: $("#import-summary"),
  importResult: $("#import-result"),
  fileSummary: $("#file-summary"),
  fileList: $("#file-list"),
  gitSummary: $("#git-summary"),
  terminalOutput: $("#terminal-output"),
  reviewList: $("#review-list"),
  selectedDetails: $("#selected-details"),
  selectedReadout: $("#selected-readout"),
  autonomousToggle: $("#autonomous-toggle") as HTMLButtonElement,
  fullPowerToggle: $("#full-power-toggle") as HTMLButtonElement,
  campaignForm: $("#campaign-form") as HTMLFormElement,
  campaignInput: $("#campaign-input") as HTMLInputElement,
  chatForm: $("#chat-form") as HTMLFormElement,
  chatInput: $("#chat-input") as HTMLInputElement,
  workspaceImportForm: $("#workspace-import-form") as HTMLFormElement,
  workspaceImportInput: $("#workspace-import-input") as HTMLInputElement,
  demoWorkspaceButton: $("#demo-workspace-button") as HTMLButtonElement,
  voiceButton: $("#voice-button") as HTMLButtonElement,
  deckVoiceButton: $("#deck-voice-button") as HTMLButtonElement,
  voiceConsole: $("#voice-console"),
  commsStatus: $("#comms-status"),
  commsDetail: $("#comms-detail"),
  commsLast: $("#comms-last"),
  selectedBoardReport: $("#selected-board-report") as HTMLButtonElement,
  selectedReadOnlyScout: $("#selected-readonly-scout") as HTMLButtonElement,
  terminalReadOnlyScout: $("#terminal-readonly-scout") as HTMLButtonElement,
  devResetButton: $("#dev-reset-button") as HTMLButtonElement,
  chatBoardReport: $("#chat-board-report") as HTMLButtonElement,
  starmapButton: $("#starmap-button") as HTMLButtonElement
};

const htmlEscapes: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "\"": "&quot;",
  "'": "&#39;"
};

function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (char) => htmlEscapes[char]);
}

function statusClass(status: AgentStatus): string {
  if (status === "needs_review" || status === "blocked") {
    return "tone-warning";
  }
  if (status === "failed") {
    return "tone-danger";
  }
  if (status === "running") {
    return "tone-active";
  }
  if (status === "reviewed") {
    return "tone-success";
  }
  return "tone-muted";
}

function roleIcon(role: AgentRole): string {
  return {
    scout: "◇",
    builder: "▣",
    tester: "△",
    reviewer: "◌",
    maintainer: "⬡",
    coordinator: "◎"
  }[role];
}

function missionLabel(mission: Mission): string {
  return `${mission.title} · ${mission.status.replace(/_/g, " ")}`;
}

function statusText(status: AgentStatus): string {
  return status.replace(/_/g, " ");
}

function formatTime(value: string | null): string {
  if (!value) {
    return "not started";
  }
  return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function isPresenceNoise(message: ChatMessage): boolean {
  return message.role === "system" && /^Commander \d+ joined the command net\.$/.test(message.content);
}

function chatAuthor(message: ChatMessage): string {
  if (message.role === "commander") {
    return "You";
  }
  if (message.author === "Command Assistant") {
    return "Comms Router";
  }
  return message.author;
}

function roleName(role: AgentRole): string {
  return role[0].toUpperCase() + role.slice(1);
}

function displayProjectName(project: { name: string } | null | undefined, fallback = "Project Starmap"): string {
  if (!project) {
    return fallback;
  }
  return project.name.trim().toLowerCase() === "agent command" ? "Agent Command" : project.name;
}

function portraitStyle(role: AgentRole | "comms"): string {
  return `background-image: url('${generatedPortraitUrls[role]}')`;
}

const gameplayNodeNames = [
  "Crystal Field",
  "Feature Pad",
  "Test Range",
  "Review Vault",
  "Expansion Node",
  "Signal Relay",
  "Upgrade Pad",
  "Data Vein",
  "Shield Line",
  "Scout Beacon"
];

let activeTabName = "roster";

type CommsTone = "idle" | "listening" | "routing" | "success" | "warning" | "danger";

function shortText(value: string, maxLength = 68): string {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function setVoiceActive(active: boolean): void {
  listening = active;
  elements.voiceButton.classList.toggle("is-active", active);
  elements.deckVoiceButton.classList.toggle("is-active", active);
  elements.voiceButton.setAttribute("aria-pressed", String(active));
  elements.deckVoiceButton.setAttribute("aria-pressed", String(active));
}

function setCommsStatus(status: string, detail: string, tone: CommsTone = "idle", last?: string): void {
  elements.commsStatus.textContent = status;
  elements.commsDetail.textContent = detail;
  elements.voiceConsole.dataset.state = tone;
  if (last) {
    elements.commsLast.hidden = false;
    elements.commsLast.textContent = last;
  } else {
    elements.commsLast.hidden = true;
    elements.commsLast.textContent = "";
  }
}

function describeOutcome(outcome: RouterOutcome | null): { status: string; detail: string; tone: CommsTone; last?: string } {
  if (!outcome) {
    return { status: "Comms", detail: "No command routed.", tone: "idle" };
  }
  if (outcome.kind === "campaign") {
    return {
      status: "Campaign Routed",
      detail: outcome.confirmation,
      tone: "success",
      last: shortText(outcome.goal)
    };
  }
  if (outcome.kind === "spawn") {
    return {
      status: "Unit Launched",
      detail: outcome.confirmation,
      tone: "success",
      last: shortText(outcome.goal)
    };
  }
  return {
    status: "Mission Queued",
    detail: outcome.confirmation,
    tone: "success",
    last: shortText(outcome.goal)
  };
}

function syncPanelMode(): void {
  const agentCount = commandStore.state.snapshot?.agents.length ?? 0;
  const compactTabs = new Set(["roster", "selected", "git", "setup"]);
  const compactRoster = activeTabName === "roster" && agentCount <= 5;
  document.body.dataset.activePanel = activeTabName;
  document.body.dataset.panelMode = compactRoster || compactTabs.has(activeTabName) ? "compact" : "expanded";
}

function stableIndex(value: string, length: number): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash) % length;
}

function gameplayNodeName(node: { id: string; kind: string; name: string }): string {
  if (node.kind === "building") {
    return node.name;
  }
  return gameplayNodeNames[stableIndex(node.id, gameplayNodeNames.length)] ?? "Build Site";
}

function gameplayNodeType(node: { kind: string }): string {
  if (node.kind === "building") {
    return "structure";
  }
  if (node.kind === "directory") {
    return "base sector";
  }
  return "upgrade site";
}

function allMapNodes(): WorkspaceNode[] {
  return [...(commandStore.state.projectMap?.buildings ?? []), ...(commandStore.state.projectMap?.nodes ?? [])];
}

function nodeById(nodeId: string | null): WorkspaceNode | null {
  return allMapNodes().find((node) => node.id === nodeId) ?? null;
}

function missionAgent(mission: Mission): AgentUnit | null {
  return mission.agentId ? (commandStore.state.snapshot?.agents.find((agent) => agent.id === mission.agentId) ?? null) : null;
}

function missionJob(mission: Mission): AgentJob | null {
  return commandStore.state.snapshot?.jobs.find((job) => job.missionId === mission.id) ?? null;
}

function missionReview(mission: Mission): ReviewBundle | null {
  return commandStore.state.snapshot?.reviews.find((review) => review.missionId === mission.id) ?? null;
}

function missionTarget(mission: Mission, agent?: AgentUnit | null): WorkspaceNode | null {
  return nodeById(mission.targetNodeId ?? agent?.nodeId ?? null);
}

function renderEvidenceChecklist(items: string[] | undefined, label = "Expected Evidence"): string {
  if (!items?.length) {
    return "";
  }
  return `
    <div class="evidence-checklist">
      <strong>${escapeHtml(label)}</strong>
      ${items.slice(0, 5).map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
    </div>
  `;
}

function projectMissions(): Mission[] {
  const projectId = commandStore.state.selectedProjectId;
  return commandStore.state.snapshot?.missions.filter((mission) => mission.projectId === projectId) ?? [];
}

function projectAgents(): AgentUnit[] {
  const projectId = commandStore.state.selectedProjectId;
  return commandStore.state.snapshot?.agents.filter((agent) => agent.projectId === projectId) ?? [];
}

function projectReviews(): ReviewBundle[] {
  const projectId = commandStore.state.selectedProjectId;
  return commandStore.state.snapshot?.reviews.filter((review) => review.projectId === projectId) ?? [];
}

function reportActionButtons(context: "project" | "agent" | "review" | "mission"): string {
  const reviewsLabel = context === "review" ? "Open Bundle" : "Open Reviews";
  return `
    <div class="action-row">
      <button data-report-action="ask-scout" type="button">Ask Scout</button>
      <button data-report-action="real-scout" type="button">Read-Only Scout</button>
      <button data-report-action="ask-tester" type="button">Ask Tester</button>
      <button data-report-action="open-reviews" type="button">${reviewsLabel}</button>
    </div>
  `;
}

function renderRoster(): void {
  const agents = commandStore.state.snapshot?.agents ?? [];
  elements.rosterList.innerHTML = agents.length
    ? agents
        .map(
          (agent) => `
            <button class="list-row ${commandStore.state.selectedAgentId === agent.id ? "is-selected" : ""}" data-agent-id="${escapeHtml(agent.id)}" type="button">
              <span class="row-icon role-portrait" style="${portraitStyle(agent.role)}"></span>
              <span><strong>${escapeHtml(agent.name)}</strong><small>${escapeHtml(agent.role)} · ${escapeHtml(agent.lastMessage)}</small></span>
              <em class="${statusClass(agent.status)}">${agent.status.replace(/_/g, " ")}</em>
            </button>`
        )
        .join("")
    : `<p class="empty-state">Spawn a scout from the command deck.</p>`;

  elements.rosterList.querySelectorAll<HTMLButtonElement>("[data-agent-id]").forEach((button) => {
    button.addEventListener("click", () => {
      void commandStore.focusAgent(button.dataset.agentId ?? null).then(() => activateTab("selected"));
    });
  });
}

function renderMissions(): void {
  const missions = projectMissions();
  elements.missionList.innerHTML = missions.length
    ? missions
        .slice()
        .reverse()
        .map((mission) => {
          const agent = missionAgent(mission);
          const job = missionJob(mission);
          const review = missionReview(mission);
          const target = missionTarget(mission, agent);
          const canCancel = mission.status === "queued" || mission.status === "running";
          return `
            <article class="mission-card status-${escapeHtml(mission.status)}">
              <div class="mission-head">
                <span class="row-icon">${roleIcon(mission.role)}</span>
                <div>
                  <strong>${escapeHtml(missionLabel(mission))}</strong>
                  <p>${escapeHtml(mission.goal)}</p>
                </div>
                <em class="${statusClass(mission.status)}">${escapeHtml(statusText(mission.status))}</em>
              </div>
              <div class="mission-meta">
                <span>Unit: ${agent ? escapeHtml(agent.name) : "unassigned"}</span>
                <span>Target: ${target ? escapeHtml(gameplayNodeName(target)) : escapeHtml(mission.targetLabel ?? "auto")}</span>
                <span>Mode: ${escapeHtml(job?.permissionMode ?? commandStore.permissionMode())}</span>
                <span>Auto test: ${mission.autoVerify ? "on" : mission.parentMissionId ? "verification" : "off"}</span>
                <span>Updated: ${escapeHtml(formatTime(mission.updatedAt))}</span>
              </div>
              ${renderEvidenceChecklist(mission.expectedEvidence)}
              <div class="action-row">
                ${agent ? `<button data-mission-open="${escapeHtml(mission.id)}" type="button">Open</button>` : ""}
                ${review ? `<button data-report-action="open-reviews" type="button">Review</button>` : ""}
                ${canCancel ? `<button data-mission-cancel="${escapeHtml(mission.id)}" type="button">Cancel</button>` : ""}
                <button data-mission-retry="${escapeHtml(mission.id)}" type="button">Retry</button>
                <button data-mission-follow-up="${escapeHtml(mission.id)}" data-role="tester" type="button">Ask Tester</button>
              </div>
            </article>`;
        })
        .join("")
    : `<p class="empty-state">No missions yet. Launch a campaign or issue a chat command.</p>`;
}

function renderChat(): void {
  const chat = (commandStore.state.snapshot?.chat ?? []).filter((message) => !isPresenceNoise(message));
  elements.chatLog.innerHTML = chat.length
    ? chat
    .slice(-24)
    .map(
      (message) => `
        <div class="chat-message role-${message.role}">
          <strong>${escapeHtml(chatAuthor(message))}</strong>
          <p>${escapeHtml(message.content)}</p>
        </div>`
    )
        .join("")
    : `<p class="empty-state">No command traffic yet.</p>`;
  elements.chatLog.scrollTop = elements.chatLog.scrollHeight;
}

function renderRouteConfirmation(): void {
  const plan = commandStore.state.pendingRoute;
  if (!plan) {
    elements.commsConfirmation.innerHTML = "";
    elements.commsConfirmation.hidden = true;
    return;
  }
  elements.commsConfirmation.hidden = false;
  const routeLabel = plan.kind === "campaign" ? "Campaign" : `${roleName(plan.role)} Mission`;
  const targetOptions = [
    `<option value="" ${plan.targetNodeId ? "" : "selected"}>whole project</option>`,
    ...allMapNodes().map((node) => {
      const label = `${gameplayNodeName(node)} · ${node.relativePath || node.name}`;
      return `<option value="${escapeHtml(node.id)}" ${plan.targetNodeId === node.id ? "selected" : ""}>${escapeHtml(label)}</option>`;
    })
  ].join("");
  elements.commsConfirmation.innerHTML = `
    <article class="route-card">
      <div class="mini-heading">
        <strong>Confirm ${escapeHtml(routeLabel)}</strong>
        <span>${escapeHtml(plan.permissionMode)}</span>
      </div>
      <label class="route-field">
        <span>Mission prompt</span>
        <textarea data-route-goal rows="3">${escapeHtml(plan.goal)}</textarea>
      </label>
      <div class="route-grid">
        <span><strong>Project</strong>${escapeHtml(plan.projectName)}</span>
        <label><strong>Target</strong><select data-route-target>${targetOptions}</select></label>
        <label><strong>Unit</strong><select data-route-role ${plan.kind === "campaign" ? "disabled" : ""}>
          ${agentRoles.map((role) => `<option value="${role}" ${plan.role === role ? "selected" : ""}>${roleName(role)}</option>`).join("")}
        </select></label>
        <label class="route-check"><strong>Auto Test</strong><input data-route-auto type="checkbox" ${plan.autoVerify ? "checked" : ""} /></label>
      </div>
      ${renderEvidenceChecklist(plan.expectedEvidence, "Bundle Should Include")}
      <div class="action-row">
        <button data-route-confirm type="button">Queue Mission</button>
        <button data-route-edit type="button">Apply Edits</button>
        <button data-route-dismiss type="button">Dismiss</button>
      </div>
    </article>
  `;
}

function systemNameForProject(projectName: string, projectPath: string, tags: string[]): string {
  const profile = `${projectName} ${projectPath} ${tags.join(" ")}`.toLowerCase();
  if (/game|arcade|phaser|rts|sprite|simulation|play/.test(profile)) {
    return "Games";
  }
  if (/business|work|ops|commerce|crm|customer|billing|payment|service/.test(profile)) {
    return "Business";
  }
  if (/personal|home|finance|health|journal|family/.test(profile)) {
    return "Personal";
  }
  if (/creative|music|media|image|art|book|audio/.test(profile)) {
    return "Creative";
  }
  if (/wiki|system|script|automation|command-core/.test(profile)) {
    return "Command Core";
  }
  return "Lab";
}

function renderSetup(): void {
  const projects = commandStore.state.projects;
  const systems = projects.reduce<Record<string, number>>((accumulator, project) => {
    const system = systemNameForProject(project.name, project.path, project.tags);
    accumulator[system] = (accumulator[system] ?? 0) + 1;
    return accumulator;
  }, {});
  elements.importSummary.innerHTML = `
    <div class="setup-card">
      <strong>Add Workspace Folder</strong>
      <p>Preview one repo, a projects folder, or a whole workspace. Agent Command scans read-only first so you can inspect the proposed planets before adding them to the galaxy.</p>
      <div class="system-chip-list">
        ${Object.entries(systems)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([system, count]) => `<span>${escapeHtml(system)} <strong>${count}</strong></span>`)
          .join("")}
      </div>
    </div>
  `;
}

function renderFiles(): void {
  const map = commandStore.state.projectMap;
  const selected = commandStore.selectedNode();
  const collisions = map?.collisions ?? [];
  elements.fileSummary.innerHTML = map
    ? `
      <div><strong>${escapeHtml(map.project.name)}</strong><span>${escapeHtml(map.project.path)}</span></div>
      <div class="git-strip">
        <span class="heatmap-pill"><i aria-hidden="true"></i>Heat ${map.nodes.reduce((sum, node) => sum + node.heat, 0)}</span>
        <span>Branch ${escapeHtml(map.git.branch)}</span>
        <span>${map.git.changedFiles} changed</span>
        <span>${collisions.length} collisions</span>
      </div>
      ${selected ? `<p>Selected ${escapeHtml(selected.kind)}: ${escapeHtml(selected.relativePath)}</p>` : `<p>Select a rune or region on the map.</p>`}
    `
    : `<p>No project map loaded.</p>`;

  elements.fileList.innerHTML = map
    ? map.nodes
        .slice(0, 18)
        .map(
          (node) => `
            <button class="list-row ${commandStore.state.selectedNodeId === node.id ? "is-selected" : ""}" data-node-id="${escapeHtml(node.id)}" type="button">
              <span class="row-icon">${node.kind === "directory" ? "▰" : "ᚱ"}</span>
              <span><strong>${escapeHtml(node.name)}</strong><small>${escapeHtml(node.relativePath)}</small></span>
              <em>${node.heat}</em>
            </button>`
        )
        .join("")
    : "";
  elements.fileList.querySelectorAll<HTMLButtonElement>("[data-node-id]").forEach((button) => {
    button.addEventListener("click", () => commandStore.selectNode(button.dataset.nodeId ?? null));
  });
}

function renderGit(): void {
  const map = commandStore.state.projectMap;
  const collisions = map?.collisions ?? [];
  elements.gitSummary.innerHTML = map
    ? `
      <div class="git-card">
        <strong>${escapeHtml(map.project.name)}</strong>
        <span>${escapeHtml(map.project.path)}</span>
        <dl>
          <div><dt>Branch</dt><dd>${escapeHtml(map.git.branch)}</dd></div>
          <div><dt>Changed</dt><dd>${map.git.changedFiles}</dd></div>
          <div><dt>Added</dt><dd>${map.git.added}</dd></div>
          <div><dt>Modified</dt><dd>${map.git.modified}</dd></div>
          <div><dt>Deleted</dt><dd>${map.git.deleted}</dd></div>
          <div><dt>Untracked</dt><dd>${map.git.untracked}</dd></div>
        </dl>
      </div>
      ${
        collisions.length
          ? `<div class="collision-list">${collisions
              .map(
                (collision) => `
                  <div class="collision-row">
                    <strong>${escapeHtml(collision.severity)}</strong>
                    <span>${escapeHtml(collision.message)}</span>
                  </div>`
              )
              .join("")}</div>`
          : `<p class="empty-state">No overlapping touched-file warnings.</p>`
      }
    `
    : `<p class="empty-state">Select a project to inspect git state.</p>`;
}

function renderTerminal(): void {
  elements.terminalOutput.textContent = commandStore.state.commandLog.join("\n");
  elements.terminalOutput.scrollTop = elements.terminalOutput.scrollHeight;
}

function renderReviewExtras(review: ReviewBundle): string {
  const evidence = review.evidence ?? [];
  const expectedEvidence = review.expectedEvidence ?? [];
  const risks = review.risks ?? [];
  const commands = review.commandsRun ?? [];
  return `
    ${
      review.suggestedNextAction
        ? `<div class="review-callout"><strong>Next</strong><span>${escapeHtml(review.suggestedNextAction)}</span></div>`
        : ""
    }
    ${renderEvidenceChecklist(expectedEvidence, "Contract")}
    ${
      evidence.length
        ? `<div class="review-section"><strong>Evidence</strong>${evidence
            .slice(0, 5)
            .map((item) => `<span>${escapeHtml(item)}</span>`)
            .join("")}</div>`
        : ""
    }
    ${
      risks.length
        ? `<div class="review-section risk-list"><strong>Risks</strong>${risks
            .slice(0, 5)
            .map((item) => `<span>${escapeHtml(item)}</span>`)
            .join("")}</div>`
        : ""
    }
    ${
      commands.length
        ? `<div class="command-chip-list">${commands
            .slice(0, 3)
            .map((command) => `<code>${escapeHtml(command)}</code>`)
            .join("")}</div>`
        : ""
    }
  `;
}

function renderReviewScorecard(review: ReviewBundle, mission: Mission | undefined, agent: AgentUnit | undefined): string {
  const commandCount = review.commandsRun?.length ?? 0;
  const riskCount = review.risks?.length ?? 0;
  const evidenceCount = review.evidence?.length ?? 0;
  const target = mission ? missionTarget(mission, agent) : null;
  return `
    <div class="review-scorecard">
      <span><strong>Worker</strong>${agent ? escapeHtml(agent.name) : "unknown"}</span>
      <span><strong>Target</strong>${target ? escapeHtml(gameplayNodeName(target)) : escapeHtml(mission?.targetLabel ?? "project")}</span>
      <span><strong>Files</strong>${review.touchedFiles.length}</span>
      <span><strong>Evidence</strong>${evidenceCount}</span>
      <span><strong>Commands</strong>${commandCount}</span>
      <span><strong>Risks</strong>${riskCount}</span>
    </div>
  `;
}

function renderReviews(): void {
  const reviews = projectReviews();
  elements.reviewList.innerHTML = reviews.length
    ? reviews
        .slice()
        .reverse()
        .map((review: ReviewBundle) => {
          const pending = review.status === "pending";
          const agent = commandStore.state.snapshot?.agents.find((candidate) => candidate.id === review.agentId);
          const mission = commandStore.state.snapshot?.missions.find((candidate) => candidate.id === review.missionId);
          return `
            <div class="review-bundle">
              <div class="review-head">
                <strong>${escapeHtml(review.title)}</strong>
                <em class="${pending ? "tone-warning" : "tone-success"}">${review.status}</em>
              </div>
              <p>${escapeHtml(review.summary)}</p>
              ${renderReviewScorecard(review, mission, agent)}
              <div class="mission-meta">
                <span>Mission: ${mission ? escapeHtml(mission.title) : "unknown"}</span>
                <span>Created: ${escapeHtml(formatTime(review.createdAt))}</span>
              </div>
              ${renderReviewExtras(review)}
              <div class="file-chip-list">
                ${
                  review.touchedFiles.length
                    ? review.touchedFiles.map((file) => `<button data-select-file="${escapeHtml(file)}" type="button">${escapeHtml(file)}</button>`).join("")
                    : `<span>No touched-file summary yet.</span>`
                }
              </div>
              <p>${escapeHtml(review.diffSummary)}</p>
              <details class="evidence-box">
                <summary>Command evidence</summary>
                <pre>${escapeHtml(review.commandOutput)}</pre>
              </details>
              <div class="action-row">
                ${pending ? `<button data-review-approve="${escapeHtml(review.id)}" type="button">Approve</button>` : `<span class="reviewed-chip">Reviewed ${review.reviewedAt ? escapeHtml(formatTime(review.reviewedAt)) : ""}</span>`}
                <button data-review-follow-up="${escapeHtml(review.id)}" data-role="tester" data-goal="Verify this review bundle and report test evidence." type="button">Ask Tester</button>
                <button data-review-follow-up="${escapeHtml(review.id)}" data-role="builder" data-goal="Make the smallest follow-up fix suggested by this review bundle." type="button">Builder Fix</button>
                <button data-review-follow-up="${escapeHtml(review.id)}" data-role="scout" data-goal="Explain this review bundle in plain English with recommended next steps." type="button">Explain More</button>
                ${review.touchedFiles.length ? `<button data-review-open-files="${escapeHtml(review.id)}" type="button">Open Files</button>` : ""}
              </div>
            </div>`;
        })
        .join("")
    : `<p class="empty-state">No review bundles yet.</p>`;
}

function renderSelected(): void {
  const agent = commandStore.selectedAgent();
  const node = commandStore.selectedNode();
  const project = commandStore.selectedProject();
  if (agent) {
    const mission = commandStore.state.snapshot?.missions.find((candidate) => candidate.id === agent.missionId);
    const review = commandStore.state.snapshot?.reviews.find((candidate) => candidate.agentId === agent.id);
    const target = mission ? missionTarget(mission, agent) : nodeById(agent.nodeId);
    elements.selectedDetails.innerHTML = `
      <div class="selected-card">
        <div class="selected-avatar portrait-avatar" style="${portraitStyle(agent.role)}"></div>
        <strong>${escapeHtml(agent.name)}</strong>
        <span>${escapeHtml(roleName(agent.role))} · ${escapeHtml(agent.status.replace(/_/g, " "))}</span>
        <p>${escapeHtml(agent.lastMessage)}</p>
        ${mission ? `<small>${escapeHtml(mission.goal)}</small>` : ""}
        ${
          mission
            ? `<div class="mission-contract">
                <strong>Mission Contract</strong>
                <span>Target: ${target ? escapeHtml(gameplayNodeName(target)) : escapeHtml(mission.targetLabel ?? "auto")}</span>
                <span>Auto test: ${mission.autoVerify ? "on" : mission.parentMissionId ? "verification" : "off"}</span>
              </div>
              ${renderEvidenceChecklist(mission.expectedEvidence)}`
            : ""
        }
        <div class="action-row">
          <button data-agent-snap="${escapeHtml(agent.id)}" type="button">Snap to Unit</button>
          ${agent.status === "needs_review" ? `<button data-report-action="open-reviews" type="button">Open Review</button>` : ""}
          ${mission ? `<button data-mission-follow-up="${escapeHtml(mission.id)}" data-role="tester" type="button">Ask Tester</button>` : ""}
          ${mission ? `<button data-mission-retry="${escapeHtml(mission.id)}" type="button">Retry</button>` : ""}
        </div>
        ${
          review
            ? `<div class="selected-review">
                <strong>Review Bundle</strong>
                <span>${escapeHtml(review.title)}</span>
                <p>${escapeHtml(review.summary)}</p>
                ${renderReviewScorecard(review, mission ?? undefined, agent)}
                ${renderReviewExtras(review)}
                <div class="file-chip-list">
                  ${
                    review.touchedFiles.length
                      ? review.touchedFiles
                          .map((file) => `<button data-select-file="${escapeHtml(file)}" type="button">${escapeHtml(file)}</button>`)
                          .join("")
                      : `<span>No touched-file summary yet.</span>`
                  }
                </div>
                <div class="action-row">
                  ${review.status === "pending" ? `<button data-review-approve="${escapeHtml(review.id)}" type="button">Approve</button>` : ""}
                  <button data-review-follow-up="${escapeHtml(review.id)}" data-role="scout" data-goal="Explain this bundle in plain English." type="button">Explain More</button>
                  <button data-review-follow-up="${escapeHtml(review.id)}" data-role="tester" data-goal="Verify this bundle and report test evidence." type="button">Ask Tester</button>
                  <button data-review-follow-up="${escapeHtml(review.id)}" data-role="builder" data-goal="Make the smallest follow-up fix suggested by this bundle." type="button">Builder Fix</button>
                </div>
              </div>`
            : ""
        }
      </div>
    `;
  } else if (node) {
    const label = gameplayNodeName(node);
    elements.selectedDetails.innerHTML = `
      <div class="selected-card">
        <div class="selected-avatar">${node.kind === "building" ? "⌂" : node.kind === "directory" ? "▰" : "◇"}</div>
        <strong>${escapeHtml(label)}</strong>
        <span>${escapeHtml(gameplayNodeType(node))} · heat ${node.heat}</span>
        <p>${node.kind === "building" ? "Base structure ready for agent tasks." : "Gameplay site reserved for missions and upgrades."}</p>
        <small>${node.touchedBy.length ? `Active agents ${escapeHtml(node.touchedBy.length)}` : "No active work on this site."}</small>
        ${reportActionButtons("project")}
      </div>
    `;
  } else {
    elements.selectedDetails.innerHTML = `
      <div class="selected-card">
        <div class="selected-avatar">◎</div>
        <strong>${escapeHtml(displayProjectName(project))}</strong>
        <span>${escapeHtml(project?.status ?? "navigation")}</span>
        <p>${escapeHtml(project?.purpose ?? "Pick a sector, unit, rune, or building.")}</p>
        ${reportActionButtons("project")}
      </div>
    `;
  }
}

function renderHeader(): void {
  const snapshot = commandStore.state.snapshot;
  const project = commandStore.selectedProject();
  const pendingReviews = commandStore.pendingReviews();
  const sectorTitle = project ? project.name : "Project starmap";
  const hidesDuplicateBrand = sectorTitle.trim().toLowerCase() === "agent command";
  elements.sectorTitle.textContent = hidesDuplicateBrand ? "" : sectorTitle;
  elements.sectorTitle.hidden = hidesDuplicateBrand;
  elements.agentCount.textContent = `${snapshot?.agents.length ?? 0} agents`;
  elements.missionCount.textContent = `${snapshot?.missions.length ?? 0} missions`;
  elements.reviewCount.textContent = `${pendingReviews.length} reviews`;
  const readOnlyLocked = commandStore.readOnlyLocked();
  elements.autonomousToggle.textContent = readOnlyLocked
    ? "Read Only Lock"
    : commandStore.autonomousEnabled()
      ? `Autonomous ${commandStore.permissionMode()}`
      : "Autonomous Off";
  elements.autonomousToggle.disabled = readOnlyLocked;
  elements.autonomousToggle.title = readOnlyLocked
    ? "Read-only lock is active while Agent Command is being built and tested."
    : "Toggle autonomous workspace-write mode.";
  elements.autonomousToggle.classList.toggle("is-active", commandStore.autonomousEnabled());
  elements.fullPowerToggle.textContent =
    readOnlyLocked
      ? "Full Power Locked"
      : commandStore.permissionMode() === "full-power"
      ? "Full Power Active"
      : commandStore.fullPowerAvailable()
        ? "Full Power"
        : "Full Power Locked";
  elements.fullPowerToggle.disabled = readOnlyLocked || !commandStore.fullPowerAvailable();
  elements.fullPowerToggle.title = readOnlyLocked
    ? "Read-only lock is active while Agent Command is being built and tested."
    : "Full power requires AGENT_COMMAND_ALLOW_FULL_POWER=1.";
  elements.fullPowerToggle.classList.toggle("is-danger", commandStore.permissionMode() === "full-power");

  const agent = commandStore.selectedAgent();
  const node = commandStore.selectedNode();
  elements.selectedReadout.textContent = agent
    ? `${agent.name}: ${agent.status.replace(/_/g, " ")} · ${agent.lastMessage}`
    : node
      ? `${gameplayNodeName(node)} · ${gameplayNodeType(node)} · heat ${node.heat}`
      : project
        ? `${project.name}: choose a unit, build site, or structure.`
        : "Select a project on the starmap.";
}

function fallbackBoardReport(): BoardReport | null {
  const project = commandStore.selectedProject();
  if (!project) {
    return null;
  }
  const agent = commandStore.selectedAgent();
  const node = commandStore.selectedNode();
  const pendingReviews = projectReviews().filter((review) => review.status === "pending");
  const openMissions = projectMissions().filter((mission) => !["cancelled", "reviewed", "failed"].includes(mission.status));
  const agents = projectAgents();
  const hotNode = (commandStore.state.projectMap?.nodes ?? []).slice().sort((left, right) => right.heat - left.heat)[0];

  if (agent) {
    const mission = agent.missionId ? commandStore.state.snapshot?.missions.find((candidate) => candidate.id === agent.missionId) : null;
    const review = agent.missionId ? commandStore.state.snapshot?.reviews.find((candidate) => candidate.missionId === agent.missionId) : null;
    return {
      projectId: project.id,
      title: `${agent.name} report`,
      summary: `${agent.name} is a ${roleName(agent.role)} currently ${statusText(agent.status)}.`,
      bullets: [
        `Last update: ${agent.lastMessage}`,
        mission ? `Mission: ${mission.goal}` : "Mission: none assigned.",
        review ? `Evidence: ${review.title} is available.` : "Evidence: no review bundle yet."
      ],
      nextActions: [
        agent.status === "needs_review" ? "Open Review Lab and inspect the bundle." : "Use Ask Tester or Retry if you need more confidence.",
        "Click a touched file chip to inspect the related site."
      ],
      createdAt: new Date().toISOString()
    };
  }

  if (node) {
    return {
      projectId: project.id,
      title: `${gameplayNodeName(node)} report`,
      summary: `${gameplayNodeName(node)} is a ${gameplayNodeType(node)} with heat ${node.heat}.`,
      bullets: [
        `Path: ${node.relativePath || node.name}`,
        node.touchedBy.length ? `Touched by ${node.touchedBy.length} agents.` : "No agent has touched this site yet.",
        `Kind: ${node.kind}.`
      ],
      nextActions: ["Ask Scout to explain this site.", "Assign Builder or Tester if this should become work."],
      createdAt: new Date().toISOString()
    };
  }

  return {
    projectId: project.id,
    title: `${project.name} board report`,
    summary: `${project.name} has ${agents.length} units, ${openMissions.length} open missions, and ${pendingReviews.length} pending reviews.`,
    bullets: [
      `Path: ${project.path}`,
      `Permission: ${commandStore.permissionMode()}${commandStore.readOnlyLocked() ? " with read-only lock" : ""}.`,
      hotNode && hotNode.heat > 0 ? `Hottest site: ${hotNode.name} heat ${hotNode.heat}.` : "No heatmap signal yet."
    ],
    nextActions: [
      pendingReviews.length ? "Open Review Lab first." : "Ask Scout for a read-only structure pass.",
      openMissions.length ? "Open Mission tab to inspect active work." : "Queue one small mission from Comms."
    ],
    createdAt: new Date().toISOString()
  };
}

function renderBoardReportOverlay(): void {
  const report = commandStore.state.boardReport ?? fallbackBoardReport();
  if (!report) {
    elements.boardReportOverlay.hidden = true;
    elements.boardReportOverlay.innerHTML = "";
    return;
  }
  elements.boardReportOverlay.hidden = false;
  elements.boardReportOverlay.innerHTML = `
    <div class="board-report-card">
      <div class="mini-heading">
        <strong>${escapeHtml(report.title)}</strong>
        <span>${escapeHtml(formatTime(report.createdAt))}</span>
      </div>
      <p>${escapeHtml(report.summary)}</p>
      <ul>
        ${report.bullets.slice(0, 4).map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join("")}
      </ul>
      <div class="next-actions">
        ${report.nextActions.slice(0, 2).map((action) => `<span>${escapeHtml(action)}</span>`).join("")}
      </div>
      ${reportActionButtons("project")}
    </div>
  `;
}

async function submitRouterCommand(content: string, source: "typed" | "voice"): Promise<void> {
  const command = content.trim();
  if (!command) {
    return;
  }
  setCommsStatus(
    source === "voice" ? "Voice Captured" : "Command Parsed",
    "Comms drafted a mission card. Confirm before queueing.",
    "routing",
    shortText(command)
  );
  try {
    const plan = commandStore.proposeRoute(command);
    if (!plan) {
      setCommsStatus("Comms", "No project selected for routing.", "warning", shortText(command));
      return;
    }
    setCommsStatus("Confirm Mission", plan.confirmation, "warning", shortText(plan.goal));
    activateTab("chat");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Command route failed.";
    commandStore.log(`$ router-error ${message}`);
    setCommsStatus("Router Blocked", message, "danger", shortText(command));
  }
}

async function confirmRouterPlan(): Promise<void> {
  const plan = commandStore.state.pendingRoute;
  if (!plan) {
    return;
  }
  applyRouteCardEdits();
  const updatedPlan = commandStore.state.pendingRoute ?? plan;
  setCommsStatus("Queueing Mission", updatedPlan.confirmation, "routing", shortText(updatedPlan.goal));
  try {
    const outcome = await commandStore.confirmRoute();
    const next = describeOutcome(outcome);
    setCommsStatus(next.status, next.detail, next.tone, next.last);
    activateTab(outcome?.kind === "campaign" ? "missions" : "roster");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Command route failed.";
    commandStore.log(`$ router-error ${message}`);
    setCommsStatus("Router Blocked", message, "danger", shortText(updatedPlan.goal));
  }
}

function routeControlValue<T extends HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector: string): T | null {
  return elements.commsConfirmation.querySelector<T>(selector);
}

function applyRouteCardEdits(): void {
  const plan = commandStore.state.pendingRoute;
  if (!plan || elements.commsConfirmation.hidden) {
    return;
  }
  const goal = routeControlValue<HTMLTextAreaElement>("[data-route-goal]")?.value.trim() || plan.goal;
  const roleValue = routeControlValue<HTMLSelectElement>("[data-route-role]")?.value;
  const targetValue = routeControlValue<HTMLSelectElement>("[data-route-target]")?.value ?? "";
  const autoVerify = routeControlValue<HTMLInputElement>("[data-route-auto]")?.checked ?? plan.autoVerify;
  const target = targetValue ? nodeById(targetValue) : null;
  commandStore.updatePendingRoute({
    goal,
    role: agentRoles.includes(roleValue as AgentRole) ? (roleValue as AgentRole) : plan.role,
    targetNodeId: targetValue || undefined,
    targetLabel: target ? target.relativePath || target.name : "whole project",
    autoVerify
  });
}

function importPreviewMarkup(preview: WorkspaceImportPreview): string {
  const projects = preview.availableProjects.slice(0, 8);
  return `
    <div class="import-ok">
      <strong>${preview.availableProjects.length} sectors found</strong>
      <small>${preview.newProjectCount} new · ${preview.alreadyImportedCount} already known · ${preview.totalProjectsAfterImport} total after import</small>
      <span>${escapeHtml(preview.rootPath)}</span>
      <div class="preview-project-list">
        ${projects
          .map(
            (project) => `
              <span>
                <strong>${escapeHtml(project.name)}</strong>
                <small>${escapeHtml(project.tags.slice(0, 3).join(", ") || "project")}</small>
              </span>`
          )
          .join("")}
      </div>
      <div class="action-row">
        <button data-import-confirm="${escapeHtml(preview.rootPath)}" type="button">Add These Sectors</button>
      </div>
    </div>
  `;
}

async function previewWorkspaceFolder(pathText: string): Promise<void> {
  const rootPath = pathText.trim();
  if (!rootPath) {
    return;
  }
  elements.importResult.textContent = "Previewing folder read-only...";
  setCommsStatus("Previewing Folder", "Scanning project markers without changing the galaxy...", "routing", shortText(rootPath));
  try {
    const preview = await commandStore.previewWorkspaceFolder(rootPath);
    if (!preview) {
      return;
    }
    elements.importResult.innerHTML = importPreviewMarkup(preview);
    elements.importResult.querySelector<HTMLButtonElement>("[data-import-confirm]")?.addEventListener("click", (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      void importWorkspaceFolder(button.dataset.importConfirm ?? rootPath);
    });
    setCommsStatus("Preview Ready", `${preview.availableProjects.length} sectors found. Add them when ready.`, "success");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Preview failed.";
    elements.importResult.textContent = message;
    setCommsStatus("Preview Blocked", message, "danger", shortText(rootPath));
  }
}

async function importWorkspaceFolder(pathText: string): Promise<void> {
  const rootPath = pathText.trim();
  if (!rootPath) {
    return;
  }
  elements.importResult.textContent = "Scanning folder read-only...";
  setCommsStatus("Importing Folder", "Scanning project markers and building galaxy sectors...", "routing", shortText(rootPath));
  try {
    const result = await commandStore.importWorkspaceFolder(rootPath);
    if (!result) {
      return;
    }
    elements.importResult.innerHTML = `
      <div class="import-ok">
        <strong>${result.addedProjects.length} new sectors added</strong>
        <small>${result.availableProjects.length} sectors available from this folder</small>
        <span>${escapeHtml(result.rootPath)}</span>
      </div>
    `;
    setCommsStatus("Galaxy Updated", `${result.availableProjects.length} sectors available from this folder. Review the starmap.`, "success");
    activateTab("setup");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import failed.";
    elements.importResult.textContent = message;
    setCommsStatus("Import Blocked", message, "danger", shortText(rootPath));
  }
}

async function loadDemoWorkspace(): Promise<void> {
  elements.importResult.textContent = "Creating safe demo workspace...";
  setCommsStatus("Loading Demo", "Creating synthetic projects in local runtime state...", "routing");
  try {
    const result = await commandStore.loadDemoWorkspace();
    elements.importResult.innerHTML = `
      <div class="import-ok">
        <strong>${result.availableProjects.length} demo sectors ready</strong>
        <small>${result.addedProjects.length} new sectors added</small>
        <span>${escapeHtml(result.rootPath)}</span>
      </div>
    `;
    setCommsStatus("Demo Ready", "Synthetic demo planets are available in the galaxy.", "success");
    activateTab("setup");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Demo load failed.";
    elements.importResult.textContent = message;
    setCommsStatus("Demo Blocked", message, "danger");
  }
}


function agentFromEvent(event: CommandEvent): AgentUnit | null {
  return (event.payload.agent as AgentUnit | undefined) ?? null;
}

function chatFromEvent(event: CommandEvent): ChatMessage | null {
  return (event.payload.message as ChatMessage | undefined) ?? null;
}

function handleCommsEvent(event: Event): void {
  const commandEvent = (event as CustomEvent<CommandEvent>).detail;
  if (!commandEvent || commandEvent.id === "snapshot") {
    return;
  }

  if (commandEvent.type === "agent.status") {
    const agent = agentFromEvent(commandEvent);
    if (!agent) {
      return;
    }
    if (agent.status === "running") {
      setCommsStatus("Unit Active", `${agent.name} is working.`, "routing", shortText(agent.lastMessage));
    } else if (agent.status === "needs_review") {
      setCommsStatus("Review Ready", `${agent.name} finished. Bundle waiting in Review Lab.`, "warning", shortText(agent.lastMessage));
    } else if (agent.status === "reviewed") {
      setCommsStatus("Upgrade Online", `${agent.name} has an approved bundle.`, "success", shortText(agent.lastMessage));
    } else if (agent.status === "failed" || agent.status === "blocked") {
      setCommsStatus("Worker Blocked", `${agent.name} needs attention.`, "danger", shortText(agent.lastMessage));
    }
    return;
  }

  if (commandEvent.type === "review.created") {
    const review = commandEvent.payload.review as ReviewBundle | undefined;
    setCommsStatus("Review Ready", review ? shortText(review.title) : "Bundle waiting in Review Lab.", "warning");
    return;
  }

  if (commandEvent.type === "review.approved") {
    const review = commandEvent.payload.review as ReviewBundle | undefined;
    setCommsStatus("Review Approved", review ? shortText(review.title) : "Bundle approved.", "success");
    return;
  }

  if (commandEvent.type === "chat.message") {
    const message = chatFromEvent(commandEvent);
    if (message && message.role !== "commander") {
      const tone: CommsTone = message.role === "agent" ? "warning" : "success";
      setCommsStatus(message.author, shortText(message.content, 88), tone);
    }
  }
}

async function requestBoardReport(): Promise<void> {
  setCommsStatus("Scanning Board", "Building a plain-English project report...", "routing");
  try {
    const report = await commandStore.requestBoardReport();
    if (report) {
      setCommsStatus("Board Report", shortText(report.summary, 96), "success");
      activateTab("selected");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Board report failed.";
    setCommsStatus("Report Blocked", message, "danger");
  }
}

async function requestReadOnlyScout(): Promise<void> {
  setCommsStatus("Read-Only Scout", "Launching a real Scout in the read-only sandbox...", "routing");
  try {
    const agent = await commandStore.spawnReadOnlyScout();
    if (agent) {
      setCommsStatus("Scout Launched", `${agent.name} is inspecting the selected board context.`, "success", agent.lastMessage);
      activateTab("roster");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Read-only scout failed.";
    commandStore.log(`$ read-only-scout-error ${message}`);
    setCommsStatus("Scout Blocked", message, "danger");
  }
}

async function resetDevState(): Promise<void> {
  if (!window.confirm("Reset Agent Command's local dev event log?")) {
    return;
  }
  setCommsStatus("Resetting", "Clearing local fake agents, missions, reviews, and chat...", "routing");
  try {
    await commandStore.resetDevState();
    setCommsStatus("Dev State Reset", "Local event log cleared. The project map is ready for a fresh pass.", "success");
    activateTab("selected");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Dev reset failed.";
    setCommsStatus("Reset Blocked", message, "danger");
  }
}

function wireDynamicActions(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-route-confirm]").forEach((button) => {
    button.addEventListener("click", () => void confirmRouterPlan());
  });

  document.querySelectorAll<HTMLSelectElement>("[data-route-role], [data-route-target]").forEach((control) => {
    control.addEventListener("change", () => {
      applyRouteCardEdits();
      const plan = commandStore.state.pendingRoute;
      if (plan) {
        setCommsStatus("Mission Updated", plan.confirmation, "warning", shortText(plan.goal));
      }
    });
  });

  document.querySelectorAll<HTMLInputElement>("[data-route-auto]").forEach((control) => {
    control.addEventListener("change", () => {
      applyRouteCardEdits();
      const plan = commandStore.state.pendingRoute;
      if (plan) {
        setCommsStatus("Mission Updated", plan.confirmation, "warning", shortText(plan.goal));
      }
    });
  });

  document.querySelectorAll<HTMLTextAreaElement>("[data-route-goal]").forEach((control) => {
    control.addEventListener("blur", () => {
      applyRouteCardEdits();
      const plan = commandStore.state.pendingRoute;
      if (plan) {
        setCommsStatus("Mission Updated", plan.confirmation, "warning", shortText(plan.goal));
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-route-dismiss]").forEach((button) => {
    button.addEventListener("click", () => {
      const plan = commandStore.state.pendingRoute;
      commandStore.discardRoute();
      setCommsStatus("Mission Dismissed", "Comms router idle.", "idle", plan ? shortText(plan.goal) : undefined);
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-route-edit]").forEach((button) => {
    button.addEventListener("click", () => {
      const plan = commandStore.state.pendingRoute;
      if (!plan) {
        return;
      }
      applyRouteCardEdits();
      routeControlValue<HTMLTextAreaElement>("[data-route-goal]")?.focus();
      setCommsStatus("Mission Updated", commandStore.state.pendingRoute?.confirmation ?? plan.confirmation, "warning", shortText(commandStore.state.pendingRoute?.goal ?? plan.goal));
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-report-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.dataset.reportAction;
      if (action === "open-reviews") {
        activateTab("reviews");
      } else if (action === "open-missions") {
        activateTab("missions");
      } else if (action === "ask-tester") {
        void submitRouterCommand("Ask Tester to verify the current board state and report evidence.", "typed");
      } else if (action === "ask-scout") {
        void submitRouterCommand("What am I looking at? Scout this board and summarize the important areas.", "typed");
      } else if (action === "real-scout") {
        void requestReadOnlyScout();
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-mission-open]").forEach((button) => {
    button.addEventListener("click", () => {
      const mission = commandStore.state.snapshot?.missions.find((candidate) => candidate.id === button.dataset.missionOpen);
      if (mission?.agentId) {
        void commandStore.focusAgent(mission.agentId).then(() => activateTab("selected"));
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-agent-snap]").forEach((button) => {
    button.addEventListener("click", () => {
      void commandStore.focusAgent(button.dataset.agentSnap ?? null).then(() => activateTab("selected"));
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-mission-cancel]").forEach((button) => {
    button.addEventListener("click", () => void commandStore.cancelMission(button.dataset.missionCancel ?? ""));
  });

  document.querySelectorAll<HTMLButtonElement>("[data-mission-retry]").forEach((button) => {
    button.addEventListener("click", () => void commandStore.retryMission(button.dataset.missionRetry ?? ""));
  });

  document.querySelectorAll<HTMLButtonElement>("[data-mission-follow-up]").forEach((button) => {
    button.addEventListener("click", () => void commandStore.followUpMission(button.dataset.missionFollowUp ?? "", (button.dataset.role as AgentRole) ?? "tester"));
  });

  document.querySelectorAll<HTMLButtonElement>("[data-review-approve]").forEach((button) => {
    button.addEventListener("click", () => void commandStore.approve(button.dataset.reviewApprove ?? ""));
  });

  document.querySelectorAll<HTMLButtonElement>("[data-review-follow-up]").forEach((button) => {
    button.addEventListener("click", () => {
      void commandStore.followUpReview(button.dataset.reviewFollowUp ?? "", (button.dataset.role as AgentRole) ?? "scout", button.dataset.goal ?? "Follow up on this review bundle.");
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-review-open-files]").forEach((button) => {
    button.addEventListener("click", () => {
      const review = commandStore.state.snapshot?.reviews.find((candidate) => candidate.id === button.dataset.reviewOpenFiles);
      const firstFile = review?.touchedFiles[0];
      if (firstFile && commandStore.selectNodeByRelativePath(firstFile)) {
        activateTab("files");
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-select-file]").forEach((button) => {
    button.addEventListener("click", () => {
      if (commandStore.selectNodeByRelativePath(button.dataset.selectFile ?? "")) {
        activateTab("files");
      }
    });
  });
}

function renderAll(): void {
  syncPanelMode();
  renderHeader();
  renderRoster();
  renderRouteConfirmation();
  renderSelected();
  renderMissions();
  renderChat();
  renderSetup();
  renderFiles();
  renderGit();
  renderTerminal();
  renderReviews();
  renderBoardReportOverlay();
  wireDynamicActions();
}

function activateTab(tabName: string): void {
  activeTabName = tabName;
  document.querySelectorAll("[data-tab]").forEach((tab) => tab.classList.toggle("is-active", tab instanceof HTMLButtonElement && tab.dataset.tab === tabName));
  document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.toggle("is-active", panel.id === `tab-${tabName}`));
  syncPanelMode();
  window.dispatchEvent(new CustomEvent("agent-command:layout-changed"));
}

function wireTabs(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      activateTab(button.dataset.tab ?? "roster");
    });
  });
}

function wireCommands(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-spawn-role]").forEach((button) => {
    button.addEventListener("click", () => void commandStore.spawn(button.dataset.spawnRole as AgentRole));
  });
  document.querySelectorAll<HTMLButtonElement>("[data-quest]").forEach((button) => {
    button.addEventListener("click", () => void commandStore.queueQuest(button.dataset.quest ?? "Project scan"));
  });
  elements.campaignForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const goal = elements.campaignInput.value.trim();
    elements.campaignInput.value = "";
    void commandStore.assignTask(goal);
  });
  elements.chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const content = elements.chatInput.value.trim();
    elements.chatInput.value = "";
    void submitRouterCommand(content, "typed");
  });
  elements.workspaceImportForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const rootPath = elements.workspaceImportInput.value.trim();
    void previewWorkspaceFolder(rootPath);
  });
  elements.demoWorkspaceButton.addEventListener("click", () => void loadDemoWorkspace());
  elements.autonomousToggle.addEventListener("click", () => void commandStore.toggleAutonomous());
  elements.fullPowerToggle.addEventListener("click", () => void commandStore.toggleFullPower());
  elements.voiceButton.addEventListener("click", () => wireVoiceCommand());
  elements.deckVoiceButton.addEventListener("click", () => wireVoiceCommand());
  elements.selectedBoardReport.addEventListener("click", () => void requestBoardReport());
  elements.selectedReadOnlyScout.addEventListener("click", () => void requestReadOnlyScout());
  elements.terminalReadOnlyScout.addEventListener("click", () => void requestReadOnlyScout());
  elements.devResetButton.addEventListener("click", () => void resetDevState());
  elements.chatBoardReport.addEventListener("click", () => void requestBoardReport());
  elements.starmapButton.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("agent-command:open-starmap"));
  });
  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) {
      return;
    }
    if (event.key === "]") {
      commandStore.cycleAttention(1);
    } else if (event.key === "[") {
      commandStore.cycleAttention(-1);
    } else if (/^[1-6]$/.test(event.key)) {
      const index = Number.parseInt(event.key, 10);
      if (event.shiftKey) {
        commandStore.assignControlGroup(index);
      } else {
        commandStore.selectControlGroup(index);
      }
    }
  });
}

function wireGeneratedVisuals(): void {
  if (generatedCommandIconUrls.approve) {
    document.documentElement.style.setProperty("--approve-review-icon", `url('${generatedCommandIconUrls.approve}')`);
  }
  if (generatedCommandIconUrls.autonomous) {
    document.documentElement.style.setProperty("--autonomous-mode-icon", `url('${generatedCommandIconUrls.autonomous}')`);
  }
  if (generatedCommandIconUrls.fullPower) {
    document.documentElement.style.setProperty("--full-power-icon", `url('${generatedCommandIconUrls.fullPower}')`);
  }
  if (generatedCommandIconUrls.heatmap) {
    document.documentElement.style.setProperty("--heatmap-icon", `url('${generatedCommandIconUrls.heatmap}')`);
  }
  document.querySelectorAll<HTMLButtonElement>("[data-spawn-role]").forEach((button) => {
    const role = button.dataset.spawnRole as AgentRole | undefined;
    const iconUrl = role ? generatedCommandIconUrls[role] : null;
    const icon = button.querySelector<HTMLElement>(".unit-icon");
    if (iconUrl && icon) {
      icon.style.backgroundImage = `url('${iconUrl}')`;
      icon.classList.add("has-generated-icon");
    }
  });
}

let listening = false;
let recognition: SpeechRecognitionLike | null = null;

function wireVoiceCommand(): void {
  const browserWindow = window as Window &
    typeof globalThis & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
  const Recognition = browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition;
  if (!Recognition) {
    commandStore.log("$ voice unavailable in this browser");
    elements.chatInput.placeholder = "Voice unavailable here. Type a command...";
    setCommsStatus("Voice Unavailable", "Type commands into Comms instead.", "warning");
    return;
  }
  if (recognition && listening) {
    recognition.stop();
    setVoiceActive(false);
    setCommsStatus("Listening Stopped", "Comms router idle.", "idle");
    return;
  }

  recognition = new Recognition();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.onresult = (event) => {
    let finalTranscript = "";
    let interimTranscript = "";
    for (let index = event.resultIndex ?? 0; index < event.results.length; index += 1) {
      const result = event.results[index];
      const transcript = result?.[0]?.transcript?.trim();
      if (!transcript) {
        continue;
      }
      if (result.isFinal === false) {
        interimTranscript = `${interimTranscript} ${transcript}`.trim();
      } else {
        finalTranscript = `${finalTranscript} ${transcript}`.trim();
      }
    }

    const heard = finalTranscript || interimTranscript;
    if (heard) {
      setCommsStatus(finalTranscript ? "Heard Command" : "Listening", finalTranscript ? "Routing transcript to the board..." : "Capturing voice...", "listening", shortText(heard));
    }
    if (finalTranscript) {
      const transcript = finalTranscript.trim();
      elements.chatInput.value = transcript;
      void submitRouterCommand(transcript, "voice").finally(() => {
        if (elements.chatInput.value === transcript) {
          elements.chatInput.value = "";
        }
      });
    }
  };
  recognition.onend = () => {
    setVoiceActive(false);
    if (elements.voiceConsole.dataset.state === "listening") {
      setCommsStatus("Comms", "Router idle.", "idle");
    }
  };
  recognition.onerror = (event) => {
    setVoiceActive(false);
    setCommsStatus("Voice Error", event?.error ? `Speech capture: ${event.error}.` : "Speech capture stopped.", "danger");
  };
  setVoiceActive(true);
  setCommsStatus("Listening", "Capturing voice command...", "listening");
  recognition.start();
}

export function initDomUi(): void {
  document.documentElement.style.setProperty("--comms-portrait", `url('${generatedPortraitUrls.comms}') center 36% / 190% no-repeat`);
  wireGeneratedVisuals();
  wireTabs();
  wireCommands();
  commandStore.on("change", renderAll);
  commandStore.on("event", handleCommsEvent);
  renderAll();
}
