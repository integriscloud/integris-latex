import { expect, test } from '@playwright/test';
import { closeHelpers, deleteTestUsers, hydrated, signUp, testPhone } from './auth-helpers';

test.describe('visitor whose browser language is not supported', () => {
  // The test browser defaults to en-US, which would open the English page.
  test.use({ locale: 'de-DE' });

  test('home page is in French by default', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/fr$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Votre document en LaTeX, sans rien installer.',
    );
  });
});

test('an up-to-date browser never sees the outdated-browser banner', async ({ page }) => {
  await page.goto('/fr');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Navigateur trop ancien.')).toBeHidden();
});

test.describe('visitor with Opera Mini', () => {
  test.use({
    userAgent:
      'Opera/9.80 (Android; Opera Mini/7.6.40234/191.308; U; fr) Presto/2.12.423 Version/12.16',
  });

  test('sees a banner advising Chrome or Firefox, and the page still works', async ({ page }) => {
    await page.goto('/fr');
    await expect(page.getByText('Navigateur trop ancien.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Google Chrome' })).toHaveAttribute(
      'href',
      'https://www.google.com/intl/fr/chrome/',
    );
    await expect(page.getByRole('link', { name: 'Mozilla Firefox' })).toBeVisible();
    // Advice only: the public page stays usable.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Votre document en LaTeX, sans rien installer.',
    );
    await page.goto('/en');
    await expect(page.getByText('Outdated browser.')).toBeVisible();
  });
});

test('language switcher opens the English home page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/fr');
  await page.getByRole('link', { name: 'English' }).first().click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Your document in LaTeX, nothing to install.',
  );
});

test('pricing shows the plans served by the API', async ({ page, request }) => {
  const plans = (await (await request.get('http://127.0.0.1:4000/api/plans')).json()) as {
    nameEn: string;
  }[];
  await page.goto('/en#pricing');
  const pricing = page.locator('#pricing');
  for (const plan of plans) {
    await expect(pricing.getByRole('heading', { level: 3, name: plan.nameEn })).toBeVisible();
  }
  await pricing.getByRole('button', { name: 'Monthly' }).click();
  await expect(pricing.getByRole('button', { name: 'Monthly' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('the main button follows the beta mode: request access, or start for free', async ({
  page,
  request,
}) => {
  const { betaMode } = (await (
    await request.get('http://127.0.0.1:4000/api/auth/config')
  ).json()) as {
    betaMode: string;
  };
  await page.goto('/fr');
  // The beta banner shows once the page reacts and moves the hero: wait for it.
  await hydrated(page);
  const hero = page.locator('[data-hero]');
  if (betaMode === 'closed') {
    // Closed beta: the waiting list first, the sign-up form for those who have a code.
    await expect(hero.getByRole('link', { name: 'Commencer gratuitement' })).toHaveCount(0);
    await hero.getByRole('link', { name: "J'ai un code d'invitation" }).click();
    await expect(page).toHaveURL(/\/fr\/signup$/);
    await page.goto('/fr');
    await hydrated(page);
    await page.locator('[data-hero]').getByRole('link', { name: 'Demander un accès' }).click();
    await expect(page).toHaveURL(/\/fr\/waitlist$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demander un accès');
  } else {
    await expect(hero.getByRole('link', { name: 'Demander un accès' })).toHaveCount(0);
    await hero.getByRole('link', { name: 'Commencer gratuitement' }).click();
    await expect(page).toHaveURL(/\/fr\/signup$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Créer un compte');
  }
});

test('every section is there, the anchors of the header lead to them', async ({ page }) => {
  await page.goto('/fr');
  for (const [id, title] of [
    ['documents', 'Un vrai modèle pour chaque document.'],
    ['features', 'Fini le mémoire qui part dans tous les sens.'],
    ['cv', 'Votre CV et votre lettre de motivation, prêts en quelques minutes.'],
    ['how', 'Quatre étapes, du modèle au PDF.'],
    ['supervision', 'Pensé pour la relation étudiant–encadreur.'],
    ['pricing', "Commencez gratuitement, passez à l'offre qui vous va."],
    ['faq', 'Vos questions, nos réponses.'],
  ] as const) {
    await expect(page.locator(`#${id}`).getByRole('heading', { level: 2 })).toHaveText(title);
  }
  // Real screenshots of the app, with fixed dimensions, fetched only near the screen.
  const shots = page.locator('#how img');
  await expect(shots).toHaveCount(4);
  for (const shot of await shots.all()) {
    await expect(shot).toHaveAttribute('width', '1200');
    await expect(shot).toHaveAttribute('height', '750');
    expect(await shot.getAttribute('alt')).toBeTruthy();
  }
  // The number of templates is the one of the gallery (database), never written in the page.
  const gallery = (await (await page.request.get('/api/gallery')).json()) as unknown[];
  await expect(page.locator('#highlights')).toContainText(`${gallery.length}`);
  // A question opens on a tap.
  await page.getByText('Mon ordinateur est ancien, ça marche ?').click();
  await expect(page.getByText('tout est compilé sur nos serveurs', { exact: false })).toBeVisible();

  // "Voir comment ça marche" glides to the steps; the header stays at the top, now scrolled.
  await hydrated(page);
  await page.locator('[data-hero]').getByRole('link', { name: 'Voir comment ça marche' }).click();
  await expect(page).toHaveURL(/#how$/);
  await expect(
    page.getByRole('heading', { name: 'Quatre étapes, du modèle au PDF.' }),
  ).toBeInViewport();
  const header = page.locator('[data-site-header]');
  await expect(header).toHaveAttribute('data-scrolled', '');
  expect((await header.boundingBox())!.y).toBeLessThanOrEqual(1);
});

test('the hero shows the whole path, from the gallery to the PDF, with content at once', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/fr');
  const demo = page.getByRole('img', { name: /Démonstration : dans la galerie de modèles/ });
  await expect(demo).toBeVisible();
  // The first picture already holds the real thumbnails of the gallery (server HTML).
  expect(await demo.locator('img').count()).toBeGreaterThanOrEqual(6);
  // The wizard, screen after screen: a real question answered with fictional data, two
  // experiences added, the skills, then the compiled PDF.
  await expect(demo.getByText('Alex DÉMO').first()).toBeVisible({ timeout: 15_000 });
  await expect(demo.getByText('Étape 5 sur 11')).toBeVisible({ timeout: 15_000 });
  await expect(demo.getByText('Assistant de projet')).toBeVisible({ timeout: 15_000 });
  await expect(demo.getByText('Étape 7 sur 11')).toBeVisible({ timeout: 15_000 });
  await expect(demo.getByText(/Compilation réussie/)).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(() => demo.locator('canvas').evaluate((node) => (node as HTMLCanvasElement).width))
    .toBeGreaterThan(0);

  // "Reduce motion": the compiled CV, still.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en');
  const still = page.getByRole('img', { name: /Demonstration: in the template gallery/ });
  await expect(still.getByText(/Compiled in/)).toBeVisible();
});

test('the gallery of documents: hover, click, keyboard, and it moves on by itself', async ({
  page,
}) => {
  test.skip(test.info().project.name === 'mobile', 'computers: the tabs');
  test.setTimeout(60_000);
  await page.goto('/fr');
  const section = page.locator('#documents');
  await section.scrollIntoViewIfNeeded();
  await hydrated(page);
  const tabs = section.getByRole('tab');
  await expect(tabs).toHaveText([
    /^Mémoire/,
    /^Thèse/,
    /^Rapport de stage/,
    /^CV/,
    /^Lettre de motivation/,
    /^Article/,
    /^Présentation/,
  ]);
  // Hover chooses a type: its card plays and offers its template.
  await section.getByRole('tab', { name: /^CV/ }).hover();
  await expect(section.getByRole('tab', { name: /^CV/ })).toHaveAttribute('aria-selected', 'true');
  const panel = section.getByRole('tabpanel', { name: /^CV/ });
  await expect(panel.getByText('Nom complet')).toBeVisible();
  const gallery = (await (await page.request.get('/api/gallery')).json()) as {
    id: string;
    name: string;
  }[];
  const seve = gallery.find((template) => template.name === 'Sève')!;
  await expect(panel.getByRole('link', { name: 'Utiliser ce modèle' })).toHaveAttribute(
    'href',
    `/fr/templates/${seve.id}`,
  );
  await expect(panel.locator('img').first()).toBeVisible();
  // Click and keyboard (arrows move along the tabs).
  await section.getByRole('tab', { name: /^Thèse/ }).click();
  await expect(section.getByRole('tab', { name: /^Thèse/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(section.getByRole('tab', { name: /^Rapport de stage/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(section.getByRole('tab', { name: /^Rapport de stage/ })).toBeFocused();
  // Left alone (pointer and focus elsewhere), it moves to the next type after a few seconds.
  await page.locator('#features').click({ position: { x: 5, y: 5 } });
  await page.mouse.move(5, 5);
  await expect(section.getByRole('tab', { name: /^CV/ })).toHaveAttribute('aria-selected', 'true', {
    timeout: 9_000,
  });
});

test('the gallery of documents on a phone: cards slide, the centred one plays', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'mobile', 'phones: the cards');
  await page.goto('/fr');
  const section = page.locator('#documents');
  await section.scrollIntoViewIfNeeded();
  await hydrated(page);
  await expect(section.getByRole('tab').first()).toBeHidden();
  const track = section.getByRole('group', { name: 'Types de documents' });
  await track.evaluate((node) => node.scrollTo({ left: node.scrollWidth, behavior: 'instant' }));
  const last = section.getByRole('tabpanel', { name: /^Présentation/ });
  await expect(last).toHaveAttribute('data-active');
  await expect(last.getByRole('link', { name: 'Utiliser ce modèle' })).toBeVisible();
  // The page never scrolls sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});

test('the CV and cover letter section plays both, and leads to the CV', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const { betaMode } = (await (
    await request.get('http://127.0.0.1:4000/api/auth/config')
  ).json()) as {
    betaMode: string;
  };
  await page.goto('/fr');
  const section = page.locator('#cv');
  await section.scrollIntoViewIfNeeded();
  // The CV's wizard, step by step: experiences added one by one, then the letter's.
  await expect(section.getByText('Étape 5 sur 11')).toBeVisible({ timeout: 15_000 });
  await expect(section.getByText('Assistant de projet')).toBeVisible({ timeout: 15_000 });
  await expect(section.getByText('Étape 3 sur 8')).toBeVisible({ timeout: 30_000 });
  await expect(section.getByText('Entreprise ou organisme')).toBeVisible();
  await expect(section.getByRole('link', { name: 'Créer mon CV' })).toHaveAttribute(
    'href',
    betaMode === 'closed' ? '/fr/waitlist' : '/fr/signup',
  );
});

test('supervision: the timeline moves forward while scrolling, to the locked version', async ({
  page,
}) => {
  await page.goto('/fr');
  const section = page.locator('#supervision');
  await section.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 600);
  const timeline = section.getByRole('list', { name: "Les étapes d'une soumission" });
  await expect(timeline).toHaveText(/Soumis.*En relecture.*Retours envoyés.*Corrigé.*Validé/);
  await expect(
    section.getByText('Version validée : les fichiers soumis sont verrouillés.'),
  ).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    section.getByText('Précisez les stations et la part des données manquantes.'),
  ).toBeVisible();
});

test('"reduce motion": every section shows at once, nothing waits to appear', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/fr');
  await hydrated(page);
  await expect(page.locator('[data-reveal="pending"]')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'on');
  // Without motion, the gallery shows every result and writes its steps out.
  await expect(
    page.getByText('Répondez à quelques questions : titre, auteur, établissement.'),
  ).toBeVisible();
});

test('search engines and sharing: title, description, languages, card and data', async ({
  page,
  request,
}) => {
  for (const [locale, title] of [
    ['fr', 'Integris LaTeX — votre document en LaTeX, sans rien installer'],
    ['en', 'Integris LaTeX — your document in LaTeX, nothing to install'],
  ] as const) {
    await page.goto(`/${locale}`);
    await expect(page).toHaveTitle(title);
    const meta = (selector: string) => page.locator(selector).first().getAttribute('content');
    expect(await meta('meta[name="description"]')).toBeTruthy();
    const origin = new URL(page.url()).origin;
    await expect(page.locator('link[rel="alternate"][hreflang="fr"]')).toHaveAttribute(
      'href',
      `${origin}/fr`,
    );
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute(
      'href',
      `${origin}/en`,
    );
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
      'href',
      `${origin}/fr`,
    );
    const image = await meta('meta[property="og:image"]');
    expect(image).toBe(`${origin}/og/home-${locale}.png`);
    const card = await request.get(new URL(image!).pathname);
    expect(card.headers()['content-type']).toBe('image/png');
    expect(await meta('meta[name="twitter:card"]')).toBe('summary_large_image');

    // Structured data: the product and its plans, at the prices of the Plan table.
    const data = JSON.parse(
      (await page.locator('script[type="application/ld+json"]').textContent())!,
    ) as { '@type': string; offers: { price: number; priceCurrency: string }[] };
    expect(data['@type']).toBe('SoftwareApplication');
    const plans = (await (await request.get('http://127.0.0.1:4000/api/plans')).json()) as {
      priceMonthlyXof: number;
    }[];
    expect(data.offers.map((offer) => offer.price)).toEqual(
      plans.map((plan) => plan.priceMonthlyXof),
    );
    expect(data.offers.every((offer) => offer.priceCurrency === 'XOF')).toBe(true);
  }
});

test('signed in, the header of the public pages leads to the projects and signs out', async ({
  page,
}) => {
  const phone = testPhone(test.info().project.name, 98);
  try {
    await signUp(page, phone);
    for (const path of ['/fr', '/fr/templates']) {
      await page.goto(path);
      const header = page.getByRole('banner');
      const hidden = { includeHidden: true };
      await expect(header.getByRole('link', { name: 'Se connecter', ...hidden })).toHaveCount(0);
      await expect(header.getByRole('link', { name: 'Créer un compte', ...hidden })).toHaveCount(0);
      // Below 600 px, the actions are inside the menu (opened once the beta banner is in place).
      await hydrated(page);
      const menu = page.getByLabel('Ouvrir le menu');
      if (await menu.isVisible()) await menu.click();
      await expect(header.getByRole('link', { name: 'Mes projets' })).toBeVisible();
      await expect(header.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
    }
    await page.getByRole('banner').getByRole('link', { name: 'Mes projets' }).first().click();
    await expect(page).toHaveURL(/\/fr\/app/);
    await page.goto('/en');
    await hydrated(page);
    const menu = page.getByLabel('Open the menu');
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('banner').getByRole('button', { name: 'Log out' }).click();
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Log in' }).first(),
    ).toBeAttached();
    await expect(page).toHaveURL(/\/en$/);
  } finally {
    await deleteTestUsers([phone.e164]);
    await closeHelpers();
  }
});
