import { z } from 'zod'

const text = (max: number) => z.string().trim().min(1).max(max)
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,49}$/)
export const modes = ['buzz', 'text', 'choice', 'whiteboard', 'closest', 'wager'] as const
export const modeNames = {
  buzz: 'First to buzz',
  text: 'Everyone answers',
  choice: 'Multiple choice',
  whiteboard: 'Whiteboard',
  closest: 'Closest answer',
  wager: 'Final wager',
}
const mediaUrl = z
  .string()
  .max(500)
  .refine((value) => {
    if (/^\/(?!\/)[\w./%-]+$/.test(value)) return true
    try {
      return new URL(value).protocol === 'https:'
    } catch {
      return false
    }
  }, 'Use an HTTPS URL or a local media path')

export const questionSchema = z
  .object({
    id,
    category: text(60),
    prompt: text(480),
    answer: text(200),
    alternatives: z.array(text(200)).max(20).default([]),
    explanation: z.string().trim().max(600).default(''),
    points: z.number().int().min(1).max(10000),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
    mode: z.enum(modes),
    seconds: z.number().int().min(5).max(600).default(30),
    options: z.array(text(120)).min(2).max(8).optional(),
    media: z
      .object({
        kind: z.enum(['image', 'audio', 'video']),
        url: mediaUrl,
        alt: text(160).optional(),
      })
      .optional(),
    source: z
      .url({ protocol: /^https$/ })
      .max(500)
      .optional(),
    scoring: z
      .object({
        incorrect: z.number().int().min(-10000).max(0).default(0),
        editing: z.boolean().default(false),
        closestTie: z.enum(['all', 'first', 'split']).default('all'),
        showDistribution: z.boolean().default(true),
        wagerLimit: z.number().int().min(1).max(10000).optional(),
        buzzPhone: z.boolean().default(false),
        whiteboardReady: z.boolean().default(true),
      })
      .prefault({}),
    bonus: z
      .object({
        hidden: z.boolean().default(true),
        multiplier: z.number().int().min(2).max(5).default(2),
        solo: z.boolean().default(true),
      })
      .optional(),
  })
  .superRefine((question, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
    if (
      question.mode === 'choice' &&
      (!question.options?.includes(question.answer) ||
        new Set(question.options).size !== question.options.length)
    )
      issue('Choices must be unique and include the correct answer')
    if (
      question.mode === 'closest' &&
      (!Number.isFinite(Number(question.answer)) || Math.abs(Number(question.answer)) > 1e12)
    )
      issue('Closest questions need a numeric answer')
    if (question.mode !== 'choice' && question.options)
      issue('Only choice questions can have options')
    if (question.mode === 'wager' && question.bonus)
      issue('A final wager cannot also be a bonus question')
  })

export const packSchema = z
  .object({
    version: z.literal(1),
    id,
    name: text(80),
    description: z.string().trim().max(240).default(''),
    rounds: z
      .array(
        z.object({
          id,
          name: text(70),
          navigation: z.enum(['sequence', 'board']),
          randomize: z.boolean().default(false),
          categories: z.array(text(60)).min(1).max(12),
          questions: z.array(questionSchema).min(1).max(80),
        }),
      )
      .min(1)
      .max(15),
  })
  .superRefine((pack, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
    const questions = pack.rounds.flatMap((round) => round.questions)
    if (questions.length > 200) issue('Use at most 200 questions per pack')
    if (new Set(questions.map((question) => question.id)).size !== questions.length)
      issue('Question IDs must be unique')
    if (new Set(pack.rounds.map((round) => round.id)).size !== pack.rounds.length)
      issue('Round IDs must be unique')
    if (
      pack.rounds.some(
        (round) =>
          new Set(round.categories).size !== round.categories.length ||
          round.questions.some((question) => !round.categories.includes(question.category)),
      )
    )
      issue('Round categories must be unique and cover every question')
    const wagers = questions.filter((question) => question.mode === 'wager')
    const final = pack.rounds.at(-1)!
    if (
      wagers.length > 1 ||
      (wagers.length === 1 &&
        (wagers[0] !== final.questions.at(-1) ||
          final.navigation !== 'sequence' ||
          final.randomize))
    )
      issue('Place the single wager question last in a non-randomized sequential round')
  })

export type Pack = z.infer<typeof packSchema>
export type Question = z.infer<typeof questionSchema>
export type Mode = Question['mode']
export const normalize = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export const matches = (question: Question, value: string) => {
  const normalized = normalize(value)
  return Boolean(
    normalized &&
    [question.answer, ...question.alternatives].some((answer) => normalize(answer) === normalized),
  )
}
