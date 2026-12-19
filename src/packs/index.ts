import { packSchema, type Pack } from '../engine/pack'
import christmas from './christmas.json'
import family from './family.json'

const board = christmas.rounds.find((round) => round.id === 'board')!
const christmasJeopardy = packSchema.parse({
  version: 1,
  id: 'christmas-jeopardy',
  name: 'Christmas Jeopardy',
  description:
    'One 25-clue Christmas board. Pick a category and value, then buzz in to answer aloud.',
  rounds: [
    {
      ...board,
      name: 'Christmas Jeopardy',
      questions: board.questions.map((question) => ({
        ...question,
        mode: 'buzz',
        options: undefined,
      })),
    },
  ],
})

export const packs: Pack[] = [
  packSchema.parse(christmas),
  christmasJeopardy,
  packSchema.parse(family),
]
export const packSummaries = packs.map((pack) => ({
  id: pack.id,
  name: pack.name,
  description: pack.description,
  questions: pack.rounds.reduce((total, round) => total + round.questions.length, 0),
}))
