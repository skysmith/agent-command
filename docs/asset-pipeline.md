# Agent Command Asset Pipeline

The first playable slice uses code-drawn placeholders. When replacing them with generated assets, keep the pipeline open-source-clean:

1. Create one approved visual-bible seed for each family: project planet, agent unit, building, portrait, command icon, terrain/rune.
2. Generate original assets with an image model or art pipeline you can document.
3. Save final game assets under `assets/generated/`.
4. Record prompt, model/backend, date, source script, and manual edits under `assets/provenance/`.
5. Keep text out of generated images; render labels in HTML/CSS or Phaser text.

OpenHV, StarCraft, Warcraft, and AgentCraft are references only. Do not reuse their code, names, UI layouts, sprites, icons, sounds, or screenshots as project assets.

## Core Asset Wave

The first generated asset wave is recorded in `assets/manifest.json` and `assets/provenance/2026-05-05-agent-command-core-wave.md`.

The queue writes generated files into:

- `assets/generated/buildings/`
- `assets/generated/agents/`
- `assets/generated/portraits/`
- `assets/generated/project-planets/`
- `assets/generated/command-icons/`
- `assets/generated/map-terrain/`

The playable runtime uses processed cutouts under `assets/generated/runtime/` so dark generated-image backgrounds do not appear as square tiles on the Phaser canvas. After a batch finishes, run:

```sh
npm run prepare:assets
```

Inspect each generated source image before wiring it directly into gameplay. If a source image contains accidental text or framing, keep the raw file for provenance and crop, mask, or erase the artifact in the runtime derivative instead of rendering that source image in the app.

For partial passes:

```sh
<your-generator-command> --category buildings
<your-generator-command> --category portraits --limit 3
```
