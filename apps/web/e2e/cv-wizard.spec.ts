import { statSync } from 'node:fs';
import { expect, type Page, type Route, test } from '@playwright/test';
import {
  closeHelpers,
  deleteTestUsers,
  emulateSlowDevice,
  eraseAllProjects,
  hydrated,
  signUp,
  testPhone,
} from './auth-helpers';

// Wizard v2 of the CVs (docs/spec.md, "Lot Perfectionnement V1", point 3 bis): a progressive
// form with its preview, a draft kept on the server, a data file (cv-donnees.tex) separate from
// the layout, and the samples left flagged "À compléter".

const created: string[] = [];

test.afterAll(async () => {
  await deleteTestUsers(created);
  await closeHelpers();
});

const writeHeaders = (page: Page, type = 'application/json') => ({
  origin: new URL(page.url()).origin,
  'content-type': type,
});

/** Signs up and opens the wizard of the CV "Sève". */
async function openCv(page: Page, index: number): Promise<string> {
  const phone = testPhone(test.info().project.name, index);
  created.push(phone.e164);
  await signUp(page, phone);
  const templates = (await (await page.request.get('/api/templates')).json()) as {
    id: string;
    name: string;
  }[];
  const seve = templates.find((template) => template.name === 'Sève')!;
  await page.goto(`/fr/app/templates/${seve.id}`);
  await hydrated(page);
  await expect(page.getByRole('heading', { name: 'Style', level: 2 })).toBeVisible();
  await expect(page.getByText('Étape 1 sur 11')).toBeVisible();
  return seve.id;
}

/** Goes forward with "Suivant" until the step called `name`. */
async function toStep(page: Page, name: string) {
  const heading = page.getByRole('heading', { name, level: 2, exact: true });
  for (let round = 0; round < 12 && !(await heading.isVisible()); round += 1) {
    await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  }
  await expect(heading).toBeVisible();
}

async function projectNamed(page: Page, name: string) {
  const { projects } = (await (await page.request.get('/api/projects')).json()) as {
    projects: { id: string; name: string }[];
  };
  return projects.find((item) => item.name === name)!;
}

/** Current stored text of a project file. */
async function fileText(page: Page, projectId: string, path: string): Promise<string> {
  const { files } = (await (await page.request.get(`/api/projects/${projectId}`)).json()) as {
    files: { id: string; path: string }[];
  };
  const file = files.find((item) => item.path === path)!;
  return (await page.request.get(`/api/projects/${projectId}/files/${file.id}/content`)).text();
}

test('a CV made on a phone, step by step, with its preview', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'The journey of a phone.');
  test.setTimeout(240_000);
  await openCv(page, 65);
  // Style: the palette and a photo of one's own, cropped to the CV format.
  await expect(page.getByRole('radio', { name: 'Vert et or' })).toBeChecked();
  await page.getByText('Bleu nuit', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Bleu nuit' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Inclure une photo' })).toBeChecked();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'moi.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(
    page.getByRole('img', { name: 'Votre photo, recadrée au format du CV' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByText('Étape 2 sur 11')).toBeVisible();
  await page.getByLabel(/^Nom complet/).fill('Awa KABORÉ');
  await page.getByLabel(/^Titre visé/).fill('Analyste financière');
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await page.getByLabel(/^Téléphone/).fill('+226 76 12 34 56');
  await page.getByLabel(/^E-mail/).fill('awa_k@exemple.com');
  await page.getByRole('button', { name: 'Passer' }).click();
  // The summary: an example built on the target title, and a character count.
  const summary = page.getByLabel(/^Accroche/);
  await expect(summary).toHaveAttribute('placeholder', /Analyste financière avec cinq ans/);
  await summary.fill('Analyste financière ; six ans en banque.');
  await expect(page.getByText(/^40 \/ 600 caractères/)).toBeVisible();
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();

  // Experience: one job at a time, its tasks on a second screen.
  await expect(page.getByRole('heading', { name: 'Expériences', level: 2 })).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter une expérience' }).click();
  await page.getByLabel(/^Poste/).fill('Analyste crédit');
  await page.getByLabel(/^Organisation/).fill('Banque régionale');
  await page.getByLabel(/^Lieu/).fill('Bobo-Dioulasso');
  await page.getByLabel(/^Début/).fill('2020');
  await page.getByRole('checkbox', { name: "J'occupe ce poste actuellement" }).check();
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await page.getByLabel('Mission 1').fill('Analyse de 300 dossiers de crédit par an');
  await page.getByRole('button', { name: "Enregistrer l'expérience" }).click();
  await expect(page.getByText('Analyste crédit · Banque régionale · 2020 – aujourd')).toBeVisible();

  // The preview of the CV with the data typed, behind "Voir mon CV" on a phone.
  await page.getByRole('button', { name: 'Voir mon CV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Aperçu de mon CV' });
  const image = dialog.getByRole('img', { name: 'Aperçu de la première page de votre CV' });
  await expect(image).toBeVisible({ timeout: 120_000 });
  await expect
    .poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  await dialog.getByRole('button', { name: 'Revenir au formulaire' }).click();

  // The check: what still holds the sample, then the project.
  await toStep(page, 'Vérification');
  const pending = page.getByRole('status').filter({ hasText: 'À compléter' });
  await expect(pending.getByRole('listitem').filter({ hasText: 'Formation' })).toBeVisible();
  await expect(pending.getByRole('listitem').filter({ hasText: 'Ville' })).toBeVisible();
  await page.getByLabel('Nom du projet').fill('CV téléphone');
  await page.getByRole('button', { name: 'Créer mon CV' }).click();
  await expect(page).toHaveURL(/\/fr\/app\/projects\/[^/]+\/edit$/);

  const project = await projectNamed(page, 'CV téléphone');
  const data = await fileText(page, project.id, 'cv-donnees.tex');
  expect(data).toContain('\\renewcommand{\\Nom}{Awa KABORÉ} % @field author');
  expect(data).toContain('\\renewcommand{\\Courriel}{awa\\_k@exemple.com} % @field email');
  expect(data).toContain('\\renewcommand{\\IntegrisPalette}{nuit} % @field palette');
  expect(data).toContain(
    '\\Experience{Analyste crédit}{Banque régionale}{Bobo-Dioulasso}{2020}{\\EnCours}{',
  );
  expect(data).toContain('\\Mission{Analyse de 300 dossiers de crédit par an}');
  // The layout stays in main.tex, which reads the data file.
  const main = await fileText(page, project.id, 'main.tex');
  expect(main).toContain('\\input{cv-donnees}');
  expect(main).not.toContain('KABORÉ');
  // The draft was deleted with the project's creation; the photo went with it.
  const { files } = (await (await page.request.get(`/api/projects/${project.id}`)).json()) as {
    files: { path: string; sizeBytes: number }[];
  };
  expect(files.find((file) => file.path === 'photo.jpg')!.sizeBytes).not.toBe(SAMPLE_PHOTO_BYTES);
  expect(await (await page.request.get('/api/template-drafts')).json()).toEqual([]);
  await eraseAllProjects(page);
});

test('a custom palette warns of an unreadable colour and offers a readable shade', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openCv(page, 66);
  await page.getByText('Mes couleurs', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Mes couleurs' })).toBeChecked();
  const hex = page.getByRole('textbox', { name: 'Couleur principale · code hexadécimal' });
  await hex.fill('#7FD1A4');
  await hex.blur();
  await expect(
    page.getByText(/Texte peu lisible sur cette couleur \(Couleur principale\)/),
  ).toBeVisible();
  await page.getByRole('button', { name: /^Utiliser la teinte proposée/ }).click();
  await expect(page.getByText(/Texte peu lisible/)).toHaveCount(0);
  const shade = (await hex.inputValue()).replace('#', '');
  expect(shade).not.toBe('7FD1A4');
  // "Éditer en LaTeX" at any step: the project is created with what was entered.
  await page.getByRole('button', { name: 'Éditer en LaTeX' }).click();
  await expect(page).toHaveURL(/\/fr\/app\/projects\/[^/]+\/edit$/);
  const project = await projectNamed(page, 'Sève');
  const data = await fileText(page, project.id, 'cv-donnees.tex');
  expect(data).toContain('\\renewcommand{\\IntegrisPalette}{perso} % @field palette');
  expect(data).toContain(`\\renewcommand{\\IntegrisCouleurPrincipale}{${shade}}`);
  await eraseAllProjects(page);
});

test('an unchecked section disappears from the CV', async ({ page }) => {
  await openCv(page, 67);
  await toStep(page, "Centres d'intérêt");
  await page
    .getByRole('checkbox', { name: "Afficher la rubrique « Centres d'intérêt »" })
    .uncheck();
  await expect(page.getByText("Cette rubrique n'apparaîtra pas dans votre CV.")).toBeVisible();
  await page.getByRole('button', { name: 'Éditer en LaTeX' }).click();
  await expect(page).toHaveURL(/\/fr\/app\/projects\/[^/]+\/edit$/);
  const project = await projectNamed(page, 'Sève');
  const data = await fileText(page, project.id, 'cv-donnees.tex');
  expect(data).toMatch(/\\renewcommand\{\\IntegrisRubriques\}\{[a-z,]+\} % @field sections/);
  expect(/\\IntegrisRubriques\}\{([a-z,]+)\}/.exec(data)![1]!.split(',')).not.toContain(
    'interests',
  );
  await eraseAllProjects(page);
});

test('a draft is resumed later, then can be started again', async ({ page }) => {
  const templateId = await openCv(page, 68);
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await page.getByLabel(/^Nom complet/).fill('Issa SANOU');
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Coordonnées', level: 2 })).toBeVisible();
  await expect(page.getByText('Brouillon enregistré')).toBeVisible();

  await page.goto(`/fr/app/templates/${templateId}`);
  await hydrated(page);
  await expect(page.getByText('Nous avons repris votre brouillon')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Coordonnées', level: 2 })).toBeVisible();
  await page.getByRole('button', { name: 'Précédent' }).click();
  await expect(page.getByLabel(/^Nom complet/)).toHaveValue('Issa SANOU');

  await page.getByRole('button', { name: 'Recommencer' }).click();
  await expect(page.getByText('Étape 1 sur 11')).toBeVisible();
  expect(await (await page.request.get('/api/template-drafts')).json()).toEqual([]);
  // Nor written back by the autosave (3 s) or a step change while nothing is typed.
  await page.waitForTimeout(4000);
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByText('Étape 2 sur 11')).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await (await page.request.get('/api/template-drafts')).json()).toEqual([]);
});

test('the form reopened after LaTeX changes keeps the layout and asks before replacing hand edits', async ({
  page,
}) => {
  const templateId = await openCv(page, 69);
  const response = await page.request.post('/api/projects', {
    headers: writeHeaders(page),
    data: {
      name: 'CV mis en page',
      templateId,
      language: 'fr',
      cv: { author: 'Moussa ILBOUDO', jobTitle: 'Comptable' },
    },
  });
  const { id } = (await response.json()) as { id: string };
  // The layout changed in LaTeX, and the data file edited by hand.
  const main = `${await fileText(page, id, 'main.tex')}\n% Ma mise en page\n`;
  const data = (await fileText(page, id, 'cv-donnees.tex')).replace(
    '{Comptable}',
    '{Comptable principal}',
  );
  for (const [path, content] of [
    ['main.tex', main],
    ['cv-donnees.tex', data],
  ] as const) {
    const upload = await page.request.put(
      `/api/projects/${id}/files/upload?path=${path}&replace=true`,
      { headers: writeHeaders(page, 'application/octet-stream'), data: Buffer.from(content) },
    );
    expect(upload.ok()).toBe(true);
  }

  await page.goto(`/fr/app/projects/${id}/formulaire`);
  await expect(page.getByText(/cv-donnees\.tex a été modifié à la main/)).toBeVisible();
  await hydrated(page);
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByLabel(/^Titre visé/)).toHaveValue('Comptable principal');
  await page.getByLabel(/^Nom complet/).fill('Moussa ILBOUDO-SOMÉ');
  await toStep(page, 'Vérification');
  await page.getByRole('button', { name: 'Enregistrer dans le projet' }).click();
  const confirm = page.getByRole('dialog', {
    name: 'Remplacer les modifications faites à la main ?',
  });
  await confirm.getByRole('button', { name: 'Enregistrer quand même' }).click();
  await expect(page).toHaveURL(new RegExp(`/fr/app/projects/${id}/edit$`));

  expect(await fileText(page, id, 'main.tex')).toContain('% Ma mise en page');
  const saved = await fileText(page, id, 'cv-donnees.tex');
  expect(saved).toContain('\\renewcommand{\\Nom}{Moussa ILBOUDO-SOMÉ} % @field author');
  expect(saved).toContain('\\renewcommand{\\TitreVise}{Comptable principal} % @field jobTitle');
  await eraseAllProjects(page);
});

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEUlEQVR4nGNgYPj/n4GBgQEAEPYC/1y9LdUAAAAASUVORK5CYII=';
/** Size of the sample silhouette of the CVs. */
const SAMPLE_PHOTO_BYTES = statSync(
  new URL('../../../packages/db/prisma/templates/_commun/cv/photo.jpg', import.meta.url),
).size;

test('on a slow phone, a tap before the page reacts is not lost silently', async ({ page }) => {
  // A phone, emulated once: the longest test of the suite is not run again on desktop.
  test.skip(test.info().project.name !== 'mobile', 'A slow phone: mobile only');
  test.setTimeout(300_000);
  const templateId = await openCv(page, 80);
  await emulateSlowDevice(page);

  // The scripts of the page are held (not its styles): the server HTML is shown, React has not
  // taken it over.
  const scripts = /\/_next\/static\/.*\.js(\?|$)/;
  const held: Route[] = [];
  let release = false;
  await page.route(scripts, async (route) => {
    if (release) await route.continue();
    else held.push(route);
  });
  await page.goto(`/fr/app/templates/${templateId}`, { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: 'Style', level: 2 })).toBeVisible({
    timeout: 60_000,
  });
  // Screen readers are told the wizard is loading.
  const wizard = page
    .locator('fieldset')
    .filter({ has: page.getByRole('heading', { name: 'Style', level: 2 }) })
    .last();
  await expect(wizard).toHaveAttribute('aria-busy', 'true');
  await expect(wizard.getByRole('status')).toHaveText("Chargement de l'assistant");
  // Visibly inactive: a tap does nothing, instead of a choice reset later by React.
  await expect(page.getByRole('button', { name: 'Suivant', exact: true })).toBeDisabled();
  await expect(page.getByRole('radio', { name: 'Mes couleurs' })).toBeDisabled();
  // A tap of the user (Playwright itself waits for an enabled element).
  await page.getByText('Mes couleurs', { exact: true }).click({ force: true });
  await expect(page.getByRole('radio', { name: 'Mes couleurs' })).not.toBeChecked();

  // The scripts arrive (slowly): every tap then counts, without waiting for anything else.
  release = true;
  for (const route of held.splice(0)) await route.continue();
  await hydrated(page, 120_000);
  await expect(wizard).not.toHaveAttribute('aria-busy');
  await expect(page.getByText("Chargement de l'assistant")).toHaveCount(0);
  await page.getByText('Mes couleurs', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Mes couleurs' })).toBeChecked();
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await page.getByLabel(/^Nom complet/).fill('Salif OUATTARA');
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Coordonnées', level: 2 })).toBeVisible();
  await expect(page.getByText('Brouillon enregistré')).toBeVisible();

  // The draft resumed after a reload on the same slow phone, then started again.
  await page.goto(`/fr/app/templates/${templateId}`);
  await hydrated(page, 120_000);
  await expect(page.getByText('Nous avons repris votre brouillon')).toBeVisible();
  await page.getByRole('button', { name: 'Précédent' }).click();
  await expect(page.getByLabel(/^Nom complet/)).toHaveValue('Salif OUATTARA');
  await page.getByRole('button', { name: 'Recommencer' }).click();
  await expect(page.getByText('Étape 1 sur 11')).toBeVisible();
  expect(await (await page.request.get('/api/template-drafts')).json()).toEqual([]);
});
