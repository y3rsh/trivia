import { writeFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { testPack, testPassword } from './fixture'

async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) })),
  ).toEqual([])
}

async function phone(browser: Browser, code: string, name: string) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  await page.goto('/play/' + code)
  await page.getByLabel('Team name').fill(name)
  await page.getByRole('button', { name: 'Join game' }).click()
  await expect(page.getByRole('heading', { name: 'You’re in!' })).toBeVisible()
  return { context, page }
}

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

test('plays a whole show across laptop, TV and two phones', async ({
  browser,
  page: host,
}, testInfo) => {
  const tvContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  const tv = await tvContext.newPage()
  await host.goto('/')
  await expect(host.getByRole('heading', { name: 'The Christmas Trivia Party.' })).toBeVisible()
  await testInfo.attach('desktop-landing', {
    body: await host.screenshot({ fullPage: true }),
    contentType: 'image/png',
  })
  await host.getByRole('link', { name: 'Host a game' }).click()
  await host.getByLabel('Question pack').selectOption('import')
  const packPath = testInfo.outputPath('pack.json')
  await writeFile(packPath, JSON.stringify(testPack))
  await host.getByLabel('Pack file').setInputFiles(packPath)
  await host.getByLabel('Host password').fill(testPassword)
  await click(host, 'Create game')
  await expect(host.getByRole('heading', { name: 'Get your teams ready' })).toBeVisible()
  const code = new URL(host.url()).pathname.split('/').at(-1)!
  await tv.goto('/display/' + code)
  await expect(tv.getByAltText('Scan this QR code to join')).toBeVisible()
  const joinLink = 'http://192.168.1.123:8790/play/' + code
  await expect(host.getByText(joinLink, { exact: true })).toBeVisible()
  await expect(tv.getByText(joinLink, { exact: true })).toBeVisible()
  const a = await phone(browser, code, 'The Elves')
  const b = await phone(browser, code, 'The Reindeer')
  await expect(tv.getByText('The Elves', { exact: true })).toBeVisible()
  await expect(tv.getByText('The Reindeer', { exact: true })).toBeVisible()
  await checkAccessibility(tv)
  await checkAccessibility(host)
  await testInfo.attach('tv-lobby', { body: await tv.screenshot(), contentType: 'image/png' })

  // Measure each cue as a group of voices scheduled together, independent of timbre.
  await tv.evaluate(() => {
    let recording = false
    let end = 0
    OscillatorNode.prototype.stop = function (when = 0) {
      AudioScheduledSourceNode.prototype.stop.call(this, when)
      end = Math.max(end, when)
      if (recording) return
      recording = true
      const start = this.context.currentTime
      queueMicrotask(() => {
        const log = document.body.dataset
        log.cueCount = String(Number(log.cueCount ?? 0) + 1)
        log.cueDuration = String(end - start)
        recording = false
        end = 0
      })
    }
  })
  await click(tv, 'Enable sound')
  await click(host, 'Start game')
  await click(host, 'Load first question')
  await expect(tv.getByRole('heading', { name: 'Next question coming up' })).toBeVisible()
  await expect(tv.getByText('Name the boy from Home Alone.')).toHaveCount(0)
  await click(host, 'Reveal question')
  await expect(a.page.getByRole('button', { name: 'BUZZ' })).toBeEnabled()
  await checkAccessibility(a.page)
  await expect(b.page.getByRole('button', { name: 'BUZZ' })).toBeEnabled()
  await testInfo.attach('phone-buzzer', {
    body: await a.page.screenshot(),
    contentType: 'image/png',
  })
  await Promise.all(
    [a.page, b.page].map((phone) =>
      phone
        .getByRole('button', { name: 'BUZZ' })
        .evaluate((button) => (button as HTMLButtonElement).click()),
    ),
  )
  const first = tv.locator('.tv-buzzer')
  await expect(first).toBeVisible()
  const audioLog = tv.locator('body')
  await expect(audioLog).toHaveAttribute('data-cue-count', '1')
  const buzzDuration = Number(await audioLog.getAttribute('data-cue-duration'))
  expect(buzzDuration).toBeGreaterThan(0.5)
  expect(buzzDuration).toBeLessThan(0.8)
  const winner = (await first.locator('span').textContent())!
  await expect(a.page.getByRole('button', { name: 'BUZZ' })).toBeDisabled()
  await expect(b.page.getByRole('button', { name: 'BUZZ' })).toBeDisabled()
  await click(host, winner + ' correct')
  await expect(audioLog).toHaveAttribute('data-cue-count', '2')
  await expect(host.locator('.host-score-row').filter({ hasText: winner })).toContainText('100')
  const winnerPhone = winner === 'The Elves' ? a.page : b.page
  await expect(winnerPhone.locator('.controller-identity')).toContainText('100')
  await expect(tv.getByText('Kevin', { exact: true })).toHaveCount(0)
  const leader = tv.locator('.tv-scores li').filter({ hasText: winner })
  await expect(leader.locator('strong')).toHaveText('0')
  await click(host, 'Show on TV')
  await expect(tv.getByRole('heading', { name: 'The scoreboard' })).toBeVisible()
  await expect(tv.locator('.stage-scores li').filter({ hasText: winner })).toContainText('100')
  await click(host, 'Return to game')
  await click(host, 'Reveal answer')
  await expect(tv.getByTestId('tv-answer')).toContainText('Kevin')
  await expect(tv.locator('.answer-tile')).toHaveCount(1)
  await expect(tv.locator('.answer-tile')).toContainText(winner)
  await expect(tv.locator('.answer-tile')).toContainText('Spoken answer')
  await expect(leader.locator('strong')).toHaveText('100')
  await testInfo.attach('host-console', {
    body: await host.screenshot({ fullPage: true }),
    contentType: 'image/png',
  })
  await click(host, 'Next question')
  await click(host, 'Reveal question')
  await click(host, 'Show controls')
  await expect(host.getByRole('button', { name: 'Copy MCP URL' })).toBeVisible()
  const ledgerEntry = host.locator('.ledger-list li').filter({ hasText: winner }).first()
  await ledgerEntry.getByText('Question & answer').click()
  await expect(ledgerEntry.getByText('Name the boy from Home Alone.')).toBeVisible()
  await expect(ledgerEntry.getByText('Kevin', { exact: true })).toBeVisible()
  await click(host, 'Game')
  await a.page.getByLabel('Team answer').fill('Max the dog')
  await click(a.page, 'Submit answer')
  await expect(a.page.getByRole('heading', { name: 'Answer submitted' })).toBeVisible()
  await expect(host.locator('.response-row').filter({ hasText: 'The Elves' })).toContainText(
    'Max the dog',
  )
  await expect(tv.getByText('Max the dog', { exact: true })).toHaveCount(0)
  await expect(b.page.getByText('Max the dog', { exact: true })).toHaveCount(0)

  await a.context.setOffline(true)
  await expect(a.page.getByText('Reconnecting', { exact: true })).toBeVisible()
  await a.context.setOffline(false)
  await expect(a.page.getByText('Live', { exact: true })).toBeVisible()
  await expect(a.page.getByText('Max the dog', { exact: true })).toBeVisible()
  await host.reload()
  await expect(host.locator('.response-row').filter({ hasText: 'The Elves' })).toContainText(
    'Max the dog',
  )
  await b.page.getByLabel('Team answer').fill('Snowball')
  await click(b.page, 'Submit answer')
  await expect(tv.getByTestId('tv-answer')).toContainText('Max')
  await expect(tv.locator('.timer')).toHaveCount(0)
  await expect(tv.locator('.answer-tile').filter({ hasText: 'The Reindeer' })).toContainText(
    'Snowball',
  )
  await expect(tv.locator('.answer-tile').filter({ hasText: 'The Elves' })).toContainText(
    'Max the dog',
  )
  await click(host, 'The Elves correct')
  await click(host, 'Hide submitted answers')
  await expect(tv.locator('.answer-tile')).toHaveCount(0)
  await click(host, 'Show submitted answers')
  await expect(tv.getByText('Snowball', { exact: true })).toBeVisible()
  await expect(tv.getByText('Max the dog', { exact: true })).toBeVisible()
  await click(host, 'Next question')
  await click(host, 'Open category board')
  await expect(tv.getByRole('heading', { name: 'Choose a category' })).toBeVisible()
  const grant = host.getByLabel('Allow a team to choose')
  await grant.selectOption({ label: 'The Elves' })
  await expect(b.page.getByRole('button', { name: 'Holiday food for 200' })).toHaveCount(0)
  await click(a.page, 'Holiday food for 200')
  await click(host, 'Reveal question')
  await a.page.getByRole('button', { name: /Eggnog/ }).click()
  await b.page.getByRole('button', { name: /Lemonade/ }).click()
  await expect(host.locator('.response-row').filter({ hasText: 'The Elves' })).toContainText(
    'Eggnog',
  )
  await expect(host.locator('.response-row').filter({ hasText: 'The Reindeer' })).toContainText(
    'Lemonade',
  )
  await expect(tv.locator('.answer-tile.correct')).toContainText('Eggnog')
  await expect(tv.locator('.answer-tile.incorrect')).toContainText('Lemonade')
  await expect(a.page.getByRole('heading', { name: 'Correct!' })).toBeVisible()
  await expect(b.page.getByRole('heading', { name: 'Incorrect' })).toBeVisible()
  await click(host, 'Return to board / advance')
  await click(host, 'Load first question')
  await expect(tv.getByRole('heading', { name: 'Place your wagers' })).toBeVisible()
  await expect(tv.getByText('Who wrote A Christmas Carol?', { exact: true })).toHaveCount(0)
  await a.page.getByLabel('Points to wager').fill('50')
  await click(a.page, 'Lock in wager')
  await b.page.getByLabel('Points to wager').fill('0')
  await click(b.page, 'Lock in wager')
  await expect(a.page.getByText('Wager saved · 50 points')).toBeVisible()
  await expect(b.page.getByText('Wager saved · 0 points')).toBeVisible()
  await click(host, 'Lock wagers')
  await click(host, 'Reveal question')
  await a.page.getByLabel('Team answer').fill('Charles Dickens')
  await b.page.getByLabel('Team answer').fill('Jane Austen')
  await click(a.page, 'Submit answer')
  await click(b.page, 'Submit answer')
  await expect(host.getByText('Jane Austen · Wager 0')).toBeVisible()
  await expect(tv.getByText('Final answers are ready to reveal.')).toBeVisible()
  await click(host, 'The Elves correct')
  await click(host, 'The Reindeer incorrect')
  await expect(tv.getByText('Charles Dickens', { exact: true })).toHaveCount(0)
  await host
    .locator('.response-row')
    .filter({ hasText: 'The Elves' })
    .getByRole('button', { name: 'Reveal wager' })
    .click()
  await expect(tv.getByText('Charles Dickens', { exact: true }).first()).toBeVisible()
  await expect(tv.getByText('Jane Austen', { exact: true })).toHaveCount(0)
  await host
    .locator('.response-row')
    .filter({ hasText: 'The Reindeer' })
    .getByRole('button', { name: 'Reveal wager' })
    .click()
  await expect(tv.getByText('Jane Austen', { exact: true })).toBeVisible()
  await click(host, 'Show final standings')
  await expect(tv.getByText('Final standings', { exact: true })).toBeVisible()
  await expect(tv.getByRole('heading', { name: 'The Elves' })).toBeVisible()
  await expect(a.page.getByRole('heading', { name: 'Game complete' })).toBeVisible()
  await expect(tv.locator('main')).toHaveCSS('opacity', '1')
  await testInfo.attach('tv-final-standings', {
    body: await tv.screenshot(),
    contentType: 'image/png',
  })
  await Promise.all([a.context.close(), b.context.close(), tvContext.close()])
})

test('fits the landing page on a narrow phone and validates game codes', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const heading = page.getByRole('heading', { name: 'The Christmas Trivia Party.' })
  await expect(heading).toBeVisible()
  await expect(page.getByRole('button', { name: 'Join game' })).toBeVisible()
  await checkAccessibility(page)
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBe(375)
  await testInfo.attach('mobile-landing', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  })
  await page.getByLabel('Have a game code?').fill('zzz')
  await click(page, 'Join game')
  await expect(page.getByRole('alert')).toContainText('five-character game code')
})

test('plays, pauses and restarts a Christmas song on the TV', async ({
  browser,
  page: host,
  request,
}) => {
  await host.goto('/host')
  await expect(
    host.getByLabel('Question pack').getByRole('option', { name: /Christmas Party/ }),
  ).toHaveCount(1)
  await host.getByLabel('Host password').fill(testPassword)
  await click(host, 'Create game')
  await expect(host.getByRole('heading', { name: 'Get your teams ready' })).toBeVisible()
  const code = new URL(host.url()).pathname.split('/').at(-1)!
  for (const name of ['Mistletoe', 'Snowflakes']) {
    const joined = await request.post('/api/games/' + code + '/join', {
      data: { name, avatar: '🎄', color: '#bc414e' },
    })
    expect(joined.status()).toBe(201)
  }
  const tvContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    reducedMotion: 'reduce',
  })
  const tv = await tvContext.newPage()
  await tv.goto('/display/' + code)
  await click(tv, 'Enable sound')
  host.on('dialog', (dialog) => dialog.accept())
  await click(host, 'Start game')
  for (const round of ['The Christmas Warm-Up', 'Pick a Category', 'Christmas Mix']) {
    await expect(host.getByRole('heading', { name: round, exact: true })).toBeVisible()
    await click(host, 'Skip round')
  }
  await expect(
    host.getByRole('heading', { name: 'Name That Christmas Song', exact: true }),
  ).toBeVisible()
  await click(host, 'Show controls')
  await expect(host.getByRole('switch', { name: 'Start the question timer' })).toHaveCount(0)
  await host.reload()
  await click(host, 'Load first question')
  await click(host, 'Reveal question')
  await expect(
    tv.getByRole('heading', { name: 'Listen to the clip. Name this Christmas song.' }),
  ).toBeVisible()
  await expect(host.getByRole('button', { name: 'Disable buzzers' })).toBeVisible()
  await expect(tv.locator('.timer')).toBeVisible()
  const playing = () => tv.locator('audio').evaluate((audio) => !(audio as HTMLAudioElement).paused)
  await click(host, 'play media')
  await expect.poll(playing).toBe(true)
  await click(host, 'pause media')
  await expect.poll(playing).toBe(false)
  await click(host, 'restart media')
  await expect.poll(playing).toBe(true)
  await expect(tv.getByTestId('tv-answer')).toHaveCount(0)
  await click(host, 'Reveal answer')
  await expect(tv.getByTestId('tv-answer')).toContainText('Jingle Bells')
  await tvContext.close()
})

test('opens the AI connection guide from the homepage on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.getByRole('link', { name: 'Connect your AI' }).click()
  await expect(page).toHaveURL(/\/connect-ai$/)
  await expect(page.getByRole('heading', { name: 'Connect your AI' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy chat prompt' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy host prompt' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  const discovery = await page.request.get('/llms.txt')
  expect(discovery.ok()).toBe(true)
  expect(await discovery.text()).toContain('get_host_guide')
})

test('starts empty and accepts a phone on the category board', async ({ page: host, browser }) => {
  await host.goto('/host')
  await host.getByLabel('Question pack').selectOption('christmas-jeopardy')
  await host.getByLabel('Host password').fill(testPassword)
  await click(host, 'Create game')
  await click(host, 'Start game')
  const code = new URL(host.url()).pathname.split('/').at(-1)!
  await click(host, 'Open category board')
  await expect(host.getByAltText('Scan this QR code to join')).toBeVisible()
  const player = await browser.newPage({ viewport: { width: 390, height: 844 } })
  try {
    await player.goto('/play/' + code)
    await player.getByLabel('Team name').fill('Late Elves')
    await click(player, 'Join game')
    await expect(player.getByRole('heading', { name: 'Pick a category' })).toBeVisible()
    await host
      .getByRole('button', { name: / for 100$/ })
      .first()
      .click()
    await click(host, 'Reveal question')
    await click(player, 'BUZZ')
    await expect(player.getByRole('heading', { name: 'You buzzed first!' })).toBeVisible()
  } finally {
    await player.close()
  }
})

test('offers Gay History Jeopardy as a six-clue board', async ({ page: host, request }) => {
  await host.goto('/host')
  await host
    .getByLabel('Question pack')
    .selectOption({ label: 'Gay History Jeopardy · 7 questions' })
  await expect(host.getByLabel('Game title')).toHaveValue('Gay History Jeopardy')
  await expect(host.getByLabel('Theme')).toHaveValue('classic')
  await host.getByLabel('Host password').fill(testPassword)
  await click(host, 'Create game')
  await expect(host.getByRole('heading', { name: 'Get your teams ready' })).toBeVisible()
  const code = new URL(host.url()).pathname.split('/').at(-1)!
  for (const name of ['Red', 'Blue']) {
    const response = await request.post('/api/games/' + code + '/join', {
      data: { name, avatar: '🎄', color: '#bc414e' },
    })
    expect(response.status()).toBe(201)
  }
  await click(host, 'Start game')
  await click(host, 'Open category board')
  for (const category of ['Pride', 'Trailblazers', 'Marriage Equality']) {
    for (const points of [100, 200]) {
      await expect(
        host.getByRole('button', { name: category + ' for ' + points, exact: true }),
      ).toBeEnabled()
    }
  }
})

test('fits eight teams on the TV scoreboard, Christmas board and question', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  const created = await page.request.post('/api/games', {
    data: {
      title: 'Eight teams',
      theme: 'christmas',
      packId: 'christmas-jeopardy',
      password: testPassword,
    },
  })
  expect(created.status()).toBe(201)
  const { code, token } = (await created.json()) as { code: string; token: string }
  const command = async (action: object) => {
    const result = await page.request.post('/api/games/' + code + '/mcp', {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json, text/event-stream' },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'send_host_command',
          arguments: { requestId: crypto.randomUUID(), command: action },
        },
      },
    })
    expect(result.ok()).toBe(true)
    expect((await result.json()) as unknown).toMatchObject({ result: { isError: false } })
  }
  for (let index = 1; index <= 8; index += 1) {
    await command({
      type: 'addTeam',
      profile: { name: 'Christmas Rehearsal Team ' + index, color: '#bc414e', avatar: '🎄' },
    })
  }
  await command({ type: 'screen', screen: 'scores' })
  await page.goto('/display/' + code)
  const scores = page.locator('.stage-scores li')
  await expect(scores).toHaveCount(8)
  await expect(scores.last()).toBeInViewport({ ratio: 1 })
  await command({ type: 'start' })
  await command({ type: 'board' })
  await expect(page.locator('.tv-board button')).toHaveCount(25)
  const strip = page.locator('.tv-scores li')
  await expect(strip).toHaveCount(8)
  await expect(strip.last()).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.tv-footer')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('main')).toHaveCSS('opacity', '1')
  await testInfo.attach('tv-board', { body: await page.screenshot(), contentType: 'image/png' })
  await command({ type: 'select', questionId: 'board-13' })
  await command({ type: 'reveal' })
  await expect(page.getByText('Buzzers are open')).toBeVisible()
  await expect(page.locator('.timer')).toBeVisible()
  await expect(strip.last()).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.tv-footer')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('main')).toHaveCSS('opacity', '1')
  await testInfo.attach('tv-question', { body: await page.screenshot(), contentType: 'image/png' })
})
