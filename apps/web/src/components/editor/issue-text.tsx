import type { CompileIssueId } from '@integris/shared';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

/** Every value a message may use; a value missing from the log shows as an ellipsis. */
const ARG_NAMES = [
  'command',
  'file',
  'name',
  'begin',
  'beginLine',
  'end',
  'package',
  'option',
  'extension',
  'character',
  'code',
  'font',
  'language',
  'message',
  'class',
  'kind',
  'what',
  'label',
  'key',
  'module',
];

/** A TeX error or warning as the log reader found it (editor, failed template previews). */
interface Issue {
  id: CompileIssueId;
  args: Record<string, string>;
}

/** Translated title and text of a TeX issue (docs/spec.md, "Compilation"). */
export function useIssueText() {
  const t = useTranslations('CompileIssues');
  return {
    title: (issue: Issue): string =>
      t(`${issue.id}.title`, {
        package: issue.args.package ?? '…',
        class: issue.args.class ?? '…',
        command: issue.args.command ?? '…',
      }),
    text: (issue: Issue): ReactNode => {
      const values: Record<string, string> = Object.fromEntries(
        ARG_NAMES.map((name) => [name, '…']),
      );
      Object.assign(values, issue.args);
      return t.rich(`${issue.id}.text`, { ...values, code: (chunks) => <code>{chunks}</code> });
    },
  };
}
