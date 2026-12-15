import { expect, type Page, test } from '@playwright/test';
import {
  closeHelpers,
  deleteTestUsers,
  eraseAllProjects,
  hydrated,
  signUp,
  testPhone,
} from './auth-helpers';

// Wizard v2 of the cover letter (docs/spec.md, "Lettre de motivation"): eight steps, a draft kept
// on the server, a data file (lettre-donnees.tex) with every value escaped, the samples left
// flagged "À compléter", and the wizard reopened from the editor.

const created: string[] = [];

test.afterAll(async () => {
  await deleteTestUsers(created);
  await closeHelpers();
});

const writeHeaders = (page: Page, type = 'application/json') => ({
  origin: new URL(page.url()).origin,
  'content-type': type,
});

/** Signs up and opens the wizard of the letter "Sève — lettre". */
async function openLetter(page: Page, index: number): Promise<string> {
  const phone = testPhone(test.info().project.name, index);
  created.push(phone.e164);
  await signUp(page, phone);
  const templates = (await (await page.request.get('/api/templates')).json()) as {
    id: string;
    name: string;
  }[];
  const letter = templates.find((template) => template.name === 'Sève — lettre')!;
  await page.goto(`/fr/app/templates/${letter.id}`);
  await hydrated(page);
  await expect(page.getByRole('heading', { name: 'Style', level: 2 })).toBeVisible();
  await expect(page.getByText('Étape 1 sur 8')).toBeVisible();
  return letter.id;
}

const next = (page: Page) => page.getByRole('button', { name: 'Suivant', exact: true }).click();
const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { name, level: 2, exact: true })).toBeVisible();

async function fileText(page: Page, projectId: string, path: string): Promise<string> {
  const detail = (await (await page.request.get(`/api/projects/${projectId}`)).json()) as {
    files: { id: string; path: string }[];
  };
  const file = detail.files.find((item) => item.path === path)!;
  return (await page.request.get(`/api/projects/${projectId}/files/${file.id}/content`)).text();
}

test('a cover letter, step by step: escaped, kept as a draft, then a project', async ({ page }) => {
  const templateId = await openLetter(page, 75);

  await next(page);
  await heading(page, 'Expéditeur');
  await expect(page.getByText('Étape 2 sur 8')).toBeVisible();
  // A value that tries to run LaTeX is written as text.
  await page.getByLabel(/^Nom complet/).fill('Candidat \\input{/etc/passwd} Démo');
  await page.getByLabel(/^Adresse/).fill('Bobo-Dioulasso');

  await next(page);
  await heading(page, 'Destinataire');
  await page.getByLabel(/^Entreprise ou organisme/).fill('Société Exemple & Fils');
  await page.getByLabel(/^Service/).fill('Direction financière');

  await next(page);
  await heading(page, 'Poste visé et date');
  await page.getByLabel(/^Poste visé/).fill('Comptable');
  await page.getByRole('textbox', { name: 'Point fort 1' }).fill('Rigueur');
  await page.getByRole('button', { name: 'Ajouter un point fort' }).click();
  await page.getByRole('textbox', { name: 'Point fort 2' }).fill('Tableaux de bord');

  // The draft is saved at each step: a reload resumes it where the user was.
  await next(page);
  await heading(page, 'Accroche');
  await expect(page.getByText('Brouillon enregistré')).toBeVisible();
  await page.reload();
  await hydrated(page);
  await expect(page.getByText('Nous avons repris votre brouillon')).toBeVisible();
  await heading(page, 'Accroche');
  await page.getByRole('button', { name: 'Précédent', exact: true }).click();
  await heading(page, 'Poste visé et date');
  await expect(page.getByRole('textbox', { name: 'Point fort 2' })).toHaveValue('Tableaux de bord');

  await next(page);
  await next(page);
  await heading(page, 'Motivations');
  await page
    .getByRole('textbox', { name: 'Paragraphe 1' })
    .fill('Trois ans de tenue des comptes.\nUne équipe à 100 %.');
  // Writing help: an example becomes the second paragraph.
  await page.getByText("Besoin d'aide ? Des exemples de paragraphes").click();
  await page.getByRole('button', { name: 'Partir de cet exemple' }).first().click();
  await expect(page.getByRole('textbox', { name: 'Paragraphe 2' })).toHaveValue(
    /^Lors de mon stage de \[durée\]/,
  );
  await page.getByRole('button', { name: 'Ajouter un paragraphe' }).click();
  await page.getByRole('textbox', { name: 'Paragraphe 3' }).fill('Dernier paragraphe.');
  await expect(page.getByRole('button', { name: 'Ajouter un paragraphe' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Supprimer « Paragraphe 2 »' }).click();
  await expect(page.getByRole('textbox', { name: 'Paragraphe 2' })).toHaveValue(
    'Dernier paragraphe.',
  );

  await next(page);
  await heading(page, 'Politesse et signature');
  await page.getByRole('textbox', { name: 'Pièce jointe 1' }).fill('Curriculum vitae');
  await next(page);
  await heading(page, 'Vérification');
  await expect(page.getByText('Étape 8 sur 8')).toBeVisible();
  // What was left empty keeps the sample, listed before the project is created.
  await expect(
    page.getByText(/sont signalés « À compléter » en haut de votre lettre/),
  ).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: /^Accroche$/ })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: /^Poste visé$/ })).toHaveCount(0);
  await page.getByLabel('Nom du projet').fill('Lettre Exemple');
  await page.getByRole('button', { name: 'Créer ma lettre' }).click();
  await expect(page).toHaveURL(/\/edit$/);

  const { projects } = (await (await page.request.get('/api/projects')).json()) as {
    projects: { id: string; name: string }[];
  };
  const project = projects.find((item) => item.name === 'Lettre Exemple')!;
  const data = await fileText(page, project.id, 'lettre-donnees.tex');
  expect(data).toContain(
    '\\renewcommand{\\Nom}{Candidat \\textbackslash{}input\\{/etc/passwd\\} Démo}',
  );
  expect(data).toContain('\\renewcommand{\\Entreprise}{Société Exemple \\& Fils}');
  expect(data).toContain('\\renewcommand{\\Service}{Direction financière}');
  expect(data).toContain('\\PointFort{Tableaux de bord}');
  // A paragraph stays one paragraph, escaped.
  expect(data).toContain('\\Paragraphe{Trois ans de tenue des comptes. Une équipe à 100 \\%.}');
  expect(data).toContain('\\Paragraphe{Dernier paragraphe.}');
  expect(data).not.toContain('Lors de mon stage');
  // Left empty: the sample, which the style compares with lettre-exemples.tex.
  expect(data).toContain("\\renewcommand{\\Politesse}{Je vous prie d'agréer");
  expect(await fileText(page, project.id, 'lettre-exemples.tex')).toContain(
    '\\IntegrisDefExemple{closing}',
  );
  // The draft was deleted with the creation.
  const draft = (await (await page.request.get(`/api/template-drafts/${templateId}`)).json()) as {
    draft: unknown;
  };
  expect(draft.draft).toBeNull();
  await eraseAllProjects(page);
});

test('the editor reopens the wizard on the letter, and a hand edit is confirmed', async ({
  page,
}) => {
  const templateId = await openLetter(page, 76);
  const response = await page.request.post('/api/projects', {
    headers: writeHeaders(page),
    data: {
      name: 'Lettre à rouvrir',
      templateId,
      language: 'fr',
      letter: { kind: 'letter', jobTitle: 'Comptable', motivation: ['Un.', 'Deux.'] },
    },
  });
  const { id } = (await response.json()) as { id: string };

  // From the editor: "Modifier avec l'assistant".
  await page.goto(`/fr/app/projects/${id}/edit`);
  await hydrated(page);
  await page.getByRole('button', { name: "Modifier avec l'assistant" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/fr/app/projects/${id}/formulaire$`));
  await hydrated(page);
  await expect(page.getByText('Étape 1 sur 8')).toBeVisible();
  await next(page);
  await next(page);
  await next(page);
  await expect(page.getByLabel(/^Poste visé/)).toHaveValue('Comptable');

  // The data file edited by hand meanwhile: saving asks first.
  const data = (await fileText(page, id, 'lettre-donnees.tex')).replace(
    '{Comptable}',
    '{Comptable principal}',
  );
  const upload = await page.request.put(
    `/api/projects/${id}/files/upload?path=lettre-donnees.tex&replace=true`,
    { headers: writeHeaders(page, 'application/octet-stream'), data: Buffer.from(data) },
  );
  expect(upload.ok()).toBe(true);
  await page.getByLabel(/^Poste visé/).fill('Comptable confirmé');
  for (let step = 0; step < 4; step += 1) await next(page);
  await heading(page, 'Vérification');
  await page.getByRole('button', { name: 'Enregistrer dans le projet' }).click();
  const confirm = page.getByRole('dialog', {
    name: 'Remplacer les modifications faites à la main ?',
  });
  await confirm.getByRole('button', { name: 'Enregistrer quand même' }).click();
  await expect(page).toHaveURL(new RegExp(`/fr/app/projects/${id}/edit$`));
  const saved = await fileText(page, id, 'lettre-donnees.tex');
  expect(saved).toContain('\\renewcommand{\\PosteVise}{Comptable confirmé}');
  expect(saved).toContain('\\Paragraphe{Deux.}');
  await eraseAllProjects(page);
});
