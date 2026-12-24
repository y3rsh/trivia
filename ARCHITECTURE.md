# Trivia architecture

```mermaid
flowchart LR
  Host[Host browser]
  TV[TV browser]
  Phone[Team browser]
  Worker[Cloudflare Worker and Static Assets]
  Room[GameRoom Durable Object]
  Store[(SQLite-backed storage)]
  Host <--> Worker
  TV <--> Worker
  Phone <--> Worker
  Worker <--> Room
  Room <--> Store
```

## Authority and persistence

Room codes resolve to one `GameRoom` instance. The Worker validates creation, generates the code and host credential, and uses an atomic room claim so collisions cannot overwrite games. The same Durable Object class supplies separate admission buckets for rate limiting room creation. Room objects persist state, scoring events, recent lifecycle events, credential hashes, and command receipts in the SQLite-backed synchronous key-value API. No D1 database or external service is involved.

`src/engine/game.ts` defines game phases and rules. The room executes validated commands synchronously after authentication. For each accepted command, state and its acknowledgment commit in one transaction before broadcasting. A repeated command ID receives the original receipt. The scoring ledger records signed deltas and reversals and is the source of team scores. Buzzer order follows server command arrival.

`reveal` moves directly from `selected` to `open` and sets the deadline from server time and the question duration in the same transaction. Old room preferences are ignored. The `question` phase remains readable for rooms saved before this change.

A timer stores a deadline or a paused remaining duration. A Durable Object alarm closes submissions and broadcasts the change. Command handling also checks for expiration before applying a new action, including if the runtime receives a command before the alarm runs. Browsers render countdowns from a snapshot and a server clock offset.

## Protocol and access

| Endpoint                        | Access                                  | Purpose                                                                    |
| ------------------------------- | --------------------------------------- | -------------------------------------------------------------------------- |
| `GET /api/join-address`         | Public                                  | Resolve the phone join origin using the LAN interface in local development |
| `GET /api/packs`                | Public                                  | Pack names, descriptions and question counts                               |
| `POST /api/games`               | Configured host password                | Create a game and issue a room credential                                  |
| `GET /api/games/:code/status`   | Public                                  | Discover an existing game                                                  |
| `POST /api/games/:code/join`    | Open registration                       | Register a controller and issue its recovery key                           |
| `POST /api/games/:code/recover` | Controller recovery key                 | Request a host-approved transfer                                           |
| `POST /api/games/:code/invite`  | Host bearer credential                  | Issue a recovery key to a manually added team                              |
| `GET /api/games/:code/pack`     | Host bearer credential                  | Export the versioned pack                                                  |
| `GET /api/games/:code/socket`   | WebSocket, role via first message       | Receive snapshots and submit commands                                      |
| `GET /api/dev`                  | Local Wrangler with the simulation flag | Confirm simulation is available                                            |

Browser requests use the same origin. Socket clients send `hello` with an optional token. A tokenless client is a presentation viewer. Authenticated clients receive acknowledgments for commands keyed by a UUID. Clients replay commands that lost their acknowledgment after reconnect. The Worker hashes random access and recovery tokens before storing them. A transfer updates the active controller credential at approval and disconnects the old controller. Attachments preserve role and credential metadata across WebSocket hibernation. [Cloudflare WebSocket hibernation documentation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/).

`src/engine/view.ts` creates a separate snapshot for each role. While grading, the display projection subtracts current judgment points before sorting teams until the answer is revealed, except on the explicit scores screen. Host and team projections use the ledger totals throughout. Correct answers stay on the server until the appropriate reveal. The last eligible `submit` for text, choice, closest or wager runs the same transition as `answer` within the submission transaction. It stops the timer, applies automatic scoring, marks the question used and publishes the solution and submissions except for wagers. All approved teams count, including disconnected teams, unless a solo bonus limits eligibility. Buzzes and whiteboard readiness remain host-controlled. The host can toggle visibility with `showAnswers`. Final wagers remain private until each team’s individual reveal. Question pack JSON ships with the Worker. The browser bundle contains the pack schema and built-in pack summaries come from an API.

## Frontends and content

The host console uses the same snapshot stream as the TV and controller, with additional answers, scoring details, and team management controls. The TV uses presentation overlays controlled by the host. The engine increments `sound.sequence` on accepted buzzes, host cues and judgments. Final wagers emit their result cue only on reveal. The TV synthesizes new cues with Web Audio after a user gesture and skips the first snapshot to avoid replay on load. Team controls change with the round and interaction mode. Starting requires no teams. The engine projects `canAddTeams` until final wagers lock or the game finishes. Phone joins also require unlocked registration. Hosts can add or approve teams during play, and newly approved teams count toward an open question unless it is a solo bonus. Registration supports up to eight active or pending teams and one active controller per team.

All built-in packs, including Gay History Jeopardy, use the same versioned schema as imports. The Worker builds Christmas Jeopardy from the Christmas Party board, converting all 25 questions to buzzer mode and removing choices. It appends the Christmas Party final wager as a separate sequential round. Gay History Jeopardy has its own six-clue board and a separate final wager. Mode configuration travels with each question. Sequential and category-board navigation share the question lifecycle. The Classic theme uses the same components and changes the shared tokens.

## Operating assumptions

- One private event per room. Public viewers can watch if they know its code. The host may lock registration or require approval for new teams.
- The room snapshot and receipts persist between events and process restarts. There is no automatic room retention or cleanup in this version.
- Hosting uses a shared deployment password plus independent room keys. A host can resume another browser using the room key. Losing both the stored and copied key leaves that room without a recoverable host.
- The default pack is long enough to choose from. Ending a round skips the unused questions in it.
- The local simulator is a script outside the asset bundle. It requires both a local-only binding and a loopback origin, and authenticates with the configured local host password.
- Deployment uses static assets for the SPA and routes `/api/*` through the Worker. [Cloudflare SPA routing documentation](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/).

A room also accepts stateless MCP Streamable HTTP requests at `/api/games/{code}/mcp`. The Durable Object selects the display projection for anonymous requests and authenticates host requests with the room's bearer key on every call. Agent and WebSocket commands share the engine, receipt store, alarms and broadcasts.

The site-wide MCP endpoint at `/api/mcp` accepts room codes as tool arguments and shares game creation and its admission limit with the browser API. The selected Durable Object validates the room key and uses the same command receipts as the room-specific endpoint. The public AI Catalog points to the site-wide Server Card.

Player controllers send WebSocket pings and compare the room version in each pong with their latest snapshot. A missing reply or mismatched version triggers reconnection with the stored team credential and the normal command receipt retry path.
