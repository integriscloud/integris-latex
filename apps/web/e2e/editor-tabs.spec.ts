import { expect, type Page, test } from '@playwright/test';
import { closeHelpers, deleteTestUsers, signUp, testPhone } from './auth-helpers';

// Editor: tabs of the open files, previews of images, "New file" for .tex and .bib only, display
// settings kept on the account (docs/spec.md, "Éditeur : onglets et affichage").

const created: string[] = [];

test.afterAll(async () => {
  await deleteTestUsers(created);
  await closeHelpers();
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEUlEQVR4nGNgYPj/n4GBgQEAEPYC/1y9LdUAAAAASUVORK5CYII=',
  'base64',
);

const writeHeaders = (page: Page, type = 'application/json') => ({
  origin: new URL(page.url()).origin,
  'content-type': type,
});

async function newProject(page: Page, index: number): Promise<string> {
  const phone = testPhone(test.info().project.name, index);
  created.push(phone.e164);
  await signUp(page, phone);
  const response = await page.request.post('/api/projects', {
    headers: writeHeaders(page),
    data: { name: 'Onglets' },
  });
  const { id } = (await response.json()) as { id: string };
  for (const [path, data] of [
    ['chapitres/intro.tex', Buffer.from('\\section{Introduction}\nLe bassin du Nakanbé.\n')],
    ['figures/logo.png', PNG],
  ] as const) {
    const upload = await page.request.put(
      `/api/projects/${id}/files/upload?path=${encodeURIComponent(path)}&replace=true`,
      { headers: writeHeaders(page, 'application/octet-stream'), data },
    );
    expect(upload.ok()).toBe(true);
  }
  return id;
}

/** Shows a pane: on phones, one pane at a time behind the bottom tabs. */
async function showPane(page: Page, name: 'Fichiers' | 'Code') {
  const tabs = page.getByRole('navigation', { name: "Zones de l'éditeur" });
  if (await tabs.isVisible()) await tabs.getByRole('button', { name }).click();
}

async function closeMobileNotice(page: Page) {
  const notice = page.getByRole('button', { name: 'Fermer ce message' });
  if (await notice.isVisible()) await notice.click();
}

const tabs = (page: Page) => page.getByRole('tablist', { name: 'Fichiers ouverts' });

test('open files get tabs, kept with their place, closed by their cross, found again', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const id = await newProject(page, 76);
  await page.goto(`/fr/app/projects/${id}/edit`);
  await expect(page.getByRole('textbox', { name: 'Code de main.tex' })).toBeVisible();
  await closeMobileNotice(page);
  await expect(tabs(page).getByRole('tab')).toHaveText(['main.tex']);

  // A second file opens in its own tab, next to main.tex.
  await showPane(page, 'Fichiers');
  await page.getByRole('link', { name: 'intro.tex', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Code de chapitres/intro.tex' })).toBeVisible();
  await expect(tabs(page).getByRole('tab')).toHaveText(['main.tex', 'intro.tex']);
  await expect(tabs(page).getByRole('tab', { name: 'intro.tex' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // Back to main.tex by its tab, without closing intro.tex.
  await tabs(page).getByRole('tab', { name: 'main.tex' }).click();
  await expect(page.getByRole('textbox', { name: 'Code de main.tex' })).toBeVisible();

  // An image opens as a preview: name, dimensions and size.
  await showPane(page, 'Fichiers');
  await page.getByRole('link', { name: 'logo.png', exact: true }).click();
  await expect(tabs(page).getByRole('tab')).toHaveText(['main.tex', 'intro.tex', 'logo.png']);
  await expect(page.getByRole('img', { name: 'Aperçu de logo.png' })).toBeVisible();
  await expect(page.getByText('2 × 1 pixels')).toBeVisible();
  await expect(page.getByText('figures/logo.png').last()).toBeVisible();

  // The tabs are found again when the project is opened again.
  await page.goto(`/fr/app/projects/${id}/edit`);
  await expect(tabs(page).getByRole('tab')).toHaveText(['main.tex', 'intro.tex', 'logo.png']);
  await expect(tabs(page).getByRole('tab', { name: 'logo.png' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // A cross closes a tab; the neighbour is shown.
  await tabs(page).getByRole('button', { name: 'Fermer logo.png' }).click();
  await expect(tabs(page).getByRole('tab')).toHaveText(['main.tex', 'intro.tex']);
  await expect(page.getByRole('textbox', { name: 'Code de chapitres/intro.tex' })).toBeVisible();
});

test('"New file" makes .tex and .bib files; the display settings follow the account', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const id = await newProject(page, 77);
  await page.goto(`/fr/app/projects/${id}/edit`);
  await expect(page.getByRole('textbox', { name: 'Code de main.tex' })).toBeVisible();
  await closeMobileNotice(page);

  // An image is uploaded, not created as an empty file.
  await showPane(page, 'Fichiers');
  await page.getByRole('button', { name: 'Nouveau fichier', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByText(/Un fichier \.tex \(par défaut, sans extension\) ou \.bib/),
  ).toBeVisible();
  await dialog.getByLabel('Nom').fill('figure.png');
  await dialog.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(
    dialog.getByText(/« Nouveau fichier » crée un fichier \.tex ou \.bib/),
  ).toBeVisible();
  await dialog.getByLabel('Nom').fill('references.bib');
  await dialog.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Code de references.bib' })).toBeVisible();

  // Dark theme, larger text, no wrapping, dark PDF: kept on the account.
  const code = page.locator('[data-editor-theme]');
  await expect(code).toHaveAttribute('data-editor-theme', 'light');
  await page.getByRole('button', { name: "Réglages de l'éditeur" }).click();
  await page.getByLabel("Thème de l'éditeur").selectOption('dark');
  await page.getByLabel('Taille du texte').selectOption('18');
  await page.getByRole('checkbox', { name: 'Retour à la ligne automatique' }).uncheck();
  await page.getByLabel('Thème du PDF').selectOption('dark');
  await expect(code).toHaveAttribute('data-editor-theme', 'dark');
  await expect(code).toHaveAttribute('data-font-size', '18');
  await expect
    .poll(async () => (await (await page.request.get('/api/auth/me')).json()).user.preferences)
    .toMatchObject({
      editorTheme: 'dark',
      editorFontSize: 18,
      editorWrap: false,
      pdfTheme: 'dark',
    });
  await page.reload();
  await expect(page.locator('[data-editor-theme]')).toHaveAttribute('data-editor-theme', 'dark');
  await expect(page.locator('.cm-lineWrapping')).toHaveCount(0);
});
