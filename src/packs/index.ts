import { packSchema, type Pack } from '../engine/pack'
import christmas from './christmas.json'
import family from './family.json'

export const packs: Pack[] = [packSchema.parse(christmas), packSchema.parse(family)]
export const packSummaries = packs.map((pack) => ({
  id: pack.id,
  name: pack.name,
  description: pack.description,
  questions: pack.rounds.reduce((total, round) => total + round.questions.length, 0),
}))
