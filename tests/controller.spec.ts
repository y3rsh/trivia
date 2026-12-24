import { chromium, expect, test, webkit } from '@playwright/test'
import { testPack, testPassword } from './fixture'

test('controllers recover after a missed update across bonus, timed choice, and typed rounds', async ({
  browser,
  page: defaultHost,
  baseURL,
}, testInfo) => {
  const chrome = process.env.TRIVIA_TEST_CHROME
    ? await chromium.launch({ channel: 'chrome' })
    : browser
  const secondary = process.env.TRIVIA_TEST_WEBKIT ? await webkit.launch() : browser
  const host = chrome === browser ? defaultHost : await chrome.newPage({ baseURL })
  const chromeContext = await chrome.newContext({ baseURL })
  const webkitContext = await secondary.newContext({ baseURL })
  const errors: string[] = []
  try {
    const a = await chromeContext.newPage()
    const b = await webkitContext.newPage()
    for (const [label, page] of [
      ['host', host],
      ['Chrome', a],
      ['second player', b],
    ] as const)
      page.on('pageerror', (error) => errors.push(label + ': ' + error.message))
    const question = {
      id: 'polar',
      category: 'Movies',
      prompt: 'Where does the Polar Express go?',
      answer: 'North Pole',
      mode: 'text',
      points: 100,
    }
    const pack = {
      ...testPack,
      rounds: [
        {
          id: 'bonus-round',
          name: 'Bonus board',
          navigation: 'board',
          categories: ['Movies'],
          questions: [
            { ...question, id: 'bonus', bonus: { solo: true, hidden: false, multiplier: 2 } },
          ],
        },
        {
          id: 'choice-round',
          name: 'Timed choice',
          navigation: 'sequence',
          categories: ['Movies'],
          questions: [
            {
              ...question,
              id: 'timed',
              mode: 'choice',
              options: ['North Pole', 'South Pole'],
              seconds: 30,
            },
          ],
        },
        {
          id: 'text-round',
          name: 'Everyone answers',
          navigation: 'sequence',
          categories: ['Movies'],
          questions: [question],
        },
        {
          id: 'last-round',
          name: 'Last round',
          navigation: 'sequence',
          categories: ['Movies'],
          questions: [{ ...question, id: 'last' }],
        },
      ],
    }
    const created = await host.request.post('/api/games', {
      data: {
        title: 'Controller rehearsal',
        theme: 'christmas',
        packId: 'custom',
        pack,
        password: testPassword,
      },
    })
    expect(created.status()).toBe(201)
    const { code, token } = (await created.json()) as { code: string; token: string }
    let dropSnapshotsOn = 0
    let dropAllOn = 0
    let connections = 0
    const reconnecting = a.getByRole('heading', { name: 'Reconnecting your controller' })
    let allowReconnect: Promise<void> | undefined
    const interruptController = async (loss: 'snapshots' | 'all', advance: () => Promise<void>) => {
      const original = connections
      if (loss === 'snapshots') dropSnapshotsOn = original
      else dropAllOn = original
      // Keep the replacement socket pending so polling cannot miss the brief retry screen.
      let resume!: () => void
      allowReconnect = new Promise<void>((resolve) => {
        resume = resolve
      })
      try {
        await advance()
        await expect(reconnecting).toBeVisible({ timeout: loss === 'all' ? 15000 : 5000 })
      } finally {
        resume()
        allowReconnect = undefined
      }
      await expect.poll(() => connections).toBeGreaterThan(original)
    }
    await a.routeWebSocket('**/socket', async (route) => {
      const connection = ++connections
      if (allowReconnect) await allowReconnect
      const upstream = route.connectToServer()
      upstream.onMessage((message) => {
        if (connection === dropAllOn) return
        if (connection === dropSnapshotsOn && String(message).includes('"kind":"snapshot"')) return
        route.send(message)
      })
    })
    for (const [page, name] of [
      [a, 'Rebel Elves'],
      [b, 'Jingle Bots'],
    ] as const) {
      await page.goto('/play/' + code)
      await page.getByLabel('Team name').fill(name)
      await page.getByRole('button', { name: 'Join game' }).click()
      await expect(page.getByRole('heading', { name })).toBeVisible()
    }
    await host.goto('/host')
    await host.evaluate(({ code, token }) => localStorage.setItem('trivia-host:' + code, token), {
      code,
      token,
    })
    await host.goto('/host/' + code)
    const command = async (command: object) => {
      const response = await host.request.post('/api/games/' + code + '/mcp', {
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/json, text/event-stream',
        },
        data: {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'send_host_command',
            arguments: { requestId: crypto.randomUUID(), command },
          },
        },
      })
      expect((await response.json()) as unknown).toMatchObject({ result: { isError: false } })
    }
    const button = (page: typeof a, name: string) => page.getByRole('button', { name, exact: true })
    const answer = async (page: typeof a, value: string) => {
      await page.getByLabel('Team answer').fill(value)
      await button(page, 'Submit answer').click()
      await expect(page.getByText(value, { exact: true })).toBeVisible()
    }
    await command({ type: 'start' })
    await command({ type: 'board' })
    await host.getByLabel('Allow a team to choose').selectOption({ label: 'Jingle Bots' })
    await button(b, 'Movies for 100, bonus').click()
    await command({ type: 'reveal' })
    await expect(a.getByText('Another team is playing this one.')).toBeVisible()
    await expect(a.getByLabel('Team answer')).toHaveCount(0)
    const responseCount = host.locator('.submissions .phase-pill')
    await expect(responseCount).toHaveText('0 / 1')
    await answer(b, 'North Pole')
    await expect(responseCount).toHaveText('1 / 1')
    await expect(b.getByRole('heading', { name: 'Answer revealed' })).toBeVisible()
    await command({ type: 'next' })
    await command({ type: 'next' })
    await command({ type: 'reveal' })
    await expect(responseCount).toHaveText('0 / 2')
    await a.getByRole('button', { name: /North Pole/ }).click()
    await b.getByRole('button', { name: /North Pole/ }).click()
    await expect(responseCount).toHaveText('2 / 2')
    await expect(host.locator('.response-row').filter({ hasText: 'Rebel Elves' })).toContainText(
      'North Pole',
    )
    await expect(a.getByRole('heading', { name: 'Correct!' })).toBeVisible()
    await command({ type: 'next' })
    await command({ type: 'next' })
    await interruptController('snapshots', async () => {
      await command({ type: 'reveal' })
      await expect(b.getByLabel('Team answer')).toBeVisible()
    })
    await expect(a.getByLabel('Team answer')).toBeVisible()
    await answer(a, 'North Pole')
    await answer(b, 'North Pole')
    await a.reload()
    await expect(a.locator('.controller-identity')).toContainText('100')
    await expect(a.getByText('North Pole', { exact: true })).toBeVisible()
    await expect(host.locator('.response-row')).toHaveCount(2)
    await expect(a.getByRole('heading', { name: 'Answer revealed' })).toBeVisible()
    const score = host.locator('.host-score-row').filter({ hasText: 'Jingle Bots' })
    const partial = button(host, 'Partial credit for Jingle Bots')
    await partial.click()
    const credit = host.getByRole('spinbutton', { name: 'Partial credit for Jingle Bots' })
    await expect(credit).toBeFocused()
    await credit.fill('42')
    await button(host, 'Cancel').click()
    await expect(partial).toBeFocused()
    await expect(score).toContainText('100')
    for (const points of ['101', '37', '37']) {
      await partial.click()
      await credit.fill(points)
      await button(host, 'Apply credit').click()
      if (points === '101') {
        await expect(credit).toBeVisible()
        await expect(score).toContainText('100')
        await credit.press('Escape')
      } else {
        await expect(score).toContainText('137')
      }
    }
    await interruptController('all', async () => {
      await command({ type: 'next' })
      await expect(b.getByText('Round 4 of 4')).toBeVisible()
    })
    await expect(a.getByText('Round 4 of 4')).toBeVisible()
    await command({ type: 'finish' })
    for (const page of [a, b])
      await expect(page.getByRole('heading', { name: 'Game complete' })).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await testInfo.attach('browser-errors', {
      body: JSON.stringify(errors),
      contentType: 'application/json',
    })
    await Promise.all([chromeContext.close(), webkitContext.close()])
    if (chrome !== browser) await chrome.close()
    if (secondary !== browser) await secondary.close()
  }
})
