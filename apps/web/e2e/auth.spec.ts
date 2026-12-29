import { expect, type Page, test } from '@playwright/test';
import {
  closeHelpers,
  deleteTestUsers,
  ensureBetaInvite,
  enterCode,
  forgetMessages,
  hydrated,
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
  // Sent as soon as the last digit is typed.
  await enterCode(page, await lastSmsCode(phone.e164));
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
  await expect(page.getByText("Ce code n'est pas le bon.")).toBeVisible();
  expect(await noSmsSent(phone.e164)).toBe(true);
  await page
    .getByRole('tabpanel', { name: 'Téléphone' })
    .getByRole('link', { name: 'Créer un compte', exact: true })
    .click();
  await expect(page).toHaveURL(/\/fr\/signup$/);
});

/**
 * Everything the browser shows and plays during a sign-in by SMS, for one number: the API's
 * answers, the form (its markup, digits blanked: the number, the seconds of the countdown), the
 * focus, and every animation and transition started (CSS ones by name and element, scripted ones
 * by keyframes and duration), after asking for the code, then after a wrong code.
 */
async function signInTrace(page: Page, phone: { local: string; e164: string }, wrong: string) {
  await page.goto('/fr/login');
  await hydrated(page);
  await page.getByLabel('Numéro de téléphone').fill(phone.local);
  const blank = (text: string) => text.replace(/\d/g, '#');
  const snapshot = async () =>
    page.evaluate(() => {
      const motion = (window as unknown as { __motion: string[] }).__motion.splice(0).sort();
      const active = document.activeElement;
      return {
        form: document.querySelector('main')?.outerHTML ?? '',
        focus: `${active?.tagName} ${active?.getAttribute('aria-label') ?? ''}`,
        motion,
      };
    });
  const answer = async (path: string, action: () => Promise<void>) => {
    const [response] = await Promise.all([
      page.waitForResponse(
        (item) => item.url().endsWith(path) && item.request().method() === 'POST',
      ),
      action(),
    ]);
    return `${response.status()} ${await response.text()}`;
  };
  await page.evaluate(() => (window as unknown as { __motion: string[] }).__motion.splice(0));
  const otp = await answer('/api/auth/otp', () =>
    page.getByRole('button', { name: 'Recevoir le code' }).click(),
  );
  await expect(page.getByRole('textbox', { name: 'Chiffre 1 sur 6' })).toBeFocused();
  // Every entrance has played (the longest lasts 400 ms).
  await page.waitForTimeout(800);
  const codeScreen = await snapshot();
  const login = await answer('/api/auth/login/otp', () => enterCode(page, wrong));
  await expect(page.getByText("Ce code n'est pas le bon.")).toBeVisible();
  await page.waitForTimeout(800);
  const refused = await snapshot();
  return {
    otp: blank(otp),
    login,
    codeScreen: { ...codeScreen, form: blank(codeScreen.form) },
    refused: { ...refused, form: blank(refused.form) },
  };
}

test('sign-in shows and plays exactly the same for a number with or without account', async ({
  page,
}) => {
  const project = test.info().project.name;
  const known = testPhone(project, 7);
  const unknown = testPhone(project, 8);
  await signUp(page, known);
  await page.context().clearCookies();
  await deleteTestUsers([unknown.e164]);
  await resetLimits([known.e164, unknown.e164]);
  await forgetMessages(known.e164);
  await forgetMessages(unknown.e164);
  // Every animation and transition the page starts, from its first script on.
  await page.addInitScript(() => {
    const log: string[] = [];
    (window as unknown as { __motion: string[] }).__motion = log;
    const name = (target: EventTarget | null) =>
      target instanceof Element ? `${target.tagName}.${target.getAttribute('class') ?? ''}` : '';
    document.addEventListener(
      'animationstart',
      (event) => log.push(`animation ${event.animationName} ${name(event.target)}`),
      true,
    );
    document.addEventListener(
      'transitionstart',
      (event) => log.push(`transition ${event.propertyName} ${name(event.target)}`),
      true,
    );
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      log.push(`script ${JSON.stringify(keyframes)} ${JSON.stringify(options)} ${name(this)}`);
      return animate.call(this, keyframes, options);
    };
  });

  // A wrong code for both (one chance in a million to be the known number's real one).
  const wrong = '000000';
  const withAccount = await signInTrace(page, known, wrong);
  await page.context().clearCookies();
  const withoutAccount = await signInTrace(page, unknown, wrong);

  expect(withoutAccount.otp).toBe(withAccount.otp);
  expect(withoutAccount.login).toBe(withAccount.login);
  expect(withoutAccount.codeScreen).toEqual(withAccount.codeScreen);
  expect(withoutAccount.refused).toEqual(withAccount.refused);
  // The check is not empty: the code screen did play its entrance, the wrong code its shake.
  expect(withAccount.codeScreen.motion.length).toBeGreaterThan(0);
  expect(withAccount.refused.motion.some((item) => item.startsWith('script '))).toBe(true);
  expect(await noSmsSent(unknown.e164)).toBe(true);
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
  const first = page.getByRole('textbox', { name: 'Chiffre 1 sur 6' });

  for (let i = 0; i < 3; i++) {
    await enterCode(page, wrong);
    // A refused code is emptied and the cursor goes back to its first box.
    await expect(first).toHaveValue('');
    await expect(page.getByText("Ce code n'est pas le bon")).toBeVisible();
    await expect(first).toBeFocused();
  }
  // The 4th attempt needs the CAPTCHA: the browser solves it and the request goes through.
  await enterCode(page, code);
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
  const banner = page.getByText(/Identité confirmée jusqu'à/);
  const emailSection = page.getByRole('region', { name: 'Adresse e-mail' });
  const passwordSection = page.getByRole('region', { name: 'Mot de passe', exact: true });
  // A confirmed address: shown with its badge and « Modifier l'adresse », no empty field.
  await expect(emailSection.getByText(email, { exact: true })).toBeVisible();
  await expect(emailSection.getByText('Confirmée', { exact: true })).toBeVisible();
  await expect(emailSection.getByRole('textbox')).toHaveCount(0);
  await expect(emailSection.getByRole('button', { name: "Modifier l'adresse" })).toBeVisible();
  // No password yet: the optional form. Nothing asks for the SMS code before an action.
  await expect(passwordSection.getByText(/^Facultatif/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recevoir un code par SMS' })).toHaveCount(0);
  await expect(banner).toHaveCount(0);

  // Saving the password first needs a confirmation by SMS code (valid 10 minutes), asked for in
  // its section; the password is saved as soon as the identity is confirmed.
  await passwordSection.getByLabel('Nouveau mot de passe').fill('ma-these-en-geologie');
  await passwordSection.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164);
  const sendCode = passwordSection.getByRole('button', { name: 'Recevoir un code par SMS' });
  await expect(sendCode).toBeFocused();
  await sendCode.click();
  // Exact: the explanation above also says where the code is sent, before the code step shows.
  await expect(
    page.getByText(`Code envoyé par SMS au +226 ${phone.local}.`, { exact: true }),
  ).toBeVisible();
  await enterCode(page, await lastSmsCode(phone.e164));
  // The code step sends the code as soon as its last digit is typed.
  await expect(page.getByText('Mot de passe enregistré.', { exact: false })).toBeVisible();
  await expect(passwordSection.getByText('Mot de passe défini')).toBeVisible();
  await expect(passwordSection.getByLabel('Nouveau mot de passe')).toHaveCount(0);
  await expect(banner).toHaveCount(0);

  // « Changer le mot de passe » opens the field; the confirmation is still valid, so it says
  // until when; « Annuler » closes it.
  await passwordSection.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(passwordSection.getByLabel('Nouveau mot de passe')).toBeFocused();
  await expect(banner).toBeVisible();
  await passwordSection
    .getByRole('button', { name: 'Annuler le changement de mot de passe' })
    .click();
  await expect(passwordSection.getByLabel('Nouveau mot de passe')).toHaveCount(0);
  await expect(banner).toHaveCount(0);

  // A new address waits for its link; the confirmed one stays until then; « Annuler » drops it.
  const newEmail = `e2e-${project}-new@example.com`;
  await forgetMessages(newEmail);
  await resetLimits([`email:${newEmail}`]);
  await emailSection.getByRole('button', { name: "Modifier l'adresse" }).click();
  await expect(banner).toBeVisible();
  await emailSection.getByLabel('Nouvelle adresse e-mail').fill(newEmail);
  await emailSection.getByRole('button', { name: 'Envoyer le lien de confirmation' }).click();
  await expect(
    emailSection.getByText(`Un lien de confirmation a été envoyé à ${newEmail}.`),
  ).toBeVisible();
  await expect(emailSection.getByText(`En attente de confirmation : ${newEmail}`)).toBeVisible();
  await expect(emailSection.getByText(email, { exact: true })).toBeVisible();
  await expect(emailSection.getByRole('button', { name: 'Renvoyer le lien' })).toBeVisible();
  await expect(banner).toHaveCount(0);
  await emailSection
    .getByRole('button', { name: `Annuler le changement vers ${newEmail}` })
    .click();
  await expect(emailSection.getByText("Le changement d'adresse est annulé.")).toBeVisible();
  await expect(emailSection.getByText(/En attente de confirmation/)).toHaveCount(0);
  await expect(emailSection.getByText(email, { exact: true })).toBeVisible();
  // The link of the cancelled change no longer works.
  const cancelled = new URL(await lastMailLink(newEmail));
  await page.goto(`${cancelled.pathname}${cancelled.hash}`);
  await expect(page.getByText("Ce lien n'est plus valable. Demandez-en un nouveau.")).toBeVisible();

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

test('signing up again with a number that has an account signs in and says so', async ({
  page,
  context,
}) => {
  const phone = testPhone(test.info().project.name, 5);
  await signUp(page, phone);
  await context.clearCookies();
  // A second code for the same number right away: past the resend delay of the first one.
  await resetLimits([phone.e164]);
  await forgetMessages(phone.e164);
  await page.goto('/fr/signup');
  await hydrated(page);
  await page.getByLabel('Prénom').fill('Autre');
  await page.getByLabel('Nom', { exact: true }).fill('Nom');
  await page.getByLabel('Numéro de téléphone').fill(phone.local);
  const invite = page.getByLabel("Code d'invitation");
  if (await invite.isVisible()) await invite.fill(await ensureBetaInvite());
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Recevoir le code par SMS' }).click();
  await enterCode(page, await lastSmsCode(phone.e164));
  await expect(page.getByText('Ce numéro a déjà un compte.')).toBeVisible();
  // The account is unchanged: still the first name typed at its creation.
  await expect(page.getByText(/Bon retour, Awa Kaboré/)).toBeVisible();
  await expect(page.getByText('Votre compte est créé.')).toHaveCount(0);
});

test('a new account of the closed beta gets the welcome offer: 30 days of Standard', async ({
  page,
}) => {
  const config = (await (await page.request.get('/api/auth/config')).json()) as {
    betaMode: string;
  };
  test.skip(config.betaMode !== 'closed', 'the welcome offer comes with an invitation code');
  const phone = testPhone(test.info().project.name, 6);
  await page.goto('/fr/signup');
  created.push(phone.e164);
  await signUpAs(page, phone, undefined, 'current page');
  await expect(page.getByText(/le plan Standard vous est offert jusqu'au/)).toBeVisible();
  await page.goto('/fr/app/billing');
  await expect(page.getByText('Offre de bienvenue', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByText(/Le plan Standard vous est offert jusqu'au .*, puis vous repassez en Gratuit/),
  ).toBeVisible();
  // It replaces the 14-day trial.
  await expect(page.getByRole('button', { name: "Commencer l'essai" })).toHaveCount(0);
});

test('out of the closed beta, a new account is told about the Standard trial, never the offer', async ({
  page,
}) => {
  const config = (await (await page.request.get('/api/auth/config')).json()) as {
    betaMode: string;
  };
  test.skip(config.betaMode !== 'off', 'BETA_MODE=off only (no invitation code, no welcome offer)');
  // The length comes from the plan (back-office), never from the code.
  const plans = (await (await page.request.get('/api/plans')).json()) as {
    code: string;
    trialDays: number | null;
  }[];
  const days = plans.find((plan) => plan.code === 'STANDARD')?.trialDays;
  test.skip(!days, 'no trial on the Standard plan');

  await page.goto('/fr');
  const pricing = page.locator('#pricing');
  await expect(pricing.getByText(`${days} jours d'essai gratuit`)).toBeVisible();
  await expect(page.getByText(/Offre de bienvenue|30 jours de Standard/)).toHaveCount(0);

  const phone = testPhone(test.info().project.name, 9);
  await page.goto('/fr/signup');
  // In the green panel (computers) or the band above the form (phones): one of them shows.
  await expect(
    page.getByText(`Essai gratuit : ${days} jours de Standard`).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(page.getByText("Code d'invitation")).toHaveCount(0);
  await expect(page.getByText(/Offre de bienvenue/)).toHaveCount(0);
  created.push(phone.e164);
  await signUpAs(page, phone, undefined, 'current page');
  await expect(page.getByText('Votre compte est créé.')).toBeVisible();
  await expect(page.getByText(/vous est offert jusqu'au/)).toHaveCount(0);
  await expect(
    page.getByText(`Envie du plan Standard ? Essayez-le gratuitement pendant ${days} jours`),
  ).toBeVisible();
  await page.getByRole('link', { name: "lancer l'essai depuis Abonnement" }).click();
  await expect(page).toHaveURL(/\/fr\/app\/billing$/);
  await expect(page.getByRole('button', { name: "Commencer l'essai" })).toBeVisible();
  await expect(page.getByText('Offre de bienvenue', { exact: true })).toHaveCount(0);
});

test('signed-out visitors are sent to the sign-in page', async ({ page }) => {
  for (const path of ['/fr/app', '/fr/spaces', '/fr/account']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/fr\/login$/);
  }
});
