# AGENTS.md

Agent Command is intended to be open-source clean.

## Local Rules

- Use the fake provider unless the user explicitly asks to test real Codex jobs.
- Keep read-only mode as the default assumption.
- This directory is a standalone Git repo. Keep commits, status checks, and pushes scoped to this project, not the parent workspace.
- Do not commit runtime state from `.agent-command/`, private project indexes, local `.env` files, screenshots with private workspace data, or generated assets that contain private text. `.env.example` is safe to publish.
- Public examples should use synthetic project names and paths.
- If a change touches asset generation, update `assets/manifest.json` and `assets/provenance/`.

## Verification

Run:

```sh
npm run check
```

If browser verification is needed, use the fake provider first.
