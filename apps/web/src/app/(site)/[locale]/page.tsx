import { WELCOME_OFFER_DAYS } from '@integris/shared';
import {
  AudienceGrid,
  BeforeAfter,
  ButtonLink,
  Faq,
  FinalCta,
  HighlightGrid,
  LandingHero,
  LandingMotion,
  Notice,
  OfferBanner,
  Pricing,
  Reveal,
  ScrollStory,
  Section,
} from '@integris/ui';
import {
  BookOpenText,
  Building2,
  Cpu,
  FlaskConical,
  GraduationCap,
  Languages,
  Smartphone,
  Sparkles,
  UserCheck,
  Wallet,
  Zap,
} from 'lucide-react';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PublicFooter } from '../../../components/PublicFooter';
import { PublicHeader } from '../../../components/PublicHeader';
import { HomeJsonLd } from '../../../components/home/HomeJsonLd';
import { CvLetterDemo } from '../../../components/home/CvLetterDemo';
import { cvLetterProps } from '../../../components/home/cv-letter-data';
import { DocGallery } from '../../../components/home/DocGallery';
import { docGalleryProps } from '../../../components/home/doc-gallery-data';
import { HeroDemo } from '../../../components/home/HeroDemo';
import { heroDemoProps } from '../../../components/home/hero-demo-data';
import { SupervisionDemo } from '../../../components/home/SupervisionDemo';
import { StoryShot, type StoryShotName } from '../../../components/home/StoryShot';
import styles from '../../../components/home/home.module.css';
import { getPathname } from '../../../i18n/navigation';
import { routing } from '../../../i18n/routing';
import { fetchAuthConfig } from '../../../lib/auth-config';
import { fetchGallery } from '../../../lib/gallery';
import { landingAction, welcomeOfferShown } from '../../../lib/landing';
import { toPlanCard } from '../../../lib/plan-display';
import { fetchPublicPlans } from '../../../lib/plans';
import { getMe, homePath } from '../../../lib/session';
import { siteOrigin } from '../../../lib/site-origin';

interface HomePageProps {
  params: Promise<{ locale: Locale }>;
}

/** The statuses of a submission shown by the supervision section, in order. */
const SUPERVISION_STATUSES = [
  'SUBMITTED',
  'IN_REVIEW',
  'FEEDBACK_SENT',
  'REVISED',
  'VALIDATED',
] as const;

const icon = { size: 24, strokeWidth: 1.75, 'aria-hidden': true } as const;
const small = { size: 18, strokeWidth: 1.75, 'aria-hidden': true } as const;

/** Title, description, links between languages and the share card, per language. */
export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Landing' });
  const origin = await siteOrigin();
  const url = (code: string) => `${origin}/${code}`;
  const image = {
    url: `${origin}/og/home-${locale}.png`,
    width: 1200,
    height: 630,
    alt: t('ogAlt'),
  };
  return {
    title: { absolute: t('metaTitle') },
    description: t('metaDescription'),
    alternates: {
      canonical: url(locale),
      languages: {
        ...Object.fromEntries(routing.locales.map((code) => [code, url(code)])),
        'x-default': url(routing.defaultLocale),
      },
    },
    openGraph: {
      type: 'website',
      url: url(locale),
      siteName: 'Integris LaTeX',
      title: t('metaTitle'),
      description: t('metaDescription'),
      locale: locale === 'fr' ? 'fr_FR' : 'en_US',
      alternateLocale: locale === 'fr' ? ['en_US'] : ['fr_FR'],
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title: t('metaTitle'),
      description: t('metaDescription'),
      images: [image],
    },
  };
}

export default async function HomePage({ params }: HomePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('Landing');
  const tHome = await getTranslations('Home');
  const tPlans = await getTranslations('Plans');
  const tSubmissions = await getTranslations('Submissions');
  const [plans, gallery, config, me, demo] = await Promise.all([
    fetchPublicPlans(),
    fetchGallery(),
    fetchAuthConfig(),
    getMe().catch(() => null),
    heroDemoProps(locale),
  ]);
  const [documents, cvLetter] = await Promise.all([
    docGalleryProps(locale, gallery),
    cvLetterProps(locale),
  ]);
  const betaMode = config?.betaMode ?? null;
  // In closed beta, a new account gets the welcome offer in place of the trial (docs/spec.md).
  const welcome = welcomeOfferShown(betaMode, plans);
  const action = landingAction(betaMode, me !== null);
  const page = (href: string) => getPathname({ href, locale });
  const primaryHref =
    action === 'myProjects' && me
      ? page(homePath(me))
      : action === 'requestAccess'
        ? page('/waitlist')
        : page('/signup');

  // "Créer mon CV": the CV wizard when signed in, else as the main button (waiting list or
  // sign-up, by the beta mode).
  const cvTemplate = gallery?.find((template) => template.name === 'Sève');
  const cvHref = me && cvTemplate ? page(`/app/templates/${cvTemplate.id}`) : primaryHref;

  const primary = (
    <ButtonLink href={primaryHref} variant="accent" size="large" arrow>
      {t(`actions.${action}`)}
    </ButtonLink>
  );
  // Closed beta: the people who already have a code go straight to the sign-up form.
  const haveCode =
    action === 'requestAccess' ? (
      <a className={styles.textLink} href={page('/signup')}>
        {t('actions.haveCode')}
      </a>
    ) : null;

  const steps = [
    ['template', 'template'],
    ['write', 'editor'],
    ['review', 'review'],
    ['pdf', 'pdf'],
  ] as const satisfies readonly (readonly [string, StoryShotName])[];
  const faq = [
    'latex',
    'computer',
    'connection',
    'import',
    'privacy',
    'payment',
    'institution',
  ] as const;

  return (
    <>
      <HomeJsonLd locale={locale} plans={plans} />
      <PublicHeader locale={locale} path="/" />
      <main>
        <LandingHero
          eyebrow={t('hero.eyebrow')}
          // Two lines on computers, cut after the comma (LandingHero).
          title={t.rich('hero.title', { line: (chunks) => <span>{chunks}</span> })}
          lead={t('hero.lead')}
          actions={
            <>
              {primary}
              <ButtonLink href="#how" variant="secondary" size="large">
                {t('actions.how')}
              </ButtonLink>
              {haveCode}
            </>
          }
          points={[
            { icon: <Smartphone {...small} />, label: t('hero.points.phone') },
            { icon: <Sparkles {...small} />, label: t('hero.points.free') },
            { icon: <Cpu {...small} />, label: t('hero.points.light') },
          ]}
          visual={<HeroDemo {...demo} />}
        />

        <Section
          id="documents"
          eyebrow={t('gallery.eyebrow')}
          title={t('gallery.title')}
          intro={<p>{t('gallery.intro')}</p>}
        >
          <DocGallery {...documents} />
          <p className={styles.more}>
            <ButtonLink href={page('/templates')} variant="secondary" arrow>
              {t('gallery.all')}
            </ButtonLink>
          </p>
        </Section>

        <BeforeAfter
          id="features"
          eyebrow={t('beforeAfter.eyebrow')}
          title={t('beforeAfter.title')}
          before={{
            label: t('beforeAfter.before'),
            items: t.raw('beforeAfter.beforeItems') as string[],
          }}
          after={{
            label: t('beforeAfter.after'),
            items: t.raw('beforeAfter.afterItems') as string[],
          }}
        />

        <Section
          id="cv"
          tone="muted"
          eyebrow={t('cvLetter.eyebrow')}
          title={t('cvLetter.title')}
          intro={<p>{t('cvLetter.intro')}</p>}
        >
          <div className={styles.cvLetter}>
            <CvLetterDemo {...cvLetter} />
            <p className={styles.more}>
              <ButtonLink href={cvHref} variant="accent" size="large" arrow>
                {t('cvLetter.cta')}
              </ButtonLink>
            </p>
          </div>
        </Section>

        <div className={styles.later}>
          <ScrollStory
            id="how"
            eyebrow={t('how.eyebrow')}
            title={t('how.title')}
            stepsLabel={t('how.stepsLabel')}
            steps={steps.map(([step, shot]) => ({
              title: t(`how.steps.${step}.title`),
              text: t(`how.steps.${step}.text`),
              media: <StoryShot name={shot} locale={locale} alt={t(`how.steps.${step}.alt`)} />,
            }))}
          />
        </div>

        <div className={styles.later}>
          <Section
            id="audience"
            tone="muted"
            eyebrow={t('audience.eyebrow')}
            title={t('audience.title')}
          >
            <AudienceGrid
              items={(
                [
                  ['students', GraduationCap],
                  ['supervisors', UserCheck],
                  ['researchers', FlaskConical],
                  ['institutions', Building2],
                ] as const
              ).map(([key, Icon]) => ({
                icon: <Icon {...icon} />,
                title: t(`audience.${key}.title`),
                text: t(`audience.${key}.text`),
              }))}
            />
          </Section>
        </div>

        <div className={styles.later}>
          <Section
            id="supervision"
            eyebrow={t('supervision.eyebrow')}
            title={t('supervision.title')}
            intro={<p>{t('supervision.text')}</p>}
          >
            <SupervisionDemo
              statuses={SUPERVISION_STATUSES.map((key) => ({
                key,
                label: tSubmissions(`status.${key}`),
              }))}
              timelineLabel={t('supervision.label')}
              mock={{
                label: t('supervision.mock.label'),
                title: t('supervision.mock.title'),
                version: t('supervision.mock.version'),
                reviewer: t('supervision.mock.reviewer'),
                text: {
                  before: t('supervision.mock.text.before'),
                  marked: t('supervision.mock.text.marked'),
                  after: t('supervision.mock.text.after'),
                },
                comment: {
                  author: t('supervision.mock.comment.author'),
                  initials: t('supervision.mock.comment.initials'),
                  time: t('supervision.mock.comment.time'),
                  body: t('supervision.mock.comment.body'),
                },
                locked: t('supervision.mock.locked'),
                waiting: t('supervision.mock.waiting'),
              }}
            />
          </Section>
        </div>

        <div className={styles.later}>
          <Section
            id="highlights"
            tone="muted"
            eyebrow={t('highlights.eyebrow')}
            title={t('highlights.title')}
          >
            <HighlightGrid
              items={[
                {
                  icon: <BookOpenText {...icon} />,
                  // The templates published in the gallery, counted from the database.
                  value: gallery && gallery.length > 0 ? gallery.length : undefined,
                  title: t('highlights.templates.title'),
                  text: t('highlights.templates.text'),
                },
                {
                  icon: <Zap {...icon} />,
                  title: t('highlights.speed.title'),
                  text: t('highlights.speed.text'),
                },
                {
                  icon: <Languages {...icon} />,
                  title: t('highlights.languages.title'),
                  text: t('highlights.languages.text'),
                },
                {
                  icon: <Wallet {...icon} />,
                  title: t('highlights.payment.title'),
                  text: t('highlights.payment.text'),
                },
              ]}
            />
            <p className={styles.more}>
              <ButtonLink href={page('/templates')} variant="secondary" arrow>
                {t('highlights.all')}
              </ButtonLink>
            </p>
          </Section>
        </div>

        <div className={styles.later}>
          <Section
            id="pricing"
            eyebrow={t('pricing.eyebrow')}
            title={t('pricing.title')}
            intro={<p>{t('pricing.intro')}</p>}
          >
            {welcome && (
              <Reveal>
                <OfferBanner text={t('pricing.welcome', { days: WELCOME_OFFER_DAYS })} />
              </Reveal>
            )}
            {plans && plans.length > 0 ? (
              <>
                <Pricing
                  periodLabel={t('pricing.period')}
                  periodNames={{ monthly: t('pricing.monthly'), yearly: t('pricing.yearly') }}
                  plans={plans.map((plan) => {
                    const card = toPlanCard(plan, tPlans, { locale, signupHref: primaryHref });
                    return welcome ? { ...card, badge: undefined } : card;
                  })}
                />
                <p className={styles.note}>{t('pricing.note')}</p>
              </>
            ) : (
              <Notice>{tHome('pricing.unavailable')}</Notice>
            )}
          </Section>
        </div>

        <div className={styles.later}>
          <Section id="faq" tone="muted" eyebrow={t('faq.eyebrow')} title={t('faq.title')}>
            <Faq
              items={faq.map((item) => ({
                question: t(`faq.items.${item}.question`),
                answer: t(`faq.items.${item}.answer`),
              }))}
            />
          </Section>
        </div>

        <FinalCta
          title={t('cta.title')}
          action={
            <ButtonLink href={primaryHref} variant="accent" size="large" arrow>
              {t(`actions.${action}`)}
            </ButtonLink>
          }
        />
      </main>
      <PublicFooter locale={locale} />
      <LandingMotion />
    </>
  );
}
