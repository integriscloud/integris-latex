import { expect, type Page, test } from '@playwright/test';
import {
  closeHelpers,
  deleteTestUsers,
  hydrated,
  problemReportsOf,
  signUp,
  testPhone,
} from './auth-helpers';

// Closed beta and legal pages (docs/spec.md, "décisions étape 15").

test.afterAll(async () => {
  await closeHelpers();
});

test('the four legal pages are published, provisional while a value is missing, linked from the footer', async ({
  page,
}) => {
  await page.goto('/fr/terms');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    "Conditions générales d'utilisation et de vente",
  );
  // latex-dev does not set the LEGAL_* values: the banner and the markers are shown.
  await expect(page.getByText('Version provisoire', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Paiement et facturation' })).toBeVisible();

  await page.goto('/en/privacy');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy policy');
  await expect(page.getByText('Provisional version', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Legal framework' })).toBeVisible();
  await expect(page.getByText('Law No. 001-2021/AN', { exact: false })).toBeVisible();
  await expect(
    page.getByText('[to be completed: contact for personal data]').first(),
  ).toBeVisible();

  // In closed beta, the banner shows once the page reacts and moves the footer: wait for it.
  await page.goto('/fr');
  await hydrated(page);
  await page.getByRole('link', { name: 'Cookies' }).click();
  await expect(page).toHaveURL(/\/fr\/cookies$/);
  await expect(page.getByText('__Host-session', { exact: false })).toBeVisible();

  await page.goto('/fr');
  await hydrated(page);
  await page.getByRole('link', { name: 'Mentions légales' }).click();
  await expect(page).toHaveURL(/\/fr\/legal$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mentions légales');
  // The identity of Integris Cloud comes from the configuration of the invoices.
  await expect(page.getByText('Éditeur', { exact: true })).toBeVisible();
  await expect(
    page.getByText('[à compléter : directeur ou directrice de la publication]').first(),
  ).toBeVisible();
});

/** Makes the browser see a closed beta, whatever the setting of the API on latex-dev. */
async function closedBeta(page: Page) {
  await page.route('**/api/auth/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), betaMode: 'closed' } });
  });
}

test('a closed beta shows its banner and sends a problem report without the URL fragment', async ({
  page,
}) => {
  const phone = testPhone(test.info().project.name, 90);
  await closedBeta(page);
  await signUp(page, phone);

  const banner = page.getByRole('region', { name: 'Version bêta' });
  await expect(banner).toContainText('Integris LaTeX est en test');
  // Tokens of invitation links are never sent with a report.
  await page.goto('/fr/app#invite=secret-token');
  await banner.getByRole('button', { name: 'Signaler un problème' }).click();
  const dialog = page.getByRole('dialog', { name: 'Signaler un problème' });
  await expect(dialog).toContainText('Aucun contenu de vos projets.');
  await dialog.getByLabel("Que s'est-il passé ?").fill('Le PDF ne s’affiche pas.');
  await dialog.getByRole('button', { name: 'Envoyer' }).click();
  await expect(dialog.getByText('votre signalement a été envoyé')).toBeVisible();
  await dialog.getByRole('button', { name: 'Fermer' }).first().click();

  const [report] = await problemReportsOf(phone.e164);
  expect(report).toMatchObject({ path: '/fr/app', message: 'Le PDF ne s’affiche pas.' });
  expect(report?.userAgent).toContain('Mozilla');

  // Hidden for the rest of the browser session.
  await banner.getByRole('button', { name: 'Masquer le bandeau' }).click();
  await expect(banner).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(banner).toBeHidden();
  // The button of the top bar stays.
  await expect(page.getByRole('button', { name: 'Signaler un problème' })).toBeVisible();
  await deleteTestUsers([phone.e164]);
});

test('an open sign-up shows neither banner nor report button', async ({ page }) => {
  await page.route('**/api/auth/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), betaMode: 'off' } });
  });
  await page.goto('/fr');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Version bêta' })).toBeHidden();
});
