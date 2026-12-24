import { packSchema, type Pack } from '../engine/pack'
import christmas from './christmas.json'
import family from './family.json'
import gayHistory from './gay-history-jeopardy.json'

const board = christmas.rounds.find((round) => round.id === 'board')!
const finalWager = christmas.rounds.find((round) => round.id === 'final')!
const christmasJeopardy = packSchema.parse({
  version: 1,
  id: 'christmas-jeopardy',
  name: 'Christmas Jeopardy',
  description: 'Buzz in for 25 Christmas clues, then wager points on one final question.',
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
    finalWager,
  ],
})

export const packs: Pack[] = [
  packSchema.parse(christmas),
  christmasJeopardy,
  packSchema.parse(gayHistory),
  packSchema.parse(family),
]
export const packSummaries = packs.map((pack) => ({
  id: pack.id,
  name: pack.name,
  description: pack.description,
  questions: pack.rounds.reduce((total, round) => total + round.questions.length, 0),
}))
