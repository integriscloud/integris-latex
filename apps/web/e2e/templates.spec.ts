import { statSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { closeHelpers, deleteTestUsers, eraseAllProjects, signUp, testPhone } from './auth-helpers';

// Gallery and start wizard (docs/spec.md, "Lot Perfectionnement V1", day 1): a visitor finds a
// template by searching, sees its first page, signs up and gets a project whose title page holds
// their details.

const created: string[] = [];

test.afterAll(async () => {
  await deleteTestUsers(created);
  await closeHelpers();
});

test('a visitor picks a template, signs up and gets a filled title page', async ({ page }) => {
  // The home page features the gallery.
  await page.goto('/fr');
  const featured = page.locator('#templates');
  await expect(
    featured.getByRole('heading', { name: 'Un beau document sans connaître LaTeX' }),
  ).toBeVisible();
  await featured.getByRole('link', { name: 'Tous les modèles' }).click();
  await expect(page).toHaveURL(/\/fr\/templates$/);

  // Search ignores accents and case; the category filters narrow the list.
  const search = page.getByRole('searchbox', { name: 'Rechercher un modèle' });
  await expect(async () => {
    await search.fill('toge');
    await expect(page.getByRole('status').filter({ hasText: /modèle/ })).toHaveText('1 modèle', {
      timeout: 1000,
    });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByRole('link', { name: 'Toge', exact: true })).toBeVisible();
  await search.fill('zzz introuvable');
  await expect(page.getByText('Aucun modèle ne correspond')).toBeVisible();
  await page.getByRole('button', { name: 'Effacer la recherche' }).click();
  const categories = page.getByRole('group', { name: 'Catégories de modèles' });
  await categories.getByRole('button', { name: 'Recherche' }).click();
  await expect(page.getByRole('link', { name: 'Article scientifique', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Toge', exact: true })).toHaveCount(0);
  await categories.getByRole('button', { name: 'Études' }).click();
  await expect(categories.getByRole('button', { name: 'Études' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Grouped by type: the five Master's theses together.
  await expect(page.getByRole('heading', { name: /Mémoire de Master/ })).toBeVisible();
  await page.getByLabel('Style').selectOption('moderne');
  await page.getByRole('link', { name: 'Toge', exact: true }).click();

  // Its cover and an inside page, drawn by the compile servers (served by the files domain).
  await expect(page.getByRole('img', { name: 'Page intérieure du modèle Toge' })).toBeVisible();
  const preview = page.getByRole('img', { name: 'Couverture du modèle Toge' });
  await expect(preview).toBeVisible();
  if ((await preview.evaluate((node) => node.tagName)) === 'IMG') {
    await expect
      .poll(() => preview.evaluate((node) => (node as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  }

  await page.getByRole('link', { name: 'Créer un compte et utiliser ce modèle' }).click();
  await expect(page).toHaveURL(/\/fr\/signup#template=/);
  const phone = testPhone(test.info().project.name, 64);
  created.push(phone.e164);
  await signUp(page, phone, undefined, 'current page');
  await page.getByRole('link', { name: 'Continuer avec le modèle' }).click();
  await expect(page).toHaveURL(/\/fr\/app\/templates\/[^/]+$/);

  // The wizard: the project name follows the title; values are escaped for LaTeX.
  const title = page.getByLabel(/^Titre/);
  await expect(async () => {
    await title.fill('Sols & eaux du Nakambé');
    await expect(page.getByLabel('Nom du projet')).toHaveValue('Sols & eaux du Nakambé', {
      timeout: 500,
    });
  }).toPass({ timeout: 20_000 });
  await page.getByLabel(/^Auteur/).fill('Awa Kaboré');
  await page.getByLabel(/^Encadreur/).fill('Pr Issa Ouédraogo');
  await page.getByLabel(/^Année universitaire/).fill('2025-2026');
  // One set of sources, the colours chosen here.
  await page.getByText('Bordeaux', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Bordeaux' })).toBeChecked();
  const wizard = new URL(page.url()).pathname;
  await page.getByRole('button', { name: 'Créer mon document' }).click();
  await expect(page.getByRole('button', { name: 'chapitres', exact: true })).toBeVisible();

  const projects = (await (await page.request.get('/api/projects')).json()) as {
    projects: { id: string; name: string }[];
  };
  const project = projects.projects.find((item) => item.name === 'Sols & eaux du Nakambé')!;
  const detail = (await (await page.request.get(`/api/projects/${project.id}`)).json()) as {
    files: { id: string; path: string }[];
  };
  const main = detail.files.find((file) => file.path === 'main.tex')!;
  const source = await (
    await page.request.get(`/api/projects/${project.id}/files/${main.id}/content`)
  ).text();
  expect(source).toContain('\\newcommand{\\Titre}{Sols \\& eaux du Nakambé} % @field title');
  expect(source).toContain('\\newcommand{\\Auteur}{Awa Kaboré} % @field author');
  expect(source).toContain('\\newcommand{\\Encadreur}{Pr Issa Ouédraogo} % @field supervisor');
  expect(source).toContain('\\newcommand{\\IntegrisPalette}{bordeaux} % @field palette');
  // Left empty: a neutral placeholder; the committee stays to complete.
  expect(source).toContain(
    "\\newcommand{\\Etablissement}{Nom de l'université ou de l'institut} % @field institution",
  );
  expect(source).toContain('\\newcommand{\\President}{Pr Prénom NOM}');

  // A direct link per profile (docs/spec.md, point 7): the profile is chosen, its conforming
  // cover preselected; the domain gives the samples.
  await page.goto(`${wizard}?profil=esi-master`);
  await expect(page.getByLabel(/^Profil d'établissement/)).toHaveValue('esi-master');
  await expect(
    page.getByText(
      "Selon les consignes publiées par l'établissement — modèle non officiel, sans lien avec l'établissement",
    ),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: /Couverture conforme au profil/ })).toBeChecked();
  await expect(page.getByText("Conforme aux consignes de l'établissement")).toBeVisible();
  await expect(page.getByLabel(/^Président du jury/)).toBeVisible();
  await page.getByLabel(/^Textes d'exemple/).selectOption('gestion');
  await expect(async () => {
    await page.getByLabel('Nom du projet').fill('Mémoire ESI');
    await expect(page.getByLabel('Nom du projet')).toHaveValue('Mémoire ESI', { timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Créer mon document' }).click();
  await expect(page.getByRole('button', { name: 'chapitres', exact: true })).toBeVisible();
  const esi = (
    (await (await page.request.get('/api/projects')).json()) as {
      projects: { id: string; name: string }[];
    }
  ).projects.find((item) => item.name === 'Mémoire ESI')!;
  const esiFiles = (
    (await (await page.request.get(`/api/projects/${esi.id}`)).json()) as {
      files: { id: string; path: string }[];
    }
  ).files;
  const read = async (path: string) =>
    (
      await page.request.get(
        `/api/projects/${esi.id}/files/${esiFiles.find((file) => file.path === path)!.id}/content`,
      )
    ).text();
  expect(esiFiles.map((file) => file.path)).toContain('couverture-conforme.tex');
  expect(await read('main.tex')).toContain('Université Nazi BONI – ESI – Master');
  expect(await read('profil.tex')).toContain('chapitre=uneligne');
  expect(await read('references.bib')).toContain('armendariz2010');

  await eraseAllProjects(page);
});

// A CV (family 2): the photo, included by default, is the user's own, cropped to the CV format in
// the browser and uploaded into the new project; unchecked sections are left out.
test('a CV gets the uploaded photo and only the chosen sections', async ({ page }) => {
  const phone = testPhone(test.info().project.name, 65);
  created.push(phone.e164);
  await signUp(page, phone);
  const templates = (await (await page.request.get('/api/templates')).json()) as {
    id: string;
    name: string;
  }[];
  const seve = templates.find((template) => template.name === 'Sève')!;
  await page.goto(`/fr/app/templates/${seve.id}`);

  const author = page.getByLabel(/^Prénom et nom/);
  await expect(async () => {
    await author.fill('Awa Kaboré');
    await expect(author).toHaveValue('Awa Kaboré', { timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await page.getByLabel(/^Titre visé/).fill('Analyste financière');
  // The summary: an example that follows the target title, and a character count.
  const summary = page.getByLabel(/^Accroche/);
  await expect(summary).toHaveAttribute('placeholder', /^Exemple : Analyste financière avec/);
  await summary.fill('Analyste financière ; six ans en banque.');
  await expect(page.getByText(/^40 \/ 600 caractères/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Inclure une photo' })).toBeChecked();
  // A 2 × 1 PNG: cropped to the 3:4 portrait of the CV, sent as photo.jpg.
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'moi.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.getByRole('img', { name: 'Aperçu de votre photo recadrée' })).toBeVisible();
  await page.getByRole('checkbox', { name: "Centres d'intérêt" }).uncheck();
  await expect(async () => {
    await page.getByLabel('Nom du projet').fill('Mon CV');
    await expect(page.getByLabel('Nom du projet')).toHaveValue('Mon CV', { timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Créer mon document' }).click();
  await expect(page.getByRole('button', { name: 'rubriques', exact: true })).toBeVisible();

  const project = (
    (await (await page.request.get('/api/projects')).json()) as {
      projects: { id: string; name: string }[];
    }
  ).projects.find((item) => item.name === 'Mon CV')!;
  const files = (
    (await (await page.request.get(`/api/projects/${project.id}`)).json()) as {
      files: { id: string; path: string; sizeBytes: number }[];
    }
  ).files;
  const paths = files.map((file) => file.path);
  expect(paths).toContain('rubriques/experience.tex');
  expect(paths).not.toContain('rubriques/interets.tex');
  // The sample silhouette was replaced by the uploaded photo.
  const photo = files.find((file) => file.path === 'photo.jpg')!;
  expect(photo.sizeBytes).not.toBe(SAMPLE_PHOTO_BYTES);
  const main = files.find((file) => file.path === 'main.tex')!;
  const source = await (
    await page.request.get(`/api/projects/${project.id}/files/${main.id}/content`)
  ).text();
  expect(source).toContain('\\newcommand{\\Nom}{Awa Kaboré} % @field author');
  expect(source).toContain('\\newcommand{\\TitreVise}{Analyste financière} % @field jobTitle');
  expect(source).toContain('\\newcommand{\\Photo}{photo.jpg} % @field photo');
  expect(source).toContain(
    '\\newcommand{\\Accroche}{Analyste financière ; six ans en banque.} % @field summary',
  );

  await eraseAllProjects(page);
});

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEUlEQVR4nGNgYPj/n4GBgQEAEPYC/1y9LdUAAAAASUVORK5CYII=';
/** Size of the sample silhouette of the CVs. */
const SAMPLE_PHOTO_BYTES = statSync(
  new URL('../../../packages/db/prisma/templates/_commun/cv/photo.jpg', import.meta.url),
).size;
