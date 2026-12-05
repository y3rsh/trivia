import { z } from 'zod'

export const maxTeams = 8
export const themeSchema = z.enum(['christmas', 'classic'])
export type Theme = z.infer<typeof themeSchema>
export const codePattern = /^[A-HJ-NP-Z2-9]{5}$/
export const colors = [
  '#bc414e',
  '#3e917b',
  '#c58c36',
  '#557ec0',
  '#9469ac',
  '#d5744b',
  '#4b9bab',
  '#b65882',
] as const
export const avatars = [
  '🎄',
  '🦌',
  '⛄',
  '🎅',
  '🎁',
  '⭐',
  '🔔',
  '🧦',
  '🍪',
  '🕯️',
  '❄️',
  '🛷',
] as const
const safe = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) =>
      value.split('').every((char) => {
        const code = char.charCodeAt(0)
        return code >= 32 && code !== 127
      }),
    )
export const teamSchema = z.object({
  name: safe(32),
  avatar: z.enum(avatars),
  color: z.enum(colors),
  members: z.array(safe(28)).max(12).default([]),
})
export type TeamProfile = z.infer<typeof teamSchema>
const team = { teamId: z.uuid() }
const question = { questionId: z.string().min(1).max(50) }
const points = z.number().int().min(-10000).max(10000)
const empty = <T extends string>(type: T) => z.object({ type: z.literal(type) })
export const hostCommands = z.discriminatedUnion('type', [
  empty('start'),
  empty('finish'),
  empty('next'),
  empty('endRound'),
  empty('board'),
  empty('reveal'),
  empty('open'),
  empty('close'),
  empty('answer'),
  empty('showAnswers'),
  empty('skip'),
  z.object({ type: z.literal('undo'), eventId: z.string().max(100).optional() }),
  empty('resetTimer'),
  empty('pauseTimer'),
  empty('startTimer'),
  empty('lockWagers'),
  z.object({ ...question, type: z.literal('select') }),
  z.object({
    ...team,
    type: z.literal('judge'),
    verdict: z.enum(['correct', 'incorrect', 'partial']),
    points: points.optional(),
  }),
  z.object({ ...team, type: z.literal('adjust'), points, reason: safe(90) }),
  z.object({ ...team, type: z.literal('approveTeam'), approved: z.boolean() }),
  z.object({ ...team, type: z.literal('removeTeam') }),
  z.object({ ...team, type: z.literal('editTeam'), name: safe(32), color: z.enum(colors) }),
  z.object({ type: z.literal('addTeam'), profile: teamSchema }),
  z.object({ type: z.literal('registration'), locked: z.boolean() }),
  z.object({
    type: z.literal('revealSetting'),
    setting: z.enum(['autoBuzzers', 'autoTimer']),
    enabled: z.boolean(),
  }),
  z.object({ type: z.literal('approvalRequired'), enabled: z.boolean() }),
  z.object({ type: z.literal('grant'), teamId: z.uuid().nullable() }),
  z.object({ ...team, type: z.literal('revealWager') }),
  z.object({ ...team, type: z.literal('transfer'), approved: z.boolean() }),
  z.object({
    type: z.literal('screen'),
    screen: z.enum(['game', 'scores', 'intermission', 'welcome']),
  }),
  z.object({ type: z.literal('media'), action: z.enum(['play', 'pause', 'restart']) }),
  z.object({
    type: z.literal('sound'),
    sound: z.enum(['correct', 'incorrect', 'bell', 'celebrate']),
  }),
])
export const commands = z.discriminatedUnion('type', [
  ...hostCommands.options,
  z.object({ ...question, type: z.literal('ready') }),
  z.object({ ...question, type: z.literal('buzz') }),
  z.object({ ...question, type: z.literal('submit'), value: safe(160) }),
  z.object({ ...question, type: z.literal('wager'), value: z.number().int().min(0).max(2000000) }),
])
export const incoming = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ping') }),
  z.object({ kind: z.literal('hello'), token: z.string().max(100).optional() }),
  z.object({ kind: z.literal('command'), id: z.uuid(), command: commands }),
])
export type Command = z.infer<typeof commands>
export type Role = { type: 'host' } | { type: 'display' } | { type: 'team'; teamId: string }
