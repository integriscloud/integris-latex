import type { Locale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { redirect } from '../../../../../../../i18n/navigation';

interface PageProps {
  params: Promise<{ locale: Locale; id: string }>;
}

/**
 * Former page of a project (its files and actions): the projects list now opens the editor, where
 * the files are managed, the way of Overleaf. Old links (notifications, bookmarks) lead there. The
 * editor checks the rights.
 */
export default async function ProjectPage({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return redirect({ href: `/app/projects/${encodeURIComponent(id)}/edit`, locale });
}
