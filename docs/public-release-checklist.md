# Public Release Checklist

Use this before publishing Agent Command or preparing a public demo.

## Required

- Run `npm run check`.
- Start with the fake provider and verify the app works without private workspace data.
- Confirm `.agent-command/`, local `.env` files, `.local/`, build output, logs, and caches are not tracked. `.env.example` is safe to publish.
- Search for private paths and names:

```sh
rg -n "/Users|\\.env|token|secret|OAuth|customer|gmail|sms|personal data" . \
  -g '!node_modules/**' \
  -g '!dist/**' \
  -g '!package-lock.json'
```

- Inspect generated assets for accidental readable text, logos, watermarks, or copied visual marks.
- Confirm every committed generated asset has an entry in `assets/manifest.json` and a note in `assets/provenance/`.

## Recommended

- Record a fresh screenshot or short clip using the fake provider only.
- Keep examples synthetic: `sample-app`, `ops-desk`, `docs-colony`, `demo-service`.
- Make sure write-capable instructions stay behind explicit environment flags.
- Mention that Agent Command is experimental and local-first.

## Do Not Publish

- Real `.agent-command/events.jsonl` logs.
- Private `system/PROJECT_INDEX.md` files.
- Real review bundles from private repositories.
- Screenshots showing private file names, customer data, emails, phone numbers, secrets, or local usernames.
