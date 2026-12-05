import { Header, CopyButton } from './common'

const starter =
  'Read the current EasyTrivia game state and report the phase and scores. If you have host access, read the host guide and suggest what comes next.'
const hostPrompt =
  'Host this EasyTrivia game. Wait for two approved teams and my cue to start. Guide players through each round, report scores, and ask me to relay spoken or whiteboard answers.'

export function ConnectAi() {
  return (
    <div className="home">
      <Header>
        <a className="button small outline" href="/host">
          Host a game
        </a>
      </Header>
      <main className="ai-guide">
        <h1>Connect your AI</h1>
        <p>
          Ask an agent about your live EasyTrivia game, get help hosting, or let it run the show.
        </p>
        <section className="panel form-stack">
          <h2>Connect to a room</h2>
          <ol>
            <li>
              Open an existing room or <a href="/host">create a game</a>.
            </li>
            <li>
              In the host console, open <strong>Show controls → Game access</strong> and choose{' '}
              <strong>Copy MCP URL</strong>.
            </li>
            <li>
              Add that URL to your agent as a <strong>Streamable HTTP MCP server</strong>. Use a
              client that supports remote MCP servers.
            </li>
            <li>
              For host controls, choose <strong>Show host key</strong> and save the key in your
              client’s private bearer-token setting. The site password is used to create rooms.
            </li>
          </ol>
          <code>https://easytrivia.us/api/games/ROOM_CODE/mcp</code>
          <p>
            Keep the host key in your client’s private settings. Share the room URL for read-only
            access to the public game state.
          </p>
        </section>
        <section className="panel form-stack">
          <h2>Ask about the game</h2>
          <p>
            With the room URL, an agent can report public scores, standings, and the current phase.
            With the host key, it can also explain the rules for the current round, check
            submissions, and suggest what to do next.
          </p>
          <blockquote>{starter}</blockquote>
          <CopyButton value={starter} text="Copy help prompt" />
        </section>
        <section className="panel form-stack">
          <h2>Let your agent host</h2>
          <p>
            A host agent can approve teams, reveal questions, open responses, manage the timer,
            judge answers, adjust scores, and announce the standings. Relay spoken answers and
            physical whiteboard responses if the agent cannot see or hear them.
          </p>
          <blockquote>{hostPrompt}</blockquote>
          <CopyButton value={hostPrompt} text="Copy host prompt" />
          <p>
            The agent starts with <code>get_host_guide</code> and <code>get_game_state</code>, then
            runs actions through <code>send_host_command</code>.
          </p>
        </section>
        <p>
          <a href="/llms.txt">Plain-text discovery guide for agents</a>
        </p>
      </main>
    </div>
  )
}
