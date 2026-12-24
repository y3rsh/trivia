import { Header, CopyButton } from './common'

const browserPrompt =
  'Help me host an EasyTrivia game from this chat. Open https://easytrivia.us/host in your browser. Ask whether I want to create or resume a game. If I’m creating one, let me enter the site password in the browser. If I’m resuming, ask for the room code and let me enter the host key if needed. Tell me how teams can join, wait for my cue to start, and report scores as we play.'
const starter = 'Ask for my EasyTrivia room code, then tell me the phase and scores.'
const hostPrompt =
  'Help me create or host an EasyTrivia game. Ask for the room code or the site password as needed. Start on my cue, even if no teams have joined yet. Guide players through each round, report scores, and ask me to relay spoken or whiteboard answers.'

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
          <h2>Run a game from chat</h2>
          <p>
            Paste this prompt into a chat with browser controls. Your agent can use the host console
            to run the game. Enter any password or host key directly in the browser when prompted.
          </p>
          <blockquote>{browserPrompt}</blockquote>
          <CopyButton value={browserPrompt} text="Copy chat prompt" />
          <p>
            Browser controls let the agent click buttons and fill forms. An agent with read-only
            browsing can explain the rules and guide you through the controls.
          </p>
        </section>
        <section className="panel form-stack">
          <h2>Connect with MCP</h2>
          <p>
            Add this URL as a <strong>Streamable HTTP MCP server</strong> in your agent’s settings.
          </p>
          <code>{new URL('/api/mcp', location.origin).href}</code>
          <CopyButton value={new URL('/api/mcp', location.origin).href} text="Copy MCP URL" />
          <p>
            Then ask your agent to open a game or create one. It can ask for the five-character room
            code or the site password as needed.
          </p>
        </section>
        <section className="panel form-stack">
          <h2>Ask about the game</h2>
          <p>
            With the room code, an agent can report public scores, standings, and the current phase.
            With the host key, it can also explain the rules for the current round, check
            submissions, and suggest what to do next.
          </p>
          <blockquote>{starter}</blockquote>
          <CopyButton value={starter} text="Copy help prompt" />
        </section>
        <section className="panel form-stack">
          <h2>Let your agent host</h2>
          <p>
            When your agent creates a game, it receives the host key and can start hosting. To take
            over an existing game, give a trusted agent the room’s private host key from{' '}
            <strong>Show controls → Game access</strong>. Use private inputs when your client
            provides them.
          </p>
          <p>
            A host agent can approve teams, judge answers, adjust scores, and announce the
            standings. Revealing a question opens responses and starts the timer immediately. For
            text, multiple choice and closest-answer questions, the last eligible submission reveals
            the solution and team answers automatically. Final wagers are revealed one team at a
            time. Relay spoken answers and physical whiteboard responses if the agent cannot see or
            hear them.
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
