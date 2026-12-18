'use client';

import type { ProjectList, ProjectSummary } from '@integris/shared';
import {
  Alert,
  Button,
  ButtonLink,
  EmptyState,
  Panel,
  RowMenu,
  toast,
  SelectField,
  type TreeMenuItem,
} from '@integris/ui';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FolderPlus,
  Pencil,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { getPathname, useRouter } from '../../i18n/navigation';
import { apiRequest } from '../../lib/api-client';
import { relativeOrNow } from '../../lib/format';
import { ShareDialog } from '../sharing/ShareDialog';
import styles from './app.module.css';
import { ConfirmDialog, TextDialog } from './dialogs';
import { useProjectDownload } from './file-ops';
import { ProjectBadges } from './ProjectBadges';
import { useApiErrorMessage } from './use-api-error';

type Action =
  | { kind: 'rename' | 'duplicate' | 'trash' | 'share'; project: ProjectSummary }
  | { kind: 'trash-selected' }
  | null;

type SortKey = 'name' | 'owner' | 'modified';
interface Sort {
  key: SortKey;
  descending: boolean;
}

/** Owner and editors download a project (docs/spec.md, "Projets"). */
const canDownload = (project: ProjectSummary) =>
  project.role === 'OWNER' || project.role === 'EDITOR';

/**
 * "Mes projets", the way of Overleaf: a list of the owned and shared projects (title, owner, last
 * change and its author), sorted and searched, whose title opens the editor; the actions of a
 * project in its "…" menu, those of several selected projects above the list. Stacked cards on
 * phones. `now` is the time of the server rendering, so relative dates read the same on the server
 * and in the browser.
 */
export function ProjectsView({ list, now }: { list: ProjectList; now: string }) {
  const t = useTranslations('Projects');
  const tCommon = useTranslations('Common');
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const message = useApiErrorMessage(locale);
  const download = useProjectDownload();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>({ key: 'modified', descending: true });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [menu, setMenu] = useState<string | null>(null);
  const [action, setAction] = useState<Action>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(locale);
    const found = needle
      ? list.projects.filter(
          (project) =>
            project.name.toLocaleLowerCase(locale).includes(needle) ||
            project.ownerName.toLocaleLowerCase(locale).includes(needle),
        )
      : list.projects;
    const compare = (a: ProjectSummary, b: ProjectSummary) =>
      sort.key === 'modified'
        ? a.lastActivityAt.localeCompare(b.lastActivityAt)
        : sort.key === 'owner'
          ? ownerOf(a).localeCompare(ownerOf(b), locale)
          : a.name.localeCompare(b.name, locale, { numeric: true });
    const ownerOf = (project: ProjectSummary) =>
      project.role === 'OWNER' ? t('you') : project.ownerName;
    return [...found].sort((a, b) => (sort.descending ? compare(b, a) : compare(a, b)));
  }, [list.projects, query, sort, locale, t]);

  // A selection only holds projects still listed (after a search or a change).
  const chosen = shown.filter((project) => selected.has(project.id));
  const owned = chosen.filter((project) => project.role === 'OWNER');
  const downloadable = chosen.filter(canDownload);

  const href = (target: string) => getPathname({ href: target, locale });
  // The editor is a separate root layout (fonts of the editor only): plain links, full load.
  const editorHref = (project: ProjectSummary) => href(`/app/projects/${project.id}/edit`);
  const done = () => {
    setSelected(new Set());
    router.refresh();
  };

  const toggle = (id: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const allChosen = shown.length > 0 && chosen.length === shown.length;

  const sortBy = (key: SortKey) =>
    setSort((current) =>
      current.key === key
        ? { key, descending: !current.descending }
        : { key, descending: key === 'modified' },
    );

  const target = action && 'project' in action ? action.project : null;

  const rename = async (name: string) => {
    const result = await apiRequest('PATCH', `projects/${target!.id}`, { name });
    if (!result.ok) return message(result.error);
    toast('success', t('toastRenamed', { name }));
    done();
    return null;
  };

  const duplicate = async (name: string) => {
    const result = await apiRequest<ProjectSummary>('POST', `projects/${target!.id}/duplicate`, {
      name,
    });
    if (!result.ok) return message(result.error);
    toast('success', t('toastDuplicated', { name }));
    done();
    return null;
  };

  const trash = async (projects: readonly ProjectSummary[]) => {
    for (const project of projects) {
      const result = await apiRequest('POST', `projects/${project.id}/trash`);
      if (!result.ok) return message(result.error);
    }
    if (projects.length > 1) setNotice(t('trashedMany', { count: projects.length }));
    else toast('success', t('toastTrashed', { name: projects[0]!.name }));
    done();
    return null;
  };

  const menuItems = (project: ProjectSummary): TreeMenuItem[] => [
    ...(canDownload(project)
      ? [
          {
            id: 'download',
            label: t('download'),
            icon: Download,
            onSelect: () => void download.start(project.id),
          },
        ]
      : []),
    ...(project.role === 'OWNER'
      ? [
          {
            id: 'share',
            label: t('share'),
            icon: Share2,
            onSelect: () => setAction({ kind: 'share', project }),
          },
          {
            id: 'rename',
            label: t('rename'),
            icon: Pencil,
            onSelect: () => setAction({ kind: 'rename', project }),
          },
          {
            id: 'duplicate',
            label: t('duplicate'),
            icon: Copy,
            onSelect: () => setAction({ kind: 'duplicate', project }),
          },
          {
            id: 'trash',
            label: t('trash'),
            icon: Trash2,
            tone: 'danger' as const,
            onSelect: () => setAction({ kind: 'trash', project }),
          },
        ]
      : []),
  ];

  if (!list.projects.length) {
    return (
      <Panel>
        <EmptyState
          icon={FolderPlus}
          title={t('emptyTitle')}
          text={t('emptyText')}
          action={
            <div className={styles.emptyActions}>
              <ButtonLink href={href('/app/templates')}>{t('emptyTemplate')}</ButtonLink>
              <ButtonLink href={href('/app/new')} variant="secondary">
                {t('emptyBlank')}
              </ButtonLink>
              <ButtonLink href={`${href('/app/new')}?tab=zip`} variant="secondary">
                {t('import')}
              </ButtonLink>
            </div>
          }
        />
      </Panel>
    );
  }

  const sortHeader = (key: SortKey, label: string) => {
    const active = sort.key === key;
    const Arrow = sort.descending ? ArrowDown : ArrowUp;
    return (
      <th
        scope="col"
        aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}
      >
        <button type="button" className={styles.sortButton} onClick={() => sortBy(key)}>
          {label}
          {active && <Arrow size={16} strokeWidth={1.75} aria-hidden="true" />}
        </button>
      </th>
    );
  };

  return (
    <Panel
      title={t('listTitle')}
      actions={
        <label className={styles.search}>
          <Search size={20} strokeWidth={1.75} aria-hidden="true" />
          <input
            type="search"
            className={styles.searchInput}
            aria-label={t('search')}
            placeholder={t('search')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      }
    >
      {notice && <Alert tone="success">{notice}</Alert>}
      {download.error && <Alert tone="error">{download.error}</Alert>}
      {download.dialog}

      <div className={styles.listTools}>
        <label className={styles.selectAll}>
          <input
            type="checkbox"
            checked={allChosen}
            ref={(element) => {
              if (element) element.indeterminate = chosen.length > 0 && !allChosen;
            }}
            onChange={(event) =>
              setSelected(
                event.target.checked ? new Set(shown.map((project) => project.id)) : new Set(),
              )
            }
          />
          {t('selectAll')}
        </label>
        {/* Phones have no column headers: the order is chosen here. */}
        <div className={styles.sortSelect}>
          <SelectField
            label={t('sortBy')}
            value={`${sort.key}-${sort.descending ? 'desc' : 'asc'}`}
            onChange={(event) => {
              const [key, direction] = event.target.value.split('-') as [SortKey, string];
              setSort({ key, descending: direction === 'desc' });
            }}
            options={[
              { value: 'modified-desc', label: t('sortModifiedDesc') },
              { value: 'modified-asc', label: t('sortModifiedAsc') },
              { value: 'name-asc', label: t('sortNameAsc') },
              { value: 'name-desc', label: t('sortNameDesc') },
              { value: 'owner-asc', label: t('sortOwnerAsc') },
            ]}
          />
        </div>
      </div>

      {chosen.length > 0 && (
        <div className={styles.selectionBar} role="toolbar" aria-label={t('selectionActions')}>
          <span className={styles.selectionCount} aria-live="polite">
            {t('selected', { count: chosen.length })}
          </span>
          <Button
            variant="secondary"
            busy={download.busy}
            disabled={!downloadable.length}
            onClick={() => void download.startMany(downloadable.map((project) => project.id))}
          >
            <Download size={20} strokeWidth={1.75} aria-hidden="true" />
            {t('downloadSelected', { count: downloadable.length })}
          </Button>
          <Button
            variant="secondary"
            disabled={!owned.length}
            onClick={() => setAction({ kind: 'trash-selected' })}
          >
            <Trash2 size={20} strokeWidth={1.75} aria-hidden="true" />
            {t('trashSelected', { count: owned.length })}
          </Button>
          <Button variant="ghost" onClick={() => setSelected(new Set())}>
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
            {t('clearSelection')}
          </Button>
        </div>
      )}

      {shown.length ? (
        <table className={styles.projectTable}>
          <caption className={styles.visuallyHidden}>{t('listTitle')}</caption>
          <thead>
            <tr>
              <th scope="col" className={styles.checkCell}>
                <span className={styles.visuallyHidden}>{t('select')}</span>
              </th>
              {sortHeader('name', t('columnName'))}
              {sortHeader('owner', t('columnOwner'))}
              {sortHeader('modified', t('columnModified'))}
              <th scope="col" className={styles.actionsCell}>
                <span className={styles.visuallyHidden}>{t('columnActions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((project) => {
              const when = relativeOrNow(
                format,
                new Date(project.lastActivityAt),
                new Date(now),
                tCommon('justNow'),
              );
              const items = menuItems(project);
              return (
                <tr key={project.id} data-selected={selected.has(project.id) || undefined}>
                  <td className={styles.checkCell}>
                    <label className={styles.rowCheck}>
                      <input
                        type="checkbox"
                        checked={selected.has(project.id)}
                        onChange={(event) => toggle(project.id, event.target.checked)}
                        aria-label={t('selectOne', { name: project.name })}
                      />
                    </label>
                  </td>
                  <th scope="row" className={styles.nameCell}>
                    <div className={styles.nameLine}>
                      <a className={styles.projectLink} href={editorHref(project)}>
                        {project.name}
                      </a>
                      <ProjectBadges
                        role={project.role}
                        readOnly={project.readOnly}
                        owned={false}
                      />
                    </div>
                  </th>
                  <td className={styles.ownerCell}>
                    <span className={styles.cellLabel}>{t('ownerPrefix')} </span>
                    {project.role === 'OWNER' ? t('you') : project.ownerName}
                  </td>
                  <td className={styles.modifiedCell}>
                    <span className={styles.cellLabel}>{t('modifiedPrefix')} </span>
                    {project.lastActivityByName
                      ? t('modifiedBy', { when, name: project.lastActivityByName })
                      : t('modified', { when })}
                  </td>
                  <td className={styles.actionsCell}>
                    {/* A reviewer or a reader has no action here: no empty menu. */}
                    {items.length > 0 && (
                      <RowMenu
                        label={t('actionsOf', { name: project.name })}
                        items={items}
                        open={menu === project.id}
                        onOpenChange={(open) => setMenu(open ? project.id : null)}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className={styles.muted}>{t('noMatch')}</p>
      )}

      <ShareDialog
        projectId={target?.id ?? ''}
        projectName={target?.name ?? ''}
        open={action?.kind === 'share'}
        onClose={() => setAction(null)}
      />
      <TextDialog
        open={action?.kind === 'rename'}
        title={t('renameTitle')}
        label={t('name')}
        initial={target?.name ?? ''}
        submitLabel={t('rename')}
        onSubmit={rename}
        onClose={() => setAction(null)}
      />
      <TextDialog
        open={action?.kind === 'duplicate'}
        title={t('duplicateTitle')}
        label={t('name')}
        initial={target ? t('copyName', { name: target.name }) : ''}
        submitLabel={t('duplicate')}
        onSubmit={duplicate}
        onClose={() => setAction(null)}
      />
      <ConfirmDialog
        open={action?.kind === 'trash'}
        title={t('trashTitle')}
        text={t('trashText', { name: target?.name ?? '' })}
        confirmLabel={t('trash')}
        onConfirm={() => trash(target ? [target] : [])}
        onClose={() => setAction(null)}
      />
      <ConfirmDialog
        open={action?.kind === 'trash-selected'}
        title={t('trashSelectedTitle', { count: owned.length })}
        text={
          owned.length < chosen.length
            ? `${t('trashSelectedText', { count: owned.length })} ${t('trashSelectedNotOwned', { count: chosen.length - owned.length })}`
            : t('trashSelectedText', { count: owned.length })
        }
        confirmLabel={t('trash')}
        onConfirm={() => trash(owned)}
        onClose={() => setAction(null)}
      />
    </Panel>
  );
}
