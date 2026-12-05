import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Expand,
  Gamepad2,
  LockKeyhole,
  Music2,
  Radio,
  Snowflake,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react'
import { modeNames } from '../engine/pack'
import type { Snapshot } from '../engine/view'
import { Board, Brand, JoinBadge, Scores, Snow, Status, ThemeFrame, Timer } from './common'
import { useCountdown, useRoom, useWakeLock } from './live'

const tunes = {
  correct: [523, 659, 784],
  incorrect: [330, 247],
  bell: [880, 1175],
  celebrate: [392, 523, 659, 784, 1047],
}
function playCue(context: AudioContext, name: keyof typeof tunes, volume: number) {
  if (volume === 0) return
  for (const [index, frequency] of tunes[name].entries()) {
    const note = context.createOscillator()
    const gain = context.createGain()
    const start = context.currentTime + index * 0.105
    note.type = 'sine'
    note.frequency.value = frequency
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume * 0.17, start + 0.018)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.27)
    note.connect(gain).connect(context.destination)
    note.start(start)
    note.stop(start + 0.28)
  }
}

export function Display({ code }: { code: string }) {
  const { snapshot: state, connection } = useRoom(code, null)
  const seconds = useCountdown(state)
  const [muted, setMuted] = useState(true)
  const [volume, setVolume] = useState(() => {
    const stored = localStorage.getItem('trivia-tv-volume')
    return stored ? Math.min(1, Math.max(0, Number(stored) || 0)) : 0.65
  })
  const [mediaBlocked, setMediaBlocked] = useState(false)
  const [fullscreenError, setFullscreenError] = useState(false)
  const context = useRef<AudioContext | null>(null)
  const lastCue = useRef<number | undefined>(undefined)
  const player = useRef<HTMLMediaElement | null>(null)
  const activeTeam = state?.teams.find((team) => team.id === state.activeBuzzer)
  const sound = state?.sound
  const phase = state?.phase
  const mediaAction = state?.media.action
  const mediaSequence = state?.media.sequence
  const screen = state?.screen
  const url = state?.question?.media?.url
  useWakeLock(connection === 'live')
  useEffect(() => {
    if (sound && lastCue.current !== sound.sequence) {
      if (lastCue.current !== undefined && !muted && context.current)
        playCue(context.current, sound.name, volume)
      lastCue.current = sound.sequence
    } else if (lastCue.current === undefined && state) lastCue.current = 0
  }, [sound, muted, volume, state])
  useEffect(() => {
    const element = player.current
    if (!element) return
    element.volume = volume
    element.muted = muted
  }, [muted, volume, url, screen])
  useEffect(() => {
    const element = player.current
    if (!element || !mediaAction) return
    if (mediaAction === 'pause') {
      element.pause()
      return
    }
    if (mediaAction === 'restart') element.currentTime = 0
    let current = true
    void element
      .play()
      .then(() => {
        if (current) setMediaBlocked(false)
      })
      .catch(() => {
        if (current) setMediaBlocked(true)
      })
    return () => {
      current = false
    }
  }, [mediaSequence, mediaAction, url, screen])
  async function toggleSound() {
    if (!muted) {
      setMuted(true)
      return
    }
    try {
      if (!context.current && window.AudioContext) context.current = new AudioContext()
      await context.current?.resume()
      if (player.current && mediaAction !== 'pause') await player.current.play()
      setMediaBlocked(false)
    } catch {
      setMediaBlocked(true)
    }
    setMuted(false)
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
      setFullscreenError(false)
    } catch {
      setFullscreenError(true)
    }
  }
  return (
    <ThemeFrame theme={state?.theme ?? 'christmas'} className="tv">
      <Snow />
      <div className="stage-lights" aria-hidden="true">
        {Array.from({ length: 17 }, (_, i) => (
          <i key={i} />
        ))}
      </div>
      <header className="tv-header">
        <Brand />
        <div className="tv-tools">
          <Status connection={connection} />
          <button
            onClick={toggleSound}
            aria-label={muted ? 'Enable sound' : 'Mute sound'}
            title={muted ? 'Enable sound' : 'Mute sound'}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <input
            aria-label="TV volume"
            type="range"
            min="0"
            max="1"
            step=".05"
            value={volume}
            onChange={(event) => {
              setVolume(Number(event.target.value))
              localStorage.setItem('trivia-tv-volume', event.target.value)
            }}
          />
          <button aria-label="Toggle fullscreen" title="Toggle fullscreen" onClick={fullscreen}>
            <Expand />
          </button>
        </div>
      </header>
      {fullscreenError && (
        <p role="status" className="tv-system">
          Fullscreen is unavailable in this browser.
        </p>
      )}
      {!state ? (
        <main className="tv-content tv-center">
          <div className="tv-emblem">
            <Radio />
          </div>
          <h1>{connection === 'missing' ? 'Game not found' : 'Connecting to the show…'}</h1>
          <p>Game code {code}</p>
        </main>
      ) : phase !== 'finished' &&
        (state.screen === 'welcome' || (state.screen === 'game' && phase === 'lobby')) ? (
        <main className="tv-content tv-lobby" key="lobby">
          <div className="tv-lobby-info">
            <p className="eyebrow">
              {state.theme === 'christmas' ? <Snowflake /> : <Gamepad2 />}{' '}
              {state.theme === 'christmas' ? 'Christmas Party Edition' : 'Live game show'}
            </p>
            <h1>{state.title}</h1>
            <p>Grab one phone per team and scan to join.</p>
            <JoinBadge code={code} />
          </div>
          <div className="tv-lobby-roster">
            <h2>Teams in the room</h2>
            <div className="lobby-roster">
              {state.teams.map((team) => (
                <div
                  className="lobby-team"
                  key={team.id}
                  style={{ '--team': team.color } as React.CSSProperties}
                >
                  <span aria-hidden="true">{team.avatar}</span>
                  <strong>{team.name}</strong>
                </div>
              ))}
            </div>
            {!state.teams.length && <p>Waiting for teams to join…</p>}
            <p className="tv-waiting">
              <span /> {state.registrationLocked ? 'Registration locked' : 'Waiting for the host'}
            </p>
          </div>
        </main>
      ) : phase === 'finished' || state.screen === 'scores' ? (
        <Standings
          state={state}
          finished={phase === 'finished'}
          key={phase === 'finished' ? 'final' : 'scores'}
        />
      ) : state.screen === 'intermission' ? (
        <main className="tv-content tv-center" key="intermission">
          <div className="tv-emblem">
            <Music2 />
          </div>
          <p className="eyebrow">Intermission</p>
          <h1>Back in a moment.</h1>
          <p>The host will continue the show shortly.</p>
        </main>
      ) : phase === 'round' ? (
        <main className="tv-content tv-center" key={'round-' + state.round?.number}>
          <div className="tv-emblem">
            <Snowflake />
          </div>
          <p className="eyebrow">
            Round {state.round?.number} of {state.round?.total}
          </p>
          <h1>{state.round?.name}</h1>
          <p>
            {state.round?.navigation === 'board'
              ? 'Pick a category and point value.'
              : 'Get your teams ready.'}
          </p>
        </main>
      ) : phase === 'board' && state.round ? (
        <main className="tv-content tv-board" key="board">
          <p className="eyebrow">Round {state.round.number}</p>
          <h1>{state.round.name}</h1>
          <Board round={state.round} />
          <p>
            {state.teams.find((team) => team.id === state.granted)?.name
              ? state.teams.find((team) => team.id === state.granted)?.name + ' is choosing'
              : 'The host is choosing'}
          </p>
        </main>
      ) : state.question ? (
        <main className="tv-content tv-question" key={state.question.id}>
          <div className="tv-question-meta">
            <span>{state.question.category}</span>
            <span>
              {state.question.mode === 'wager' ? 'Final wager' : state.question.points + ' points'}
            </span>
            {state.timer.deadline && <Timer seconds={seconds} deadline={state.timer.deadline} />}
          </div>
          {phase === 'wager' ? (
            <div className="tv-question-center">
              <div className="tv-emblem">
                <LockKeyhole />
              </div>
              <h1>Place your wagers</h1>
              <p>Enter your wager privately on your team controller.</p>
            </div>
          ) : phase === 'selected' ? (
            <div className="tv-question-center">
              <h1>{state.question.bonus ? 'Bonus question!' : 'Next question coming up'}</h1>
              {state.solo && (
                <p>
                  {state.teams.find((team) => team.id === state.solo)?.name} plays for double
                  points.
                </p>
              )}
            </div>
          ) : (
            <>
              <div
                className={
                  'tv-question-center' +
                  (state.question.media?.kind === 'image' || state.question.media?.kind === 'video'
                    ? ' has-visual'
                    : '')
                }
              >
                <h1>{state.question.prompt}</h1>
                {state.question.options && phase !== 'answer' && (
                  <ol className="tv-options">
                    {state.question.options.map((option, index) => (
                      <li key={option}>
                        <strong>{String.fromCharCode(65 + index)}</strong>
                        {option}
                      </li>
                    ))}
                  </ol>
                )}
                {state.question.media && (
                  <div className="question-media">
                    {state.question.media.kind === 'image' ? (
                      <img src={url} alt={state.question.media.alt ?? 'Question image'} />
                    ) : state.question.media.kind === 'audio' ? (
                      <div className="audio-chip">
                        <Music2 /> Listen to the clip
                        <audio
                          src={url}
                          preload="auto"
                          ref={(element) => {
                            player.current = element
                          }}
                        />
                      </div>
                    ) : (
                      <video
                        src={url}
                        preload="metadata"
                        playsInline
                        ref={(element) => {
                          player.current = element
                        }}
                        aria-label={state.question.media.alt ?? 'Question video'}
                      />
                    )}
                    {mediaBlocked && mediaAction !== 'pause' && (
                      <button
                        className="button small secondary"
                        onClick={() => {
                          if (muted) void toggleSound()
                          else
                            void player.current
                              ?.play()
                              .then(() => setMediaBlocked(false))
                              .catch(() => setMediaBlocked(true))
                        }}
                      >
                        Enable playback
                      </button>
                    )}
                  </div>
                )}
                {state.question.answer && (
                  <div className="tv-answer" data-testid="tv-answer">
                    <p className="eyebrow">Correct answer</p>
                    <h2>{state.question.answer}</h2>
                    {state.question.explanation && <p>{state.question.explanation}</p>}
                  </div>
                )}
                {phase === 'answer' &&
                  state.question.mode === 'wager' &&
                  !state.question.answer && (
                    <p className="tv-status-line">Final answers are ready to reveal.</p>
                  )}
                {phase === 'buzzed' && (
                  <div className="tv-buzzer">
                    <Zap />
                    <span>{activeTeam?.name}</span> buzzed first!
                  </div>
                )}
                {phase === 'buzzed' && activeTeam?.verdict && (
                  <div key={activeTeam.verdict} className={'stage-verdict ' + activeTeam.verdict}>
                    {activeTeam.verdict === 'correct'
                      ? 'Correct!'
                      : activeTeam.verdict === 'incorrect'
                        ? 'Incorrect'
                        : 'Partial credit'}
                  </div>
                )}
              </div>
              {phase === 'answer' && state.responses.length > 0 && (
                <div className="answer-wall">
                  {[...state.responses]
                    .sort((a, b) => Number(b.revealed) - Number(a.revealed))
                    .map((response) => {
                      const team = state.teams.find((item) => item.id === response.teamId)
                      return (
                        <article
                          key={response.teamId}
                          className={'answer-tile ' + (response.judgment ?? '')}
                        >
                          <strong>
                            {team?.avatar} {team?.name}
                          </strong>
                          <p>
                            {response.value ?? (team?.ready ? 'Whiteboard ready' : 'No answer')}
                          </p>
                          {response.wager != null && (
                            <small>
                              Wager {response.wager} · {team?.score} points now
                            </small>
                          )}
                          {response.distance != null && <small>Distance {response.distance}</small>}
                          {response.judgment && (
                            <small>
                              {response.judgment === 'correct'
                                ? 'Correct'
                                : response.judgment === 'incorrect'
                                  ? 'Incorrect'
                                  : 'Partial credit'}
                            </small>
                          )}
                        </article>
                      )
                    })}
                </div>
              )}
              {state.distribution && (
                <div className="choice-distribution">
                  {state.distribution.map((item) => (
                    <span key={item.option}>
                      {item.option} · {item.count}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
          <div className="tv-question-footer">
            <span>{state.question ? modeNames[state.question.mode] : ''}</span>
            <span>
              {phase === 'open'
                ? state.question.mode === 'buzz'
                  ? 'Buzzers are open'
                  : state.question.mode === 'whiteboard'
                    ? state.teams.filter((team) => team.ready).length + ' teams ready'
                    : state.teams.filter((team) => team.submitted).length + ' teams answered'
                : phase === 'locked'
                  ? 'Submissions closed'
                  : ' '}
            </span>
            <span>{state.remaining} remaining</span>
          </div>
        </main>
      ) : null}
      <footer className="tv-footer">
        <span>
          Game code <strong>{code}</strong>
        </span>
        <span>
          {state?.round ? 'Round ' + state.round.number + ' / ' + state.round.total : 'Live trivia'}
        </span>
      </footer>
    </ThemeFrame>
  )
}
function Standings({ state, finished }: { state: Snapshot; finished: boolean }) {
  const top = state.teams[0]?.score
  const winners = state.teams.filter((team) => team.score === top)
  return (
    <main className={'tv-content tv-standings' + (finished ? ' celebration' : '')}>
      {finished && (
        <div className="confetti" aria-hidden="true">
          {Array.from({ length: 36 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 31) % 100) + '%',
                animationDelay: (i % 12) * 0.09 + 's',
                background: ['#d9a84f', '#cc4d59', '#e4efc1', '#fff4d5'][i % 4],
              }}
            />
          ))}
        </div>
      )}
      <div>
        <div className="tv-emblem">{finished ? <Trophy /> : <CheckCircle2 />}</div>
        <p className="eyebrow">{finished ? 'Final standings' : 'Live scoreboard'}</p>
        <h1>
          {finished && winners.length
            ? winners.map((winner) => winner.name).join(' & ')
            : finished
              ? 'Game complete'
              : 'The scoreboard'}
        </h1>
        {finished && winners.length > 0 && (
          <p>{winners.length === 1 ? 'Takes first place!' : 'Tied for first place!'}</p>
        )}
      </div>
      <Scores teams={state.teams} stage />
    </main>
  )
}
