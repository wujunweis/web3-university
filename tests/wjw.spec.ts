import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'

async function signIn(page: Page, url = '/') {
  await page.goto(url)
  await page.getByRole('banner').getByRole('button', { name: 'Connect wallet' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Try demo wallet' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

async function navigate(page: Page, name: string) {
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}

async function balances(page: Page, usdc: number, wjw: number) {
  const dashboard = page.getByRole('main')
  await expect(dashboard.getByTitle(usdc + ' USDC', { exact: true })).toBeVisible()
  await expect(dashboard.getByTitle(wjw + ' WJW', { exact: true })).toBeVisible()
}

async function checkLayout(page: Page, name: string, tokens: Locator, dialog?: Locator) {
  await expect(tokens.first()).toBeVisible()
  const folder = process.env.CAMPUS_PREVIEWS
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 812 })
    await page.evaluate(async () => { await document.fonts.ready })
    const wrapped = await tokens.evaluateAll(labels => labels.filter(label => {
      const range = document.createRange()
      range.selectNodeContents(label)
      return new Set(Array.from(range.getClientRects(), rect => rect.top)).size !== 1
        || label.scrollWidth > label.clientWidth + 1
    }).map(label => label.textContent))
    expect(wrapped, name + ' at ' + width + 'px').toEqual([])
    const frame = dialog ?? page.locator('html')
    expect(await frame.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
      el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth)).toBe(true)
    if (folder) {
      const path = join(folder, 'campus-wjw-' + name + '-' + width + '.png')
      if (dialog) await dialog.screenshot({ path })
      else await page.screenshot({ path, fullPage: true })
    }
  }
}

async function enroll(page: Page, price: '2 USDC' | '20 WJW') {
  await page.getByRole('button', { name: 'Pay ' + price, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Confirm purchase' })
  await expect(dialog.locator('.payment-summary b')).toHaveText(price === '2 USDC'
    ? ['100 USDC', '2 USDC', '98 USDC'] : ['20 WJW', '20 WJW', '0 WJW'])
  await expect(dialog).toContainText('receives 20 WJW')
  await checkLayout(page, price === '2 USDC' ? 'checkout-usdc' : 'checkout-wjw', dialog.locator('.payment-summary b, .token-amount'), dialog)
  await dialog.getByRole('button', { name: 'Confirm purchase' }).click()
  await expect(page.getByRole('button', { name: 'Mark complete' })).toBeEnabled()
  await expect(page.getByRole('button', { name: /^Pay / })).toHaveCount(0)
}

test('a course NFT owner receives 20 WJW for a separate learner’s 2 USDC payment', async ({ page, browser }) => {
  await signIn(page)
  await navigate(page, 'Teach')
  const title = 'Backing a course token'
  const lesson = 'Compare the token supply with the amount of test USDC held in reserve.'
  await page.getByLabel('Course title').fill(title)
  await page.getByLabel('Instructor name').fill('Token instructor')
  await page.getByLabel('Price in WJW').fill('20')
  await page.getByLabel('Description').fill('Learn to read the backing of a token on University Local.')
  await page.getByLabel('Lesson title').fill('Check the reserve')
  await page.getByLabel('Lesson text').fill(lesson)
  await page.getByRole('button', { name: 'Mint course NFT' }).click()
  await expect(page.getByRole('heading', { name: 'Instructor preview' })).toBeVisible()
  await expect(page.getByText(lesson)).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Pay |Mark complete)/ })).toHaveCount(0)
  const ledger = page.getByRole('region', { name: 'WJW course ledger' })
  await expect(ledger).toContainText('Tuition received · 0 sales')
  const nft = await ledger.getByText(/Course NFT #\d+/).innerText()
  const courseNumber = nft.slice(nft.indexOf('#'))

  const learner = await browser.newPage()
  let paymentHash: string
  try {
    await signIn(learner, page.url())
    const card = learner.getByRole('button', { name: title })
    await expect(card).toContainText('20 WJW')
    await card.click()
    await expect(learner.getByRole('button', { name: /Check the reserve/ })).toBeDisabled()
    await expect(learner.getByText(lesson)).toHaveCount(0)
    await enroll(learner, '2 USDC')
    await expect(learner.getByText(lesson)).toBeVisible()
    const sale = learner.getByRole('region', { name: 'WJW course ledger' })
    await expect(sale).toContainText('Tuition received · 1 sale')
    await sale.getByText('Verify on-chain activity').click()
    paymentHash = await sale.locator('p:text-is("Payment and enrollment") + div').innerText()
    expect(paymentHash).toMatch(/^0x[\da-f]{64}$/i)
    await navigate(learner, 'Wallet')
    await balances(learner, 98, 5)
    const entry = learner.getByRole('button', { name: /Course enrollment/ })
    await expect(entry).toContainText(/[-−]2 USDC/)
    await entry.click()
    const details = learner.getByRole('dialog', { name: 'Transaction details' })
    await expect(details).toContainText('Course ' + courseNumber)
    await expect(details).toContainText(paymentHash)
    await expect(details.locator('.payment-summary b')).toHaveText(['2 USDC', '20 WJW'])
    await expect(details.getByText(/Network fee/)).toContainText('test ETH')
    await checkLayout(learner, 'receipt', details.locator('.payment-summary b'), details)
  } finally {
    await learner.close()
  }

  await navigate(page, 'Wallet')
  await balances(page, 100, 27)
  await expect(page.locator('.wd-total strong')).toHaveText('102.70 USDC')
  const mint = page.getByRole('button', { name: /Course minted/ })
  await expect(mint).toContainText('+2 WJW')
  const tuition = page.getByRole('button', { name: /Tuition received/ })
  await expect(tuition).toContainText('+20 WJW')
  const dismiss = page.getByRole('button', {name:'Dismiss'})
  if (await dismiss.isVisible()) await dismiss.click()
  await checkLayout(page, 'wallet', page.locator('.wd-card.wd-wjw strong, .wd-amount strong'))
  await tuition.click()
  const receipt = page.getByRole('dialog', { name: 'Transaction details' })
  await expect(receipt).toContainText(paymentHash)
  await expect(receipt).toContainText('+20 WJW')
  await receipt.getByRole('button', { name: 'Close details' }).click()
  await mint.click()
  await expect(receipt).toContainText('Instructor NFT · ERC-721 ' + courseNumber)
})

test('minting and redeeming WJW leaves enough tokens to enroll directly in workshop #107', async ({ page }) => {
  await signIn(page)
  await navigate(page, 'Wallet')
  await balances(page, 100, 5)
  await expect(page.locator('.wd-total strong')).toHaveText('100.50 USDC')
  const issue = page.getByRole('main').getByRole('button', { name: 'Mint WJW', exact: true })
  const dialog = page.getByRole('dialog', { name: 'WJW tokens' })
  await issue.click()
  const supply = dialog.locator('.wjw-supply b')
  await expect(supply).toHaveCount(2)
  // Other tests share the deployment. Compare deltas from the issued whole tokens.
  const issued = Number.parseFloat(await supply.first().innerText())
  expect(issued).toBeGreaterThanOrEqual(9)
  const expectedSupply = (total: number) => [total + ' WJW', total / 10 + ' USDC']
  await expect(supply).toHaveText(expectedSupply(issued))
  await expect(dialog.getByLabel('You pay')).toHaveValue('2')
  await dialog.getByLabel('You pay').fill('3')
  await expect(dialog.locator('.swap-field b')).toHaveText(['USDC', 'WJW'])
  await expect(dialog.locator('.swap-field strong')).toHaveText('30')
  await checkLayout(page, 'mint', dialog.locator('.swap-field b'), dialog)
  await dialog.getByRole('button', { name: 'Mint WJW' }).click()
  await expect(dialog).toBeHidden()
  await balances(page, 97, 35)
  await expect(page.getByRole('button', { name: /WJW minted/ })).toContainText('+30 WJW')

  await issue.click()
  await expect(supply).toHaveText(expectedSupply(issued + 30))
  await dialog.getByRole('button', { name: 'Reverse swap' }).click()
  await dialog.getByLabel('You pay').fill('15')
  await expect(dialog.locator('.swap-field b')).toHaveText(['WJW', 'USDC'])
  await expect(dialog.locator('.swap-field strong')).toHaveText('1.5')
  await checkLayout(page, 'redeem', dialog.locator('.swap-field b'), dialog)
  await dialog.getByRole('button', { name: 'Redeem WJW' }).click()
  await expect(dialog).toBeHidden()
  await balances(page, 98.5, 20)
  await expect(page.getByRole('button', { name: /WJW redeemed/ })).toContainText(/[-−]15 WJW/)
  await issue.click()
  await expect(supply).toHaveText(expectedSupply(issued + 15))
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()

  await navigate(page, 'Explore')
  await page.getByRole('button', { name: 'Open WJW workshop' }).click()
  await expect(page.getByRole('heading', { name: 'WJW Token Workshop' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'WJW course ledger' })).toContainText('Course NFT #107')
  await enroll(page, '20 WJW')
  await navigate(page, 'My learning')
  await page.getByRole('button', { name: 'WJW Token Workshop', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Mark complete' })).toBeEnabled()
  await expect(page.getByRole('button', { name: /^Pay / })).toHaveCount(0)
  await navigate(page, 'Wallet')
  await balances(page, 98.5, 0)
  const enrollment = page.getByRole('button', { name: /Course enrollment/ })
  await expect(enrollment).toContainText('Course #107')
  await expect(enrollment).toContainText(/[-−]20 WJW/)
  await expect(enrollment).not.toContainText('USDC')
})
