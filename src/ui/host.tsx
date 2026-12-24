import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Clock3,
  Eye,
  Flag,
  Gamepad2,
  KeyRound,
  Monitor,
  Play,
  Radio,
  Settings,
  UsersRound,
  Volume2,
} from 'lucide-react'
import { colors, maxTeams, soundCues, type Command } from '../engine/protocol'
import { modeNames } from '../engine/pack'
import type { Snapshot } from '../engine/view'
import { Board, CopyButton, Header, JoinBadge, Notice, Status, ThemeFrame, Timer } from './common'
import { HostSetup } from './home'
import { api, readHost, useCountdown, useRoom } from './live'
import { TeamForm } from './team-form'

type Send = (command: Command) => boolean
const phaseNames: Record<Snapshot['phase'], string> = {
  lobby: 'Lobby',
  round: 'Round introduction',
  board: 'Category board',
  selected: 'Question selected',
  question: 'Question on TV',
  open: 'Submissions open',
  buzzed: 'First buzz',
  locked: 'Submissions closed',
  answer: 'Answer revealed',
  wager: 'Taking wagers',
  finished: 'Game finished',
}
const sendType =
  (send: Send, type: 'start' | 'next' | 'reveal' | 'open' | 'close' | 'answer' | 'lockWagers') =>
  () =>
    send({ type })

export function Host({ code }: { code: string }) {
  const token = readHost(code)
  if (!token) return <HostSetup requestedCode={code} />
  return <Console code={code} token={token} />
}

function Console({ code, token }: { code: string; token: string }) {
  const { snapshot: state, connection, error, setError, send } = useRoom(code, token)
  const seconds = useCountdown(state)
  const [expandKey, setExpandKey] = useState(false)
  const [section, setSection] = useState<'game' | 'teams' | 'controls'>('game')
  const [tabAfterLobby, setTabAfterLobby] = useState(false)
  const phase = state?.phase
  const mode = state?.question?.mode
  useEffect(() => {
    if (!phase || connection !== 'live') return
    const keyboard = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        !event.altKey ||
        !event.shiftKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.repeat ||
        target?.closest('input, textarea, select, [contenteditable]')
      )
        return
      const key = event.code
      if (key === 'KeyR' && phase === 'selected') send({ type: 'reveal' })
      if (key === 'KeyO' && ['question', 'locked', 'buzzed'].includes(phase)) send({ type: 'open' })
      if (key === 'KeyO' && phase === 'open') send({ type: 'close' })
      if (key === 'KeyN' && ['round', 'answer'].includes(phase)) send({ type: 'next' })
      if (key === 'KeyA' && ['question', 'open', 'locked', 'buzzed'].includes(phase))
        send({ type: 'answer' })
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [phase, connection, send])

  async function exportPack() {
    try {
      const pack = await api('games/' + code + '/pack', undefined, token)
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }),
      )
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'trivia-' + code.toLowerCase() + '.json'
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (problem) {
      setError((problem as Error).message)
    }
  }
  if (!state)
    return (
      <>
        <Header label="Host console">
          <a className="text-link" href="/host">
            Host setup
          </a>
        </Header>
        <main className="setup-shell">
          <div className="panel">
            <Status connection={connection} />
            <h1>
              {connection === 'expired'
                ? 'Host access expired'
                : connection === 'missing'
                  ? 'Game not found'
                  : 'Opening host console…'}
            </h1>
            <Notice>{error}</Notice>
            <a href="/host" className="button secondary">
              Host setup <ArrowRight size={17} />
            </a>
          </div>
        </main>
      </>
    )
  const connectedTeams = state.teams.filter((team) => team.connected).length
  const approved = state.teams.filter((team) => team.status === 'approved').length
  const eligibleTeams = state.teams.filter(
    (team) => team.status === 'approved' && (!state.solo || state.solo === team.id),
  )
  const respondingTeams = eligibleTeams.filter((team) =>
    mode === 'buzz' ? state.buzzes.includes(team.id) : team.submitted || team.ready,
  )

  const pending = state.teams.filter(
    (team) => team.status === 'pending' || team.transferPending,
  ).length
  const question = state.question
  const active = state.teams.find((team) => team.id === state.activeBuzzer)
  const live = connection === 'live'
  const canAdvance =
    mode !== 'wager' || state.responses.filter((response) => response.revealed).length === approved
  const keySection = section === 'game' && phase === 'lobby' && !tabAfterLobby
  const setTab = (name: typeof section) => {
    setSection(name)
    setTabAfterLobby(true)
  }

  return (
    <ThemeFrame theme={state.theme} className="host-frame">
      <Header label="Host console">
        <Status connection={connection} />
        <a
          className="button primary small"
          href={'/display/' + code}
          target="_blank"
          rel="noreferrer"
        >
          <Monitor size={17} /> Open TV display
        </a>
      </Header>
      <main className="host-shell">
        <header className="host-heading">
          <div>
            <p className="eyebrow">
              <Radio size={15} /> Live game <span className="header-code">{code}</span>
            </p>
            <h1>{state.title}</h1>
          </div>
          <div className="host-stat">
            <UsersRound size={21} />
            <div>
              <strong>
                {connectedTeams}/{approved} teams live
              </strong>
              <span>{state.remaining} questions remaining</span>
            </div>
          </div>
        </header>
        <nav className="host-tabs" aria-label="Host console sections">
          <button aria-pressed={section === 'game'} onClick={() => setTab('game')}>
            <Gamepad2 size={17} /> Game
          </button>
          <button aria-pressed={section === 'teams'} onClick={() => setTab('teams')}>
            <UsersRound size={17} /> Teams
            {pending > 0 && <span className="tab-count">{pending}</span>}
          </button>
          <button aria-pressed={section === 'controls'} onClick={() => setTab('controls')}>
            <Settings size={17} /> Show controls
          </button>
        </nav>
        <Notice>{error}</Notice>
        {!live && <Notice>Controls are paused until the connection returns.</Notice>}
        <fieldset disabled={!live} className="workspace">
          {section === 'game' && (
            <div className="host-grid">
              <div className="host-main-column">
                <section className="panel game-panel">
                  <header className="panel-heading">
                    <div>
                      <p className="eyebrow">
                        {state.round
                          ? 'Round ' + state.round.number + ' of ' + state.round.total
                          : 'Game lobby'}
                      </p>
                      <h2>{state.round?.name ?? 'Get your teams ready'}</h2>
                    </div>
                    <span className="phase-pill">{phaseNames[state.phase]}</span>
                  </header>
                  {phase === 'lobby' && (
                    <>
                      <p className="muted">
                        You can start before anyone joins. Teams can use the game code or scan the
                        QR code while registration is open.
                      </p>
                      <div className="button-row">
                        <button className="button primary" onClick={sendType(send, 'start')}>
                          <Play size={17} /> Start game
                        </button>
                        <a
                          className="button secondary"
                          href={'/display/' + code}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View lobby <Monitor size={17} />
                        </a>
                      </div>
                    </>
                  )}
                  {phase === 'round' && (
                    <div className="button-row">
                      <button className="button primary" onClick={sendType(send, 'next')}>
                        {state.round?.navigation === 'board'
                          ? 'Open category board'
                          : 'Load first question'}{' '}
                        <ArrowRight size={17} />
                      </button>
                      <button
                        className="button secondary"
                        onClick={() => {
                          if (confirm('Skip all remaining questions in this round?'))
                            send({ type: 'endRound' })
                        }}
                      >
                        Skip round
                      </button>
                    </div>
                  )}
                  {state.round?.navigation === 'sequence' &&
                    (phase === 'round' || (phase === 'answer' && mode !== 'wager')) &&
                    state.round.questions.some((item) => !item.used) && (
                      <label className="inline-field">
                        Choose a question
                        <select
                          value=""
                          onChange={(event) => {
                            if (event.target.value)
                              send({ type: 'select', questionId: event.target.value })
                          }}
                        >
                          <option value="">Follow pack order</option>
                          {state.round.questions
                            .filter((item) => !item.used)
                            .map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.category} · {item.prompt}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                  {phase === 'board' && state.round && (
                    <>
                      <Board
                        round={state.round}
                        canSelect
                        onSelect={(questionId) => send({ type: 'select', questionId })}
                      />
                      <label className="inline-field">
                        Allow a team to choose
                        <select
                          value={state.granted ?? ''}
                          onChange={(event) =>
                            send({ type: 'grant', teamId: event.target.value || null })
                          }
                        >
                          <option value="">Host only</option>
                          {state.teams
                            .filter((team) => team.status === 'approved')
                            .map((team) => (
                              <option key={team.id} value={team.id}>
                                {team.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button
                        className="button secondary small"
                        onClick={() => {
                          if (confirm('End this round and skip its unused questions?'))
                            send({ type: 'endRound' })
                        }}
                      >
                        End round
                      </button>
                    </>
                  )}
                  {phase === 'finished' && <p>Final standings are on the TV.</p>}
                  {question && (
                    <>
                      <div className="question-admin">
                        <p className="eyebrow">
                          {question.category} · {modeNames[question.mode]} · {question.points} pts
                          {question.bonus ? ' · Bonus' : ''}
                        </p>
                        <h3>{question.prompt}</h3>
                        {question.options && (
                          <ul className="admin-options">
                            {question.options.map((option) => (
                              <li key={option}>{option}</li>
                            ))}
                          </ul>
                        )}
                        <div className="answer-key">
                          <span>Answer key</span>
                          <strong>{question.answer}</strong>
                          {Boolean(question.alternatives?.length) && (
                            <small>Also accept {question.alternatives?.join(', ')}</small>
                          )}
                          {question.explanation && <small>{question.explanation}</small>}
                          {question.source && (
                            <small>
                              <a
                                className="source-link"
                                href={question.source}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Question source
                              </a>
                            </small>
                          )}
                        </div>
                      </div>
                      {phase === 'selected' && (
                        <p>Revealing opens responses and starts the timer.</p>
                      )}
                      {phase === 'open' && mode !== 'buzz' && mode !== 'whiteboard' && (
                        <p className="muted">
                          {mode === 'wager'
                            ? 'Grading opens when all teams answer. Reveal each wager separately.'
                            : state.solo
                              ? 'The answer appears on TV when the solo team submits.'
                              : 'The solution and team answers appear on TV when all teams submit.'}
                        </p>
                      )}
                      <div className="button-row game-actions">
                        {phase === 'wager' && (
                          <button className="button primary" onClick={sendType(send, 'lockWagers')}>
                            Lock wagers
                          </button>
                        )}
                        {phase === 'selected' && (
                          <button className="button primary" onClick={sendType(send, 'reveal')}>
                            <Eye size={17} /> Reveal question
                          </button>
                        )}
                        {['question', 'locked', 'buzzed'].includes(state.phase) && (
                          <button
                            className="button primary"
                            disabled={Boolean(active && active.verdict !== 'incorrect')}
                            onClick={sendType(send, 'open')}
                          >
                            {mode === 'buzz'
                              ? phase === 'buzzed'
                                ? 'Reopen buzzers'
                                : 'Enable buzzers'
                              : 'Open submissions'}
                          </button>
                        )}
                        {['open', 'buzzed'].includes(state.phase) && (
                          <button className="button secondary" onClick={sendType(send, 'close')}>
                            {mode === 'buzz' ? 'Disable buzzers' : 'Close submissions'}
                          </button>
                        )}
                        {['question', 'open', 'locked', 'buzzed'].includes(state.phase) && (
                          <button className="button secondary" onClick={sendType(send, 'answer')}>
                            Reveal answer
                          </button>
                        )}
                        {phase === 'answer' && mode !== 'wager' && (
                          <button
                            className="button secondary"
                            onClick={() => send({ type: 'showAnswers' })}
                          >
                            {state.answersVisible
                              ? 'Hide submitted answers'
                              : 'Show submitted answers'}
                          </button>
                        )}
                        {phase === 'answer' && (
                          <button
                            className="button primary"
                            disabled={!canAdvance}
                            onClick={sendType(send, 'next')}
                          >
                            {mode === 'wager'
                              ? 'Show final standings'
                              : state.round?.navigation === 'board'
                                ? 'Return to board / advance'
                                : 'Next question'}{' '}
                            <ArrowRight size={17} />
                          </button>
                        )}
                        {phase === 'answer' && mode !== 'wager' && (
                          <button
                            className="button secondary"
                            onClick={() => {
                              if (confirm('End this round and skip its unused questions?'))
                                send({ type: 'endRound' })
                            }}
                          >
                            End round
                          </button>
                        )}
                        {['selected', 'question', 'open', 'buzzed', 'locked', 'wager'].includes(
                          state.phase,
                        ) && (
                          <button
                            className="button ghost"
                            onClick={() => {
                              if (
                                confirm(
                                  'Skip this question? Any points already awarded stay in the ledger.',
                                )
                              )
                                send({ type: 'skip' })
                            }}
                          >
                            Skip question
                          </button>
                        )}
                      </div>
                      {['question', 'open', 'buzzed', 'locked'].includes(state.phase) && (
                        <div className="host-timer">
                          <Clock3 size={18} />
                          <Timer seconds={seconds} deadline={state.timer.deadline} />
                          <button
                            className="button small secondary"
                            disabled={phase !== 'open' && phase !== 'question'}
                            onClick={() =>
                              send({ type: state.timer.deadline ? 'pauseTimer' : 'startTimer' })
                            }
                          >
                            {state.timer.deadline ? 'Pause' : 'Start timer'}
                          </button>
                          <button
                            className="button small secondary"
                            onClick={() => send({ type: 'resetTimer' })}
                          >
                            Reset
                          </button>
                        </div>
                      )}
                      {question.media &&
                        ['question', 'open', 'buzzed', 'locked', 'answer'].includes(
                          state.phase,
                        ) && (
                          <div className="host-timer">
                            <Volume2 size={18} />
                            <span>Media</span>
                            {(['play', 'pause', 'restart'] as const).map((action) => (
                              <button
                                className="button small secondary capitalize"
                                aria-label={action + ' media'}
                                key={action}
                                onClick={() => send({ type: 'media', action })}
                              >
                                {action}
                              </button>
                            ))}
                          </div>
                        )}
                    </>
                  )}
                </section>
                {question && (
                  <section className="panel submissions">
                    <header className="panel-heading">
                      <div>
                        <p className="eyebrow">
                          {mode === 'wager' ? 'Private wagers' : 'Live responses'}
                        </p>
                        <h2>{mode === 'buzz' ? 'Buzzer order' : 'Team answers'}</h2>
                      </div>
                      <span className="phase-pill">
                        {respondingTeams.length} / {eligibleTeams.length}
                      </span>
                    </header>
                    {mode === 'buzz' && !state.buzzes.length && (
                      <p className="muted">No team has buzzed yet.</p>
                    )}
                    {(mode === 'buzz'
                      ? state.buzzes
                          .map((id) => state.responses.find((response) => response.teamId === id))
                          .filter(Boolean)
                      : state.responses
                    ).map((response) => {
                      if (!response) return null
                      const team = state.teams.find((item) => item.id === response.teamId)
                      if (
                        !team ||
                        team.status !== 'approved' ||
                        (state.solo && state.solo !== team.id)
                      )
                        return null
                      return (
                        <div className="response-row" key={team.id}>
                          <div>
                            <strong>
                              {team.avatar} {team.name}
                            </strong>
                            <p>
                              {response.value ??
                                (mode === 'buzz'
                                  ? 'Verbal answer'
                                  : team.ready
                                    ? 'Whiteboard ready'
                                    : 'No answer yet')}
                              {response.suggested && mode !== 'closest'
                                ? ' · Acceptable match'
                                : ''}
                              {response.distance !== undefined
                                ? ' · Distance ' + response.distance
                                : ''}
                              {response.wager != null ? ' · Wager ' + response.wager : ''}
                            </p>
                          </div>
                          {response.judgment && (
                            <span className={'verdict ' + response.judgment}>
                              {response.judgment}
                            </span>
                          )}
                          <div className="button-row">
                            {['buzzed', 'locked', 'answer'].includes(state.phase) &&
                              !response.revealed && (
                                <>
                                  <button
                                    className="button small positive"
                                    onClick={() =>
                                      send({ type: 'judge', teamId: team.id, verdict: 'correct' })
                                    }
                                    aria-label={team.name + ' correct'}
                                  >
                                    Correct
                                  </button>
                                  <button
                                    className="button small negative"
                                    onClick={() =>
                                      send({ type: 'judge', teamId: team.id, verdict: 'incorrect' })
                                    }
                                    aria-label={team.name + ' incorrect'}
                                  >
                                    Incorrect
                                  </button>
                                  {mode !== 'wager' && (
                                    <PartialCredit
                                      key={question.id}
                                      name={team.name}
                                      maximum={question.points}
                                      onApply={(points) =>
                                        send({
                                          type: 'judge',
                                          teamId: team.id,
                                          verdict: 'partial',
                                          points,
                                        })
                                      }
                                    />
                                  )}
                                </>
                              )}
                            {mode === 'wager' && phase === 'answer' && !response.revealed && (
                              <button
                                className="button small primary"
                                disabled={Boolean(response.value && !response.judgment)}
                                onClick={() => send({ type: 'revealWager', teamId: team.id })}
                              >
                                Reveal wager
                              </button>
                            )}
                            {response.revealed && <span className="phase-pill">On TV</span>}
                          </div>
                        </div>
                      )
                    })}
                  </section>
                )}
              </div>
              <aside className="host-side">
                {state.canAddTeams && !state.registrationLocked && !question && (
                  <section className="panel host-join">
                    <JoinBadge code={code} copy />
                  </section>
                )}
                <section className="panel">
                  <header className="panel-heading">
                    <h2>Scores</h2>
                    <button
                      className="button small secondary"
                      onClick={() =>
                        send({
                          type: 'screen',
                          screen: state.screen === 'scores' ? 'game' : 'scores',
                        })
                      }
                    >
                      {state.screen === 'scores' ? 'Return to game' : 'Show on TV'}
                    </button>
                  </header>
                  {!state.teams.length && <p className="muted">Waiting for teams to join.</p>}
                  {state.teams.map((team) => (
                    <div className="host-score-row" key={team.id}>
                      <span className="team-avatar" style={{ background: team.color }}>
                        {team.avatar}
                      </span>
                      <span>
                        <strong>{team.name}</strong>
                        <small>
                          {team.status === 'pending'
                            ? 'Needs approval'
                            : team.connected
                              ? 'Connected'
                              : 'Offline'}
                        </small>
                      </span>
                      <strong>{team.score}</strong>
                    </div>
                  ))}
                </section>
                {keySection && (
                  <section className="panel host-shortcuts">
                    <h3>Joining from another device?</h3>
                    <p className="muted">Keep the TV and phones on the same reachable address.</p>
                    <button className="text-link" onClick={() => setTab('controls')}>
                      <KeyRound size={16} /> Show host key
                    </button>
                  </section>
                )}
              </aside>
            </div>
          )}
          {section === 'teams' && (
            <div className="host-grid">
              <section className="panel">
                <header className="panel-heading">
                  <h2>Team roster</h2>
                  <span className="phase-pill">
                    {approved}/{maxTeams}
                  </span>
                </header>
                {state.teams.map((team) => (
                  <TeamAdmin
                    key={team.id}
                    team={team}
                    code={code}
                    token={token}
                    phase={state.phase}
                    canAddTeams={state.canAddTeams}
                    send={send}
                  />
                ))}
                {!state.teams.length && <p className="muted">Teams appear here when they join.</p>}
                <div className="button-row">
                  <button
                    className="button secondary small"
                    disabled={!state.canAddTeams}
                    onClick={() =>
                      send({ type: 'registration', locked: !state.registrationLocked })
                    }
                  >
                    {state.registrationLocked ? 'Unlock registration' : 'Lock registration'}
                  </button>
                  <button
                    className="button secondary small"
                    disabled={!state.canAddTeams}
                    onClick={() =>
                      send({ type: 'approvalRequired', enabled: !state.approvalRequired })
                    }
                  >
                    {state.approvalRequired ? 'Turn off join approval' : 'Require join approval'}
                  </button>
                  <button className="button secondary small" onClick={() => send({ type: 'undo' })}>
                    Undo last scoring action
                  </button>
                </div>
              </section>
              {state.canAddTeams && (
                <section className="panel">
                  <h2>Add a team</h2>
                  <p className="muted">
                    Add a team manually, then issue a controller key from its roster entry if
                    needed.
                  </p>
                  <TeamForm
                    action="Add team"
                    onSubmit={(profile) => send({ type: 'addTeam', profile })}
                  />
                </section>
              )}
            </div>
          )}
          {section === 'controls' && (
            <div className="host-grid">
              <section className="panel form-stack">
                <h2>Presentation controls</h2>
                <div className="button-row">
                  {(['game', 'scores', 'intermission', 'welcome'] as const).map((screen) => (
                    <button
                      key={screen}
                      className={
                        'button small capitalize ' +
                        (state.screen === screen ? 'primary' : 'secondary')
                      }
                      onClick={() => send({ type: 'screen', screen })}
                    >
                      {screen}
                    </button>
                  ))}
                </div>
                <h3>Sound cues</h3>
                <div className="button-row">
                  {soundCues.map((sound) => (
                    <button
                      key={sound}
                      className="button secondary small capitalize"
                      onClick={() => send({ type: 'sound', sound })}
                    >
                      <Volume2 size={15} />
                      {sound}
                    </button>
                  ))}
                </div>
                <h3>Keyboard shortcuts</h3>
                <p className="muted">
                  <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>R</kbd> Reveal question <kbd>Alt</kbd> +{' '}
                  <kbd>Shift</kbd> + <kbd>O</kbd> Open/close responses <kbd>Alt</kbd> +{' '}
                  <kbd>Shift</kbd> + <kbd>A</kbd> Reveal answer <kbd>Alt</kbd> + <kbd>Shift</kbd> +{' '}
                  <kbd>N</kbd> Advance
                </p>
                <button
                  className="button negative"
                  disabled={phase === 'finished'}
                  onClick={() => {
                    if (confirm('End this game and display the final standings?'))
                      send({ type: 'finish' })
                  }}
                >
                  <Flag size={16} /> End game
                </button>
              </section>
              <div className="host-side">
                <section className="panel form-stack">
                  <h2>Game access</h2>
                  <h3>Connect an AI agent</h3>
                  <p className="muted">
                    Add this MCP URL once. Give your agent room code <strong>{code}</strong> for
                    scores, or share the private host key to let it run this game.
                  </p>
                  <CopyButton
                    value={new URL('/api/mcp', location.origin).href}
                    text="Copy MCP URL"
                  />
                  <a className="text-link" href="/connect-ai" target="_blank" rel="noreferrer">
                    AI connection guide
                  </a>
                  <button className="button secondary" onClick={() => setExpandKey(!expandKey)}>
                    <KeyRound size={17} /> {expandKey ? 'Hide' : 'Show'} host key
                  </button>
                  {expandKey && (
                    <>
                      <p className="muted">
                        Keep this key private. It can reopen this host console on a different
                        browser.
                      </p>
                      <code className="secret-key">{token}</code>
                      <CopyButton value={token} text="Copy host key" />
                    </>
                  )}
                  <button className="button secondary" onClick={exportPack}>
                    Export question pack
                  </button>
                </section>
                <section className="panel">
                  <h2>Scoring ledger</h2>
                  {!state.ledger?.length && <p className="muted">No scoring actions yet.</p>}
                  <ul className="ledger-list">
                    {state.ledger
                      ?.slice(-30)
                      .reverse()
                      .map((item) => (
                        <li key={item.id}>
                          <span>
                            {state.teams.find((team) => team.id === item.teamId)?.name ??
                              'Former team'}{' '}
                            · {item.reason}
                          </span>
                          {item.question && (
                            <details className="ledger-question">
                              <summary>Question &amp; answer</summary>
                              <p>{item.question.prompt}</p>
                              <strong>{item.question.answer}</strong>
                            </details>
                          )}
                          <strong>
                            {item.points > 0 ? '+' : ''}
                            {item.points}
                          </strong>
                          {!item.reverses &&
                            !state.ledger?.some((event) => event.reverses === item.id) && (
                              <button
                                className="button small secondary"
                                onClick={() => {
                                  if (confirm('Reverse this scoring event?'))
                                    send({ type: 'undo', eventId: item.id })
                                }}
                              >
                                Reverse
                              </button>
                            )}
                        </li>
                      ))}
                  </ul>
                </section>
              </div>
            </div>
          )}
        </fieldset>
      </main>
    </ThemeFrame>
  )
}

function TeamAdmin({
  team,
  code,
  token,
  phase,
  canAddTeams,
  send,
}: {
  team: Snapshot['teams'][number]
  code: string
  token: string
  phase: Snapshot['phase']
  canAddTeams: boolean
  send: Send
}) {
  const [name, setName] = useState(team.name)
  const [color, setColor] = useState(team.color)
  const [points, setPoints] = useState('')
  const [reason, setReason] = useState('')
  const [invite, setInvite] = useState('')
  const [error, setError] = useState('')
  function adjust(event: FormEvent) {
    event.preventDefault()
    if (send({ type: 'adjust', teamId: team.id, points: Number(points), reason: reason.trim() })) {
      setPoints('')
      setReason('')
    }
  }
  return (
    <details
      className="team-admin"
      open={team.status === 'pending' || team.transferPending || undefined}
    >
      <summary>
        <span>
          {team.avatar} <strong>{team.name}</strong> · {team.score} pts
        </span>
        <span>
          {team.transferPending
            ? 'Transfer pending'
            : team.status === 'pending'
              ? 'Approval needed'
              : team.connected
                ? 'Connected'
                : 'Offline'}
        </span>
      </summary>
      <div className="form-stack">
        {Boolean(team.members?.length) && <p className="muted">{team.members?.join(', ')}</p>}
        {team.status === 'pending' && (
          <div className="button-row">
            <button
              className="button small positive"
              disabled={!canAddTeams}
              onClick={() => send({ type: 'approveTeam', teamId: team.id, approved: true })}
            >
              Approve team
            </button>
            <button
              className="button small negative"
              onClick={() => send({ type: 'approveTeam', teamId: team.id, approved: false })}
            >
              Reject team
            </button>
          </div>
        )}
        {team.transferPending && (
          <div className="button-row">
            <button
              className="button small positive"
              onClick={() => send({ type: 'transfer', teamId: team.id, approved: true })}
            >
              Approve controller
            </button>
            <button
              className="button small negative"
              onClick={() => send({ type: 'transfer', teamId: team.id, approved: false })}
            >
              Reject controller
            </button>
          </div>
        )}
        <form
          className="team-edit"
          onSubmit={(event) => {
            event.preventDefault()
            send({ type: 'editTeam', teamId: team.id, name: name.trim(), color })
          }}
        >
          <label>
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={32}
              required
            />
          </label>
          <label>
            Color
            <select
              value={color}
              onChange={(event) => setColor(event.target.value as typeof color)}
            >
              {colors.map((value, i) => (
                <option key={value} value={value}>
                  {
                    ['Cranberry', 'Evergreen', 'Gold', 'Blue', 'Purple', 'Orange', 'Teal', 'Pink'][
                      i
                    ]
                  }
                </option>
              ))}
            </select>
          </label>
          <button className="button small secondary">Save team</button>
        </form>
        <form className="team-edit" onSubmit={adjust}>
          <label>
            Points
            <input
              type="number"
              min="-10000"
              max="10000"
              required
              value={points}
              onChange={(event) => setPoints(event.target.value)}
            />
          </label>
          <label>
            Reason
            <input
              required
              value={reason}
              maxLength={90}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button className="button small secondary">Adjust score</button>
        </form>
        <div className="button-row">
          {!team.hasController && team.status === 'approved' && !team.transferPending && (
            <button
              className="button small secondary"
              onClick={async () => {
                try {
                  const result = await api<{ recovery: string }>(
                    'games/' + code + '/invite',
                    { teamId: team.id },
                    token,
                  )
                  setInvite(result.recovery)
                  setError('')
                } catch (problem) {
                  setError((problem as Error).message)
                }
              }}
            >
              Issue controller key
            </button>
          )}
          {phase === 'lobby' && (
            <button
              className="button small negative"
              onClick={() => {
                if (confirm('Remove ' + team.name + ' from this game?'))
                  send({ type: 'removeTeam', teamId: team.id })
              }}
            >
              Remove team
            </button>
          )}
        </div>
        {invite && (
          <div>
            <p>Ask the team to enter this key under Recover controller.</p>
            <code className="secret-key">{invite}</code>
            <CopyButton value={invite} />
          </div>
        )}
        <Notice>{error}</Notice>
      </div>
    </details>
  )
}

function PartialCredit({
  name,
  maximum,
  onApply,
}: {
  name: string
  maximum: number
  onApply: (points: number) => boolean
}) {
  const [editing, setEditing] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    if (editing) input.current?.focus()
    else if (restoreFocus.current) trigger.current?.focus()
  }, [editing])
  const dismiss = () => {
    restoreFocus.current = true
    setEditing(false)
  }
  if (!editing)
    return (
      <button
        ref={trigger}
        type="button"
        className="button small secondary"
        aria-label={'Partial credit for ' + name}
        onClick={() => setEditing(true)}
      >
        Partial
      </button>
    )
  return (
    <form
      className="form-stack"
      aria-label={'Partial credit for ' + name}
      onSubmit={(event) => {
        event.preventDefault()
        const points = input.current?.valueAsNumber
        if (
          points !== undefined &&
          Number.isInteger(points) &&
          points >= 0 &&
          points <= maximum &&
          onApply(points)
        )
          dismiss()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          dismiss()
        }
      }}
    >
      <label>
        Partial credit for {name}
        <input
          ref={input}
          type="number"
          min={0}
          max={maximum}
          step={1}
          required
          defaultValue={Math.round(maximum / 2)}
        />
      </label>
      <div className="button-row">
        <button type="submit" className="button small primary">
          Apply credit
        </button>
        <button type="button" className="button small secondary" onClick={dismiss}>
          Cancel
        </button>
      </div>
    </form>
  )
}
