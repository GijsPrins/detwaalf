import { test, expect } from './fixtures/auth'

async function deleteCurrentEvent(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Verwijderen' }).click()
  await page.getByRole('button', { name: 'Ja, verwijder' }).click()
  await page.waitForURL('/events')
}

test('authenticated user can add the next edition of a past event', async ({ page }) => {
  // A past event without a later edition offers the shortcut.
  await page.goto('/events/new')
  await page.waitForLoadState('networkidle')
  await page.locator('#name').pressSequentially('E2E Editie Evenement')
  await page.locator('#eventDate').fill('2026-09-15')
  await page.locator('#province').selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Opslaan' }).click()
  await page.waitForURL(/\/events\/[^/]+\?tab=participation&created=1$/)
  const firstEditionUrl = page.url().split('?')[0]!

  await page.getByRole('button', { name: 'Evenement' }).click()
  await page.getByRole('link', { name: /Nieuwe editie toevoegen/ }).click()
  await page.waitForURL(/\/events\/new\?from=/)

  // Everything but the date carries over from the previous edition.
  await expect(page.getByTestId('edition-source')).toContainText('E2E Editie Evenement')
  await expect(page.locator('#name')).toHaveValue('E2E Editie Evenement')
  await expect(page.locator('#eventDate')).toHaveValue('')
  await page.locator('#eventDate').fill('2027-09-14')
  await page.getByRole('button', { name: 'Opslaan' }).click()
  await page.waitForURL(/\/events\/[^/]+\?tab=participation&created=1$/)
  expect(page.url().split('?')[0]).not.toBe(firstEditionUrl)

  // The new edition lists the previous one.
  await page.getByRole('button', { name: 'Evenement' }).click()
  await expect(page.getByTestId('event-editions')).toContainText('15 september 2026')

  // Cleanup: delete both editions so they don't pollute the database
  await deleteCurrentEvent(page)
  await page.goto(firstEditionUrl)
  await expect(page.getByRole('heading', { name: 'E2E Editie Evenement' })).toBeVisible()
  await deleteCurrentEvent(page)
})
