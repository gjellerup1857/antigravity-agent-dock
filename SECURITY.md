# Security Policy

## Supported Versions

Security updates are provided for the latest minor release line of **Antigravity Agent Dock** (`antigravity-agent-dock`).

| Version | Supported          |
| ------- | ------------------ |
| 1.0.x   | :white_check_mark: |
| < 1.0.0 | :x:                |

## Security Architecture & Guarantees

- **100% Local Execution (Zero Network Calls)**: Agent Dock (`dist/server.mjs`) and its hooks operate strictly on local Antigravity agent/rule markdown files and local subagent capture logs. It makes **zero outbound network requests** and collects no telemetry.
- **Zero Credential Access**: Agent Dock does not read API keys, session tokens, or authentication credentials from environment variables or disk.
- **Least-Privilege Surface**: All 3 model-visible tools (`open_agent_dock`, `open_agent_creator`, `open_subagent_capture`) are strictly read-only. All file mutations (create, delete, bridge toggle, scope copy/move) are isolated behind `visibility: ["app"]`.
- **Explicit MCP Tool Annotations**: Every registered tool declares all four standard MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) so MCP hosts can apply accurate safety warnings.
- **Zero Runtime Dependencies**: Shipped server and hook artifacts are pre-bundled with esbuild; production installs require no third-party runtime `node_modules`.

## Reporting a Vulnerability

If you discover a security vulnerability in **antigravity-agent-dock**, please **do not** disclose it in a public GitHub issue.

1. Use GitHub's **Private Vulnerability Reporting** under the repository's **Security → Advisories** tab:
   `https://github.com/gjellerup1857/antigravity-agent-dock/security/advisories/new`
2. Include a clear description of the issue, affected version, reproduction steps, and potential impact.

### Response Timeline

- **Acknowledgment**: Within 48 hours of submission.
- **Initial Assessment**: Within 7 days, including severity triage and remediation plan.
- **Fix & Disclosure**: Security fixes are released as a patch update as soon as verified, with coordinated disclosure credit if desired.
