import { expect, test, type Locator, type Page } from '@playwright/test'

async function openGraph(page: Page) {
  await page.goto('/')
  await page.getByRole('navigation').getByRole('button', { name: 'Graph', exact: true }).click()
  const graph = page.getByRole('region', { name: 'Course graph' })
  const orbit = graph.getByRole('group', { name: /Rotate graph/i })
  await expect(orbit).toBeVisible()
  await page.evaluate(async () => { await document.fonts.ready })
  return { graph, orbit }
}

async function checkView(orbit: Locator) {
  const { labels, overlaps, positions } = await orbit.evaluate(async el => {
    // Let the resized graph and its labels settle before measuring the same frame.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const bounds = el.getBoundingClientRect()
    const positions = Array.from(el.querySelectorAll('.cg-dot'), dot => {
      const box = dot.getBoundingClientRect()
      return [Math.round(box.left + box.width / 2 - bounds.left), Math.round(box.top + box.height / 2 - bounds.top)]
    })
    const labels = Array.from(el.querySelectorAll('.cg-dot > span'))
      .filter(span => span.textContent?.trim() && span.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map(span => ({ title: span.textContent, box: span.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && box.height > 0)
    const overlaps = []
    for (const [i, { title, box: a }] of labels.entries()) {
      for (const { title: other, box: b } of labels.slice(i + 1)) {
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
          overlaps.push([title, other])
        }
      }
    }
    return { labels: labels.map(label => label.title), overlaps, positions }
  })
  expect(labels.length, 'Visible graph labels: ' + labels.join(', ')).toBeGreaterThan(1)
  expect(overlaps, 'Overlapping graph labels').toEqual([])
  return positions
}

for (const width of [1440, 1024, 375]) {
  test(`graph labels remain separate through rotation, zoom and reset at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 960 })
    const { graph, orbit } = await openGraph(page)
    const particles = graph.locator('canvas.cg-particles')
    await expect(particles).toBeVisible()
    await expect(particles).toHaveAttribute('aria-hidden', 'true')
    const initial = await checkView(orbit)
    const courses = await orbit.locator('.cg-course').count()
    expect(courses).toBeGreaterThanOrEqual(7)
    await expect(orbit.locator('.cg-course > span:visible').filter({ hasText: /\S/ })).toHaveCount(courses)

    await orbit.focus()
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('ArrowRight')
      if (i === 3 || i === 7) expect(await checkView(orbit)).not.toEqual(initial)
    }

    await orbit.scrollIntoViewIfNeeded()
    const start = await orbit.evaluate(el => {
      const box = el.getBoundingClientRect()
      const x = box.left + box.width * .15
      for (const fraction of [.25, .5, .75]) {
        const y = box.top + box.height * fraction
        const hit = document.elementFromPoint(x, y)
        if (hit && el.contains(hit) && !hit.closest('button')) return { x, y }
      }
      throw new Error('No draggable graph background found')
    })
    const rotated = await checkView(orbit)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x + 110, start.y + 65, { steps: 6 })
    await page.mouse.up()
    const dragged = await checkView(orbit)
    expect(dragged).not.toEqual(rotated)

    await graph.getByRole('button', { name: 'Zoom in' }).click()
    expect(await checkView(orbit)).not.toEqual(dragged)
    await graph.getByRole('button', { name: 'Zoom out' }).click()
    expect(await checkView(orbit)).toEqual(dragged)
    await graph.getByRole('button', { name: 'Reset view' }).click()
    expect(await checkView(orbit)).toEqual(initial)
  })
}

test('graph particles respect reduced motion, play on request and stop when paused', async ({ page }) => {
  type ParticleCanvas = HTMLCanvasElement & { pointDraws?: number }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    if (typeof WebGL2RenderingContext === 'undefined') return
    const original = WebGL2RenderingContext.prototype.drawArrays
    WebGL2RenderingContext.prototype.drawArrays = function (this: WebGL2RenderingContext, mode, first, count) {
      original.call(this, mode, first, count)
      if (mode === this.POINTS && count > 0 && this.canvas instanceof HTMLCanvasElement) {
        const canvas = this.canvas as ParticleCanvas
        canvas.pointDraws = (canvas.pointDraws ?? 0) + 1
      }
    }
  })
  const { graph } = await openGraph(page)
  const webgl2 = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl2, 'WebGL2 is unavailable in this browser')

  const particles = graph.locator('canvas.cg-particles')
  const play = graph.getByRole('button', { name: 'Play animations' })
  const pause = graph.getByRole('button', { name: 'Pause animations' })
  const draws = (frames = 0) => particles.evaluate(async (el, frames) => {
    for (let i = 0; i < frames; i++) await new Promise<number>(resolve => requestAnimationFrame(resolve))
    return (el as ParticleCanvas).pointDraws ?? 0
  }, frames)
  async function expectStill() {
    // Allow a final static redraw for the new state, then observe multiple animation frames.
    const settled = await draws(8)
    expect(await draws(20)).toBe(settled)
    return settled
  }

  await expect(play).toBeVisible()
  await expect.poll(() => draws()).toBeGreaterThan(0)
  const initial = await expectStill()
  await play.click()
  await expect(pause).toBeVisible()
  await expect.poll(() => draws()).toBeGreaterThan(initial + 2)
  await pause.click()
  await expect(play).toBeVisible()
  await expectStill()
})

test('without WebGL, the graph still filters, selects and opens a course', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value(this: HTMLCanvasElement, kind: string, ...options: unknown[]) {
        return kind.includes('webgl') ? null : Reflect.apply(original, this, [kind, ...options])
      },
    })
  })
  const { graph, orbit } = await openGraph(page)
  const development = graph.getByRole('button', { name: /^Development\b/ })
  await development.click()
  await expect(development).toHaveAttribute('aria-pressed', 'true')
  await expect(orbit.getByRole('button', { name: 'Explore Ethereum Essentials' })).toHaveCount(0)
  const wallet = orbit.getByRole('button', { name: 'Explore Building a Wallet Login' })
  await wallet.click()
  await expect(wallet).toHaveAttribute('aria-pressed', 'true')
  await expect(graph.getByRole('heading', { name: 'Building a Wallet Login' })).toBeVisible()
  await graph.getByRole('searchbox', { name: 'Search courses and lessons' }).fill('atomic purchase')
  await expect(wallet).toHaveCount(0)
  await graph.getByRole('button', { name: 'Open course' }).click()
  await expect(page.getByRole('heading', { name: 'Solidity by Example', level: 1 })).toBeVisible()
})
