import { notFound } from 'next/navigation';

/** Any address that matches no page: the page "introuvable" of the site (not-found.tsx). */
export default function UnknownPage() {
  notFound();
}
