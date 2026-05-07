# Security

Agent Command is local-first software. It discovers local project metadata, can display git/file summaries, and can optionally launch local Codex CLI jobs.

## Supported Mode

This repository is experimental. The safest supported public mode is:

```sh
npm run dev
```

That starts the fake provider with the read-only lock enabled.

## Permission Model

- Fake provider: simulates jobs and writes only Agent Command event state.
- Read-only Codex provider: intended for inspection and summaries.
- Workspace-write Codex provider: requires `AGENT_COMMAND_ENABLE_WRITES=1`.
- Full-power Codex provider: requires `AGENT_COMMAND_ENABLE_WRITES=1` and `AGENT_COMMAND_ALLOW_FULL_POWER=1`.

Do not enable write-capable modes against sensitive or production workspaces unless you have reviewed the command and trust the local environment.

## Sensitive Data

Do not include the following in issues, examples, screenshots, review bundles, or commits:

- secrets, API keys, tokens, OAuth files, certificates, or private `.env` values
- customer data, mailbox exports, financial data, medical data, or other personal data
- private project indexes or workspace event logs
- local absolute paths that reveal private usernames or workspace structure

Runtime logs live under `.agent-command/` and are ignored by default.

## Reporting

If you find a vulnerability, please report it without including sensitive payloads. A minimal reproduction using fake projects and the fake provider is preferred.
