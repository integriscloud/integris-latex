import { expect, type Page, test } from '@playwright/test';
import {
  closeHelpers,
  deleteTestUsers,
  enterCode,
  forgetMessages,
  lastMailLink,
  lastSmsCode,
  noSmsSent,
  resetLimits,
  signUp as signUpAs,
  testPhone,
} from './auth-helpers';

const created: string[] = [];

const signUp = (page: Page, phone: { local: string; e164: string }, email?: string) => {
  created.push(phone.e164);
  return signUpAs(page, phone, email);
};

test.afterAll(async () => {
  await deleteTestUsers(created);
  await closeHelpers();
});

async function logOut(page: Page) {
  // In the application, the sign-out button sits in the side menu, folded on phones.
  const menu = page.getByRole('button', { name: 'Ouvrir le menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Se déconnecter' }).first().click();
  await expect(page).toHaveURL(/\/fr\/login$/);
}

test('sign up by SMS code, log out, log in again with a new code', async ({ page, context }) => {
  const phone = testPhone(test.info().project.name, 1);
  await signUp(page, phone);

  const cookies = await context.cookies();
  const session = cookies.find((cookie) => cookie.name === '__Host-session');
  expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });

  await logOut(page);
  await page.goto('/fr/app');
  await expect(page).toHaveURL(/\/fr\/login$/);

  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164);
  await page.getByLabel('Numéro de téléphone').fill(phone.local);
  await page.getByRole('button', { name: 'Recevoir le code' }).click();
  await expect(page.getByText(`Code envoyé par SMS au +226 ${phone.local}.`)).toBeVisible();
  await expect(page.getByRole('button', { name: /Renvoyer le code dans \d+ s/ })).toBeDisabled();
  await enterCode(page, await lastSmsCode(phone.e164));
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page).toHaveURL(/\/fr\/app$/);
});

test('an unknown number gets no SMS, the same screen and a way to sign up (step 15)', async ({
  page,
}) => {
  const phone = testPhone(test.info().project.name, 2);
  await deleteTestUsers([phone.e164]);
  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164);

  await page.goto('/fr/login');
  await page.getByLabel('Numéro de téléphone').fill(phone.local);
  await page.getByRole('button', { name: 'Recevoir le code' }).click();
  // The same screen as for an account: nothing tells whether the number has one.
  await expect(page.getByText(`Code envoyé par SMS au +226 ${phone.local}.`)).toBeVisible();
  await expect(
    page.getByText("Pas de SMS ? Le code n'est envoyé qu'à un numéro qui a déjà un compte."),
  ).toBeVisible();
  await enterCode(page, '000000');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page.getByText("Ce code n'est pas le bon.")).toBeVisible();
  expect(await noSmsSent(phone.e164)).toBe(true);
  await page
    .getByRole('tabpanel', { name: 'Téléphone' })
    .getByRole('link', { name: 'Créer un compte', exact: true })
    .click();
  await expect(page).toHaveURL(/\/fr\/signup$/);
});

test('wrong codes lead to the anti-robot check', async ({ page }) => {
  const phone = testPhone(test.info().project.name, 3);
  await signUp(page, phone);
  await logOut(page);
  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164);

  await page.getByLabel('Numéro de téléphone').fill(phone.local);
  await page.getByRole('button', { name: 'Recevoir le code' }).click();
  const code = await lastSmsCode(phone.e164);
  const wrong = code === '000000' ? '111111' : '000000';
  const submit = page.getByRole('button', { name: 'Se connecter', exact: true });

  for (let i = 0; i < 3; i++) {
    await enterCode(page, wrong);
    await submit.click();
    await expect(page.getByText("Ce code n'est pas le bon")).toBeVisible();
  }
  // The 4th attempt needs the CAPTCHA: the browser solves it and the request goes through.
  await enterCode(page, code);
  await submit.click();
  await expect(page.getByText('Vérification anti-robot')).toBeVisible();
  await expect(page).toHaveURL(/\/fr\/app$/);
  await resetLimits([phone.e164]);
});

test('confirm an e-mail, set a password, log in with it', async ({ page }) => {
  const project = test.info().project.name;
  const phone = testPhone(project, 4);
  const email = `e2e-${project}@example.com`;
  await forgetMessages(phone.e164, email);
  await signUp(page, phone, email);

  const link = new URL(await lastMailLink(email));
  await page.goto(`${link.pathname}${link.hash}`);
  await expect(page.getByText('Votre adresse e-mail est confirmée.')).toBeVisible();
  // The token is removed from the address bar.
  expect(new URL(page.url()).hash).toBe('');

  await page.goto('/fr/account');
  await expect(page.getByText(`Adresse confirmée : ${email}`)).toBeVisible();
  // Changing the password first needs a confirmation by SMS code (valid 10 minutes).
  await expect(page.getByLabel('Nouveau mot de passe')).toHaveCount(0);
  // The e-mail field is always shown, disabled until the identity is confirmed.
  const emailField = page.getByRole('textbox', { name: 'E-mail' });
  await expect(emailField).toBeDisabled();
  await expect(page.getByText('Confirmez d’abord votre identité par SMS ci-dessus.')).toBeVisible();
  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164);
  await page.getByRole('button', { name: 'Recevoir un code par SMS' }).click();
  // Exact: the explanation above also says where the code is sent, before the code step shows.
  await expect(
    page.getByText(`Code envoyé par SMS au +226 ${phone.local}.`, { exact: true }),
  ).toBeVisible();
  await enterCode(page, await lastSmsCode(phone.e164));
  await page.getByRole('button', { name: 'Confirmer', exact: true }).click();
  await expect(page.getByText(/Identité confirmée jusqu'à/)).toBeVisible();
  await expect(emailField).toBeEnabled();
  await page.getByLabel('Nouveau mot de passe').fill('ma-these-en-geologie');
  await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(page.getByText('Mot de passe enregistré.', { exact: false })).toBeVisible();

  await page.goto('/fr/app');
  await logOut(page);
  await resetLimits([`email:${email}`]);
  await page.getByRole('tab', { name: 'E-mail' }).click();
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill('mauvais-mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page.getByText('E-mail ou mot de passe incorrect.')).toBeVisible();
  await page.getByLabel('Mot de passe', { exact: true }).fill('ma-these-en-geologie');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page).toHaveURL(/\/fr\/app$/);
});

test('signed-out visitors are sent to the sign-in page', async ({ page }) => {
  for (const path of ['/fr/app', '/fr/spaces', '/fr/account']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/fr\/login$/);
  }
});
