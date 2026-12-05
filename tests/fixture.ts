export const testPassword = 'trivia-playwright-development-only'

export const testPack = {
  version: 1,
  id: 'test-pack',
  name: 'Party rehearsal',
  rounds: [
    {
      id: 'warm-up',
      name: 'Warm-up',
      navigation: 'sequence',
      categories: ['Movie night'],
      questions: [
        {
          id: 'buzz',
          category: 'Movie night',
          prompt: 'Name the boy from Home Alone.',
          answer: 'Kevin',
          points: 100,
          mode: 'buzz',
          seconds: 5,
        },
        {
          id: 'text',
          category: 'Movie night',
          prompt: 'Name the Grinch’s dog.',
          answer: 'Max',
          alternatives: ['Max the dog'],
          points: 100,
          mode: 'text',
          seconds: 10,
        },
      ],
    },
    {
      id: 'board',
      name: 'Choose a category',
      navigation: 'board',
      categories: ['Holiday food'],
      questions: [
        {
          id: 'choice',
          category: 'Holiday food',
          prompt: 'Pick the holiday drink.',
          answer: 'Eggnog',
          options: ['Eggnog', 'Lemonade'],
          points: 200,
          mode: 'choice',
        },
      ],
    },
    {
      id: 'final',
      name: 'Final round',
      navigation: 'sequence',
      categories: ['Holiday stories'],
      questions: [
        {
          id: 'wager',
          category: 'Holiday stories',
          prompt: 'Who wrote A Christmas Carol?',
          answer: 'Charles Dickens',
          points: 100,
          mode: 'wager',
        },
      ],
    },
  ],
}

export const profile = (name: string) => ({
  name,
  avatar: '🎄' as const,
  color: '#bc414e' as const,
  members: [],
})
