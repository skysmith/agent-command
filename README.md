# Agent Command

Browser-native RTS command center for local AI agent work.

Agent Command turns a local workspace into a space-command map. Projects appear as star systems; each project opens into an RTS-style board where folders, files, build sites, review bundles, permissions, and agent units become visible and targetable.

This project is experimental. The goal is not to replace a terminal or code review tool; it is to make agent work easier to launch, monitor, verify, and review.

## Workspace Metadata

- Name: Agent Command
- Domain: lab
- Status: exploratory
- Purpose: Browser-native RTS orchestrator that visualizes local projects, agent units, missions, permissions, heatmaps, and review bundles
- Path: lab/games/agent-command
- Related:
  - lab/games
  - lab/ai-art
  - system/agent-control-center.md
  - wiki/games/agent-command.md
- Upstream:
  - lab/games
- Tags:
  - games
  - rts
  - ai-agents
  - orchestration
  - phaser
  - local-first

## Features

- Phaser + Vite game client with DOM HUD panels.
- Starmap navigation for projects, folders, and workspace systems.
- Project board with buildings, file-backed build sites, heatmaps, collisions, unit movement, construction states, review states, and a minimap.
- Local Node service with HTTP APIs, WebSocket events, durable JSONL event replay, and derived snapshots.
- Fake provider for safe demos and tests.
- Optional Codex CLI provider for local agent jobs.
- Read-only lock by default, explicit write-capable mode, and separately gated full-power mode.
- Mission contracts with selected target, permission lane, expected evidence, and automatic read-only Tester follow-up for routed work.
- Editable Comms confirmations before work is queued, including role, target, prompt, and auto-test controls.
- Review bundles with summary, touched files, evidence, risks, command output, and approval/follow-up actions.

## Quick Start

Requirements:

- Node.js 20+
- npm

```sh
npm install
npm run dev
```

Open:

```txt
http://127.0.0.1:5178/
```

The default provider is fake, so the app can be explored without launching real coding agents.

Optional environment flags are documented in [.env.example](./.env.example). The app does not require a `.env` file for the safe demo path.

## Optional Codex Jobs

To route jobs to a local `codex` executable:

```sh
AGENT_COMMAND_PROVIDER=codex npm run dev
```

By default, Agent Command runs with a read-only lock. Under that lock, permission events are normalized to read-only, autonomous workspace-write is disabled, and full-power mode is unavailable.

To intentionally test write-capable Codex jobs:

```sh
AGENT_COMMAND_ENABLE_WRITES=1 AGENT_COMMAND_PROVIDER=codex npm run dev
```

Full-power mode remains blocked unless this is also set:

```sh
AGENT_COMMAND_ALLOW_FULL_POWER=1
```

## Project Discovery

Agent Command looks for `system/PROJECT_INDEX.md` above the app directory. If it is present, projects are parsed from sections like:

```md
### sample app
- Path: `examples/sample-app`
- Status: active
- Purpose: Demonstrates Agent Command project discovery
- Tags: `example`, `demo`
```

If no project index is found, Agent Command falls back to public sample sectors.

You can also build a galaxy from the app:

1. Open the `Setup` tab.
2. Enter the local path for one repo, a projects folder, or a whole workspace.
3. Choose `Preview Folder`.
4. Review the proposed sectors, then choose `Add These Sectors`.
5. Review the generated starmap, then enter a project board.

Folder import is read-only discovery. It scans for project markers such as README files, git repos, package files, and common source folders, then stores the imported folder list under `.agent-command/`.

For a safe first run, choose `Load Demo Workspace` in the `Setup` tab. It creates synthetic local projects under `.agent-command/demo-workspace/`, imports them, and keeps all demo state out of git.

Runtime state is written to `.agent-command/events.jsonl`. That folder is ignored and should not be committed.

## Verification

```sh
npm run test
npm run build
```

Or run both:

```sh
npm run check
```

To run the fake-provider browser smoke test:

```sh
npm run test:browser
```

The browser test starts temporary service/client ports, creates a synthetic import folder, previews and imports it, edits a Comms mission confirmation, queues a fake agent, verifies a review bundle, and checks the compact layout. It prefers installed Chrome; if needed, run `npx playwright install chromium`.

## Asset Policy

Assets in this repository must be original, generated specifically for Agent Command, or explicitly licensed for this project.

Do not copy or trace proprietary game assets, AgentCraft assets, screenshots, UI layouts, logos, names, factions, or characters. Classic RTS games and other orchestrator tools may be used only as high-level references for readability and interaction patterns.

Generated asset provenance lives in `assets/provenance/`, and the asset manifest lives in `assets/manifest.json`.

Processed runtime cutouts are produced with:

```sh
npm run prepare:assets
```

## Privacy And Safety

- Do not commit `.agent-command/`, local `.env` files, local credentials, event logs, real workspace snapshots, private project indexes, or generated output that contains private text.
- The fake provider is the safest public demo mode.
- Codex jobs run locally on the selected project path.
- Write-capable jobs require explicit environment flags.
- Review bundles are evidence, not proof of correctness. Inspect diffs and test output before trusting changes.

## License

Apache-2.0. See [LICENSE](./LICENSE).
