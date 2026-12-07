import { expect, test } from '@playwright/test';
import {
  closeHelpers,
  hydrated,
  lastMailAttachments,
  resetBillingAccount,
  signInKept,
  testPhone,
} from './auth-helpers';

// Payments (step 11) with the simulated LigdiCash of latex-dev (PAYMENT_PROVIDER=simulated):
// the simulated page calls the real callback endpoint, and the API checks the payment status
// before activating, as with LigdiCash. Kept accounts 43 and 44 (payments are never erased).

test.skip(
  process.env.PAYMENT_PROVIDER !== 'simulated',
  'Needs PAYMENT_PROVIDER=simulated in .env and pnpm dev restarted',
);

test.afterAll(async () => {
  await closeHelpers();
});

test('Standard yearly paid on the simulated LigdiCash: active plan and invoice by e-mail', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const project = test.info().project.name;
  const phone = testPhone(project, 43);
  const email = `billing-${project}@integris.test`;
  await signInKept(page, phone);
  await resetBillingAccount(phone.e164, email);
  // LigdiCash (here simulated) pages and return addresses are built on PUBLIC_WEB_URL; the test
  // session lives on the origin of the test: the same paths are opened there.
  const publicUrl = process.env.PUBLIC_WEB_URL;
  const origin = new URL(page.url()).origin;
  if (publicUrl && new URL(publicUrl).origin !== origin) {
    await page.route(`${new URL(publicUrl).origin}/**`, (route) => {
      const target = new URL(route.request().url());
      return route.fulfill({
        status: 302,
        headers: { location: `${origin}${target.pathname}${target.search}` },
      });
    });
  }

  await page.goto('/fr/app/billing');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Abonnement');
  await hydrated(page);
  await page.getByRole('link', { name: 'Choisir une offre' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choisir et payer une offre');
  // Yearly is chosen first; the price comes from the Plan table through the API.
  await expect(page.getByText('À payer (TTC)')).toBeVisible();
  const pay = page.getByRole('button', { name: /^Payer / });
  await expect(pay).toBeEnabled();
  // A promo code typed but not applied is pointed out, never dropped silently.
  await page.getByLabel('Code promo').fill('pas-applique');
  await pay.click();
  const unapplied = page.getByText("Ce code (PAS-APPLIQUE) n'a pas été appliqué.");
  await expect(unapplied).toBeVisible();
  await expect(page).toHaveURL(/\/fr\/app\/billing\/checkout/);
  await page.getByRole('button', { name: 'Continuer sans le code' }).click();

  // The simulated payment page is compiled on its first visit in dev: the navigation can take
  // longer than the default 5 s.
  await expect(page).toHaveURL(/\/fr\/dev\/pay\/sim_/, { timeout: 30_000 });
  await expect(page.getByText('aucun paiement réel', { exact: false })).toBeVisible();
  await hydrated(page);
  await page.getByRole('button', { name: 'Payer', exact: true }).click();
  // The payment page is compiled on its first visit in dev, as above.
  await expect(page).toHaveURL(/\/fr\/app\/billing\/payments\//, { timeout: 30_000 });

  await expect(page).toHaveURL(/\/fr\/app\/billing\/payments\//);
  await expect(page.getByText('Paiement vérifié.', { exact: false })).toBeVisible({
    timeout: 30_000,
  });
  // The paid invoice, numbered as on the platform of Integris Cloud (INV-AAAAMM-XXXXXX).
  await expect(page.getByText(/Facture n° INV-\d{6}-\d{6} envoyée par e-mail/)).toBeVisible();
  await expect
    .poll(async () => (await lastMailAttachments(email)).map((file) => file.filename))
    .toEqual([expect.stringMatching(/^integris-latex-INV-\d{6}-\d{6}\.pdf$/)]);

  // A tap before the page reacts is ignored (HydrationGate).
  await hydrated(page);
  await page.getByRole('link', { name: "Retour à l'abonnement" }).click();
  await expect(page.getByText('Actif', { exact: true })).toBeVisible();
  await expect(page.getByText('Payé', { exact: true }).first()).toBeVisible();
});

test('free Standard trial: offered on both pages, once per account, paid period after it', async ({
  page,
}) => {
  const project = test.info().project.name;
  const phone = testPhone(project, 44);
  await signInKept(page, phone);
  await resetBillingAccount(phone.e164, `trial-${project}@integris.test`);

  // Subscription page: the trial and its rule.
  await page.goto('/fr/app/billing');
  await expect(page.getByRole('heading', { name: 'Essai Standard gratuit' })).toBeVisible();
  await expect(
    page.getByText('la période payée commence à la fin de l', { exact: false }),
  ).toBeVisible();

  // Plan choice: Standard offers the trial instead of paying; starting it goes back to the page.
  await page.goto('/fr/app/billing/checkout?plan=STANDARD&period=MONTHLY');
  await expect(
    page.getByRole('heading', { name: "Ou essayez d'abord gratuitement" }),
  ).toBeVisible();
  await hydrated(page);
  await page.getByRole('button', { name: "Commencer l'essai" }).click();
  await expect(page).toHaveURL(/\/fr\/app\/billing$/, { timeout: 30_000 });
  await expect(page.getByText('Essai gratuit', { exact: true })).toBeVisible();
  await expect(page.getByText('Essai Standard en cours jusqu', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: "Commencer l'essai" })).toHaveCount(0);

  // During the trial, paying Standard starts the paid period at the end of the trial.
  await page.goto('/fr/app/billing/checkout?plan=STANDARD&period=MONTHLY');
  await expect(
    page.getByText('la période payée commencera à la fin de l', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: "Ou essayez d'abord gratuitement" })).toHaveCount(
    0,
  );
});
