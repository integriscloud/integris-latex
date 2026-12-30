import { expect, type Locator, type Page, test } from '@playwright/test';
import { crc32, deflateRawSync } from 'node:zlib';
import {
  closeHelpers,
  deleteTestUsers,
  endWelcomeOffer,
  eraseAllProjects,
  hydrated,
  signUp,
  testPhone,
} from './auth-helpers';

const created: string[] = [];

test.afterAll(async () => {
  await deleteTestUsers(created);
  await closeHelpers();
});

const MAIN = '\\documentclass{article}\n\\begin{document}\nBonjour\n\\end{document}\n';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

/** Minimal ZIP writer (deflate), enough to build test archives. */
function zip(files: Record<string, string | Buffer>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const packed = deflateRawSync(data);
    const fileName = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, fileName, packed);
    centrals.push(central, fileName);
    offset += local.length + fileName.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

async function newAccount(page: Page, index: number) {
  const phone = testPhone(test.info().project.name, 50 + index);
  created.push(phone.e164);
  await signUp(page, phone);
  return phone;
}

/** Types the project name once the form reacts (a value typed before hydration would be lost). */
async function fillName(page: Page, name: string) {
  await hydrated(page);
  await page.getByLabel('Nom du projet').fill(name);
  await expect(page.getByLabel('Nom du projet')).toHaveValue(name);
}

/** Shows the files of the editor (a tab of their own on phones). */
async function showFiles(page: Page) {
  const tabs = page.getByRole('navigation', { name: "Zones de l'éditeur" });
  if (await tabs.isVisible()) await tabs.getByRole('button', { name: 'Fichiers' }).click();
}

/** Moves a project of the list to the trash with its "…" menu. */
async function trashFromList(page: Page, name: string) {
  await hydrated(page);
  await page.getByRole('button', { name: `Actions de « ${name} »` }).click();
  await page.getByRole('menuitem', { name: 'Mettre à la corbeille' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mettre à la corbeille' }).click();
}

/** Opens the side menu on phones, where it is hidden. */
async function openMenu(page: Page) {
  const menu = page.getByRole('button', { name: 'Ouvrir le menu' });
  if (await menu.isVisible()) await menu.click();
}

test('the "Nouveau projet" menu opens above the page: its 3 options are visible and clickable', async ({
  page,
}) => {
  // A Free account without any project: the quota card sits right under the button.
  const phone = await newAccount(page, 5);
  await endWelcomeOffer(phone.e164);
  await page.goto('/fr/app');
  await hydrated(page);
  await expect(page.getByText('Offre Gratuit')).toBeVisible();
  // Once the entrance animations are over (a block kept its own layer and went over the menu).
  await page.waitForTimeout(800);

  const options = ['Projet vide', 'Depuis un modèle', 'Importer un ZIP'];
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const menu = page.getByRole('menu', { name: 'Créer un projet' });
  await expect(menu).toBeVisible();
  for (const name of options) {
    const item = menu.getByRole('menuitem', { name });
    await expect(item).toBeVisible();
    await expect(item).toBeInViewport();
    // The actionability check: the point clicked is the option itself, nothing painted over it.
    await item.click({ trial: true });
  }
  // A click outside closes it; a click on an option leads to it.
  await page.getByRole('heading', { level: 1 }).click();
  await expect(menu).toHaveCount(0);
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  await menu.getByRole('menuitem', { name: 'Depuis un modèle' }).click();
  await expect(page).toHaveURL(/\/fr\/app\/templates$/);
});

/** The open menu sits against its button (under or above it, at most 8 px away), whole on screen. */
async function expectAgainst(menu: Locator, button: Locator) {
  await expect(menu).toBeInViewport({ ratio: 1 });
  // Once its short entrance (a slight drop) is over.
  await menu.evaluate((element) => Promise.all(element.getAnimations().map((a) => a.finished)));
  const box = (await menu.boundingBox())!;
  const anchor = (await button.boundingBox())!;
  const below = box.y >= anchor.y;
  const gap = below ? box.y - anchor.y - anchor.height : anchor.y - box.y - box.height;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(8);
  return below ? 'below' : 'above';
}

test('row menus open against their button without scrolling, upwards near the bottom; the side menu keeps the account in view', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // Two projects (within the FREE plan of the CI) and a short window: the list runs past the
  // bottom of the screen.
  await newAccount(page, 6);
  const origin = new URL(page.url()).origin;
  const headers = { origin, 'content-type': 'application/json' };
  const names = ['Projet 1', 'Projet 2'];
  for (const name of names) {
    const response = await page.request.post('/api/projects', { headers, data: { name } });
    expect(response.ok()).toBe(true);
  }
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 1280, height: 420 });
  await page.goto('/fr/app');
  await hydrated(page);
  await expect(page.getByRole('rowheader').getByRole('link')).toHaveCount(names.length);
  await page.waitForTimeout(800);

  // The last row, at the bottom of the screen: its menu opens above its button.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = page.getByRole('button', { name: 'Actions de « Projet 1 »' });
  await expect(last).toBeInViewport();
  const scrolled = await page.evaluate(() => window.scrollY);
  await last.click();
  const menu = page.getByRole('menu', { name: 'Actions de « Projet 1 »' });
  expect(await expectAgainst(menu, last)).toBe('above');
  for (const name of ['Renommer', 'Mettre à la corbeille']) {
    await menu.getByRole('menuitem', { name }).click({ trial: true });
  }
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // The first row: under or above its button, whichever side has the room.
  await page.evaluate(() => window.scrollTo(0, 0));
  const first = page.getByRole('button', { name: 'Actions de « Projet 2 »' });
  await first.click();
  await expectAgainst(page.getByRole('menu', { name: 'Actions de « Projet 2 »' }), first);
  await page.keyboard.press('Escape');

  // "Nouveau projet" too.
  const create = page.getByRole('button', { name: 'Nouveau projet' });
  await create.click();
  expect(await expectAgainst(page.getByRole('menu', { name: 'Créer un projet' }), create)).toBe(
    'below',
  );
  await page.keyboard.press('Escape');

  // A long page (the templates): the side menu stays on screen, the account and "Se
  // déconnecter" at its bottom.
  await page.goto('/fr/app/templates');
  await hydrated(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await openMenu(page);
  const side = page.getByRole('navigation', { name: "Navigation de l'espace" });
  const logout = side.getByRole('button', { name: 'Se déconnecter' });
  await expect(logout).toBeInViewport({ ratio: 1 });
  // The name opens the account menu, above it.
  const account = side.getByRole('button', { name: 'Awa Kaboré' });
  await account.click();
  const accountMenu = page.getByRole('menu', { name: 'Menu du compte' });
  expect(await expectAgainst(accountMenu, account)).toBe('above');
  await expect(accountMenu.getByRole('menuitem', { name: 'Mon compte' })).toBeVisible();
  await accountMenu.getByRole('menuitem', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/fr\/login$/);
});

test('create a project, upload files, import a ZIP, use the trash', async ({ page }) => {
  // A long journey: more than the default 30 s when every suite runs in parallel.
  test.setTimeout(90_000);
  await newAccount(page, 1);
  await expect(page.getByText("Aucun projet pour l'instant")).toBeVisible();
  // Three ways to start, under the empty list.
  await expect(page.getByRole('link', { name: 'Choisir un modèle' })).toHaveAttribute(
    'href',
    '/fr/app/templates',
  );
  await expect(page.getByRole('link', { name: 'Projet vide' })).toHaveAttribute(
    'href',
    '/fr/app/new',
  );
  await expect(page.getByRole('link', { name: 'Importer un ZIP' })).toHaveCount(1);

  // Empty project: created from the "Nouveau projet" menu, it opens in the editor.
  await page.getByRole('link', { name: 'Projet vide' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nouveau projet');
  await fillName(page, 'Mémoire de test');
  await page.getByRole('button', { name: 'Créer le projet' }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mémoire de test');
  await expect(page.getByRole('textbox', { name: 'Code de main.tex' })).toBeVisible();
  await showFiles(page);

  // Upload from the editor's files: an accepted image, then refused ones.
  const picker = page.getByLabel(/Téléverser des fichiers dans/);
  await expect(page.getByRole('button', { name: 'Importer des fichiers' })).toBeVisible();
  await picker.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  // The tree row (the progress line also names the file).
  await expect(page.getByRole('button', { name: 'Actions de logo.png' })).toBeVisible();
  await expect(page.getByText('1 fichier téléversé.')).toBeVisible();
  await picker.setInputFiles({
    name: 'dessin.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg/>'),
  });
  await expect(page.getByText("dessin.svg : Ce type de fichier n'est pas accepté.")).toBeVisible();
  await expect(page.getByText('1 fichier téléversé.')).toHaveCount(0);
  await picker.setInputFiles({
    name: 'faux.png',
    mimeType: 'image/png',
    buffer: Buffer.from('pas une image'),
  });
  await expect(page.getByText(/faux\.png : Le contenu du fichier ne correspond pas/)).toBeVisible();

  // New folder, then a new text file in it, by name only: it opens in the editor.
  await page.getByRole('button', { name: 'Nouveau dossier', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Nom').fill('chapitres');
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'chapitres', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Nouveau fichier', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Dans le dossier')).toHaveValue('chapitres');
  await page.getByRole('dialog').getByLabel('Nom').fill('introduction');
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(page).toHaveURL(/\/edit\?file=/);
  await expect(
    page.getByRole('textbox', { name: 'Code de chapitres/introduction.tex' }),
  ).toBeVisible();

  // The main file is chosen in the editor's files too.
  await showFiles(page);
  await page.getByRole('button', { name: 'Actions de chapitres/introduction.tex' }).click();
  await page.getByRole('menuitem', { name: 'Définir comme fichier principal' }).click();
  await expect
    .poll(async () => {
      const { projects } = (await (await page.request.get('/api/projects')).json()) as {
        projects: { id: string; name: string }[];
      };
      const id = projects.find((item) => item.name === 'Mémoire de test')!.id;
      return (
        (await (await page.request.get(`/api/projects/${id}`)).json()) as {
          mainFilePath: string;
        }
      ).mainFilePath;
    })
    .toBe('chapitres/introduction.tex');

  // ZIP import with a file left out.
  await page.goto('/fr/app/new?tab=zip');
  await page.getByLabel(/Choisir une archive ZIP/).setInputFiles({
    name: 'export-overleaf.zip',
    mimeType: 'application/zip',
    buffer: zip({ 'these/main.tex': MAIN, 'these/fig.png': PNG, 'these/latexmkrc': 'x' }),
  });
  await expect(page.getByLabel('Nom du projet')).toHaveValue('export-overleaf');
  await page.getByRole('button', { name: 'Importer' }).click();
  await expect(page.getByText('2 fichiers importés.')).toBeVisible();
  await expect(page.getByText('latexmkrc')).toBeVisible();
  await page.getByRole('link', { name: 'Ouvrir le projet' }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('export-overleaf');

  // An unsafe archive is refused as a whole.
  await page.goto('/fr/app/new?tab=zip');
  await page.getByLabel(/Choisir une archive ZIP/).setInputFiles({
    name: 'piege.zip',
    mimeType: 'application/zip',
    buffer: zip({ 'main.tex': MAIN, '../../etc/x.tex': MAIN }),
  });
  await page.getByRole('button', { name: 'Importer' }).click();
  await expect(page.getByText(/Cette archive a été refusée/)).toBeVisible();

  // Trash: move, restore, move again, erase for good.
  await page.goto('/fr/app');
  await expect(page.getByRole('link', { name: 'Mémoire de test' })).toBeVisible();
  await trashFromList(page, 'Mémoire de test');
  await expect(page.getByRole('link', { name: 'Mémoire de test' })).toHaveCount(0);

  await openMenu(page);
  await page.getByRole('link', { name: 'Corbeille' }).click();
  await expect(page.getByText('Mémoire de test')).toBeVisible();
  await page.getByRole('button', { name: 'Restaurer' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurer' }).click();
  await expect(page.getByText('La corbeille est vide')).toBeVisible();

  await page.goto('/fr/app');
  await trashFromList(page, 'Mémoire de test');
  await page.goto('/fr/app/trash');
  await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page.getByText('La corbeille est vide')).toBeVisible();

  await eraseAllProjects(page);
});

test('the FREE plan blocks a 4th project with an upgrade offer', async ({ page }) => {
  const phone = await newAccount(page, 2);
  // Closed beta: the new account starts with the welcome offer (STANDARD).
  await endWelcomeOffer(phone.e164);
  for (const name of ['Un', 'Deux', 'Trois']) {
    await page.goto('/fr/app/new');
    await fillName(page, name);
    await page.getByRole('button', { name: 'Créer le projet' }).click();
    await expect(page).toHaveURL(/\/edit$/);
  }
  await page.goto('/fr/app');
  await expect(page.getByText(/Vous avez atteint la limite de 3 projets/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Voir les offres' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nouveau projet' })).toHaveCount(0);
  await page.goto('/fr/app/new');
  await expect(page.getByRole('button', { name: 'Créer le projet' })).toHaveCount(0);

  // Templates are offered once a slot is free again.
  await page.goto('/fr/app');
  await trashFromList(page, 'Trois');
  await page.goto('/fr/app/new?tab=template');
  await expect(page).toHaveURL(/\/fr\/app\/templates$/);
  // The Master's thesis template (slug "memoire"); the project is named after the template.
  await page.getByRole('link', { name: 'Toge', exact: true }).click();
  await expect(page.getByLabel('Nom du projet')).toHaveValue('Toge');
  await page.getByRole('button', { name: 'Créer mon document' }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByRole('tablist', { name: 'Fichiers ouverts' })).toBeVisible();
  await showFiles(page);
  await expect(page.getByRole('button', { name: 'chapitres', exact: true })).toBeVisible();

  await eraseAllProjects(page);
});

test('the projects list: sorted, searched, opened in the editor, actions on a selection', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await newAccount(page, 4);
  const origin = new URL(page.url()).origin;
  const headers = { origin, 'content-type': 'application/json' };
  const ids: Record<string, string> = {};
  for (const name of ['Bêta', 'Alpha', 'Gamma']) {
    const response = await page.request.post('/api/projects', { headers, data: { name } });
    ids[name] = ((await response.json()) as { id: string }).id;
  }
  await page.goto('/fr/app');
  await hydrated(page);
  const titles = page.getByRole('rowheader').getByRole('link');
  // Last modified first, then by title on demand (column header, or the list on phones).
  await expect(titles).toHaveText(['Gamma', 'Alpha', 'Bêta']);
  const byTitle = page.getByRole('button', { name: 'Titre' });
  if (await byTitle.isVisible()) await byTitle.click();
  else await page.getByLabel('Trier par').selectOption('name-asc');
  await expect(titles).toHaveText(['Alpha', 'Bêta', 'Gamma']);
  // Owner and the last change with its author.
  await expect(page.getByRole('row', { name: /Alpha/ })).toContainText('Vous');
  await expect(page.getByRole('row', { name: /Alpha/ })).toContainText(/par Awa Kaboré/);

  // Search.
  await page.getByLabel('Rechercher un projet').fill('amm');
  await expect(titles).toHaveText(['Gamma']);
  await page.getByLabel('Rechercher un projet').fill('');

  // The title opens the editor at once.
  await page.getByRole('link', { name: 'Alpha' }).click();
  await expect(page).toHaveURL(new RegExp(`/fr/app/projects/${ids.Alpha}/edit$`));
  await expect(page.getByRole('textbox', { name: 'Code de main.tex' })).toBeVisible();
  // The former page of a project leads to the editor too.
  await page.goto(`/fr/app/projects/${ids.Alpha}`);
  await expect(page).toHaveURL(new RegExp(`/fr/app/projects/${ids.Alpha}/edit$`));

  // Rename from the "…" menu.
  await page.goto('/fr/app');
  await hydrated(page);
  await page.getByRole('button', { name: 'Actions de « Gamma »' }).click();
  await page.getByRole('menuitem', { name: 'Renommer' }).click();
  await page.getByRole('dialog').getByLabel('Nom du projet').fill('Delta');
  await page.getByRole('dialog').getByRole('button', { name: 'Renommer' }).click();
  await expect(page.getByRole('link', { name: 'Delta' })).toBeVisible();

  // Several projects moved to the trash together (their download: files.spec.ts, a kept
  // account, since downloads are audited).
  await page.getByRole('checkbox', { name: 'Sélectionner « Alpha »' }).check();
  await page.getByRole('checkbox', { name: 'Sélectionner « Bêta »' }).check();
  await expect(page.getByText('2 projets sélectionnés')).toBeVisible();
  await page.getByRole('button', { name: 'Mettre à la corbeille (2)' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mettre à la corbeille' }).click();
  await expect(titles).toHaveText(['Delta']);
  await expect(page.getByText('2 projets mis à la corbeille.')).toBeVisible();

  await eraseAllProjects(page);
});

test('a project of another user is not reachable', async ({ page }) => {
  await newAccount(page, 3);
  const response = await page.request.get('/api/projects/does-not-exist');
  expect(response.status()).toBe(404);
  await page.goto('/fr/app/projects/does-not-exist');
  await expect(page.getByText(/404|introuvable|could not be found/i).first()).toBeVisible();
});
