import { expect, test, type Page } from '@playwright/test';

async function loginAsLearner(page: Page) {
  await page.goto('/login');

  await page.getByLabel(/email address/i).fill('learner@example.com');
  await page.getByLabel(/^password$/i).fill('Learner1234!');
  await page.getByRole('button', { name: /sign in/i }).click();

  await expect(page).toHaveURL(/\/home/);
}

test('learner can log in and use the home dashboard on desktop and mobile', async ({ page }) => {
  await loginAsLearner(page);

  await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
  await expect(page.getByText(/Suggested connections/i)).toBeVisible();

  const postContent = `Playwright smoke post ${Date.now()}`;
  await page.getByLabel(/new post content/i).fill(postContent);
  await page.getByRole('button', { name: /^Post$/i }).click();
  await expect(page.getByText(postContent)).toBeVisible();
});