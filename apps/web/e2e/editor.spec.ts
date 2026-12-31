import {
  type BrowserContext,
  expect,
  type Page,
  test,
  type WebSocketRoute,
} from '@playwright/test';
import { closeHelpers, deleteTestUsers, eraseAllProjects, signUp, testPhone } from './auth-helpers';

const created: string[] = [];

test.afterAll(async () => {
  await deleteTestUsers(created);
  await closeHelpers();
});

const INTRO = '\\section{Introduction}\\label{sec:intro}\nLe bassin du Nakanbé.\n';
const BIB = '@article{ouedraogo2021,\n  title = {Hydrologie du Nakanbé},\n}\n';

async function newAccount(page: Page, index: number) {
  const phone = testPhone(test.info().project.name, 70 + index);
  created.push(phone.e164);
  await signUp(page, phone);
}

const writeHeaders = (page: Page, type = 'application/json') => ({
  origin: new URL(page.url()).origin,
  'content-type': type,
});

/** Project with main.tex, a chapter with a label and a bibliography, created through the API. */
async function createProject(page: Page): Promise<string> {
  const response = await page.request.post('/api/projects', {
    headers: writeHeaders(page),
    data: { name: 'Mémoire éditeur' },
  });
  const { id } = (await response.json()) as { id: string };
  for (const [path, content] of [
    ['chapitres/introduction.tex', INTRO],
    ['refs.bib', BIB],
  ] as const) {
    const upload = await page.request.put(
      `/api/projects/${id}/files/upload?path=${encodeURIComponent(path)}`,
      { headers: writeHeaders(page, 'application/octet-stream'), data: Buffer.from(content) },
    );
    expect(upload.ok()).toBe(true);
  }
  return id;
}

/** The CodeMirror content of the open file. */
const code = (page: Page, path: string) => page.getByRole('textbox', { name: `Code de ${path}` });

/** Shows a pane: on phones and tablets, one pane at a time behind the bottom tabs. */
async function showPane(page: Page, name: 'Fichiers' | 'Code') {
  const tabs = page.getByRole('navigation', { name: "Zones de l'éditeur" });
  if (await tabs.isVisible()) await tabs.getByRole('button', { name }).click();
}

async function typeAtEnd(page: Page, path: string, text: string) {
  await showPane(page, 'Code');
  // A line, not the whole content: on phones it is taller than the screen.
  await code(page, path).locator('.cm-line').first().click();
  await page.keyboard.press('ControlOrMeta+End');
  // Enter pressed as a key: typed "\n" is unreliable with the Android emulation of phones.
  for (const [index, line] of text.split('\n').entries()) {
    if (index > 0) await page.keyboard.press('Enter');
    await page.keyboard.type(line);
  }
}

const saved = (page: Page) => expect(page.getByText('Enregistré', { exact: true })).toBeVisible();

test('opens a project from the list, edits it and saves it to storage', async ({ page }) => {
  test.setTimeout(120_000);
  await newAccount(page, 1);
  const id = await createProject(page);

  // The title in "Mes projets" opens the main file in the editor.
  await page.goto('/fr/app');
  await page.getByRole('link', { name: 'Mémoire éditeur', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/fr/app/projects/${id}/edit`));
  await expect(code(page, 'main.tex')).toContainText('\\begin{document}');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mémoire éditeur');

  // Phones: editing is possible but not optimized, said once.
  const notice = page.getByText(/Sur téléphone, l'édition du code est possible/);
  if (test.info().project.name === 'mobile') {
    await expect(notice).toBeVisible();
    await page.getByRole('button', { name: 'Fermer ce message' }).click();
  }
  await expect(notice).toHaveCount(0);

  // Only Plus Jakarta Sans and JetBrains Mono on the editor page.
  const families = await page.evaluate(() => [...document.fonts].map((font) => font.family));
  expect(families.some((family) => /jakarta/i.test(family))).toBe(true);
  expect(families.some((family) => /serif/i.test(family))).toBe(false);

  // Typing goes to the collaboration server at once; the outline follows.
  await typeAtEnd(page, 'main.tex', '\n\\section{Résultats}\nTexte ajouté.');
  await saved(page);
  await page.reload();
  await expect(code(page, 'main.tex')).toContainText('Texte ajouté.');
  await showPane(page, 'Fichiers');
  await page.getByRole('tab', { name: 'Plan' }).click();
  await expect(page.getByRole('button', { name: /Résultats/ })).toBeVisible();

  // Environments complete with their \end; labels and citations come from the other files.
  await typeAtEnd(page, 'main.tex', '\n\\begin{itemi');
  await page.getByRole('option', { name: /itemize/ }).click();
  await expect(code(page, 'main.tex')).toContainText('\\end{itemize}');
  await page.keyboard.type('\\item Voir \\ref{');
  // The other files are read on this first \ref; the labels show as soon as they are.
  await page.getByRole('option', { name: /sec:intro/ }).click();
  await expect(code(page, 'main.tex')).toContainText('\\ref{sec:intro}');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type(' et \\cite{oue');
  await expect(page.getByRole('option', { name: /ouedraogo2021/ })).toBeVisible();
  await page.keyboard.press('Escape');

  // Search in the file.
  await page.getByRole('button', { name: 'Rechercher dans le fichier' }).click();
  await expect(page.getByRole('textbox', { name: 'Rechercher', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await saved(page);

  // The former project page leads to the editor; the .bib opens from the files, with its content.
  await page.goto(`/fr/app/projects/${id}`);
  await expect(page).toHaveURL(new RegExp(`/fr/app/projects/${id}/edit`));
  await expect(page.getByRole('tablist', { name: 'Fichiers ouverts' })).toBeVisible();
  await showPane(page, 'Fichiers');
  await page.getByRole('link', { name: 'refs.bib' }).click();
  await expect(page).toHaveURL(/\/edit\?file=/);
  await expect(code(page, 'refs.bib')).toContainText('@article{ouedraogo2021');

  // Search in the whole project opens the file at the match.
  await showPane(page, 'Fichiers');
  await page.getByRole('tab', { name: 'Rechercher' }).click();
  await page.getByLabel('Rechercher dans tout le projet').fill('Nakanbé');
  await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
  await expect(page.getByText('2 résultats dans 2 fichiers.')).toBeVisible();
  await page.getByRole('button', { name: /Le bassin du/ }).click();
  await expect(code(page, 'chapitres/introduction.tex')).toBeVisible();

  await eraseAllProjects(page);
});

test('keeps changes while offline and takes a file replaced elsewhere', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await newAccount(page, 2);
  const id = await createProject(page);
  await page.goto(`/fr/app/projects/${id}/edit`);
  await expect(code(page, 'main.tex')).toContainText('\\begin{document}');
  await saved(page);

  // Network lost: the text stays in the page and is sent when the network is back.
  await context.setOffline(true);
  await typeAtEnd(page, 'main.tex', '\nHors ligne.');
  await expect(page.getByText(/Hors connexion — vos modifications restent/)).toBeVisible({
    timeout: 40_000,
  });
  await context.setOffline(false);
  await saved(page);
  await expect(page.getByText(/Hors connexion — vos modifications/)).toHaveCount(0);

  // The text reached storage: what the compilation and the search read.
  const files = (await (await page.request.get(`/api/projects/${id}`)).json()) as {
    files: { id: string; path: string }[];
  };
  const main = files.files.find((file) => file.path === 'main.tex')!;
  await expect
    .poll(async () =>
      (await page.request.get(`/api/projects/${id}/files/${main.id}/content`)).text(),
    )
    .toContain('Hors ligne.');

  // The file is replaced by an upload: the open editor takes the new text.
  const upload = await page.request.put(
    `/api/projects/${id}/files/upload?path=main.tex&replace=true`,
    {
      headers: writeHeaders(page, 'application/octet-stream'),
      data: Buffer.from('Version téléversée\n'),
    },
  );
  expect(upload.ok()).toBe(true);
  await expect(code(page, 'main.tex')).toHaveText('Version téléversée');
  await saved(page);

  await eraseAllProjects(page);
});

/**
 * Every WebSocket of the context goes through Playwright, so that the network can really be cut:
 * once cut, open sockets drop and new ones fail (the editor's and the development server's).
 */
async function cuttableSockets(context: BrowserContext) {
  let cut = false;
  const open = new Set<WebSocketRoute>();
  await context.routeWebSocket(/.*/, (ws) => {
    if (cut) {
      void ws.close({ code: 1011, reason: 'network cut' });
      return;
    }
    const server = ws.connectToServer();
    open.add(ws);
    ws.onMessage((message) => {
      if (!cut) server.send(message);
    });
    server.onMessage((message) => {
      if (!cut) ws.send(message);
    });
    ws.onClose((code, reason) => {
      open.delete(ws);
      void server.close({ code, reason });
    });
    server.onClose((code, reason) => {
      open.delete(ws);
      void ws.close({ code, reason });
    });
  });
  return {
    async cut() {
      cut = true;
      await context.setOffline(true);
      for (const ws of open) await ws.close({ code: 1011, reason: 'network cut' });
    },
    async restore() {
      cut = false;
      await context.setOffline(false);
    },
  };
}

test('stays usable through a real network cut and syncs when it comes back', async ({
  page,
  context,
}) => {
  test.skip(test.info().project.name !== 'desktop', 'Network cut: desktop only');
  test.setTimeout(240_000);
  const network = await cuttableSockets(context);
  await newAccount(page, 3);
  const id = await createProject(page);
  await page.goto(`/fr/app/projects/${id}/edit`);
  await expect(code(page, 'main.tex')).toContainText('\\begin{document}');
  await saved(page);

  // The network goes for good: sockets get nothing more, requests fail.
  await network.cut();
  await typeAtEnd(page, 'main.tex', '\nCoupure longue.');
  await expect(page.getByText('Hors connexion', { exact: true })).toBeVisible({ timeout: 40_000 });

  // A reload asked meanwhile (F5, or the development server losing its own socket) would
  // leave the browser's offline page: it is held back and the editor stays.
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.type());
    void dialog.dismiss();
  });
  await page.evaluate(() => window.location.reload());
  // Longer than the reconnection attempts of the development server's socket.
  await page.waitForTimeout(60_000);
  expect(dialogs).toContain('beforeunload');
  await expect(code(page, 'main.tex')).toContainText('Coupure longue.');
  await typeAtEnd(page, 'main.tex', '\nToujours hors ligne.');
  await expect(code(page, 'main.tex')).toContainText('Toujours hors ligne.');
  await expect(page.getByText('Hors connexion', { exact: true })).toBeVisible();

  // Back: everything typed meanwhile reaches the server and storage.
  await network.restore();
  await saved(page);
  const files = (await (await page.request.get(`/api/projects/${id}`)).json()) as {
    files: { id: string; path: string }[];
  };
  const main = files.files.find((file) => file.path === 'main.tex')!;
  await expect
    .poll(async () =>
      (await page.request.get(`/api/projects/${id}/files/${main.id}/content`)).text(),
    )
    .toMatch(/Coupure longue\.\nToujours hors ligne\./);

  await eraseAllProjects(page);
});

test('completes citations and labels of a project made from the "Toge" template', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await newAccount(page, 3);
  const templates = (await (await page.request.get('/api/templates')).json()) as {
    id: string;
    name: string;
  }[];
  const memoire = templates.find((template) => template.name === 'Toge')!;
  const response = await page.request.post('/api/projects', {
    headers: writeHeaders(page),
    data: { name: 'MémoireTest', templateId: memoire.id },
  });
  const { id } = (await response.json()) as { id: string };
  // A second bibliography in a sub-folder is read too.
  await page.request.put(`/api/projects/${id}/files/upload?path=biblio/terrain.bib`, {
    headers: writeHeaders(page, 'application/octet-stream'),
    data: Buffer.from(BIB),
  });
  // The samples have no label of their own: a chapter brings one.
  await page.request.put(`/api/projects/${id}/files/upload?path=chapitres/revue.tex`, {
    headers: writeHeaders(page, 'application/octet-stream'),
    data: Buffer.from('\\chapter{Revue}\\label{chap:revue}\n'),
  });

  await page.goto(`/fr/app/projects/${id}/edit`);
  // The first lines: on a phone, the editor only draws what is on screen.
  await expect(code(page, 'main.tex')).toContainText('Modèle « Toge »');
  const notice = page.getByRole('button', { name: 'Fermer ce message' });
  if (await notice.isVisible()) await notice.click();

  // The keys are offered as soon as the brace is typed, for every citation command.
  for (const command of ['\\cite{', '\\citep{', '\\citet{', '\\autocite{']) {
    await typeAtEnd(page, 'main.tex', `\n${command}`);
    for (const key of ['beven2012', 'nash1970', 'ouedraogo2021']) {
      await expect(page.getByRole('option', { name: new RegExp(key) })).toBeVisible();
    }
    await page.keyboard.press('Escape');
  }
  await typeAtEnd(page, 'main.tex', '\n\\ref{');
  await expect(page.getByRole('option', { name: /chap:revue/ })).toBeVisible();
  await page.getByRole('option', { name: /chap:revue/ }).click();
  await expect(code(page, 'main.tex')).toContainText('\\ref{chap:revue}');
  await saved(page);

  await eraseAllProjects(page);
});

test('the files pane folds and unfolds, by its button or Ctrl+Shift+E, and stays as chosen', async ({
  page,
}) => {
  test.skip(test.info().project.name === 'mobile', 'A drawer over the code on phones.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await newAccount(page, 8);
  const id = await createProject(page);
  // A name longer than the column: cut by an ellipsis, whole in its tooltip.
  const long = 'chapitre-2-revue-de-la-litterature-sur-le-bassin-du-nakanbe.tex';
  const upload = await page.request.put(
    `/api/projects/${id}/files/upload?path=${encodeURIComponent(long)}`,
    { headers: writeHeaders(page, 'application/octet-stream'), data: Buffer.from('% Revue\n') },
  );
  expect(upload.ok()).toBe(true);
  await page.goto(`/fr/app/projects/${id}/edit`);
  await expect(code(page, 'main.tex')).toContainText('\\begin{document}');

  const files = page.locator('#editor-pane-files');
  const name = page.getByRole('link', { name: long });
  await name.hover();
  await expect(name).toHaveAttribute('title', long);
  await page.getByRole('link', { name: 'main.tex' }).hover();
  await expect(page.getByRole('link', { name: 'main.tex' })).not.toHaveAttribute('title');

  const hide = page.getByRole('button', { name: 'Masquer les fichiers' });
  const show = page.getByRole('button', { name: 'Afficher les fichiers' });
  await expect(hide).toHaveAttribute('aria-expanded', 'true');
  await expect(hide).toHaveAttribute('aria-controls', 'editor-pane-files');
  const codeWidth = async () => (await page.locator('#editor-pane-code').boundingBox())!.width;
  const unfolded = await codeWidth();
  await hide.click();
  await expect(files).toBeHidden();
  await expect(show).toBeVisible();
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await expect(show).toHaveAttribute('aria-controls', 'editor-pane-files');
  expect(await codeWidth()).toBeGreaterThan(unfolded + 150);

  // Remembered in this browser.
  await page.reload();
  await expect(code(page, 'main.tex')).toContainText('\\begin{document}');
  await expect(files).toBeHidden();
  await show.focus();
  await page.keyboard.press('Enter');
  await expect(files).toBeVisible();
  await expect(hide).toBeVisible();
  await page.reload();
  await expect(code(page, 'main.tex')).toContainText('\\begin{document}');
  await expect(files).toBeVisible();

  // The shortcut, from the code too (Ctrl+B stays the bold of the code).
  await code(page, 'main.tex').click();
  await page.keyboard.press('Control+Shift+E');
  await expect(files).toBeHidden();
  await page.keyboard.press('Control+Shift+E');
  await expect(files).toBeVisible();

  await eraseAllProjects(page);
});

test('on phones and tablets, the files open as a drawer over the code', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'Wide screens show the files beside the code.');
  await newAccount(page, 8);
  const id = await createProject(page);
  await page.goto(`/fr/app/projects/${id}/edit`);
  await expect(code(page, 'main.tex')).toContainText('\\begin{document}');
  const files = page.locator('#editor-pane-files');
  await expect(files).toBeHidden();

  await showPane(page, 'Fichiers');
  await expect(files).toBeVisible();
  // Over the code, which stays behind it.
  await expect(page.locator('#editor-pane-code')).toBeVisible();
  const hide = page.getByRole('button', { name: 'Masquer les fichiers' });
  await expect(hide).toHaveAttribute('aria-expanded', 'true');
  await hide.click();
  await expect(files).toBeHidden();

  // Choosing a file closes the drawer on it.
  await showPane(page, 'Fichiers');
  await page.getByRole('link', { name: 'refs.bib' }).click();
  await expect(files).toBeHidden();
  await expect(code(page, 'refs.bib')).toContainText('ouedraogo2021');

  await eraseAllProjects(page);
});

test('files, code and PDF share the width and keep the size chosen', async ({ page }) => {
  test.skip(test.info().project.name === 'mobile', 'One pane at a time on phones.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await newAccount(page, 4);
  const id = await createProject(page);
  await page.goto(`/fr/app/projects/${id}/edit`);
  await expect(code(page, 'main.tex')).toContainText('\\begin{document}');

  const width = async (pane: string) =>
    (await page.locator(`#editor-pane-${pane}`).boundingBox())!.width;
  const total = (await width('files')) + (await width('code')) + (await width('pdf'));
  // About 20 % / 45 % / 35 %.
  expect((await width('files')) / total).toBeCloseTo(0.2, 1);
  expect((await width('code')) / total).toBeCloseTo(0.45, 1);
  expect((await width('pdf')) / total).toBeCloseTo(0.35, 1);

  // Nothing of the files column is cut on its left edge.
  const files = page.locator('#editor-pane-files');
  const left = (await files.boundingBox())!.x;
  await page.getByRole('button', { name: 'Importer des fichiers' }).focus();
  expect(
    (await page.getByRole('button', { name: 'Importer des fichiers' }).boundingBox())!.x,
  ).toBeGreaterThan(left);
  expect((await page.getByRole('tab', { name: 'Fichiers' }).boundingBox())!.x).toBeGreaterThan(
    left,
  );

  // Drag the splitter between files and code.
  const splitter = page.getByRole('separator', { name: 'Redimensionner la zone des fichiers' });
  const box = (await splitter.boundingBox())!;
  const before = await width('files');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  expect(await width('files')).toBeGreaterThan(before + 100);

  // The keyboard widens the PDF.
  const pdfSplitter = page.getByRole('separator', { name: 'Redimensionner la zone du PDF' });
  const pdfBefore = await width('pdf');
  await pdfSplitter.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  expect(await width('pdf')).toBeGreaterThan(pdfBefore + 40);

  // The widths are remembered.
  const chosen = { files: await width('files'), pdf: await width('pdf') };
  await page.reload();
  await expect(code(page, 'main.tex')).toContainText('\\begin{document}');
  expect(await width('files')).toBeCloseTo(chosen.files, -1);
  expect(await width('pdf')).toBeCloseTo(chosen.pdf, -1);

  await eraseAllProjects(page);
});
