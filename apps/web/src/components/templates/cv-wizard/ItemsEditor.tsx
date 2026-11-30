'use client';

import { Button, IconButton } from '@integris/ui';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import styles from './cv-wizard.module.css';

export interface ItemsEditorProps<T> {
  items: readonly T[];
  onChange: (items: T[]) => void;
  max: number;
  empty: () => T;
  /** One line per item in the list. */
  summary: (item: T) => string;
  /** Whether an item may be saved (its main field is filled). */
  valid: (item: T) => boolean;
  /** Screens of the item's form, four fields at most each. */
  screens: readonly ((item: T, set: (item: T) => void) => ReactNode)[];
  labels: { add: string; save: string; empty: string; item: string };
  /** The form is open: the wizard hides its own buttons. */
  onEditing: (editing: boolean) => void;
}

/**
 * Items of a CV section entered one at a time (docs/spec.md, "Lot Perfectionnement V1", point
 * 3 bis): the list, then "Ajouter" opens a short form (one or more screens); each item can be
 * edited, moved or removed.
 */
export function ItemsEditor<T>({
  items,
  onChange,
  max,
  empty,
  summary,
  valid,
  screens,
  labels,
  onEditing,
}: ItemsEditorProps<T>) {
  const t = useTranslations('CvWizard');
  const [editing, setEditing] = useState<{ index: number; item: T; screen: number } | null>(null);
  const formTitle = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    onEditing(editing !== null);
  }, [editing, onEditing]);
  useEffect(() => {
    if (editing) formTitle.current?.focus();
  }, [editing?.screen, editing === null]); // eslint-disable-line react-hooks/exhaustive-deps

  if (editing) {
    const last = editing.screen === screens.length - 1;
    const save = () => {
      const next = [...items];
      if (editing.index < 0) next.push(editing.item);
      else next[editing.index] = editing.item;
      onChange(next);
      setEditing(null);
    };
    return (
      <div className={styles.itemForm}>
        <h3 className={styles.itemTitle} ref={formTitle} tabIndex={-1}>
          {labels.item}
          {screens.length > 1 &&
            ` · ${t('items.screen', { current: editing.screen + 1, total: screens.length })}`}
        </h3>
        {screens[editing.screen]!(editing.item, (item) => setEditing({ ...editing, item }))}
        <div className={styles.navigation}>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              editing.screen > 0
                ? setEditing({ ...editing, screen: editing.screen - 1 })
                : setEditing(null)
            }
          >
            {editing.screen > 0 ? t('nav.previous') : t('items.cancel')}
          </Button>
          {last ? (
            <Button type="button" disabled={!valid(editing.item)} onClick={save}>
              {labels.save}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={!valid(editing.item)}
              onClick={() => setEditing({ ...editing, screen: editing.screen + 1 })}
            >
              {t('nav.next')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  const move = (index: number, by: number) => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item!);
    onChange(next);
  };
  return (
    <div className={styles.items}>
      {items.length ? (
        <ol className={styles.itemList}>
          {items.map((item, index) => (
            <li key={index} className={styles.item}>
              <span className={styles.itemText}>{summary(item)}</span>
              <span className={styles.itemActions}>
                <IconButton
                  label={t('items.up', { item: summary(item) })}
                  icon={ArrowUp}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                />
                <IconButton
                  label={t('items.down', { item: summary(item) })}
                  icon={ArrowDown}
                  disabled={index === items.length - 1}
                  onClick={() => move(index, 1)}
                />
                <IconButton
                  label={t('items.edit', { item: summary(item) })}
                  icon={Pencil}
                  onClick={() => setEditing({ index, item, screen: 0 })}
                />
                <IconButton
                  label={t('items.remove', { item: summary(item) })}
                  icon={Trash2}
                  onClick={() => {
                    onChange(items.filter((_, other) => other !== index));
                    addButton.current?.focus();
                  }}
                />
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.muted}>{labels.empty}</p>
      )}
      <Button
        ref={addButton}
        type="button"
        variant="secondary"
        disabled={items.length >= max}
        onClick={() => setEditing({ index: -1, item: empty(), screen: 0 })}
      >
        <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
        {labels.add}
      </Button>
      {items.length >= max && <p className={styles.muted}>{t('items.max', { max })}</p>}
    </div>
  );
}
