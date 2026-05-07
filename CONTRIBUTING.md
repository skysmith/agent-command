# Contributing

Thanks for helping with Agent Command. This project is an experimental local-first agent orchestration UI, so the most important contribution rule is: keep demos safe and public-clean.

## Development

```sh
npm install
npm run dev
```

Before opening a pull request:

```sh
npm run check
```

## Safety Defaults

- Use the fake provider for demos, screenshots, tests, and UI work.
- Do not enable write-capable Codex jobs in shared demos.
- Do not commit `.agent-command/`, local `.env` files, event logs, project indexes from private workspaces, local screenshots with private data, or generated assets that contain readable private text.
- Keep labels and user-facing text rendered by the app, not baked into images.

## Public-Clean References

Agent Command can be inspired by broad RTS interaction patterns: visible workers, bases, construction, upgrades, selection, and attention cycling.

Do not copy or trace proprietary game assets, UI layouts, names, factions, screenshots, sounds, or code. Do not use AgentCraft assets or code.

## Pull Request Checklist

- The app still starts with `npm run dev`.
- `npm run test` passes.
- `npm run build` passes.
- New local files are intentionally tracked.
- New assets have provenance in `assets/provenance/`.
- New examples use synthetic project names and paths.
