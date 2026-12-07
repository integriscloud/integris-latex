import { expect, test } from '@playwright/test';
import { closeHelpers, deleteTestUsers, hydrated, signUp, testPhone } from './auth-helpers';

test.describe('visitor whose browser language is not supported', () => {
  // The test browser defaults to en-US, which would open the English page.
  test.use({ locale: 'de-DE' });

  test('home page is in French by default', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/fr$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Vos idées méritent un document impeccable.',
    );
  });
});

test('an up-to-date browser never sees the outdated-browser banner', async ({ page }) => {
  await page.goto('/fr');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Navigateur trop ancien.')).toBeHidden();
});

test.describe('visitor with Opera Mini', () => {
  test.use({
    userAgent:
      'Opera/9.80 (Android; Opera Mini/7.6.40234/191.308; U; fr) Presto/2.12.423 Version/12.16',
  });

  test('sees a banner advising Chrome or Firefox, and the page still works', async ({ page }) => {
    await page.goto('/fr');
    await expect(page.getByText('Navigateur trop ancien.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Google Chrome' })).toHaveAttribute(
      'href',
      'https://www.google.com/intl/fr/chrome/',
    );
    await expect(page.getByRole('link', { name: 'Mozilla Firefox' })).toBeVisible();
    // Advice only: the public page stays usable.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Vos idées méritent un document impeccable.',
    );
    await page.goto('/en');
    await expect(page.getByText('Outdated browser.')).toBeVisible();
  });
});

test('language switcher opens the English home page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/fr');
  await page.getByRole('link', { name: 'English' }).first().click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Your ideas deserve a flawless document.',
  );
});

test('pricing shows the plans served by the API', async ({ page, request }) => {
  const plans = (await (await request.get('http://127.0.0.1:4000/api/plans')).json()) as {
    nameEn: string;
  }[];
  await page.goto('/en#pricing');
  const pricing = page.locator('#pricing');
  for (const plan of plans) {
    await expect(pricing.getByRole('heading', { level: 3, name: plan.nameEn })).toBeVisible();
  }
  await pricing.getByRole('button', { name: 'Monthly' }).click();
  await expect(pricing.getByRole('button', { name: 'Monthly' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('sign-up call to action leads to the sign-up form', async ({ page }) => {
  await page.goto('/fr');
  await page.getByRole('link', { name: 'Commencer gratuitement' }).first().click();
  await expect(page).toHaveURL(/\/fr\/signup$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Créer un compte');
  await expect(page.getByLabel('Numéro de téléphone')).toBeVisible();
});

test('signed in, the header of the public pages leads to the projects and signs out', async ({
  page,
}) => {
  const phone = testPhone(test.info().project.name, 98);
  try {
    await signUp(page, phone);
    for (const path of ['/fr', '/fr/templates']) {
      await page.goto(path);
      const header = page.getByRole('banner');
      const hidden = { includeHidden: true };
      await expect(header.getByRole('link', { name: 'Se connecter', ...hidden })).toHaveCount(0);
      await expect(header.getByRole('link', { name: 'Créer un compte', ...hidden })).toHaveCount(0);
      // Below 600 px, the actions are inside the menu (opened once the beta banner is in place).
      await hydrated(page);
      const menu = page.getByLabel('Ouvrir le menu');
      if (await menu.isVisible()) await menu.click();
      await expect(header.getByRole('link', { name: 'Mes projets' })).toBeVisible();
      await expect(header.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
    }
    await page.getByRole('banner').getByRole('link', { name: 'Mes projets' }).first().click();
    await expect(page).toHaveURL(/\/fr\/app/);
    await page.goto('/en');
    await hydrated(page);
    const menu = page.getByLabel('Open the menu');
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('banner').getByRole('button', { name: 'Log out' }).click();
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Log in' }).first(),
    ).toBeAttached();
    await expect(page).toHaveURL(/\/en$/);
  } finally {
    await deleteTestUsers([phone.e164]);
    await closeHelpers();
  }
});

test('the hero shows the product in a coded animation, still with "reduce motion", hidden on phones', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/fr');
  const demo = page.getByRole('img', { name: /Animation : un fichier \.tex est tapé/ });
  if (test.info().project.name === 'mobile') {
    // Phones: the steps only, no animation running.
    await expect(demo).toBeHidden();
    return;
  }
  await expect(demo).toBeVisible();
  // The text sits on its left from 960 px.
  const title = await page.getByRole('heading', { level: 1 }).boundingBox();
  const box = await demo.boundingBox();
  if ((page.viewportSize()?.width ?? 0) >= 960) expect(box!.x).toBeGreaterThan(title!.x + 200);
  // Typed, compiled with an error, fixed, compiled again, then a review comment.
  await expect(demo.getByText('Commande inconnue :')).toBeVisible({ timeout: 20_000 });
  await expect(demo.getByText('Compilation réussie')).toBeVisible({ timeout: 10_000 });
  await expect(demo.getByText('Votre encadrant')).toBeVisible({ timeout: 10_000 });

  // "Reduce motion": the last picture at once, nothing typed.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en');
  const still = page.getByRole('img', { name: /Animation: a \.tex file is typed/ });
  await expect(still.getByText('Your supervisor')).toBeVisible();
  await expect(still.getByText('\\section')).toBeVisible();
});
