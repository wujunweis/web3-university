import { join } from 'node:path'
import { expect, test, type Page, type Request, type Route } from '@playwright/test'
import type { Course } from '../src/api'

const legacyToken = /\bYD\b/

async function preview(page: Page, name: string) {
  const folder = process.env.CAMPUS_PREVIEWS
  if (!folder) return
  await page.evaluate(async () => {
    window.scrollTo(0, 0)
    await document.fonts.ready
    await Promise.all(Array.from(document.images, image => image.decode()))
  })
  await page.screenshot({ path: join(folder, 'campus-' + name + '.png'), fullPage: true })
}

async function connectDemo(page: Page) {
  await page.getByRole('button', { name: 'Connect wallet' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /try demo wallet/i }).click()
  await expect(dialog).toBeHidden()
}

async function catalog(page: Page): Promise<Course[]> {
  const response = await page.request.get('/api/courses')
  expect(response.ok()).toBe(true)
  return (await response.json()).courses
}

async function courseDetails(page: Page, id: number): Promise<Course> {
  const response = await page.request.get('/api/courses/' + id)
  expect(response.ok()).toBe(true)
  return (await response.json()).course
}

async function navigate(page: Page, name: string) {
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}

async function mobilePreview(page: Page, name: string) {
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await preview(page, name)
}

async function artWallHasMotion(page: Page) {
  await page.getByRole('combobox', { name: 'Jump to a classroom location' }).selectOption({ label: 'Art wall' })
  await expect(page.getByRole('button', { name: 'Angle view' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeDisabled()
  const canvas = page.getByLabel('3D classroom', { exact: true })
  // Let the camera settle, then sample the mural and jets away from late-loading props and avatars.
  const clip = await canvas.evaluate(async el => {
    await document.fonts.ready
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const box = el.getBoundingClientRect()
    return { x: Math.round(box.left + box.width / 2) - 180, y: Math.round(box.top) + 25, width: 360, height: 305 }
  })
  const first = await page.screenshot({ clip })
  await page.waitForTimeout(350)
  const second = await page.screenshot({ clip })
  return !first.equals(second)
}

async function walkToRoundTable(page: Page) {
  // The round table left of the entrance is reachable from the default camera.
  const canvas = page.getByLabel('3D classroom', { exact: true })
  const position = await canvas.evaluate(el => ({ x: el.clientWidth * .39, y: el.clientHeight * .7 }))
  await canvas.click({ position })
  await expect(page.getByRole('button', { name: /round table.*private area/i })).toBeVisible()
}

test('the room and graph load on demand and link to real courses', async ({ page }) => {
  const models: Request[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('.glb')) models.push(request)
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Ethereum Essentials' })).toBeVisible()
  expect(models).toHaveLength(0)
  await navigate(page, 'Classroom')
  const canvas = page.getByLabel('3D classroom', { exact: true })
  const angle = page.getByRole('button', { name: 'Angle view' })
  const overview = page.getByRole('button', { name: 'Overview', exact: true })
  await expect(angle).toBeVisible()
  await expect(angle).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => models.map(request => new URL(request.url()).pathname).sort()).toEqual([
    '/models/character-female-b.glb',
    '/models/character-male-a.glb',
    '/models/character-male-c.glb',
    '/models/classroom.glb',
    '/models/library.glb',
  ])
  for (const model of models) expect((await model.response())?.ok(), model.url()).toBe(true)
  expect(await canvas.evaluate(el => el instanceof HTMLCanvasElement && !!el.getContext('webgl2'))).toBe(true)
  await preview(page, 'room')
  expect(await artWallHasMotion(page), 'The Art wall view should animate while the player is idle').toBe(true)
  await page.getByRole('button', { name: 'Pause animations' }).click()
  expect(await artWallHasMotion(page), 'Pausing should freeze the Art wall view').toBe(false)
  await page.getByRole('button', { name: 'Play animations' }).click()
  expect(await artWallHasMotion(page), 'Playing should resume motion in the Art wall view').toBe(true)
  await page.getByRole('button', { name: 'Full window', exact: true }).click()
  const jump = page.getByRole('combobox', { name: 'Jump to a classroom location' })
  await jump.selectOption({ label: 'West lounge' })
  await expect(page.getByRole('button', { name: /study booth.*private area/i })).toBeVisible()
  await jump.selectOption({ label: 'Fountain' })
  await expect(page.getByRole('button', { name: /find a course/i })).toBeVisible()
  await jump.selectOption({ label: 'South garden' })
  await expect(page.getByRole('button', { name: /study booth.*private area/i })).toBeVisible()
  await preview(page, 'room-south')
  await jump.selectOption({ label: 'Center aisle' })
  await expect(page.getByText(/Click to walk/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation')).toBeVisible()
  await angle.click()
  await expect(angle).toHaveAttribute('aria-pressed', 'true')
  await preview(page, 'room-angle')
  await overview.click()
  await expect(overview).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeDisabled()
  await preview(page, 'room-overview')
  await page.getByRole('button', { name: 'Reset view and position' }).click()
  await expect(angle).toHaveAttribute('aria-pressed', 'false')
  await expect(overview).toHaveAttribute('aria-pressed', 'false')
  await walkToRoundTable(page)
  await mobilePreview(page, 'room-mobile')
  await page.getByRole('searchbox', { name: 'Search classroom courses' }).fill('Solidity')
  await expect(page.getByRole('button', { name: 'Open Ethereum Essentials' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Open Solidity by Example' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Solidity by Example' })).toBeVisible()

  await page.setViewportSize({ width: 1440, height: 960 })
  await navigate(page, 'Graph')
  const graph = page.getByRole('region', { name: 'Course graph' })
  await expect(graph.getByRole('group', { name: /rotate graph/i })).toBeVisible()
  await preview(page, 'graph')
  await mobilePreview(page, 'graph-mobile')
  await graph.getByRole('searchbox', { name: 'Search courses and lessons' }).fill('signature')
  await expect(graph.getByRole('button', { name: 'Solidity by Example', exact: true })).toHaveCount(0)
  await graph.getByRole('button', { name: 'A signature or a transaction?', exact: true }).click()
  await graph.getByRole('button', { name: 'Open course', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ethereum Essentials' })).toBeVisible()
})

test('the classroom is walkable while the student model download is stalled', async ({ page }) => {
  let student: Route | undefined
  await page.route('**/models/character-male-a.glb', route => { student = route })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  try {
    await navigate(page, 'Classroom')
    await expect.poll(() => !!student).toBe(true)
    await expect(page.getByText(/Click to walk/)).toBeVisible()
    await walkToRoundTable(page)
  } finally {
    await student?.continue()
  }
  await page.keyboard.press('x')
  await expect(page.getByRole('heading', { level: 1, name: 'DeFi and Token Swaps' })).toBeVisible()
})

test('the classroom respects reduced motion and stays walkable when character downloads fail', async ({ page }) => {
  const blocked: string[] = []
  await page.route('**/models/character-*.glb', route => {
    blocked.push(new URL(route.request().url()).pathname)
    return route.abort('failed')
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  await navigate(page, 'Classroom')
  await expect(page.getByRole('button', { name: 'Angle view' })).toBeVisible()
  await expect.poll(() => blocked).toContain('/models/character-male-a.glb')
  await expect(page.getByRole('button', { name: 'Play animations' })).toBeVisible()
  expect(await artWallHasMotion(page), 'Reduced motion should keep the idle Art wall view still').toBe(false)
  await page.getByRole('button', { name: 'Reset view and position' }).click()
  await walkToRoundTable(page)
  await page.keyboard.press('x')
  await expect(page.getByRole('heading', { level: 1, name: 'DeFi and Token Swaps' })).toBeVisible()
})

test('the classroom course list remains usable without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value(this: HTMLCanvasElement, kind: string, ...options: unknown[]) {
        return kind.includes('webgl') ? null : Reflect.apply(original, this, [kind, ...options])
      },
    })
  })
  await page.goto('/')
  await navigate(page, 'Classroom')
  await expect(page.getByText(/3D view unavailable/i)).toBeVisible()
  await mobilePreview(page, 'room-fallback')
  const list = page.getByRole('complementary', { name: 'Classroom courses' })
  await list.getByRole('button', { name: 'Open Ethereum Essentials' }).press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Ethereum Essentials' })).toBeVisible()
})

test('a learner exchanges USDC, buys a course, completes its lessons and earns a certificate', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  const courses = await catalog(page)
  expect(courses).toHaveLength(7)
  expect(courses.find(c=>c.id===107)).toMatchObject({ instructor:'WJW', price:20, currency:'WJW' })
  const first = courses[0]
  expect(first).toMatchObject({ id: 101, title: 'Ethereum Essentials', price: 25 })
  await expect(page).toHaveTitle(/WJW University/)
  await expect(page.getByRole('banner')).toContainText('WJW University')
  await expect(page.getByRole('contentinfo')).toContainText('WJW University')
  for (const course of courses) {
    expect(course.currency).toBe('WJW')
    const card = page.getByRole('button', { name: course.title })
    await expect(card).toBeVisible()
    await expect(card).toContainText(course.price + ' WJW')
  }
  await expect(page.locator('body')).not.toContainText(legacyToken)
  await preview(page, 'desktop')
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await preview(page, 'mobile')
  await page.getByRole('button', { name: first.title }).click()
  await expect(page.getByRole('heading', { name: first.title })).toBeVisible()
  const ledger = page.getByRole('region', { name: 'WJW course ledger' })
  await expect(ledger).toContainText('Course NFT #101')
  await expect(page.getByRole('button', { name: /mark complete/i })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await connectDemo(page)
  const locked = await courseDetails(page, first.id)
  expect(locked.enrolled).toBe(false)
  expect(locked.lessons).toHaveLength(3)
  for (const lesson of locked.lessons) {
    await expect(page.getByRole('button', { name: lesson.title })).toBeDisabled()
    expect(lesson.text).toBeUndefined()
    expect(lesson.video).toBeUndefined()
  }

  await expect(page.getByRole('main')).not.toContainText(legacyToken)
  const payWjw = page.getByRole('button', { name: 'Pay 25 WJW' })
  await expect(payWjw).toHaveCount(0)
  await page.getByRole('button', { name: 'Pay 2.5 USDC' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.payment-summary b')).toHaveText(['100 USDC', '2.5 USDC', '97.5 USDC'])
  await expect(dialog).toContainText('receives 25 WJW')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Mint WJW' }).click()
  await expect(dialog).toHaveAccessibleName('WJW tokens')
  await expect(dialog.getByLabel('You pay')).toHaveValue('2')
  await dialog.getByLabel(/you pay/i).fill('3')
  await expect(dialog.getByText('30', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Mint WJW' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Available 97 USDC · 35 WJW')).toBeVisible()
  await payWjw.click()
  await expect(dialog.locator('.payment-summary b')).toHaveText(['35 WJW', '25 WJW', '10 WJW'])
  await dialog.getByRole('button', { name: 'Confirm purchase' }).click()
  const mark = page.getByRole('button', { name: /mark complete/i })
  await expect(mark).toBeVisible()
  const enrolled = await courseDetails(page, first.id)
  expect(enrolled.enrolled).toBe(true)
  expect(enrolled.lessons.every(lesson => lesson.text || lesson.video)).toBe(true)
  expect(enrolled.lessons.map(lesson => lesson.text).join(' ')).not.toMatch(legacyToken)
  await expect(ledger).toContainText('Your payment')
  await expect.poll(() => page.locator('video').evaluate(video =>
    video instanceof HTMLVideoElement && video.readyState > 0,
  )).toBe(true)
  if (process.env.CAMPUS_PREVIEWS) {
    const dismiss = page.getByRole('button', { name: 'Dismiss' })
    if (await dismiss.isVisible()) await dismiss.click()
    await preview(page, 'lesson')
  }
  // This tab shares cookies with the learner but has no in-memory demo signer.
  const guest = await page.context().newPage()
  try {
    await guest.goto('/')
    const card = guest.getByRole('button', { name: first.title })
    await expect(card).toContainText('25 WJW')
    await expect(guest.getByRole('banner').getByRole('button', { name: 'Connect wallet' })).toBeEnabled()
    await expect(guest.getByRole('progressbar')).toHaveCount(0)
    await card.click()
    await expect(guest.getByRole('heading', { name: first.title })).toBeVisible()
    await expect(guest.getByRole('button', { name: enrolled.lessons[0].title })).toBeDisabled()
    await expect(guest.getByText(enrolled.lessons[0].text!)).toHaveCount(0)
    await expect(guest.locator('video')).toHaveCount(0)
    await expect(guest.getByRole('progressbar')).toHaveCount(0)
  } finally {
    await guest.close()
  }
  expect((await courseDetails(page, first.id)).enrolled).toBe(true)
  for (let index = 0; index < locked.lessons.length; index++) {
    await expect(page.getByRole('heading', { name: locked.lessons[index].title })).toBeVisible()
    await mark.click()
    await expect.poll(async () => (await courseDetails(page, first.id)).completed).toEqual(
      Array.from({ length: index + 1 }, (_, i) => i),
    )
  }
  await page.getByRole('button', { name: 'Claim certificate' }).click()
  await expect(page.getByRole('heading', { name: /certificate of completion/i })).toBeVisible()
  await expect(page.getByRole('main')).toContainText('WJW University')
  expect((await courseDetails(page, first.id)).certificate).toBeGreaterThan(0)
  await navigate(page, 'My learning')
  await expect(page.getByRole('button', { name: first.title })).toContainText('Certified')
  await page.getByRole('banner').getByRole('button', { name: /^0x/ }).click()
  await expect(dialog.getByText('15 WJW', {exact:true})).toBeVisible()
  await expect(dialog.getByText('97 USDC', {exact:true})).toBeVisible()
  await expect(dialog.getByText('−25 WJW', {exact:true})).toBeVisible()
  await expect(dialog.getByText('+5 WJW', {exact:true})).toHaveCount(2)
  await expect(dialog).not.toContainText(legacyToken)
  await expect(dialog.getByRole('button', { name: 'Mint or redeem WJW' })).toBeEnabled()
  await expect(dialog.getByRole('button', { name: 'Swap tokens' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await navigate(page, 'Wallet')
  const dashboard = page.getByRole('main')
  await expect(dashboard.getByRole('heading', { name: 'My Wallet', exact: true })).toBeVisible()
  await expect(dashboard.locator('.wd-card strong')).toHaveText(['15 WJW', '97 USDC', / ETH$/])
  await expect(dashboard.locator('.wd-total strong')).toHaveText('98.50 USDC')
  await expect(dashboard.getByTitle('15 WJW', { exact: true })).toBeVisible()
  await expect(dashboard.getByTitle('97 USDC', { exact: true })).toBeVisible()
  await expect(dashboard.getByRole('button', { name: 'Swap tokens' })).toHaveCount(0)
  const purchase = dashboard.getByRole('button', { name: /course enrollment/i })
  await expect(purchase).toContainText(/[-−]25 WJW/)
  const swap = dashboard.getByRole('button', { name: /WJW minted/i })
  await expect(swap).toContainText('+30 WJW')
  await expect(swap).toContainText(/[-−]3 USDC/)
  await expect(dashboard.getByRole('button', { name: /completion reward/i })).toContainText('+5 WJW')
  await expect(dashboard).not.toContainText(legacyToken)
  if (process.env.CAMPUS_PREVIEWS) {
    const dismiss = page.getByRole('button', { name: 'Dismiss' })
    if (await dismiss.isVisible()) await dismiss.click()
  }
  await mobilePreview(page, 'wallet-mobile')
  await page.setViewportSize({ width: 1440, height: 960 })
  await preview(page, 'wallet')
  for (const name of ['24h', '30d']) {
    const period = dashboard.getByRole('button', { name, exact: true })
    await period.click()
    await expect(period).toHaveAttribute('aria-pressed', 'true')
    await expect(dashboard.getByRole('img', { name: new RegExp('last ' + name) })).toBeVisible()
  }
  await dashboard.getByRole('button', { name: 'Hide WJW balance' }).click()
  await expect(dashboard.getByText('Balances hidden')).toBeVisible()
  await expect(purchase).not.toContainText(/[-−]25 WJW/)
  await dashboard.getByRole('button', { name: 'Show all balances' }).click()
  await expect(purchase).toContainText(/[-−]25 WJW/)
  await purchase.click()
  await expect(dialog.getByRole('heading', { name: 'Transaction details' })).toBeVisible()
  await expect(dialog.getByText('Course #' + first.id)).toBeVisible()
  await expect(dialog.getByText(/^0x[a-f\d]{64}$/i)).toBeVisible()
  await expect(dialog.getByText(/network fee/i)).toContainText('test ETH')
  await preview(page, 'wallet-receipt')
  await dialog.getByRole('button', { name: 'Close details' }).click()
  await dashboard.getByRole('button', { name: 'Mint WJW', exact: true }).click()
  await dialog.getByRole('button', { name: 'Reverse swap' }).click()
  await dialog.getByLabel('You pay').fill('10')
  await dialog.getByRole('button', { name: 'Redeem WJW' }).click()
  await expect(dialog).toBeHidden()
  await expect(dashboard.getByTitle('5 WJW', { exact: true })).toBeVisible()
  await expect(dashboard.getByTitle('98 USDC', { exact: true })).toBeVisible()
  await expect(dashboard.locator('.wd-total strong')).toHaveText('98.50 USDC')
  const reverse = dashboard.getByRole('button', { name: /WJW redeemed/i })
  await expect(reverse).toContainText(/[-−]10 WJW/)
  await expect(reverse).toContainText('+1 USDC')
})

test('an instructor publishes a new course from a draft and receives tuition', async ({ page, browser }) => {
  await page.goto('/')
  await connectDemo(page)
  await navigate(page, 'Teach')
  const title = 'Reading an Ethereum receipt'
  await page.getByLabel('Course title').fill(title)
  await page.getByLabel('Instructor name').fill('Demo instructor')
  await page.getByLabel('Description').fill('Find the status, block number and gas used in a receipt.')
  await page.getByLabel('Price in WJW').fill('12')
  await expect(page.getByLabel('Tuition token')).toHaveCount(0)
  await expect(page.getByRole('main')).not.toContainText(legacyToken)
  await page.getByLabel('Lesson title').fill('Transaction status')
  await page.getByLabel('Lesson text').fill('Look at the status field to determine whether execution succeeded.')
  await page.getByRole('button', { name: 'Mint course NFT' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await navigate(page, 'Explore')
  await expect(page.getByRole('button', { name: title })).toBeVisible()
  expect((await catalog(page)).find(course => course.title === title)).toMatchObject({
    instructor: 'Demo instructor', price: 12, currency: 'WJW', lessons: [{ title: 'Transaction status' }],
  })

  const learner = await browser.newPage()
  try {
    await learner.goto(page.url())
    await connectDemo(learner)
    await learner.getByRole('button', { name: title }).click()
    await learner.getByRole('button', { name: 'Mint WJW' }).click()
    const dialog = learner.getByRole('dialog')
    await expect(dialog.getByLabel('You pay')).toHaveValue('0.7')
    await dialog.getByLabel('You pay').fill('1')
    await dialog.getByRole('button', { name: 'Mint WJW' }).click()
    await expect(dialog).toBeHidden()
    await learner.getByRole('button', { name: 'Pay 12 WJW' }).click()
    await dialog.getByRole('button', { name: 'Confirm purchase' }).click()
    await expect(learner.getByRole('button', { name: 'Mark complete' })).toBeVisible()
  } finally {
    await learner.close()
  }
  await page.getByRole('banner').getByRole('button', { name: /^0x/ }).click()
  const wallet = page.getByRole('dialog')
  await expect(wallet.getByText('19 WJW', { exact: true })).toBeVisible()
  await expect(wallet.getByText('+12 WJW', { exact: true })).toBeVisible()
  await wallet.getByRole('button', { name: 'Close', exact: true }).click()
  await navigate(page, 'Wallet')
  await expect(page.getByRole('button', { name: /tuition received/i })).toContainText('+12 WJW')
  await expect(page.getByRole('button', { name: /course minted/i })).toContainText('+2 WJW')
})

test('a failed classroom download preserves the active demo wallet', async ({ page }) => {
  await page.route(/\/assets\/Classroom-[^/]+\.js$/, route => route.abort('failed'))
  await page.goto('/')
  await connectDemo(page)
  const account = page.getByRole('banner').getByRole('button', { name: /^0x/ })
  await expect(account).toBeVisible()
  const original = await account.innerText()
  await navigate(page, 'Classroom')
  await expect(page.getByRole('heading', { name: 'This view could not load' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to Explore' }).click()
  await expect(page.getByRole('button', { name: 'Ethereum Essentials' })).toBeVisible()
  await expect(account).toHaveText(original)
  await account.click()
  await expect(page.getByRole('dialog')).toContainText('100 USDC')
})
