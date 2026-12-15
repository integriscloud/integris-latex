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
      'Votre mémoire en LaTeX, sans rien installer.',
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
      'Votre mémoire en LaTeX, sans rien installer.',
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
    'Your thesis in LaTeX, nothing to install.',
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
    ['features', 'Fini le mémoire qui part dans tous les sens.'],
    ['how', 'Quatre étapes, du modèle au PDF.'],
    ['supervision', 'Pensé pour la relation étudiant–encadreur.'],
    ['pricing', "Commencez gratuitement, passez à l'offre qui vous va."],
    ['faq', 'Vos questions, nos réponses.'],
  ] as const) {
    await expect(page.locator(`#${id}`).getByRole('heading', { level: 2 })).toHaveText(title);
  }
  // Real screenshots of the app, with fixed dimensions, loaded only near the screen.
  const shots = page.locator('#how img');
  await expect(shots).toHaveCount(4);
  for (const shot of await shots.all()) {
    await expect(shot).toHaveAttribute('loading', 'lazy');
    await expect(shot).toHaveAttribute('width', '1200');
    await expect(shot).toHaveAttribute('height', '750');
    expect(await shot.getAttribute('alt')).toBeTruthy();
  }
  // The number of templates is the one of the gallery (database), never written in the page.
  const gallery = (await (await page.request.get('/api/gallery')).json()) as unknown[];
  await expect(page.locator('#highlights')).toContainText(`${gallery.length}`);
  // The statuses of a submission, in order.
  await expect(page.getByRole('list', { name: "Les étapes d'une soumission" })).toHaveText(
    /Soumis.*En relecture.*Retours envoyés.*Corrigé.*Validé/,
  );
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

test('"reduce motion": every section shows at once, nothing waits to appear', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/fr');
  await hydrated(page);
  await expect(page.locator('[data-reveal="pending"]')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'on');
  // Without motion, the band of documents is a still list.
  const band = page.getByRole('list', { name: 'Ce que vous pouvez rédiger' });
  await expect(band).toBeVisible();
  expect(await band.evaluate((node) => getComputedStyle(node.parentElement!).animationName)).toBe(
    'none',
  );
});

test('search engines and sharing: title, description, languages, card and data', async ({
  page,
  request,
}) => {
  for (const [locale, title] of [
    ['fr', 'Integris LaTeX — votre mémoire en LaTeX, sans rien installer'],
    ['en', 'Integris LaTeX — your thesis in LaTeX, nothing to install'],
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

test('the hero shows the product in a coded animation, still with "reduce motion", hidden on phones', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/fr');
  const demo = page.getByRole('img', { name: /Animation : un fichier \.tex est tapé/ });
  if (test.info().project.name === 'mobile') {
    // Phones: the steps only, no animation running.
    await expect(demo).toBeHidden();
    return;
  }
  await expect(demo).toBeVisible();
  // The text sits on its left from 960 px.
  const title = await page.getByRole('heading', { level: 1 }).boundingBox();
  const box = await demo.boundingBox();
  if ((page.viewportSize()?.width ?? 0) >= 960) expect(box!.x).toBeGreaterThan(title!.x + 200);
  // Typed, compiled with an error, fixed, compiled again, then a review comment.
  await expect(demo.getByText('Commande inconnue :')).toBeVisible({ timeout: 20_000 });
  await expect(demo.getByText('Compilation réussie')).toBeVisible({ timeout: 10_000 });
  await expect(demo.getByText('Votre encadrant')).toBeVisible({ timeout: 10_000 });

  // "Reduce motion": the last picture at once, nothing typed.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en');
  const still = page.getByRole('img', { name: /Animation: a \.tex file is typed/ });
  await expect(still.getByText('Your supervisor')).toBeVisible();
  await expect(still.getByText('\\section')).toBeVisible();
});
