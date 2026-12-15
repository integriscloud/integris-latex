import { expect, type Page, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  closeHelpers,
  enterCode,
  forgetMessages,
  forgetWaitlist,
  hydrated,
  lastSmsCode,
  resetLimits,
  signInKept,
  testPhone,
  waitlistEntryOf,
} from './auth-helpers';

// "Demander un accès" of the closed beta: the form of the home page, then "Inviter" in the
// back-office. The super-administrator is a kept account (index 66): its actions write audit rows.
// The number of the request (index 72) never becomes an account.

const superadmin = fileURLToPath(new URL('../../api/scripts/superadmin.mjs', import.meta.url));

test.afterAll(async () => {
  await closeHelpers();
});

async function confirmByCode(page: Page, e164: string) {
  const dialog = page.getByRole('dialog', { name: 'Confirmer par SMS' });
  await expect(dialog).toBeVisible();
  await forgetMessages(e164);
  await resetLimits([e164]);
  await dialog.getByRole('button', { name: 'Recevoir le code' }).click();
  await enterCode(page, await lastSmsCode(e164));
  await dialog.getByRole('button', { name: 'Confirmer' }).click();
  await expect(dialog).toBeHidden();
}

test('a visitor asks for access, the back-office invites with a one-use code', async ({ page }) => {
  test.setTimeout(120_000);
  const project = test.info().project.name;
  const asker = testPhone(project, 72);
  await forgetWaitlist([asker.e164]);
  await resetLimits([asker.e164]);
  try {
    await page.goto('/fr/waitlist');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demander un accès');
    await hydrated(page);
    await page.getByLabel('Numéro de téléphone').fill(asker.local);
    await page.getByLabel(/^Prénom/).fill('Testeur');
    await page.getByLabel('Vous êtes').selectOption('TEACHER');
    await page.getByLabel(/^Nom de l'établissement/).fill('Université de démonstration');
    // Consent is required, checked before anything is sent.
    await page.getByRole('button', { name: "M'inscrire sur la liste d'attente" }).click();
    await expect(
      page.getByText("Cochez la case pour vous inscrire sur la liste d'attente."),
    ).toBeVisible();
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: "M'inscrire sur la liste d'attente" }).click();
    await expect(page.getByText("C'est noté !")).toBeVisible();
    await expect(
      page.getByText("Nous vous écrirons dès qu'une place se libère.", { exact: true }),
    ).toBeVisible();
    const entry = await waitlistEntryOf(asker.e164);
    expect(entry).toMatchObject({ firstName: 'Testeur', profile: 'TEACHER', locale: 'fr' });

    // Asked again with another name: the same answer, the first request is kept.
    await page.goto('/fr/waitlist');
    await hydrated(page);
    await page.getByLabel('Numéro de téléphone').fill(asker.local);
    await page.getByLabel(/^Prénom/).fill('Autre');
    await page.getByLabel('Vous êtes').selectOption('STUDENT');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: "M'inscrire sur la liste d'attente" }).click();
    await expect(page.getByText("C'est noté !")).toBeVisible();
    expect((await waitlistEntryOf(asker.e164))?.firstName).toBe('Testeur');

    // Back-office: filter, invite, message to copy in the language of the request.
    const admin = testPhone(project, 66);
    await signInKept(page, admin);
    await promisify(execFile)('node', [
      superadmin,
      'grant',
      admin.e164,
      '--reason',
      'e2e waitlist',
    ]);
    await page.goto('/fr/admin/waitlist');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText("Liste d'attente");
    await hydrated(page);
    await page.getByRole('button', { name: 'Enseignant / encadrant' }).click();
    const card = page.getByRole('listitem').filter({ hasText: asker.e164 });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Inviter' }).click();
    await confirmByCode(page, admin.e164);
    const message = page.getByLabel('Message', { exact: true });
    await expect(message).toHaveValue(/^Bonjour Testeur, votre accès à Integris LaTeX est prêt\./);
    const code = (await waitlistEntryOf(asker.e164))?.betaInvitation;
    expect(code).toMatchObject({ maxUses: 1, useCount: 0 });
    await expect(message).toHaveValue(new RegExp(`code d'invitation ${code!.code} `));
    await expect(card.getByText(`Invité · ${code!.code}`)).toBeVisible();
  } finally {
    await forgetWaitlist([asker.e164]);
  }
});
