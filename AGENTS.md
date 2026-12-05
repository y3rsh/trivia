# Trivia development guide

Trivia is a single Cloudflare Worker with static React assets and a SQLite-backed Durable Object per room.

- Keep authoritative rules in `src/engine`. Pass time into engine actions so tests can exercise deadlines and scoring deterministically.
- Validate request and WebSocket inputs with Zod. Derive the caller’s role from authenticated socket attachments. Never trust a client’s claimed role, score, team ID, or buzzer timestamp.
- Change public fields through `project` and test each role’s visibility. Import seeded question JSON only in the Worker. Keep unrevealed answers, private submissions, credentials, and the scoring ledger out of public responses.
- Store an accepted command, its receipt, and resulting game state together. A retry with the same command ID must preserve the first result, including after restart.
- Use strict TypeScript, descriptive names, focused modules, accessible HTML, and no trailing TypeScript or JavaScript semicolons.
- Keep supported themes in shared design tokens. Check the landing page on a phone, the host console on a laptop, and the TV at 1920×1080 when changing layouts. Respect reduced motion.
- Run `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm test:e2e` for changes to engine, transport, packs, or UI. Exercise Cloudflare-dependent behavior in local Wrangler.
- Update the README when changing commands or deployment and the architecture notes when changing persistence, authorization, or the protocol.
- Use `.dev.vars` for local credentials and Cloudflare secrets in production. Avoid logging or committing credentials, answers submitted by players, or private pack exports.

- For every game change, apply the [maintain-easytrivia-guides skill](.agents/skills/maintain-easytrivia-guides/SKILL.md). Check the README, architecture, Connect your AI page, public discovery guide, and MCP instructions for affected behavior.
