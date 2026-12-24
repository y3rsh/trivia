import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Gamepad2,
  Monitor,
  PanelTop,
  Play,
  Snowflake,
  Sparkles,
  UsersRound,
} from 'lucide-react'
import { codePattern, maxTeams, type Theme } from '../engine/protocol'
import { type Pack, packSchema } from '../engine/pack'
import { BackHome, Header, Notice } from './common'
import { api, writeHost } from './live'

export function Home() {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function join(event: FormEvent) {
    event.preventDefault()
    if (!codePattern.test(code)) {
      setError('Enter the five-character game code on the TV.')
      return
    }
    setBusy(true)
    try {
      await api('games/' + code + '/status')
      location.assign('/play/' + code)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Unable to find that game')
      setBusy(false)
    }
  }
  return (
    <div className="home">
      <Header>
        <a className="button small outline" href="/connect-ai">
          Connect your AI
        </a>
        <a className="button small outline" href="/host">
          Host a game <ArrowUpRight size={16} />
        </a>
      </Header>
      <main className="home-main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="hero-edition">
              <Snowflake size={16} /> Christmas Party Edition
            </p>
            <h1 id="hero-title">
              The Christmas
              <br />
              <em>Trivia Party.</em>
            </h1>
            <p className="hero-description">
              Gather your teams, turn on the TV, and see who knows Christmas best. One phone per
              team is all you need.
            </p>
            <form onSubmit={join} className="home-join">
              <label htmlFor="join-code">Have a game code?</label>
              <div className="join-input">
                <input
                  id="join-code"
                  name="code"
                  placeholder="Enter game code"
                  value={code}
                  maxLength={5}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  onChange={(event) => {
                    setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    setError('')
                  }}
                />
                <button className="button cranberry" disabled={busy}>
                  {busy ? 'Joining…' : 'Join game'} <ArrowRight size={19} />
                </button>
              </div>
              <Notice>{error}</Notice>
            </form>
            <div className="hero-actions">
              <a className="text-link light" href="/host">
                <Play size={15} /> Set up a game
              </a>
              <a className="hero-down" href="#how" aria-label="How to play">
                <ArrowDown size={16} />
              </a>
            </div>
          </div>
          <div className="hero-art">
            <img
              src="/christmas-buzzer.jpg"
              alt="A cranberry-red game show buzzer surrounded by evergreen branches, gold ornaments, and Christmas lights"
              width="960"
              height="1200"
            />
            <span className="art-frame" aria-hidden="true" />
            <span className="art-star first" aria-hidden="true">
              ✦
            </span>
            <span className="art-star last" aria-hidden="true">
              ✦
            </span>
          </div>
        </section>
        <section id="how" className="how">
          <div className="how-heading">
            <div>
              <p className="eyebrow">
                <Sparkles size={14} /> How to play
              </p>
              <h2>Get the party started.</h2>
            </div>
            <p>
              <UsersRound size={18} /> Up to {maxTeams} teams
            </p>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-icon">
                <PanelTop size={22} />
              </span>
              <div>
                <h3>Host on a laptop</h3>
                <p>
                  Pick a question pack. Run the show yourself or connect an AI agent from Show
                  controls.
                </p>
              </div>
            </article>
            <article>
              <span className="how-icon">
                <Monitor size={22} />
              </span>
              <div>
                <h3>Put it on the TV</h3>
                <p>Show questions, the timer, and live scores.</p>
              </div>
            </article>
            <article>
              <span className="how-icon">
                <Gamepad2 size={22} />
              </span>
              <div>
                <h3>Play from a phone</h3>
                <p>Scan the game QR code and join your team.</p>
              </div>
            </article>
          </div>
        </section>
      </main>
    </div>
  )
}

type PackSummary = { id: string; name: string; description: string; questions: number }

export function HostSetup({ requestedCode }: { requestedCode?: string }) {
  const [packs, setPacks] = useState<PackSummary[]>([])
  const [packId, setPackId] = useState('christmas-party')
  const [imported, setImported] = useState<Pack | null>(null)
  const [title, setTitle] = useState('Christmas Party')
  const [themeOverride, setTheme] = useState<Theme>()
  const theme = themeOverride ?? (packId === 'gay-history-jeopardy' ? 'classic' : 'christmas')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState(requestedCode ?? localStorage.getItem('trivia-last-host') ?? '')
  const [token, setToken] = useState('')
  const [createError, setCreateError] = useState('')
  const [resumeError, setResumeError] = useState('')
  const [busy, setBusy] = useState(false)
  const [recovering, setRecovering] = useState(false)
  useEffect(() => {
    api<PackSummary[]>('packs')
      .then(setPacks)
      .catch((error: unknown) =>
        setCreateError(error instanceof Error ? error.message : 'Could not load packs'),
      )
  }, [])
  async function create(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setCreateError('')
    try {
      const game = await api<{ code: string; token: string }>('games', {
        title,
        theme,
        packId,
        password,
        pack: packId === 'import' ? (imported ?? undefined) : undefined,
      })
      writeHost(game.code, game.token)
      location.assign('/host/' + game.code)
    } catch (error) {
      setCreateError((error as Error).message)
      setBusy(false)
    }
  }
  async function resume(event: FormEvent) {
    event.preventDefault()
    setResumeError('')
    if (!codePattern.test(code)) {
      setResumeError('Enter a valid game code.')
      return
    }
    if (!token && !localStorage.getItem('trivia-host:' + code)) {
      setResumeError('Enter the host key saved when this game was created.')
      return
    }
    setRecovering(true)
    try {
      await api(
        'games/' + code + '/pack',
        undefined,
        token || localStorage.getItem('trivia-host:' + code) || undefined,
      )
      if (token) writeHost(code, token)
      location.assign('/host/' + code)
    } catch (error) {
      setResumeError((error as Error).message)
      setRecovering(false)
    }
  }
  return (
    <>
      <Header label="Host setup">
        <BackHome />
      </Header>
      <main className="setup-shell">
        <header className="setup-title">
          <p className="eyebrow">
            <Snowflake size={16} /> Host a game
          </p>
          <h1>Set up your show.</h1>
          <p>Open the host console on your laptop and share the display on the TV.</p>
        </header>
        <div className="setup-grid">
          <form className="panel form-stack" onSubmit={create}>
            <h2>Create a game</h2>
            <label>
              Game title
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                maxLength={70}
              />
            </label>
            <label>
              Question pack
              <select
                value={packId}
                onChange={(event) => {
                  const next = event.target.value
                  const selected = packs.find((pack) => pack.id === next)
                  if (selected && title === packs.find((pack) => pack.id === packId)?.name) {
                    setTitle(selected.name)
                  }

                  setPackId(next)
                }}
              >
                {packs.map((pack) => (
                  <option value={pack.id} key={pack.id}>
                    {pack.name} · {pack.questions} questions
                  </option>
                ))}
                <option value="import">Import a JSON pack</option>
              </select>
            </label>
            {packId === 'import' ? (
              <label>
                Pack file
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={async (event) => {
                    setImported(null)
                    setCreateError('')
                    const file = event.target.files?.[0]
                    if (!file) return
                    try {
                      if (file.size > 400000) throw new Error('The pack exceeds 400 KB.')
                      setImported(packSchema.parse(JSON.parse(await file.text())))
                    } catch (error) {
                      setCreateError(
                        'Could not import the pack. ' +
                          (error instanceof Error ? error.message : 'Check the JSON.'),
                      )
                    }
                  }}
                />
                {imported && <small>{imported.name} is ready</small>}
              </label>
            ) : (
              <small className="field-note">
                {packs.find((pack) => pack.id === packId)?.description}
              </small>
            )}
            <label>
              Theme
              <select value={theme} onChange={(event) => setTheme(event.target.value as Theme)}>
                <option value="christmas">Christmas Party</option>
                <option value="classic">Classic Game Show</option>
              </select>
            </label>
            <label>
              Host password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
            <Notice>{createError}</Notice>
            <button
              className="button primary"
              disabled={
                busy || (packId === 'import' && !imported) || (!packs.length && packId !== 'import')
              }
            >
              {busy ? 'Creating…' : 'Create game'} <ArrowRight size={18} />
            </button>
          </form>
          <form className="panel form-stack" onSubmit={resume}>
            <h2>Resume a game</h2>
            <p className="muted">
              Use the game code. On a different browser, enter your saved host key as well.
            </p>
            <label>
              Game code
              <input
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                maxLength={5}
                required
              />
            </label>
            <label>
              Host key
              <input
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value.trim())}
                autoComplete="off"
              />
            </label>
            <Notice>{resumeError}</Notice>
            <button className="button secondary" disabled={recovering}>
              {recovering ? 'Opening…' : 'Resume game'} <ArrowRight size={18} />
            </button>
          </form>
        </div>
      </main>
    </>
  )
}
