---
name: maintain-easytrivia-guides
description: Keeps EasyTrivia's human documentation, public agent discovery guide, and MCP host instructions aligned. Use whenever gameplay, scoring, limits, packs, host controls, or agent connections change.
---

# Maintain EasyTrivia guides

1. Inspect the changed behavior in the engine, protocol, and user interfaces. Treat those as the source for current rules.
2. Check `README.md`, `ARCHITECTURE.md`, the Connect your AI page in `src/ui/connect-ai.tsx`, and `public/llms.txt`, and the public AI Catalog in `public/.well-known/ai-catalog.json`. Update each affected claim, setup step, or example.
3. Check `src/worker/host-guide.ts`, `src/worker/mcp.ts`, and the local stdio server in `scripts/trivia-mcp.mjs`. Update affected phase guidance, tool descriptions, and host command schemas. Use the shared engine constants and schemas where practical.
4. Confirm the examples match the intended access level. Spectators see public state. Host actions and private answers require the room key.
5. Run the checks in `AGENTS.md`. For MCP changes, verify discovery and relevant commands with an MCP client. Review the human and plain-text guides together before finishing.
