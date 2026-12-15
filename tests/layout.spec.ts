import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'

async function checkSwapRows(dialog: Locator, symbols: string[]) {
  await expect(dialog.locator('.swap-field b')).toHaveText(symbols)
  const layout = await dialog.evaluate(box => {
    const bounds = box.getBoundingClientRect()
    const rows = Array.from(box.querySelectorAll('.swap-field b'), symbol => {
      const field = symbol.closest('.swap-field')!
      const amount = field.querySelector('input, strong')!
      const amountBox = amount.getBoundingClientRect()
      const tokenBox = symbol.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(symbol)
      const text = range.getBoundingClientRect()
      const lines = new Set(Array.from(range.getClientRects(), rect => rect.top)).size
      let right = amountBox.right
      if (amount.tagName === 'STRONG' && getComputedStyle(amount).overflowX === 'visible') {
        range.selectNodeContents(amount)
        right = Math.max(right, range.getBoundingClientRect().right)
      }
      return {
        lines,
        fits: text.width > 0 && text.right <= field.getBoundingClientRect().right,
        digitsFit: amount.clientWidth > 0 && amount.scrollWidth <= amount.clientWidth + 1,
        separate: right <= tokenBox.left || amountBox.bottom <= tokenBox.top || tokenBox.bottom <= amountBox.top,
      }
    })
    return { rows, overflow: box.scrollWidth > box.clientWidth || bounds.left < 0 || bounds.right > innerWidth }
  })
  expect(layout.overflow).toBe(false)
  expect(layout.rows).toEqual(symbols.map(() => ({ lines: 1, fits: true, digitsFit: true, separate: true })))
}

test('swap amounts and token symbols stay separate and readable in both directions', async ({ page }) => {
  await page.goto('/')
  const header = page.getByRole('banner')
  await header.getByRole('button', { name: 'Connect wallet' }).click()
  await page.getByRole('button', { name: 'Try demo wallet' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await header.getByRole('button', { name: 'Swap', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'WJW tokens' })
  const input = dialog.getByLabel('You pay', { exact: true })
  const reverse = dialog.getByRole('button', { name: 'Reverse swap' })
  await expect(dialog.getByText('Backing')).toBeVisible()
  await expect(dialog.getByText('1 test USDC = 10 WJW')).toBeVisible()
  await page.evaluate(async () => { await document.fonts.ready })

  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: width < 768 ? 812 : 960 })
    for (const buy of [true, false]) {
      await test.step(width + 'px, paying ' + (buy ? 'USDC' : 'WJW'), async () => {
        const symbols = buy ? ['USDC', 'WJW'] : ['WJW', 'USDC']
        for (const value of ['2', '1.23456', '123456789012345678901234']) {
          await input.fill(value)
          await expect(input).toHaveValue(value)
          await checkSwapRows(dialog, symbols)
          if (value.length === 24) {
            await expect(dialog.getByRole('button', { name: 'Insufficient balance' })).toBeDisabled()
            if (buy) {
              await expect(dialog.locator('.swap-field strong')).toHaveText(value + '0')
              await reverse.click()
              await expect(input).toHaveValue(value + '0')
              await expect(dialog.locator('.swap-field strong')).toHaveText(value)
              await checkSwapRows(dialog, ['WJW', 'USDC'])
              await reverse.click()
              await expect(input).toHaveValue(value)
            }
          } else {
            await expect(dialog.getByRole('button', { name: buy ? 'Mint WJW' : 'Redeem WJW' })).toBeEnabled()
          }
          if (value === '2' && buy) {
            await expect(dialog.locator('.swap-field strong')).toHaveText('20')
            const folder = process.env.CAMPUS_PREVIEWS
            if (folder && (width === 1440 || width === 375)) {
              const file = width === 1440 ? 'campus-swap-desktop.png' : 'campus-swap-mobile.png'
              await dialog.screenshot({ path: join(folder, file) })
            }
          }
        }
        await input.fill('2')
        await reverse.click()
        await expect(input).toHaveValue(buy ? '20' : '0.2')
      })
    }
  }
})
