import type { ReactNode } from 'react';
import { clientMessages } from '../../../../components/root/LocaleRoot';
import { PageMessages } from '../../../../components/root/PageMessages';

/**
 * Every page of the site but the home page: the messages of all their client components. The
 * home page gets only the base ones (its client parts get their texts as props), which keeps its
 * HTML light on phones.
 */
export default async function PagesLayout({ children }: { children: ReactNode }) {
  return <PageMessages messages={await clientMessages('all')}>{children}</PageMessages>;
}
