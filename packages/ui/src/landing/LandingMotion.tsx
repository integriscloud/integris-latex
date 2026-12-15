'use client';

import { useEffect } from 'react';

/** Largest drift of the background symbols while scrolling, in pixels. */
const PARALLAX_MAX = 40;

/**
 * Pictures marked `data-deferred` get their addresses (`data-src`, `data-srcset` of their
 * sources) once they are less than a screen away: they never load with the page.
 */
function loadDeferredPictures(): () => void {
  const pictures = document.querySelectorAll<HTMLImageElement>('img[data-deferred]');
  const load = (image: HTMLImageElement) => {
    for (const source of image.parentElement?.querySelectorAll('source') ?? []) {
      if (source.dataset.srcset) source.srcset = source.dataset.srcset;
    }
    if (image.dataset.src) image.src = image.dataset.src;
    delete image.dataset.deferred;
  };
  const near = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        near.unobserve(entry.target);
        load(entry.target as HTMLImageElement);
      }
    },
    { rootMargin: '100% 0px' },
  );
  for (const image of pictures) near.observe(image);
  return () => near.disconnect();
}

/**
 * Motion of the home page, once it reacts. Nothing moves with "reduce motion", and nothing is
 * hidden before: the server HTML shows every section. Deferred pictures load in every case.
 * - Appearance on scroll: elements marked `data-reveal` below the first screen wait as "pending"
 *   and show when they come into view (IntersectionObserver).
 * - Scroll story: the step in the middle of the screen is the current one (`data-active-step`).
 * - Parallax of the hero symbols, on computers only: a few dozen pixels with the scroll, a few
 *   with the mouse. Only CSS variables read by `transform` change.
 */
export function LandingMotion() {
  useEffect(() => loadDeferredPictures(), []);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const root = document.documentElement;
    root.dataset.motion = 'on';
    const cleanups: (() => void)[] = [() => delete root.dataset.motion];

    // Only what is below the first screen waits: what is already seen never blinks.
    const pending = [...document.querySelectorAll<HTMLElement>('[data-reveal]')].filter(
      (node) => node.getBoundingClientRect().top > window.innerHeight * 0.92,
    );
    for (const node of pending) node.dataset.reveal = 'pending';
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.reveal = 'shown';
          reveal.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    );
    for (const node of pending) reveal.observe(node);
    cleanups.push(() => {
      reveal.disconnect();
      for (const node of pending) node.dataset.reveal = '';
    });

    const story = document.querySelector<HTMLElement>('[data-story]');
    if (story) {
      const current = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const step = (entry.target as HTMLElement).dataset.storyStep;
            if (entry.isIntersecting && step) story.dataset.activeStep = step;
          }
        },
        { rootMargin: '-45% 0px -45% 0px' },
      );
      for (const step of story.querySelectorAll('[data-story-step]')) current.observe(step);
      story.dataset.activeStep = '1';
      cleanups.push(() => {
        current.disconnect();
        delete story.dataset.activeStep;
      });
    }

    const hero = document.querySelector<HTMLElement>('[data-hero]');
    const layer = hero?.querySelector<HTMLElement>('[data-parallax]');
    const computer = matchMedia('(min-width: 960px) and (hover: hover) and (pointer: fine)');
    if (hero && layer && computer.matches) {
      let frame = 0;
      const onScroll = () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const shift = Math.min(window.scrollY * 0.12, PARALLAX_MAX);
          layer.style.setProperty('--parallax-y', `${shift.toFixed(1)}px`);
        });
      };
      let pointerFrame = 0;
      const onPointer = (event: PointerEvent) => {
        if (pointerFrame) return;
        pointerFrame = requestAnimationFrame(() => {
          pointerFrame = 0;
          const box = hero.getBoundingClientRect();
          const x = ((event.clientX - box.left) / box.width - 0.5) * 2;
          const y = ((event.clientY - box.top) / box.height - 0.5) * 2;
          layer.style.setProperty('--pointer-x', x.toFixed(3));
          layer.style.setProperty('--pointer-y', y.toFixed(3));
        });
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      hero.addEventListener('pointermove', onPointer, { passive: true });
      cleanups.push(() => {
        window.removeEventListener('scroll', onScroll);
        hero.removeEventListener('pointermove', onPointer);
        cancelAnimationFrame(frame);
        cancelAnimationFrame(pointerFrame);
      });
    }

    return () => {
      for (const cleanup of cleanups.reverse()) cleanup();
    };
  }, []);

  return null;
}
