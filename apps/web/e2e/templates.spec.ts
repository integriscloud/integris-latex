import { expect, test } from '@playwright/test';
import {
  closeHelpers,
  deleteTestUsers,
  eraseAllProjects,
  hydrated,
  signUp,
  testPhone,
} from './auth-helpers';

// Gallery and start wizard (docs/spec.md, "Lot Perfectionnement V1", day 1): a visitor finds a
// template by searching, sees its first page, signs up and gets a project whose title page holds
// their details.

const created: string[] = [];

test.afterAll(async () => {
  await deleteTestUsers(created);
  await closeHelpers();
});

test('a visitor picks a template, signs up and gets a filled title page', async ({ page }) => {
  // The home page leads to the gallery from its number of templates.
  await page.goto('/fr');
  await page.locator('#highlights').getByRole('link', { name: 'Voir tous les modèles' }).click();
  await expect(page).toHaveURL(/\/fr\/templates$/);

  // Search ignores accents and case; the category filters narrow the list.
  const search = page.getByRole('searchbox', { name: 'Rechercher un modèle' });
  await hydrated(page);
  await search.fill('toge');
  await expect(page.getByRole('status').filter({ hasText: /modèle/ })).toHaveText('1 modèle');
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
  await hydrated(page);
  await page.getByLabel(/^Titre/).fill('Sols & eaux du Nakambé');
  await expect(page.getByLabel('Nom du projet')).toHaveValue('Sols & eaux du Nakambé');
  await page.getByLabel(/^Auteur/).fill('Awa Kaboré');
  await page.getByLabel(/^Encadreur/).fill('Pr Issa Ouédraogo');
  await page.getByLabel(/^Année universitaire/).fill('2025-2026');
  // One set of sources, the colours chosen here.
  await page.getByText('Bordeaux', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Bordeaux' })).toBeChecked();
  const wizard = new URL(page.url()).pathname;
  await page.getByRole('button', { name: 'Créer mon document' }).click();
  // The project opens in the editor; its files are a tab of their own on phones.
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByRole('tablist', { name: 'Fichiers ouverts' })).toBeVisible();
  const panes = page.getByRole('navigation', { name: "Zones de l'éditeur" });
  if (await panes.isVisible()) await panes.getByRole('button', { name: 'Fichiers' }).click();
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
  await hydrated(page);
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
  await page.getByLabel('Nom du projet').fill('Mémoire ESI');
  await page.getByRole('button', { name: 'Créer mon document' }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByRole('tablist', { name: 'Fichiers ouverts' })).toBeVisible();
  const zones = page.getByRole('navigation', { name: "Zones de l'éditeur" });
  if (await zones.isVisible()) await zones.getByRole('button', { name: 'Fichiers' }).click();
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

test('a cover letter: its own questions, in order, fill the letter', async ({ page }) => {
  const phone = testPhone(test.info().project.name, 74);
  created.push(phone.e164);
  await signUp(page, phone);
  const gallery = (await (await page.request.get('/api/gallery')).json()) as {
    id: string;
    category: string;
  }[];
  const letter = gallery.find((template) => template.category === 'lettre')!;
  await page.goto(`/fr/app/templates/${letter.id}`);
  await hydrated(page);
  await expect(page.getByText('votre lettre sera mise en page', { exact: false })).toBeVisible();

  // Your details, the organisation, the position, then the text of the letter.
  const questions = page.getByRole('group', { name: 'Votre lettre' }).locator('label');
  await expect(questions).toHaveText([
    /^Vos prénom et nom/,
    /^Adresse e-mail/,
    /^Téléphone/,
    /^Ville et pays/,
    /^Entreprise ou organisme/,
    /^Destinataire/,
    /^Poste visé/,
    /^Accroche/,
    /^Motivations/,
    /^Formule de politesse/,
    /^Lieu et date/,
  ]);
  await page.getByLabel(/^Vos prénom et nom/).fill('Candidat Démo');
  await page.getByLabel(/^Entreprise ou organisme/).fill('Société Exemple & Fils');
  await page.getByLabel(/^Poste visé/).fill('Comptable');
  await page
    .getByLabel(/^Motivations/)
    .fill('Trois ans de tenue des comptes.\n\nUne équipe à 100 % engagée.');
  await page.getByLabel('Nom du projet').fill('Lettre Exemple');
  await page.getByRole('button', { name: 'Créer mon document' }).click();
  await expect(page).toHaveURL(/\/edit$/);

  const projects = (await (await page.request.get('/api/projects')).json()) as {
    projects: { id: string; name: string }[];
  };
  const project = projects.projects.find((item) => item.name === 'Lettre Exemple')!;
  const detail = (await (await page.request.get(`/api/projects/${project.id}`)).json()) as {
    files: { id: string; path: string }[];
  };
  const main = detail.files.find((file) => file.path === 'main.tex')!;
  const source = await (
    await page.request.get(`/api/projects/${project.id}/files/${main.id}/content`)
  ).text();
  expect(source).toContain('\\newcommand{\\Nom}{Candidat Démo} % @field author');
  expect(source).toContain('{Société Exemple \\& Fils} % @field company');
  expect(source).toContain('\\newcommand{\\PosteVise}{Comptable} % @field jobTitle');
  // A paragraph stays one paragraph, escaped.
  expect(source).toContain(
    '{Trois ans de tenue des comptes. Une équipe à 100 \\% engagée.} % @field motivation',
  );
  // Left empty: the sample text of the template.
  expect(source).toContain("{Je vous prie d'agréer, Madame la Directrice,");
  await eraseAllProjects(page);
});
