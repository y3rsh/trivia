import type { Pack, Question } from './pack'
import {
  maxTeams,
  type Command,
  type Role,
  type SoundCue,
  type TeamProfile,
  type Theme,
} from './protocol'

export type Phase =
  | 'lobby'
  | 'round'
  | 'board'
  | 'selected'
  | 'question'
  | 'open'
  | 'buzzed'
  | 'locked'
  | 'answer'
  | 'wager'
  | 'finished'
export type Team = TeamProfile & {
  id: string
  credential: string | null
  status: 'pending' | 'approved' | 'rejected'
  transfer: { id: string; credential: string; status: 'pending' | 'approved' | 'rejected' } | null
}
type Verdict = 'correct' | 'incorrect' | 'partial'
type Ledger = {
  id: string
  teamId: string
  questionId: string | null
  points: number
  reason: string
  at: number
  source: 'host' | 'automatic'
  reverses?: string
  judgment?: boolean
}
export type Game = {
  code: string
  version: number
  host: string
  title: string
  theme: Theme
  pack: Pack
  phase: Phase
  screen: 'game' | 'scores' | 'intermission' | 'welcome'
  round: number
  questionId: string | null
  used: string[]
  teams: Team[]
  registrationLocked: boolean
  approvalRequired: boolean
  granted: string | null
  solo: string | null
  buzzes: string[]
  activeBuzzer: string | null
  submitted: Partial<Record<string, { value: string; at: number; order: number }>>
  ready: string[]
  verdicts: Partial<Record<string, { verdict: Verdict; points: number; ledgerId: string | null }>>
  answersVisible: boolean
  wagers: Partial<Record<string, number>>
  wagerReveals: string[]
  timer: { deadline: number | null; remaining: number }
  media: { action: 'play' | 'pause' | 'restart'; sequence: number }
  sound: { name: SoundCue; sequence: number } | null
  ledger: Ledger[]
  events: { id: string; action: string; at: number }[]
}
export const makeGame = (
  code: string,
  title: string,
  theme: Theme,
  pack: Pack,
  host: string,
): Game => ({
  code,
  title,
  theme,
  pack,
  host,
  version: 1,
  phase: 'lobby',
  screen: 'game',
  round: -1,
  questionId: null,
  used: [],
  teams: [],
  registrationLocked: false,
  approvalRequired: false,
  granted: null,
  solo: null,
  buzzes: [],
  activeBuzzer: null,
  submitted: {},
  ready: [],
  verdicts: {},
  answersVisible: false,
  wagers: {},
  wagerReveals: [],
  timer: { deadline: null, remaining: 0 },
  media: { action: 'pause', sequence: 0 },
  sound: null,
  ledger: [],
  events: [],
})
export const currentRound = (game: Game) => game.pack.rounds[game.round]
export const currentQuestion = (game: Game) =>
  currentRound(game)?.questions.find((question) => question.id === game.questionId)
export const score = (game: Game, teamId: string) =>
  game.ledger.reduce((sum, event) => (event.teamId === teamId ? sum + event.points : sum), 0)
const maxWager = (game: Game, teamId: string, question: Question) =>
  Math.min(Math.max(0, score(game, teamId)), question.scoring.wagerLimit ?? 2000000)
const valueOf = (question: Question) => question.points * (question.bonus?.multiplier ?? 1)
const failUnless: (condition: unknown, message: string) => asserts condition = (
  condition,
  message,
) => {
  if (!condition) throw new Error(message)
}
const approved = (game: Game) => game.teams.filter((team) => team.status === 'approved')
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

// Once bets lock, the same teams must carry through to settlement.
export function canAddTeams(game: Game) {
  return (
    game.phase !== 'finished' && (game.phase === 'wager' || currentQuestion(game)?.mode !== 'wager')
  )
}

export function register(
  game: Game,
  profile: TeamProfile,
  credential: string | null,
  id: string,
): Team {
  failUnless(canAddTeams(game), 'Registration has ended')
  failUnless(!game.registrationLocked || credential === null, 'Registration is locked')
  failUnless(
    game.teams.filter((team) => team.status !== 'rejected').length < maxTeams,
    'This room is full',
  )
  failUnless(
    !game.teams.some((team) => team.status !== 'rejected' && sameName(team.name, profile.name)),
    'That team name is already taken',
  )
  const team: Team = {
    ...profile,
    id,
    credential,
    transfer: null,
    status: credential && game.approvalRequired ? 'pending' : 'approved',
  }
  game.teams = [...game.teams.filter((team) => team.status !== 'rejected'), team]
  return team
}

const setPhase = (game: Game, phase: Phase) => {
  game.phase = phase
  game.screen = 'game'
}
const stopTimer = (game: Game, now: number) => {
  if (game.timer.deadline !== null)
    game.timer = { deadline: null, remaining: Math.max(0, game.timer.deadline - now) }
}
export function expireTimer(game: Game, now: number) {
  if (
    !['open', 'question'].includes(game.phase) ||
    game.timer.deadline === null ||
    game.timer.deadline > now
  )
    return false
  stopTimer(game, now)
  game.phase = 'locked'
  return true
}

function clearQuestion(game: Game) {
  game.questionId = null
  game.buzzes = []
  game.activeBuzzer = null
  game.submitted = {}
  game.ready = []
  game.verdicts = {}
  game.answersVisible = false
  game.wagers = {}
  game.wagerReveals = []
  game.timer = { deadline: null, remaining: 0 }
  game.solo = null
  game.media = { action: 'pause', sequence: game.media.sequence + 1 }
}
function select(game: Game, questionId: string, picker: string | null) {
  const question = currentRound(game)?.questions.find((item) => item.id === questionId)
  failUnless(question && !game.used.includes(questionId), 'Question is unavailable')
  if (question.mode === 'wager')
    failUnless(
      currentRound(game).questions.every(
        (item) => item.id === questionId || game.used.includes(item.id),
      ),
      'Complete the other questions before the final wager',
    )
  clearQuestion(game)
  game.questionId = questionId
  game.timer.remaining = question.seconds * 1000
  if (question.bonus?.solo) game.solo = picker
  game.granted = null
  setPhase(game, question.mode === 'wager' ? 'wager' : 'selected')
}
function advanceRound(game: Game) {
  clearQuestion(game)
  game.granted = null
  if (game.round + 1 >= game.pack.rounds.length) {
    setPhase(game, 'finished')
    return
  }
  game.round += 1
  setPhase(game, 'round')
}
function advance(game: Game) {
  const round = currentRound(game)
  const next = round?.questions.find((question) => !game.used.includes(question.id))
  if (!next) advanceRound(game)
  else if (round.navigation === 'board') {
    clearQuestion(game)
    setPhase(game, 'board')
  } else select(game, next.id, null)
}
function markUsed(game: Game, question: Question) {
  if (question.id && !game.used.includes(question.id)) game.used.push(question.id)
}
type Action = { id: string; now: number }
function record(game: Game, action: Action, entry: Omit<Ledger, 'id' | 'at' | 'questionId'>) {
  const id = `${action.id}:${game.ledger.length}`
  game.ledger.push({ ...entry, id, at: action.now, questionId: game.questionId })
  return id
}
function judge(
  game: Game,
  question: Question,
  teamId: string,
  verdict: Verdict,
  action: Action,
  override?: number,
  source: Ledger['source'] = 'host',
) {
  const value = valueOf(question)
  const amount =
    verdict === 'correct'
      ? value
      : verdict === 'incorrect'
        ? question.scoring.incorrect
        : (override ?? Math.round(value / 2))
  failUnless(
    verdict !== 'partial' || (amount >= 0 && amount <= value && question.mode !== 'wager'),
    'Partial credit must be between zero and the question value',
  )
  const existing = game.verdicts[teamId]
  if (existing && existing.verdict === verdict && existing.points === amount) return
  if (existing?.ledgerId) {
    const prior = game.ledger.find((event) => event.id === existing.ledgerId)!
    record(game, action, {
      teamId,
      points: -prior.points,
      reason: 'Judgment updated',
      source,
      reverses: prior.id,
    })
  }
  const ledgerId =
    question.mode === 'wager'
      ? null
      : record(game, action, { teamId, points: amount, reason: verdict, source, judgment: true })
  game.verdicts[teamId] = { verdict, points: question.mode === 'wager' ? 0 : amount, ledgerId }
}
function autoScore(game: Game, question: Question, action: Action) {
  if (question.mode !== 'choice' && question.mode !== 'closest') return
  const responses = approved(game).flatMap((team) => {
    const entry = game.submitted[team.id]
    return entry ? [{ ...entry, teamId: team.id }] : []
  })
  if (question.mode === 'choice') {
    for (const response of responses) {
      if (game.verdicts[response.teamId]) continue
      const verdict = response.value === question.answer ? 'correct' : 'incorrect'
      judge(game, question, response.teamId, verdict, action, undefined, 'automatic')
    }
    return
  }
  const distance = (value: string) => Math.abs(Number(value) - Number(question.answer))
  const ordered = [...responses].sort(
    (a, b) =>
      distance(a.value) - distance(b.value) || a.at - b.at || (a.order ?? 0) - (b.order ?? 0),
  )
  const tied = ordered.filter((entry) => distance(entry.value) === distance(ordered[0].value))
  const winners = question.scoring.closestTie === 'first' ? tied.slice(0, 1) : tied
  for (const response of responses) {
    if (game.verdicts[response.teamId]) continue
    if (!winners.includes(response)) {
      judge(game, question, response.teamId, 'incorrect', action, undefined, 'automatic')
    } else if (question.scoring.closestTie === 'split' && winners.length > 1) {
      const value = valueOf(question)
      const award =
        Math.floor(value / winners.length) +
        Number(winners.indexOf(response) < value % winners.length)
      judge(game, question, response.teamId, 'partial', action, award, 'automatic')
    } else {
      judge(game, question, response.teamId, 'correct', action, undefined, 'automatic')
    }
  }
}

function revealAnswer(game: Game, question: Question, action: Action) {
  stopTimer(game, action.now)
  autoScore(game, question, action)
  game.answersVisible = question.mode !== 'wager'
  markUsed(game, question)
  setPhase(game, 'answer')
}

function cue(game: Game, name: SoundCue) {
  game.sound = { name, sequence: (game.sound?.sequence ?? 0) + 1 }
}

export function apply(game: Game, role: Role, command: Command, action: Action) {
  const { now, id } = action
  const inPhase = (...phases: Phase[]) =>
    failUnless(phases.includes(game.phase), 'That action is unavailable at this stage')
  const question = currentQuestion(game)
  if (role.type === 'team') {
    const teamId = role.teamId
    failUnless(
      approved(game).some((team) => team.id === teamId),
      'A host must approve this team',
    )
    if (command.type === 'select') {
      inPhase('board')
      failUnless(game.granted === teamId, 'The host controls the board')
      select(game, command.questionId, teamId)
      return
    }
    failUnless(
      question && (!('questionId' in command) || command.questionId === question.id),
      'This question has changed',
    )
    failUnless(!game.solo || game.solo === teamId, 'This bonus belongs to another team')
    switch (command.type) {
      case 'wager':
        inPhase('wager')
        failUnless(
          command.value <= maxWager(game, teamId, question),
          'Wager exceeds the available points',
        )
        game.wagers[teamId] = command.value
        return
      case 'buzz':
        inPhase('open')
        failUnless(
          question.mode === 'buzz' && !game.buzzes.includes(teamId),
          'This team cannot buzz again',
        )
        game.buzzes.push(teamId)
        game.activeBuzzer = teamId
        cue(game, 'buzz')
        stopTimer(game, now)
        setPhase(game, 'buzzed')
        return
      case 'ready':
        inPhase('open')
        failUnless(
          question.mode === 'whiteboard' && question.scoring.whiteboardReady,
          'The ready button is unavailable',
        )
        if (!game.ready.includes(teamId)) game.ready.push(teamId)
        return
      case 'submit':
        inPhase('open', 'buzzed')
        failUnless(question.mode !== 'whiteboard', 'Use your physical whiteboard')
        failUnless(
          question.mode !== 'buzz' || (game.activeBuzzer === teamId && question.scoring.buzzPhone),
          'This team cannot submit here',
        )
        failUnless(
          !game.submitted[teamId] || (question.scoring.editing && !game.verdicts[teamId]),
          'Your answer is already locked',
        )
        if (question.mode === 'choice')
          failUnless(question.options?.includes(command.value), 'Select a listed choice')
        if (question.mode === 'closest')
          failUnless(
            Number.isFinite(Number(command.value)) &&
              Math.abs(Number(command.value)) <= 1e12 &&
              /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(command.value),
            'Enter a valid number',
          )
        game.submitted[teamId] = { value: command.value, at: now, order: game.version }
        // The solo check above already restricts submissions to the chosen team.
        if (
          question.mode !== 'buzz' &&
          (game.solo || approved(game).every((team) => game.submitted[team.id]))
        ) {
          revealAnswer(game, question, action)
        }
        return
      default:
        throw new Error('Only the host can perform this action')
    }
  }
  failUnless(role.type === 'host', 'The presentation is read-only')
  const team =
    'teamId' in command ? game.teams.find((item) => item.id === command.teamId) : undefined
  const getQuestion = () => {
    failUnless(question, 'Select a question first')
    return question
  }
  switch (command.type) {
    case 'start':
      inPhase('lobby')
      advanceRound(game)
      break
    case 'finish':
      failUnless(
        !question ||
          question.mode !== 'wager' ||
          game.phase === 'selected' ||
          game.wagerReveals.length === approved(game).length,
        'Reveal each final wager before finishing',
      )
      clearQuestion(game)
      setPhase(game, 'finished')
      break
    case 'next':
      inPhase('round', 'answer', 'board')
      if (question?.mode === 'wager')
        failUnless(
          game.wagerReveals.length === approved(game).length,
          'Reveal each final wager first',
        )
      advance(game)
      break
    case 'endRound':
      inPhase('round', 'board', 'answer')
      failUnless(
        question?.mode !== 'wager' || game.wagerReveals.length === approved(game).length,
        'Reveal each final wager first',
      )
      for (const item of currentRound(game).questions) markUsed(game, item)
      advanceRound(game)
      break
    case 'board':
      inPhase('round', 'answer', 'board')
      failUnless(currentRound(game)?.navigation === 'board', 'This round has no category board')
      clearQuestion(game)
      setPhase(game, 'board')
      break
    case 'select':
      inPhase('board', 'round', 'answer')
      failUnless(
        game.phase !== 'answer' ||
          (question?.mode !== 'wager' && currentRound(game)?.navigation === 'sequence'),
        'Return to the board or finish the wager first',
      )
      select(game, command.questionId, game.granted)
      break
    case 'grant':
      inPhase('board')
      failUnless(command.teamId === null || team?.status === 'approved', 'Choose an approved team')
      game.granted = command.teamId
      break
    case 'reveal':
      inPhase('selected')
      setPhase(game, 'open')
      game.timer.deadline = now + game.timer.remaining
      break
    case 'open': {
      inPhase('question', 'locked', 'buzzed')
      const active = getQuestion()
      failUnless(
        !game.activeBuzzer || game.verdicts[game.activeBuzzer]?.verdict === 'incorrect',
        'Judge the active buzzer incorrect before reopening',
      )
      if (active.mode === 'buzz')
        failUnless(
          approved(game).some(
            (item) => !game.buzzes.includes(item.id) && (!game.solo || item.id === game.solo),
          ),
          'All eligible teams have buzzed',
        )
      game.activeBuzzer = null
      setPhase(game, 'open')
      break
    }
    case 'close':
      inPhase('open', 'buzzed', 'question')
      stopTimer(game, now)
      setPhase(game, 'locked')
      break
    case 'startTimer':
      inPhase('question', 'open')
      failUnless(game.timer.deadline === null, 'The timer is already running')
      game.timer.deadline = now + (game.timer.remaining || getQuestion().seconds * 1000)
      break
    case 'pauseTimer':
      inPhase('question', 'open')
      stopTimer(game, now)
      break
    case 'resetTimer':
      inPhase('question', 'open', 'buzzed', 'locked')
      game.timer = { deadline: null, remaining: getQuestion().seconds * 1000 }
      break
    case 'judge':
      inPhase('buzzed', 'locked', 'answer')
      failUnless(
        team?.status === 'approved' && (!game.solo || game.solo === team.id),
        'Choose an eligible team',
      )
      failUnless(!game.wagerReveals.includes(team.id), 'This wager is already revealed')
      if (question?.mode === 'buzz')
        failUnless(game.buzzes.includes(team.id), 'This team did not buzz')
      judge(game, getQuestion(), team.id, command.verdict, action, command.points)
      if (question?.mode !== 'wager')
        cue(game, command.verdict === 'incorrect' ? 'incorrect' : 'correct')
      break
    case 'answer':
      inPhase('question', 'open', 'buzzed', 'locked')
      revealAnswer(game, getQuestion(), action)
      break
    case 'showAnswers':
      inPhase('answer')
      failUnless(question?.mode !== 'wager', 'Reveal final answers one team at a time')
      game.answersVisible = !game.answersVisible
      break
    case 'skip':
      inPhase('selected', 'question', 'open', 'buzzed', 'locked', 'wager')
      failUnless(
        getQuestion().mode !== 'wager' || game.wagerReveals.length === 0,
        'A revealed wager cannot be skipped',
      )
      markUsed(game, getQuestion())
      advance(game)
      break
    case 'lockWagers':
      inPhase('wager')
      setPhase(game, 'selected')
      break
    case 'revealWager': {
      inPhase('answer')
      failUnless(
        question?.mode === 'wager' &&
          team?.status === 'approved' &&
          !game.wagerReveals.includes(team.id),
        'This wager cannot be revealed',
      )
      const judgment = game.verdicts[team.id]
      failUnless(judgment || !game.submitted[team.id], 'Judge the submitted answer first')
      const amount = (judgment?.verdict === 'correct' ? 1 : -1) * (game.wagers[team.id] ?? 0)
      record(game, action, {
        teamId: team.id,
        points: amount,
        reason: 'Final wager',
        source: 'host',
      })
      game.wagerReveals.push(team.id)
      cue(game, judgment?.verdict === 'correct' ? 'correct' : 'incorrect')
      break
    }
    case 'adjust':
      failUnless(
        team && team.status !== 'rejected' && command.points !== 0,
        'Choose a team and nonzero points',
      )
      record(game, action, {
        teamId: team.id,
        points: command.points,
        reason: command.reason,
        source: 'host',
      })
      break
    case 'undo': {
      const reversed = new Set(
        game.ledger.flatMap((event) => (event.reverses ? [event.reverses] : [])),
      )
      const latest = game.ledger.findLast(
        (event) =>
          !event.reverses &&
          !reversed.has(event.id) &&
          (!command.eventId || command.eventId === event.id),
      )
      failUnless(latest, 'There is no score adjustment to reverse')
      record(game, action, {
        teamId: latest.teamId,
        points: -latest.points,
        reason: 'Undo ' + latest.reason,
        source: 'host',
        reverses: latest.id,
      })
      if (latest.judgment && game.verdicts[latest.teamId]?.ledgerId === latest.id)
        delete game.verdicts[latest.teamId]
      break
    }
    case 'addTeam':
      register(game, command.profile, null, id)
      break
    case 'approveTeam':
      failUnless(!command.approved || canAddTeams(game), 'Registration has ended')
      failUnless(team?.status === 'pending', 'This team is already reviewed')
      team.status = command.approved ? 'approved' : 'rejected'
      break
    case 'removeTeam':
      inPhase('lobby')
      failUnless(team && team.status !== 'rejected', 'Team is unavailable')
      team.status = 'rejected'
      team.credential = null
      team.transfer = null
      break
    case 'editTeam':
      failUnless(team && team.status !== 'rejected', 'Team is unavailable')
      failUnless(
        !game.teams.some(
          (item) =>
            item !== team && item.status !== 'rejected' && sameName(item.name, command.name),
        ),
        'That team name is already taken',
      )
      team.name = command.name
      team.color = command.color
      break
    case 'registration':
      game.registrationLocked = command.locked
      break
    case 'approvalRequired':
      game.approvalRequired = command.enabled
      break
    case 'transfer':
      failUnless(team?.transfer?.status === 'pending', 'There is no pending controller transfer')
      team.transfer.status = command.approved ? 'approved' : 'rejected'
      if (command.approved) team.credential = team.transfer.credential
      break
    case 'screen':
      game.screen = command.screen
      break
    case 'media':
      inPhase('question', 'open', 'buzzed', 'locked', 'answer')
      failUnless(question?.media, 'This question has no media')
      game.media = { action: command.action, sequence: game.media.sequence + 1 }
      break
    case 'sound':
      cue(game, command.sound)
      break
    default:
      throw new Error('This action belongs to a team controller')
  }
}
