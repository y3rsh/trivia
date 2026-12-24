import { beforeEach, describe, expect, it } from 'vitest'
import { apply, expireTimer, makeGame, register, score, type Game } from '../src/engine/game'
import { matches, packSchema, questionSchema } from '../src/engine/pack'
import { commands, type Command, type Role } from '../src/engine/protocol'
import { project } from '../src/engine/view'
import { packs } from '../src/packs'
import { profile, testPack } from './fixture'

describe('game engine', () => {
  let game: Game
  let nextId: number
  const host = { type: 'host' } as const
  const teamA = { type: 'team', teamId: 'a' } as const
  const teamB = { type: 'team', teamId: 'b' } as const
  const run = (command: Command, role: Role = host, now = 100) =>
    apply(game, role, command, { now, id: String(++nextId) })
  const send = (value: string, role: Role, questionId = game.questionId!) =>
    run({ type: 'submit', questionId, value }, role)
  const open = () => {
    run({ type: 'reveal' })
  }
  beforeEach(() => {
    game = makeGame('ABCDE', 'Party', 'christmas', packSchema.parse(testPack), 'host-hash')
    register(game, profile('Holly'), 'a-hash', 'a')
    register(game, profile('Ivy'), 'b-hash', 'b')
    nextId = 0
  })

  it('opens a question with no teams and reveals when the first team joins and submits', () => {
    run({ type: 'removeTeam', teamId: 'a' })
    run({ type: 'removeTeam', teamId: 'b' })
    run({ type: 'start' })
    run({ type: 'select', questionId: 'text' })
    open()
    expect(game.phase).toBe('open')
    register(game, profile('Snow'), 'c-hash', 'c')
    send('Max', { type: 'team', teamId: 'c' })
    expect(game.phase).toBe('answer')
  })

  it('caps the roster at eight and frees a slot when a team is removed', () => {
    for (let index = 3; index <= 8; index += 1) {
      register(game, profile('Team ' + index), 'controller-' + index, String(index))
    }
    expect(() => register(game, profile('Ninth team'), 'ninth', '9')).toThrow('This room is full')
    expect(() => run({ type: 'addTeam', profile: profile('Host team') })).toThrow(
      'This room is full',
    )
    run({ type: 'removeTeam', teamId: 'a' })
    expect(register(game, profile('Ninth team'), 'ninth', '9').status).toBe('approved')
  })

  it.each([
    ['christmas-jeopardy', 25],
    ['gay-history-jeopardy', 6],
  ] as const)(
    'plays %s through all %i clues and settles a final wager before standings',
    (id, count) => {
      game.pack = packs.find((pack) => pack.id === id)!
      run({ type: 'start' })
      run({ type: 'next' })
      const board = game.pack.rounds[0]
      expect(board.questions).toHaveLength(count)
      expect(game.pack.rounds[1].questions).toHaveLength(1)
      expect(game.pack.rounds[1].questions[0].mode).toBe('wager')
      for (const question of board.questions) {
        expect(game.phase).toBe('board')
        expect(question.mode).toBe('buzz')
        expect(question.options).toBeUndefined()
        run({ type: 'select', questionId: question.id })
        run({ type: 'reveal' })
        expect(game.timer.deadline).toBe(100 + question.seconds * 1000)
        run({ type: 'buzz', questionId: question.id }, teamA)
        run({ type: 'judge', teamId: 'a', verdict: 'correct' })
        run({ type: 'answer' })
        run({ type: 'next' })
      }
      expect(game.phase).toBe('round')
      run({ type: 'next' })
      expect(game.phase).toBe('wager')
      const before = score(game, 'a')
      const questionId = game.questionId!
      run({ type: 'wager', questionId, value: before }, teamA)
      run({ type: 'wager', questionId, value: 0 }, teamB)
      run({ type: 'lockWagers' })
      expect(() => register(game, profile('Snow'), 'c-hash', 'c')).toThrow('Registration has ended')
      open()
      send(game.pack.rounds[1].questions[0].answer, teamA)
      run({ type: 'close' })
      run({ type: 'judge', teamId: 'a', verdict: 'correct' })
      run({ type: 'answer' })
      expect(score(game, 'a')).toBe(before)
      run({ type: 'revealWager', teamId: 'a' })
      expect(score(game, 'a')).toBe(before * 2)
      expect(() => run({ type: 'next' })).toThrow()
      run({ type: 'revealWager', teamId: 'b' })
      run({ type: 'next' })
      expect(game.phase).toBe('finished')
      expect(project(game, { type: 'display' }, new Set(), 100).canAddTeams).toBe(false)
    },
  )

  it('opens timed responses on every reveal', () => {
    expect(
      commands.safeParse({ type: 'revealSetting', setting: 'autoTimer', enabled: false }).success,
    ).toBe(false)
    run({ type: 'start' })
    run({ type: 'next' })
    run({ type: 'reveal' }, host, 1000)
    expect(game.phase).toBe('open')
    expect(game.timer.deadline).toBe(6000)
    expect(expireTimer(game, 6000)).toBe(true)
    run({ type: 'skip' }, host, 6100)
    run({ type: 'reveal' }, host, 6200)
    expect(game.phase).toBe('open')
    expect(game.timer.deadline).toBe(16200)
  })
  it('requires explicit transitions, a live buzzer, and a valid timer deadline', () => {
    expect(() => run({ type: 'open' })).toThrow()
    run({ type: 'start' })
    run({ type: 'next' })
    expect(game.phase).toBe('selected')
    expect(project(game, { type: 'display' }, new Set(), 100).question?.prompt).toBeNull()
    run({ type: 'reveal' }, host, 1000)
    expect(game.timer.deadline).toBe(6000)
    run({ type: 'pauseTimer' }, host, 3000)
    expect(game.timer).toEqual({ deadline: null, remaining: 3000 })
    run({ type: 'startTimer' }, host, 5000)
    expect(expireTimer(game, 7999)).toBe(false)
    expect(expireTimer(game, 8000)).toBe(true)
    expect(() => run({ type: 'buzz', questionId: 'buzz' }, teamA)).toThrow()
    run({ type: 'resetTimer' })
    run({ type: 'open' })
    run({ type: 'buzz', questionId: 'buzz' }, teamB)
    expect(() => run({ type: 'buzz', questionId: 'buzz' }, teamA)).toThrow()
    expect(game.activeBuzzer).toBe('b')
    expect(game.sound).toEqual({ name: 'buzz', sequence: 1 })
    run({ type: 'judge', teamId: 'b', verdict: 'incorrect' })
    expect(game.sound).toEqual({ name: 'incorrect', sequence: 2 })
    run({ type: 'open' })
    expect(() => run({ type: 'buzz', questionId: 'buzz' }, teamB)).toThrow()
    run({ type: 'buzz', questionId: 'buzz' }, teamA)
    expect(game.sound).toEqual({ name: 'buzz', sequence: 3 })
    run({ type: 'judge', teamId: 'a', verdict: 'correct' })
    expect(game.sound).toEqual({ name: 'correct', sequence: 4 })
    expect(score(game, 'a')).toBe(100)
    const total = (role: Role) =>
      project(game, role, new Set(), 100).teams.find((team) => team.id === 'a')?.score
    expect(total(host)).toBe(100)
    expect(total(teamA)).toBe(100)
    expect(total({ type: 'display' })).toBe(0)
    run({ type: 'answer' })
    expect(total({ type: 'display' })).toBe(100)
  })

  it('isolates submissions and unrevealed answers by role', () => {
    run({ type: 'start' })
    run({ type: 'select', questionId: 'text' })
    open()
    send('Max the dog', teamA)
    expect(() => send('Different guess', teamA)).toThrow(/already locked/)
    expect(() => send('stale', teamB, 'buzz')).toThrow(/changed/)
    expect(() => run({ type: 'adjust', teamId: 'a', points: 500, reason: 'test' }, teamA)).toThrow()
    const connected = new Set(['a', 'b'])
    expect(project(game, teamA, connected, 100).self?.submitted).toBe('Max the dog')
    expect(project(game, teamB, connected, 100).responses).toEqual([])
    const publicView = project(game, { type: 'display' }, connected, 100)
    expect(publicView.question?.answer).toBeNull()
    expect(JSON.stringify(publicView)).not.toMatch(/Max the dog|a-hash|host-hash/)
    expect(project(game, host, connected, 100).responses[0].suggested).toBe(true)
    run({ type: 'answer' })
    const display = { type: 'display' } as const
    for (const role of [display, teamA, teamB]) {
      const view = project(game, role, connected, 100)
      expect(view.question?.answer).toBe('Max')
      expect(view.responses.map((r) => r.value)).toEqual(['Max the dog', null])
    }
    run({ type: 'showAnswers' })
    expect(project(game, display, connected, 100).responses).toEqual([])
    expect(project(game, teamB, connected, 100).responses).toEqual([])
    expect(project(game, host, connected, 100).responses[0].value).toBe('Max the dog')
    run({ type: 'showAnswers' })
    expect(project(game, teamB, connected, 100).responses[0].value).toBe('Max the dog')
  })

  it('waits for distinct eligible teams and reveals their latest answers together', () => {
    game.pack.rounds[0].questions[1].scoring.editing = true
    run({ type: 'approvalRequired', enabled: true })
    register(game, profile('Pending'), 'pending-hash', 'pending')
    run({ type: 'start' })
    run({ type: 'select', questionId: 'text' })
    open()
    send('First guess', teamA)
    send('Updated guess', teamA)
    const tv = () => project(game, { type: 'display' }, new Set(), 100)
    expect(tv().responses).toEqual([])
    expect(tv().phase).toBe('open')
    send('Second team', teamB)
    expect(tv().phase).toBe('answer')
    expect(tv().responses.map((r) => r.value)).toEqual(['Updated guess', 'Second team'])
    expect(tv().question?.answer).toBe('Max')
    expect(score(game, 'a')).toBe(0)
    run({ type: 'judge', teamId: 'a', verdict: 'correct' })
    expect(score(game, 'a')).toBe(100)
  })

  it('supports board grants, automatic judging, overrides, and durable reversals', () => {
    run({ type: 'start' })
    run({ type: 'endRound' })
    run({ type: 'next' })
    expect(() => run({ type: 'select', questionId: 'choice' }, teamA)).toThrow()
    run({ type: 'grant', teamId: 'a' })
    run({ type: 'select', questionId: 'choice' }, teamA)
    open()
    send('Eggnog', teamA)
    expect(game.phase).toBe('open')
    send('Lemonade', teamB)
    expect(game.phase).toBe('answer')
    expect(game.timer.deadline).toBeNull()
    expect(game.used.filter((id) => id === 'choice')).toHaveLength(1)
    expect(() => send('Eggnog', teamB)).toThrow()
    expect(() => run({ type: 'answer' })).toThrow()
    expect(score(game, 'a')).toBe(200)
    expect(score(game, 'b')).toBe(0)
    run({ type: 'judge', teamId: 'b', verdict: 'partial', points: 75 })
    run({ type: 'judge', teamId: 'b', verdict: 'partial', points: 75 })
    expect(score(game, 'b')).toBe(75)
    const event = game.ledger.find((item) => item.points === 75)!
    run({ type: 'undo', eventId: event.id })
    expect(score(game, 'b')).toBe(0)
    expect(game.ledger.at(-1)?.reverses).toBe(event.id)
    expect(() => run({ type: 'undo', eventId: event.id })).toThrow()
    expect(project(game, { type: 'display' }, new Set(), 100).distribution).toEqual([
      { option: 'Eggnog', count: 1 },
      { option: 'Lemonade', count: 1 },
    ])
  })

  it('keeps final bets and answers private until each team is revealed', () => {
    run({ type: 'adjust', teamId: 'a', points: 200, reason: 'Rehearsal points' })
    run({ type: 'adjust', teamId: 'b', points: 100, reason: 'Rehearsal points' })
    run({ type: 'start' })
    run({ type: 'endRound' })
    run({ type: 'endRound' })
    run({ type: 'next' })
    const view = () => project(game, { type: 'display' }, new Set(), 100)
    expect(view().question?.prompt).toBeNull()
    expect(() => run({ type: 'wager', questionId: 'wager', value: 201 }, teamA)).toThrow(/exceeds/)
    run({ type: 'wager', questionId: 'wager', value: 150 }, teamA)
    run({ type: 'wager', questionId: 'wager', value: 90 }, teamB)
    expect(project(game, teamB, new Set(), 100).responses).toEqual([])
    run({ type: 'lockWagers' })
    expect(() => run({ type: 'wager', questionId: 'wager', value: 0 }, teamA)).toThrow()
    open()
    send('Charles Dickens', teamA)
    send('Jane Austen', teamB)
    const priorSound = view().sound
    expect(game.phase).toBe('answer')
    run({ type: 'judge', teamId: 'a', verdict: 'correct' })
    run({ type: 'judge', teamId: 'b', verdict: 'incorrect' })
    expect(view().answersVisible).toBe(false)
    expect(view().responses).toEqual([])
    expect(view().sound).toEqual(priorSound)
    expect(view().question?.answer).toBeNull()
    expect(view().teams.every((team) => team.verdict === null)).toBe(true)
    expect(score(game, 'a')).toBe(200)
    run({ type: 'revealWager', teamId: 'a' })
    expect(view().responses.map((response) => response.wager)).toEqual([150])
    expect(view().sound?.name).toBe('correct')
    expect(score(game, 'a')).toBe(350)
    expect(() => run({ type: 'revealWager', teamId: 'a' })).toThrow()
    expect(() => run({ type: 'next' })).toThrow()
    run({ type: 'revealWager', teamId: 'b' })
    expect(view().sound?.name).toBe('incorrect')
    expect(score(game, 'b')).toBe(10)
    run({ type: 'next' })
    expect(game.phase).toBe('finished')
  })

  it('checks whiteboard readiness, numeric submissions, and closest tie rules', () => {
    const pack = structuredClone(packs[0])
    const round = pack.rounds[0]
    round.questions = round.questions.filter((q) => q.mode === 'whiteboard' || q.mode === 'closest')
    const [whiteboard, closest] = round.questions
    closest.scoring.closestTie = 'split'
    game = makeGame('ABCDE', 'Party', 'classic', pack, 'host-hash')
    register(game, profile('Holly'), 'a-hash', 'a')
    register(game, profile('Ivy'), 'b-hash', 'b')
    run({ type: 'start' })
    run({ type: 'next' })
    open()
    run({ type: 'ready', questionId: whiteboard.id }, teamA)
    expect(game.ready).toEqual(['a'])
    run({ type: 'answer' })
    run({ type: 'next' })
    open()
    expect(() => send('0x2', teamA)).toThrow(/valid number/)
    const answer = Number(closest.answer)
    send(String(answer - 1), teamA)
    send(String(answer + 1), teamB)
    expect(game.phase).toBe('answer')
    expect(score(game, 'a')).toBe(closest.points / 2)
    expect(score(game, 'b')).toBe(closest.points / 2)
  })
})

it('validates shipped packs and normalizes accepted alternatives', () => {
  const questions = packs[0].rounds.flatMap((round) => round.questions)
  expect(questions.length).toBeGreaterThanOrEqual(60)
  expect(new Set(questions.map((question) => question.mode))).toEqual(
    new Set(['buzz', 'choice', 'text', 'whiteboard', 'closest', 'wager']),
  )
  expect(
    matches(
      questions.find((question) => question.answer === 'Bûche de Noël')!,
      '  BUCHE DE NOËL!  ',
    ),
  ).toBe(true)
  expect(
    questionSchema.safeParse({ ...questions[0], mode: 'choice', options: ['Incorrect', 'Wrong'] })
      .success,
  ).toBe(false)
  expect(
    questionSchema.safeParse({
      ...questions[0],
      media: { kind: 'audio', url: 'javascript:alert(1)' },
    }).success,
  ).toBe(false)
  expect(commands.safeParse({ type: 'submit', questionId: 'q', value: 'a\u0000b' }).success).toBe(
    false,
  )
  expect(
    commands.safeParse({ type: 'adjust', teamId: 'not-a-team', points: 1, reason: 'test' }).success,
  ).toBe(false)
})
