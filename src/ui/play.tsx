import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Gamepad2,
  KeyRound,
  LockKeyhole,
  Snowflake,
  Zap,
} from 'lucide-react'
import { modeNames } from '../engine/pack'
import type { Command, TeamProfile, Theme } from '../engine/protocol'
import type { Snapshot } from '../engine/view'
import { Board, Brand, CopyButton, Notice, Status, ThemeFrame, Timer } from './common'
import {
  api,
  readTeam,
  useCountdown,
  useRoom,
  useWakeLock,
  writeTeam,
  type TeamSession,
} from './live'
import { TeamForm } from './team-form'

export function Play({ code }: { code: string }) {
  const [session, setSession] = useState(() => readTeam(code))
  return session ? (
    <Controller
      key={session.token}
      session={session}
      code={code}
      reset={() => {
        writeTeam(code, null)
        setSession(null)
      }}
    />
  ) : (
    <Enroll
      code={code}
      onJoin={(value) => {
        writeTeam(code, value)
        setSession(value)
      }}
    />
  )
}
function Enroll({ code, onJoin }: { code: string; onJoin: (value: TeamSession) => void }) {
  const [recovering, setRecovering] = useState(false)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { snapshot, connection } = useRoom(code, null)
  async function connect(data: TeamProfile | { recovery: string }) {
    setBusy(true)
    setError('')
    try {
      onJoin(
        await api<TeamSession>('games/' + code + ('recovery' in data ? '/recover' : '/join'), data),
      )
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const open = snapshot?.phase === 'lobby' && !snapshot.registrationLocked
  return (
    <PhoneLayout
      code={code}
      title={snapshot?.title ?? 'EasyTrivia'}
      theme={snapshot?.theme ?? 'christmas'}
    >
      <div className="phone-head">
        <p className="eyebrow">
          <Snowflake size={15} /> {snapshot?.title ?? 'Game lobby'}
        </p>
        <h1>{recovering ? 'Recover controller' : 'Join the game.'}</h1>
        <Status connection={connection} />
      </div>
      {recovering ? (
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault()
            void connect({ recovery: key.trim() })
          }}
        >
          <p className="muted">
            Enter the recovery key from your original controller or the key given to you by your
            host. The host will approve the transfer.
          </p>
          <label>
            Recovery key
            <input
              value={key}
              onChange={(event) => setKey(event.target.value)}
              required
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button className="button primary" disabled={busy}>
            {busy ? 'Requesting…' : 'Request transfer'} <ArrowRight size={17} />
          </button>
        </form>
      ) : open ? (
        <TeamForm onSubmit={connect} busy={busy} />
      ) : (
        <p className="muted">
          {connection === 'missing'
            ? 'Check the game code or scan the QR code on the TV again.'
            : !snapshot
              ? 'Looking for your game…'
              : snapshot.registrationLocked
                ? 'The host has locked registration.'
                : 'This game has already started. Recover a team controller below.'}
        </p>
      )}
      <Notice>{error}</Notice>
      {connection !== 'missing' && (
        <button
          className="text-link recovery-link"
          onClick={() => {
            setRecovering(!recovering)
            setError('')
          }}
        >
          <KeyRound size={16} /> {recovering ? 'Back to team registration' : 'Recover controller'}
        </button>
      )}
    </PhoneLayout>
  )
}
type Send = (command: Command) => boolean
function Controller({
  code,
  session,
  reset,
}: {
  code: string
  session: TeamSession
  reset: () => void
}) {
  const {
    snapshot: state,
    connection,
    error,
    send,
    sending,
  } = useRoom(code, session.token, true, true)
  const seconds = useCountdown(state)
  const self = state?.self
  const phase = state?.phase
  const live = connection === 'live'
  useWakeLock(Boolean(live && self?.status === 'approved' && phase !== 'finished'))
  useEffect(() => {
    if (self?.verdict === 'correct' && navigator.vibrate) navigator.vibrate([65, 45, 65])
  }, [self?.verdict])

  return (
    <PhoneLayout
      code={code}
      title={state?.title ?? 'EasyTrivia'}
      theme={state?.theme ?? 'christmas'}
    >
      <div className="phone-head">
        <p className="eyebrow">
          <Gamepad2 size={16} /> Team controller
        </p>
        {self && (
          <div className="controller-identity">
            <span className="controller-avatar" style={{ backgroundColor: self.color }}>
              {self.avatar}
            </span>
            <h1>{self.name}</h1>
            <strong>
              {self.score.toLocaleString()}
              <small> pts</small>
            </strong>
          </div>
        )}
        <Status connection={connection} />
      </div>
      <Notice>{error}</Notice>
      {connection === 'expired' || connection === 'missing' ? (
        <div className="phone-state">
          <LockKeyhole />
          <h2>Controller disconnected</h2>
          <p>Use your recovery key to request access from the host.</p>
          <CopyButton value={session.recovery} text="Copy recovery key" />
          <button className="button primary" onClick={reset}>
            Back to team entry
          </button>
        </div>
      ) : connection === 'retrying' ? (
        <div className="phone-state" role="status">
          <Clock3 />
          <h2>Reconnecting your controller</h2>
          <p>Your team and saved answers will return when the connection is live.</p>
        </div>
      ) : !state || !self ? (
        <div className="phone-state">
          <Gamepad2 />
          <h2>Opening your controller…</h2>
        </div>
      ) : self.status === 'rejected' ? (
        <div className="phone-state">
          <LockKeyhole />
          <h2>Team entry declined</h2>
          <p>Ask the host if you need to register again.</p>
          <button className="button secondary" onClick={reset}>
            Back to team entry
          </button>
        </div>
      ) : self.status === 'pending' ? (
        <div className="phone-state">
          <Clock3 />
          <h2>Waiting for host approval</h2>
          <p>This controller will unlock automatically.</p>
        </div>
      ) : (
        <>
          <div className="controller-info">
            <span>
              {state.round
                ? 'Round ' + state.round.number + ' of ' + state.round.total
                : 'Game lobby'}
            </span>
            {state.timer.deadline && <Timer seconds={seconds} deadline={state.timer.deadline} />}
          </div>
          <fieldset disabled={!live} className="workspace">
            <Controls
              key={state.question?.id ?? phase}
              state={state}
              send={send}
              sending={sending}
            />
          </fieldset>
          <details className="phone-recovery">
            <summary>
              <KeyRound size={15} /> Controller recovery key
            </summary>
            <p>Save this key to move your controller to another phone with the host’s approval.</p>
            <code className="secret-key">{session.recovery}</code>
            <CopyButton value={session.recovery} text="Copy recovery key" />
          </details>
        </>
      )}
    </PhoneLayout>
  )
}

function Controls({ state, send, sending }: { state: Snapshot; send: Send; sending: boolean }) {
  const [answer, setAnswer] = useState('')
  const [wager, setWager] = useState('')
  const { phase, question, self } = state
  const myId = self?.id
  const actor = state.teams.find((team) => team.id === state.activeBuzzer)
  const submit = (value: string) => {
    if (!question || !value.trim() || sending) return
    if (send({ type: 'submit', questionId: question.id, value: value.trim() })) {
      navigator.vibrate?.(35)
    }
  }
  const waiting = (title: string, text: string) => (
    <div className="phone-state">
      <CircleHelp />
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  )
  if (phase === 'lobby')
    return waiting(
      'You’re in!',
      'Watch the TV. The host will start the game when everyone is ready.',
    )
  if (phase === 'finished') {
    const winner = state.teams[0]
    return (
      <div className="phone-state">
        <CheckCircle2 />
        <h2>Game complete</h2>
        <p>Your team finished with {self?.score.toLocaleString()} points.</p>
        {winner && (
          <p>
            {winner.score === self?.score
              ? 'You finished on top!'
              : winner.name + ' takes first place.'}
          </p>
        )}
      </div>
    )
  }
  if (phase === 'board' && state.round)
    return state.granted === myId ? (
      <div className="phone-state board-phone">
        <h2>Choose the next question</h2>
        <Board
          round={state.round}
          canSelect
          onSelect={(questionId) => send({ type: 'select', questionId })}
        />
      </div>
    ) : (
      waiting(
        'Pick a category',
        state.teams.find((team) => team.id === state.granted)?.name
          ? 'Another team is choosing the next question.'
          : 'The host will choose the next question.',
      )
    )
  if (!question)
    return waiting(state.round?.name ?? 'Get ready', 'Watch the TV for the next question.')
  if (state.solo && state.solo !== myId)
    return waiting('Bonus question', 'Another team is playing this one.')
  if (phase === 'wager')
    return (
      <form
        className="phone-state form-stack"
        onSubmit={(event) => {
          event.preventDefault()
          if (question && wager.trim())
            send({ type: 'wager', questionId: question.id, value: Number(wager) })
        }}
      >
        <p className="eyebrow">Final wager · {question.category}</p>
        <h2>Place your wager</h2>
        <p>You can wager up to {self?.maxWager.toLocaleString()} points.</p>
        <label>
          Points to wager
          <input
            type="number"
            inputMode="numeric"
            min="0"
            max={self?.maxWager}
            value={wager}
            onChange={(event) => setWager(event.target.value)}
            required
          />
        </label>
        <button className="button primary">
          {self?.wager != null ? 'Update wager' : 'Lock in wager'}
        </button>
        {self?.wager != null && (
          <p className="success-caption">
            <CheckCircle2 size={16} /> Wager saved · {self.wager} points
          </p>
        )}
      </form>
    )
  if (phase === 'selected')
    return waiting(
      question.bonus ? 'Bonus question coming up' : 'Get ready',
      'The host will reveal the question on the TV.',
    )
  if (phase === 'answer')
    return (
      <div className="phone-state">
        <CheckCircle2 />
        <h2>
          {question.mode === 'wager' && !question.answer
            ? 'Final results coming up'
            : self?.verdict === 'correct'
              ? 'Correct!'
              : self?.verdict === 'incorrect'
                ? 'Incorrect'
                : self?.verdict === 'partial'
                  ? 'Partial credit'
                  : 'Answer revealed'}
        </h2>
        {question.answer && <p className="phone-answer">{question.answer}</p>}
        <p>Watch the TV for the results.</p>
      </div>
    )
  if (phase === 'locked')
    return waiting(
      'Submissions closed',
      self?.submitted
        ? 'Your answer is recorded. Watch the TV for the reveal.'
        : 'Watch the TV for the reveal.',
    )
  if (phase === 'question')
    return waiting(
      modeNames[question.mode],
      'Watch the TV. The host will open your controls shortly.',
    )
  if (
    question.mode === 'buzz' &&
    (phase === 'open' ||
      (phase === 'buzzed' && (!question.buzzPhone || state.activeBuzzer !== myId)))
  ) {
    const locked = state.buzzes.includes(myId ?? '') || phase === 'buzzed'
    return (
      <div className="phone-state buzzer-state">
        <p className="eyebrow">{actor ? 'First to buzz' : 'Buzzers open'}</p>
        <h2>
          {actor
            ? actor.id === myId
              ? 'You buzzed first!'
              : actor.name + ' buzzed first'
            : locked
              ? 'You’re locked out'
              : 'Ready to buzz?'}
        </h2>
        <button
          className="buzzer-button"
          disabled={locked || sending}
          onClick={() => {
            if (send({ type: 'buzz', questionId: question.id })) {
              navigator.vibrate?.(70)
            }
          }}
        >
          <Zap />
          BUZZ
        </button>
        <p>
          {actor?.id === myId
            ? 'Give your answer to the host.'
            : locked
              ? 'Wait for the host.'
              : 'Tap once when your team has the answer.'}
        </p>
      </div>
    )
  }
  if (question.mode === 'whiteboard')
    return (
      <div className="phone-state">
        <h2>Write on your whiteboard</h2>
        <p>Keep your answer covered until the host asks everyone to reveal it.</p>
        {question.whiteboardReady && (
          <button
            className="button primary"
            disabled={self?.ready || sending}
            onClick={() => {
              send({ type: 'ready', questionId: question.id })
            }}
          >
            {self?.ready ? 'You’re ready' : 'Mark our team ready'} <CheckCircle2 size={18} />
          </button>
        )}
      </div>
    )
  const canEdit = question.editing
  const saved = self?.submitted
  if (saved && !canEdit)
    return (
      <div className="phone-state">
        <CheckCircle2 />
        <h2>Answer submitted</h2>
        <p>{saved}</p>
        <p>Watch the TV for the reveal.</p>
      </div>
    )
  if (question.mode === 'choice')
    return (
      <div className="phone-state">
        <h2>Choose your answer</h2>
        <div className="choice-buttons">
          {question.options?.map((option, i) => (
            <button
              key={option}
              disabled={sending}
              className="button secondary"
              aria-pressed={saved === option}
              onClick={() => submit(option)}
            >
              <span>{String.fromCharCode(65 + i)}</span>
              {option}
            </button>
          ))}
        </div>
        {saved && <p className="success-caption">Answer saved · {saved}</p>}
      </div>
    )
  function textSubmit(event: FormEvent) {
    event.preventDefault()
    submit(answer)
  }
  return (
    <form className="phone-state form-stack" onSubmit={textSubmit}>
      <h2>{question.mode === 'closest' ? 'Enter your best guess' : 'Send your answer'}</h2>
      <label>
        {question.mode === 'closest' ? 'Numeric guess' : 'Team answer'}
        <input
          inputMode={question.mode === 'closest' ? 'decimal' : 'text'}
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
          required
          maxLength={160}
          placeholder={question.mode === 'closest' ? 'Enter a number' : 'Type your answer'}
        />
      </label>
      <button
        className="button primary"
        disabled={sending || !answer.trim() || answer.trim() === saved}
      >
        {saved ? 'Update answer' : 'Submit answer'} <ArrowRight size={18} />
      </button>
      {saved && (
        <p className="success-caption">
          <CheckCircle2 size={16} /> Answer saved · {saved}
        </p>
      )}
    </form>
  )
}

function PhoneLayout({
  code,
  title,
  theme,
  children,
}: {
  code: string
  title: string
  theme: Theme
  children: React.ReactNode
}) {
  return (
    <ThemeFrame theme={theme} className="phone-frame">
      <header className="phone-top">
        <Brand />
        <span aria-label={title + ' game code'}>{code}</span>
      </header>
      <main className="phone-card">{children}</main>
    </ThemeFrame>
  )
}
