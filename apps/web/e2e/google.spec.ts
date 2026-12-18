import { expect, type Page, test } from '@playwright/test';
import {
  closeHelpers,
  deleteTestUsers,
  ensureBetaInvite,
  enterCode,
  forgetGoogleLimits,
  forgetMessages,
  hydrated,
  lastMailLink,
  lastSmsCode,
  resetLimits,
  testPhone,
} from './auth-helpers';

// Sign-in and sign-up with Google (OpenID Connect, decision of 18 December 2026), against the
// fake provider of the tests (apps/api/scripts/fake-oidc.mjs), started with GOOGLE_ISSUER on
// latex-dev and in the CI. Skipped when the API has no Google client (GOOGLE_CLIENT_ID).

const created: string[] = [];

// Google sends back to PUBLIC_WEB_URL (the redirect URI it knows): the whole journey happens on
// that address, as in production (on latex-dev, through e2e/https-front.mjs).
const site = process.env.PUBLIC_WEB_URL ?? '';

test.beforeEach(async ({ page }) => {
  const config = (await (await page.request.get('/api/auth/config')).json()) as {
    google: boolean;
  };
  test.skip(!config.google, 'GOOGLE_CLIENT_ID is not set: sign-in with Google is hidden');
  await forgetGoogleLimits();
});

test.afterAll(async () => {
  await deleteTestUsers(created);
  await closeHelpers();
});

/** The fake Google page: an identity (its subject is the account's key), then allow or refuse. */
async function atGoogle(
  page: Page,
  sub: string,
  decision: 'Allow' | 'Refuse' = 'Allow',
  email?: string,
) {
  await expect(page.getByRole('heading', { name: 'Fake Google' })).toBeVisible();
  await page.getByLabel('sub').fill(sub);
  if (email) await page.getByLabel('email', { exact: true }).fill(email);
  await page.getByRole('button', { name: decision }).click();
}

const subOf = (index: number) => `e2e-google-${test.info().project.name}-${index}`;
// An address of its own per test and project: an address belongs to one account only.
const emailOf = (index: number) => `${subOf(index)}@example.com`.toLowerCase();

test('signs up with Google (number checked by SMS once), then signs in with it directly', async ({
  page,
}) => {
  const phone = testPhone(test.info().project.name, 90);
  created.push(phone.e164);
  await deleteTestUsers([phone.e164]);
  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164);

  await page.goto(`${site}/fr/signup`);
  await hydrated(page);
  await page.getByRole('link', { name: 'Continuer avec Google' }).click();
  await atGoogle(page, subOf(90), 'Allow', emailOf(90));
  await expect(page).toHaveURL(/\/fr\/signup$/);
  // Name and verified address from Google; the number and its SMS code are still asked for.
  await expect(page.getByText(`Compte Google : ${emailOf(90)}.`)).toBeVisible();
  await expect(page.getByLabel('E-mail')).toHaveValue(emailOf(90));
  await expect(page.getByLabel('Prénom')).toHaveValue('Alex');
  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Démo');
  await expect(page.getByRole('link', { name: 'Continuer avec Google' })).toHaveCount(0);
  const invite = page.getByLabel("Code d'invitation");
  if (await invite.isVisible()) await invite.fill(await ensureBetaInvite());
  await page.getByLabel('Numéro de téléphone').fill(phone.local);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Recevoir le code par SMS' }).click();
  await enterCode(page, await lastSmsCode(phone.e164));
  await expect(page.getByText('Votre compte est créé.')).toBeVisible();
  // The address Google verified, kept unchanged: confirmed at once, no link sent.
  await expect(
    page.getByText(`Votre adresse ${emailOf(90)} est confirmée par Google.`),
  ).toBeVisible();
  await expect(page.getByText(/Un lien de confirmation/)).toHaveCount(0);

  // Signed out: "Continuer avec Google" opens the account at once.
  await page.context().clearCookies();
  await page.goto(`${site}/fr/login`);
  await hydrated(page);
  await page.getByRole('link', { name: 'Continuer avec Google' }).click();
  await atGoogle(page, subOf(90));
  await expect(page).toHaveURL(/\/fr\/(app|spaces)$/);
});

test('signs up with Google but another address: that one is confirmed by a link', async ({
  page,
}) => {
  const phone = testPhone(test.info().project.name, 94);
  const typed = `typed-${emailOf(94)}`;
  created.push(phone.e164);
  await deleteTestUsers([phone.e164]);
  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164, typed);

  await page.goto(`${site}/fr/signup`);
  await hydrated(page);
  await page.getByRole('link', { name: 'Continuer avec Google' }).click();
  await atGoogle(page, subOf(94), 'Allow', emailOf(94));
  await expect(page.getByLabel('E-mail')).toHaveValue(emailOf(94));
  await page.getByLabel('E-mail').fill(typed);
  const invite = page.getByLabel("Code d'invitation");
  if (await invite.isVisible()) await invite.fill(await ensureBetaInvite());
  await page.getByLabel('Numéro de téléphone').fill(phone.local);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Recevoir le code par SMS' }).click();
  await enterCode(page, await lastSmsCode(phone.e164));
  await expect(page.getByText('Votre compte est créé.')).toBeVisible();
  await expect(page.getByText(`Un lien de confirmation a été envoyé à ${typed}.`)).toBeVisible();
  await expect(page.getByText(/est confirmée par Google/)).toHaveCount(0);
  expect(await lastMailLink(typed)).toContain('/fr/verify-email#token=');
});

test('a Google account linked to no account: a clear message and the two ways', async ({
  page,
}) => {
  await page.goto(`${site}/fr/login`);
  await hydrated(page);
  await page.getByRole('link', { name: 'Continuer avec Google' }).click();
  await atGoogle(page, subOf(91));
  await expect(page).toHaveURL(/\/fr\/login$/);
  await expect(page.getByText("Aucun compte n'est lié à ce compte Google.")).toBeVisible();
  await expect(page.getByRole('link', { name: 'Créer un compte' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Se connecter avec mon numéro' }).click();
  await expect(page.getByLabel('Numéro de téléphone')).toBeFocused();

  // Refused at Google: back with a short message.
  await page.getByRole('link', { name: 'Continuer avec Google' }).click();
  await atGoogle(page, subOf(91), 'Refuse');
  await expect(page.getByText('Connexion avec Google annulée.')).toBeVisible();
});

test('links a Google account from "Mon compte" after an SMS code, then unlinks it', async ({
  page,
}) => {
  const phone = testPhone(test.info().project.name, 92);
  created.push(phone.e164);
  await deleteTestUsers([phone.e164]);
  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164);
  await page.goto(`${site}/fr/signup`);
  await hydrated(page);
  await page.getByLabel('Prénom').fill('Awa');
  await page.getByLabel('Nom', { exact: true }).fill('Kaboré');
  const invite = page.getByLabel("Code d'invitation");
  if (await invite.isVisible()) await invite.fill(await ensureBetaInvite());
  await page.getByLabel('Numéro de téléphone').fill(phone.local);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Recevoir le code par SMS' }).click();
  await enterCode(page, await lastSmsCode(phone.e164));
  await expect(page.getByText('Votre compte est créé.')).toBeVisible();

  await page.goto(`${site}/fr/account`);
  await hydrated(page);
  const section = page.getByRole('region', { name: 'Compte Google' });
  await section.getByRole('button', { name: 'Lier mon compte Google' }).click();
  // A sensitive action: the identity is confirmed by SMS code first, whatever the session.
  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164);
  await section.getByRole('button', { name: 'Recevoir un code par SMS' }).click();
  await enterCode(page, await lastSmsCode(phone.e164));
  await atGoogle(page, subOf(92));
  await expect(page).toHaveURL(/\/fr\/account$/);
  await expect(section.getByText(/^Compte Google lié/)).toBeVisible();
  await expect(section.getByText(/Lié à alex\.demo@example\.com depuis le/)).toBeVisible();

  await section.getByRole('button', { name: 'Délier' }).click();
  await expect(section.getByText('Compte Google délié.')).toBeVisible();
  await expect(section.getByRole('button', { name: 'Lier mon compte Google' })).toBeVisible();
});

test('"Ce n\'est pas moi" drops the Google account of a sign-up on a shared browser', async ({
  page,
}) => {
  await page.goto(`${site}/fr/signup`);
  await hydrated(page);
  await page.getByRole('link', { name: 'Continuer avec Google' }).click();
  await atGoogle(page, subOf(93));
  await expect(page.getByText('Compte Google : alex.demo@example.com.')).toBeVisible();
  await page
    .getByRole('button', { name: "Ce n'est pas moi : ne pas utiliser ce compte Google" })
    .click();
  await expect(page.getByText('Compte Google : alex.demo@example.com.')).toHaveCount(0);
  await expect(page.getByLabel('Prénom')).toHaveValue('');
  await expect(page.getByRole('link', { name: 'Continuer avec Google' })).toBeVisible();
  // Gone on the server too (asked from the page, with the cookies of this browser).
  const status = await page.evaluate(async () => (await fetch('/api/auth/google/pending')).status);
  expect(status).toBe(410);
});
