# EasyTrivia · Christmas Party

Run a live Christmas game show with a host laptop, a shared TV, and one phone per team. Up to eight teams can join with a QR code or a five-character game code.

## Run locally

Use Node.js 26.15.1 and pnpm 12.30.1. GitHub Actions also pins npm to 12.2.3. With nvm, run `nvm install` in this directory to select the pinned Node version. If you need pnpm for that Node installation, run `npm install --global pnpm@12.30.1`.

```sh
pnpm install --frozen-lockfile
cp .dev.vars.example .dev.vars
pnpm dev
```

Open [EasyTrivia on localhost](http://localhost:8787). Use `local-christmas-party` as the local host password if you copied the example unchanged. Wrangler runs the Worker and SQLite-backed Durable Objects locally and persists games under `.wrangler/state`.

1. Choose **Host a game**, keep the **Christmas Party** pack and theme, and create the game.
2. Click **Open TV display**. Move that window to the TV or cast the tab. Click **Enable sound** on the TV once per page load. Use **Show controls → Sound cues** on the host to test the volume. The first accepted buzz plays a two-note brass sound, a correct call plays a double chime, and a miss plays a low buzzer. Final wager cues wait for each team’s reveal.
3. Ask teams to scan the QR code or enter the game code. Use **Teams** to add, rename, approve, or remove teams and change scores.
4. Choose **Start game** whenever you like, even with no teams. Teams can join during play until you lock registration, lock final wagers or finish the game. Use **Teams** to approve late arrivals. Choose **Reveal question** when everyone is ready. This opens submissions or buzzers and starts the countdown together. You can still pause, reset or close early.
5. Use **Show controls → Show host key** to save the private key if you need to resume from a different browser.

For text, multiple choice and closest-answer questions, the last eligible team’s submission stops the timer and shows the solution and everyone’s answers on TV. On a solo bonus, only the chosen team needs to answer. Grade text responses after the reveal. You can still choose **Reveal answer** early. Use **Hide submitted answers** to hide the team responses again. For spoken answers, the TV shows who buzzed and how the host graded them. The last final answer opens grading automatically. Wagers and answers stay private until you reveal each team individually.

The TV keeps team scores at the top. Judging updates the host console and controllers immediately. The TV includes those points once the answer is revealed. **Show on TV** displays current totals early. Final wagers settle one team at a time.

The Christmas Party pack includes 62 questions across six rounds. For a shorter party, pick questions from the host’s dropdown or the category board and use **End round** between rounds. Leave time for the final wager. Bring whiteboards or paper for the physical round. Use the TV’s **Enable sound** button before the music round. If a browser blocks a clip, select **Enable playback** on the TV.

### Rehearse on several devices

On one computer, use separate browser profiles or private windows for each simulated team. One browser profile stores one controller per room.

For phones on your Wi-Fi, run `pnpm dev`. It listens on the LAN and shows the laptop’s detected IPv4 address in the lobby join URL, QR code and copy button, even when you host from localhost. On a laptop with several adapters, select the Wi-Fi address explicitly with `TRIVIA_LAN_IP=192.168.1.20 pnpm dev` (substitute your laptop’s address). Your network must allow devices to communicate and your firewall must allow the Wrangler port. Browser wake lock needs a secure context and may be unavailable over LAN HTTP. Use a deployed HTTPS domain to rehearse device features before the party.

Run `pnpm simulate` in a second terminal to create two scripted teams, race the buzzer, reconnect a controller, submit answers, and finish a wager round. Open the printed TV link to follow along. Use `TRIVIA_DEMO_PACE=0` for a fast smoke test. The simulator requires `DEV_SIMULATION=true` on loopback in local Wrangler.

## Packs, scoring and themes

- **Christmas Party** uses first to buzz, private text, multiple choice, closest answer, whiteboard, multimedia, a category board with a hidden solo bonus, and a final wager.
- **Christmas Jeopardy** has 25 buzzer clues and one final wager. After the last board answer, choose **Return to board / advance**, then **Load first question**. Teams wager up to their current score before seeing the prompt. Lock wagers, reveal the question, grade the private answers and reveal each team’s result before showing final standings.
- **Gay History Jeopardy** is a six-clue buzzer board with Pride, Trailblazers and Marriage Equality for 100 and 200 points each. After the board, teams wager on a seventh clue in Final Jeopardy.
- **Family Trivia** is a small editable example. Create a game with it, go to **Show controls → Export question pack**, edit the JSON, and import it during setup.
- Select **Classic Game Show** to use the neutral theme. The theme controls the TV and team controller independently of the selected pack.
- Choose **Show controls → Scoring ledger** to reverse an individual award. **Teams → Undo last scoring action** reverses the most recent active award. The ledger retains both the original and its reversal.

Version 1 packs contain rounds with `sequence` or `board` navigation, named categories, and questions with unique IDs. Import validation checks scoring limits, choices, mode constraints, and final-wager placement. Use the included [family pack](src/packs/family.json) as the starting template. [Schema and scoring options](src/engine/pack.ts).

For a music round, use `media: { "kind": "audio", "url": "/media/your-clip.mp3" }` with a file under `public/media/`, or use an HTTPS URL. The `image` and `video` kinds work the same way. Give images descriptive `alt` text and avoid answer-revealing filenames or media metadata. Use clips and photos you have permission to share. HTTPS media URLs are fetched by the TV browser and must work without private credentials. The included audio consists of original synthesized recordings of three traditional melodies. Private family photos should use an HTTPS host with appropriate access controls for the audience.

### Recovery during a game

- **Controllers** reconnect when the game stops updating. Refresh the same browser to restore the team, score, and saved answer.
- **Host** can refresh the page in the same browser or use the room code and saved host key on another browser.
- **Teams** can refresh and reconnect in the same browser. To change phones, copy the **Controller recovery key**, enter it under **Recover controller** on the new phone, and ask the host to approve the transfer. Approval revokes the old phone. Do not clear browser data until the key is saved.
- **Host-added teams** can get an initial controller key from their roster entry. Give it to the team and approve the incoming controller.
- **TV** can refresh at any time. It receives the current public state when it reconnects.

## Connect an agent to a live game

Open the [Connect your AI guide](https://easytrivia.us/connect-ai) or share the [plain-text discovery index](https://easytrivia.us/llms.txt) with your agent.

An agent with browser controls can host directly from chat using the regular [host console](https://easytrivia.us/host). Use **Copy chat prompt** on the AI guide to get started. Enter credentials in the host console when prompted. Agents with read-only browsing can guide you through the controls.

Add `https://easytrivia.us/api/mcp` once as a Streamable HTTP MCP server. For Codex, run `codex mcp add easytrivia --url https://easytrivia.us/api/mcp`. Ask the agent to look up a game or create one. It can ask for the room code for lookup, the site password for creation, or the private room host key for taking over an existing game. An agent that creates a room receives the key and can host immediately. Use private credential inputs when supported. Clients that implement Server Card discovery can look up EasyTrivia through [its AI Catalog](https://easytrivia.us/.well-known/ai-catalog.json).

### Room-specific and local connections

Hosts can connect an agent directly to a live game over **Streamable HTTP**. For a connection dedicated to a single room, use `https://easytrivia.us/api/games/ROOM_CODE/mcp`. Paste it into a remote MCP client. For public standings and the current question, the URL alone is sufficient. To let a trusted agent run the game, choose **Show host key** and set that room key as the client's private bearer token (the `Authorization: Bearer <room key>` header). Keep the key out of URLs and prompts.

For Codex, save the room key in the environment variable `TRIVIA_HOST_KEY` and replace `ROOM_CODE` in this command with your game's code:

```sh
codex mcp add easytrivia --url https://easytrivia.us/api/games/ROOM_CODE/mcp --bearer-token-env-var TRIVIA_HOST_KEY
```

A host needs the five-character room code (in the URL) and the private host key for that same room. The shared site password is used only when creating a room. Ask your agent to call `get_host_guide` for the current phase, next step, and rules for every mode. It can then use `get_game_state` and `send_host_command` to run the show from lobby to final standings. The separate local stdio connection is also available.

For Codex on the host laptop, run this from the repository root with your live room code in place of `ABCDE`:

```sh
codex mcp add trivia --env TRIVIA_GAME_CODE=ABCDE -- node "$PWD/scripts/trivia-mcp.mjs"
```

For other clients, configure this project’s Node.js 26 stdio MCP server in your agent. Replace the path and game code with your own. The server connects to the running room on each tool call.

```json
{
  "mcpServers": {
    "trivia": {
      "command": "node",
      "args": ["/absolute/path/to/trivia/scripts/trivia-mcp.mjs"],
      "env": {
        "TRIVIA_URL": "http://127.0.0.1:8787",
        "TRIVIA_GAME_CODE": "ABCDE"
      }
    }
  }
}
```

Ask the agent to use `get_game_state` for the current round and standings. For an agent running elsewhere, set `TRIVIA_URL` to the reachable LAN or deployed HTTPS origin. To give a trusted agent host access, supply `TRIVIA_HOST_KEY` through its private MCP environment settings using **Show controls → Show host key**. This enables private answers and the `send_host_command` tool, including scoring and advancing the game. Relaunch the MCP server after changing rooms or credentials.

## Verification

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
pnpm exec wrangler deploy --dry-run --outdir .wrangler/deploy-preview
```

`pnpm lint` runs Oxlint correctness checks and type-aware TypeScript rules. Any warning fails the check in local development and CI. `pnpm typecheck` runs the strict TypeScript compiler checks.

`pnpm test` builds the site and runs both Vitest suites. The integration test starts local Wrangler, checks authorization and simultaneous WebSocket commands, and restarts the runtime to verify persisted scores, submissions, credentials, and command receipts. The Playwright suite uses independent host, TV, and phone contexts and keeps traces and screenshots on failure.

## Deploy to Cloudflare

Every push to `main` runs the checks and deploys the verified commit to **https://easytrivia.us**. Pull requests run verification only. To retry a release, run **Deploy to Cloudflare** from the Actions tab on `main`.

The GitHub `production` environment supplies three secrets:

- `CLOUDFLARE_ACCOUNT_ID` identifies the account that owns the active `easytrivia.us` zone.
- `CLOUDFLARE_API_TOKEN` needs the **Editor** role scoped to the existing `trivia` Worker and **Zone → Workers Routes → Write** scoped to `easytrivia.us` to attach the custom domain. For a first deployment, an account owner can create a Worker named `trivia` in the dashboard before assigning the token. If CI creates the Worker itself, the token needs **Admin** at the Workers product scope for that first deployment. [Cloudflare Workers roles](https://developers.cloudflare.com/workers/authorization/workers/)
- `HOST_PASSWORD` is the shared password for creating games. To rotate it, update the environment secret and run the deployment again.

Wrangler deploys the host password with the Worker and attaches the apex custom domain. Cloudflare provisions DNS and TLS. Each game uses a separate SQLite-backed Durable Object in the same production Worker. [Cloudflare custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) · [GitHub Actions authentication](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)

Cloudflare Workers Free supports SQLite-backed Durable Objects. Each room has one authoritative object. WebSocket hibernation and local countdown rendering reduce active runtime usage. Account quotas are shared with other Workers and can interrupt a game if reached. Rehearse on the target account and network before the event. [Cloudflare Durable Objects pricing and limits](https://developers.cloudflare.com/durable-objects/platform/pricing/).

See [Architecture](ARCHITECTURE.md), [Implementation plan](IMPLEMENTATION_PLAN.md) and [Agent guide](AGENTS.md).

## License

Released under the [MIT License](LICENSE).
