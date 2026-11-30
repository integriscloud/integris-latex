import { FileWarning } from 'lucide-react';
import type { ReactNode } from 'react';
import { Container } from '../container/Container';
import styles from './legal-document.module.css';

export interface LegalSection {
  title: string;
  paragraphs: readonly string[];
}

export interface LegalDocumentProps {
  title: string;
  /** Shown above the text while it is a working version (closed beta). */
  draft?: { title: string; text: string };
  /** Version line under the title, e.g. "Version du 30 novembre 2026". */
  version?: string;
  sections: readonly LegalSection[];
  /** Extra block after the title (e.g. the identity of the company, read from the API). */
  children?: ReactNode;
}

/** Long legal text (terms, privacy, legal notice), numbered sections, readable on a phone. */
export function LegalDocument({ title, draft, version, sections, children }: LegalDocumentProps) {
  return (
    <Container className={styles.page}>
      <article className={styles.document}>
        <header className={styles.header}>
          <h1 className={styles.title}>{title}</h1>
          {version && <p className={styles.version}>{version}</p>}
        </header>
        {draft && (
          <aside className={styles.draft}>
            <FileWarning size={24} strokeWidth={1.75} aria-hidden="true" className={styles.icon} />
            <div>
              <p className={styles.draftTitle}>{draft.title}</p>
              <p className={styles.draftText}>{draft.text}</p>
            </div>
          </aside>
        )}
        {children}
        <ol className={styles.sections}>
          {sections.map((section) => (
            <li key={section.title} className={styles.section}>
              <h2 className={styles.sectionTitle}>{section.title}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} className={styles.paragraph}>
                  {paragraph}
                </p>
              ))}
            </li>
          ))}
        </ol>
      </article>
    </Container>
  );
}

/** Label and value lines of a legal notice ("Raison sociale : …"). */
export function LegalFacts({ items }: { items: readonly { label: string; value: string }[] }) {
  return (
    <dl className={styles.facts}>
      {items.map((item) => (
        <div key={item.label} className={styles.fact}>
          <dt className={styles.factLabel}>{item.label}</dt>
          <dd className={styles.factValue}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
