import styles from './story-shot.module.css';

/**
 * Screenshots of the "how it works" steps, in public/home: AVIF and WebP, 640 and 1200 px wide
 * (16:10), and a phone crop around what matters (640 × 800, `-m`), readable on a narrow screen.
 */
export type StoryShotName = 'template' | 'editor' | 'review' | 'pdf';

/** Every screenshot is 1200 × 750 (16:10): the box is reserved before it loads (no shift). */
const WIDTH = 1200;
const HEIGHT = 750;
const SIZES = '(min-width: 1280px) 760px, (min-width: 960px) 60vw, 100vw';

/**
 * A real screenshot of the app (demonstration data). Its addresses wait in `data-` attributes
 * until it nears the screen (LandingMotion): Chrome's own lazy loading fetches images far below a
 * phone screen with the page. Without JavaScript, the `noscript` copy loads lazily.
 */
export function StoryShot({
  name,
  locale,
  alt,
}: {
  name: StoryShotName;
  locale: string;
  alt: string;
}) {
  const base = `/home/${name}-${locale}`;
  const set = (ext: string) => `${base}-640.${ext} 640w, ${base}-1200.${ext} 1200w`;
  const phone = '(max-width: 599px)';
  const image = {
    className: styles.shot,
    width: WIDTH,
    height: HEIGHT,
    loading: 'lazy' as const,
    decoding: 'async' as const,
  };
  return (
    <>
      <picture>
        <source media={phone} type="image/avif" data-srcset={`${base}-m.avif`} />
        <source media={phone} type="image/webp" data-srcset={`${base}-m.webp`} />
        <source type="image/avif" data-srcset={set('avif')} sizes={SIZES} />
        <source type="image/webp" data-srcset={set('webp')} sizes={SIZES} />
        <img {...image} alt={alt} data-src={`${base}-1200.webp`} data-deferred="" />
      </picture>
      <noscript>
        <picture>
          <source media={phone} type="image/avif" srcSet={`${base}-m.avif`} />
          <source media={phone} type="image/webp" srcSet={`${base}-m.webp`} />
          <source type="image/avif" srcSet={set('avif')} sizes={SIZES} />
          <source type="image/webp" srcSet={set('webp')} sizes={SIZES} />
          <img {...image} alt={alt} src={`${base}-1200.webp`} />
        </picture>
      </noscript>
    </>
  );
}
