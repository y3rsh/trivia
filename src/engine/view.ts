import { canAddTeams, currentQuestion, currentRound, score, type Game } from './game'
import { matches } from './pack'
import type { Role } from './protocol'

export function project(game: Game, role: Role, connected: Set<string>, now: number) {
  const host = role.type === 'host'
  const self = role.type === 'team' ? game.teams.find((team) => team.id === role.teamId) : undefined
  const round = currentRound(game)
  const current = currentQuestion(game)
  const revealed = game.phase === 'answer'
  const promptVisible =
    host || ['question', 'open', 'buzzed', 'locked', 'answer'].includes(game.phase)
  // Keep the TV standings stable during grading, including on reconnect.
  const holdJudgments =
    role.type === 'display' &&
    game.screen !== 'scores' &&
    ['buzzed', 'locked', 'open'].includes(game.phase)
  const roster = game.teams.filter((team) =>
    host ? team.status !== 'rejected' : team.status === 'approved',
  )
  const teams = roster.map((team) => ({
    id: team.id,
    name: team.name,
    avatar: team.avatar,
    color: team.color,
    status: team.status,
    score: score(game, team.id) - (holdJudgments ? (game.verdicts[team.id]?.points ?? 0) : 0),
    connected: connected.has(team.id),
    submitted: Boolean(game.submitted[team.id]),
    ready: game.ready.includes(team.id),
    verdict:
      current?.mode === 'wager' && !host && !game.wagerReveals.includes(team.id)
        ? null
        : (game.verdicts[team.id]?.verdict ?? null),
    ...(host
      ? {
          members: team.members,
          transferPending: team.transfer?.status === 'pending',
          hasController: Boolean(team.credential),
        }
      : {}),
  }))
  teams.sort((a, b) => b.score - a.score)
  const question = current
    ? {
        id: current.id,
        category: current.category,
        points: current.points * (current.bonus?.multiplier ?? 1),
        mode: current.mode,
        bonus: Boolean(current.bonus),
        seconds: current.seconds,
        prompt: promptVisible ? current.prompt : null,
        options: promptVisible ? current.options : undefined,
        media: promptVisible ? current.media : undefined,
        answer:
          host ||
          (revealed && current.mode !== 'wager') ||
          (revealed && game.wagerReveals.length > 0)
            ? current.answer
            : null,
        explanation:
          host || (revealed && (current.mode !== 'wager' || game.wagerReveals.length > 0))
            ? current.explanation
            : null,
        alternatives: host ? current.alternatives : undefined,
        source: host ? current.source : undefined,
        ...(host ? { scoring: current.scoring } : {}),
        editing: current.scoring.editing,
        buzzPhone: current.scoring.buzzPhone,
        whiteboardReady: current.scoring.whiteboardReady,
      }
    : null
  const responseTeams = roster.filter((team) => {
    if (current?.mode === 'wager') return host || game.wagerReveals.includes(team.id)
    if (host) return true
    if (!revealed || !game.answersVisible || (game.solo && game.solo !== team.id)) return false
    return current?.mode !== 'buzz' || game.buzzes.includes(team.id)
  })
  if (current?.mode === 'wager' && !host)
    responseTeams.sort((a, b) => game.wagerReveals.indexOf(b.id) - game.wagerReveals.indexOf(a.id))
  const responses = responseTeams.map((team) => {
    const submission = game.submitted[team.id]
    return {
      teamId: team.id,
      value: submission?.value ?? null,
      ...(host && current && submission ? { suggested: matches(current, submission.value) } : {}),
      ...(current?.mode === 'wager'
        ? { wager: game.wagers[team.id] ?? (game.wagerReveals.includes(team.id) ? 0 : null) }
        : {}),
      ...(current?.mode === 'closest' && submission
        ? { distance: Math.abs(Number(submission.value) - Number(current.answer)) }
        : {}),
      judgment: game.verdicts[team.id]?.verdict ?? null,
      revealed: game.wagerReveals.includes(team.id),
    }
  })
  const distribution =
    revealed &&
    game.answersVisible &&
    current?.mode === 'choice' &&
    current.scoring.showDistribution
      ? current.options?.map((option) => ({
          option,
          count: roster.filter((team) => game.submitted[team.id]?.value === option).length,
        }))
      : undefined
  const questions = host
    ? new Map(
        game.pack.rounds.flatMap((round) =>
          round.questions.map((question) => [question.id, question] as const),
        ),
      )
    : null
  const eventQuestions = new Map<string, string | null>()
  const ledger = host
    ? game.ledger.map((entry) => {
        const id = entry.reverses ? (eventQuestions.get(entry.reverses) ?? null) : entry.questionId
        eventQuestions.set(entry.id, id)
        const question = id ? questions?.get(id) : null
        return {
          ...entry,
          question: question ? { prompt: question.prompt, answer: question.answer } : null,
        }
      })
    : undefined
  return {
    code: game.code,
    version: game.version,
    serverTime: now,
    title: game.title,
    theme: game.theme,
    phase: game.phase,
    screen: game.screen,
    teams,
    question,
    totalQuestions: game.pack.rounds.reduce((sum, item) => sum + item.questions.length, 0),
    remaining:
      game.pack.rounds.reduce((sum, item) => sum + item.questions.length, 0) - game.used.length,
    round: round
      ? {
          name: round.name,
          navigation: round.navigation,
          number: game.round + 1,
          total: game.pack.rounds.length,
          categories: round.categories,
          questions:
            host || round.navigation === 'board'
              ? round.questions.map((item) => ({
                  id: item.id,
                  category: item.category,
                  points: item.points,
                  bonus: Boolean(item.bonus && (host || !item.bonus.hidden)),
                  used: game.used.includes(item.id),
                  ...(host ? { prompt: item.prompt } : {}),
                }))
              : [],
        }
      : null,
    timer: game.timer,
    buzzes: game.buzzes,
    activeBuzzer: game.activeBuzzer,
    solo: game.solo,
    granted: game.granted,
    canAddTeams: canAddTeams(game),
    registrationLocked: game.registrationLocked,
    approvalRequired: game.approvalRequired,
    answersVisible: game.answersVisible,
    responses,
    distribution,
    media: game.media,
    sound: game.sound,
    self: self
      ? {
          id: self.id,
          name: self.name,
          avatar: self.avatar,
          color: self.color,
          status: self.status,
          score: score(game, self.id),
          submitted: game.submitted[self.id]?.value ?? null,
          ready: game.ready.includes(self.id),
          verdict:
            current?.mode === 'wager' && !game.wagerReveals.includes(self.id)
              ? null
              : (game.verdicts[self.id]?.verdict ?? null),
          wager: game.wagers[self.id] ?? null,
          maxWager:
            current?.mode === 'wager'
              ? Math.min(Math.max(0, score(game, self.id)), current.scoring.wagerLimit ?? 2000000)
              : 0,
        }
      : null,
    ...(host ? { ledger, events: game.events } : {}),
  }
}

export type Snapshot = ReturnType<typeof project>
export type ServerMessage =
  | { kind: 'snapshot'; state: Snapshot }
  | { kind: 'pong'; version: number }
  | { kind: 'ack'; id: string; ok: boolean; error?: string }
  | { kind: 'error'; error: string }
