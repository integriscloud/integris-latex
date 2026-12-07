'use client';

import { FileImage, FileText, X } from 'lucide-react';
import { type KeyboardEvent, type MouseEvent, useRef } from 'react';
import styles from './editor.module.css';

export interface EditorTab {
  id: string;
  path: string;
  /** A text file (code) or a file shown as a preview (image, PDF). */
  kind: 'text' | 'preview';
}

export interface EditorTabsProps {
  tabs: readonly EditorTab[];
  activeId: string | null;
  /** Id of the panel the tabs control (the code or the preview). */
  panelId: string;
  label: string;
  closeLabel: (name: string) => string;
  /** Marks the main file of the project. */
  mainPath: string;
  mainLabel: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/**
 * Tabs of the open files above the editor (docs/spec.md, "Éditeur : onglets et affichage"): one
 * per file, the active one shows its code or its preview, each closes with its cross (or a middle
 * click). Arrow keys, Home and End move between tabs; Delete closes the focused one.
 */
export function EditorTabs({
  tabs,
  activeId,
  panelId,
  label,
  closeLabel,
  mainPath,
  mainLabel,
  onSelect,
  onClose,
}: EditorTabsProps) {
  const list = useRef<HTMLDivElement>(null);

  const focusTab = (index: number) => {
    const buttons = list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    if (!buttons?.length) return;
    const button = buttons[(index + buttons.length) % buttons.length]!;
    button.focus();
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const keyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number, id: string) => {
    if (event.key === 'ArrowRight') focusTab(index + 1);
    else if (event.key === 'ArrowLeft') focusTab(index - 1);
    else if (event.key === 'Home') focusTab(0);
    else if (event.key === 'End') focusTab(tabs.length - 1);
    else if (event.key === 'Delete') {
      onClose(id);
      focusTab(Math.max(0, index - 1));
    } else return;
    event.preventDefault();
  };

  const middleClick = (event: MouseEvent, id: string) => {
    if (event.button !== 1) return;
    event.preventDefault();
    onClose(id);
  };

  if (!tabs.length) return null;
  return (
    <div ref={list} className={styles.fileTabs} role="tablist" aria-label={label}>
      {tabs.map((tab, index) => {
        const active = tab.id === activeId;
        const name = nameOf(tab.path);
        const Icon = tab.kind === 'text' ? FileText : FileImage;
        return (
          <div
            key={tab.id}
            className={styles.fileTab}
            data-active={active || undefined}
            role="presentation"
            onAuxClick={(event) => middleClick(event, tab.id)}
          >
            <button
              type="button"
              role="tab"
              id={`editor-tab-${tab.id}`}
              className={styles.fileTabButton}
              aria-selected={active}
              aria-controls={active ? panelId : undefined}
              tabIndex={active || (!activeId && index === 0) ? 0 : -1}
              title={tab.path === mainPath ? `${tab.path} · ${mainLabel}` : tab.path}
              onClick={() => onSelect(tab.id)}
              onKeyDown={(event) => keyDown(event, index, tab.id)}
            >
              <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
              <span className={styles.fileTabName}>{name}</span>
            </button>
            <button
              type="button"
              className={styles.fileTabClose}
              aria-label={closeLabel(name)}
              title={closeLabel(name)}
              tabIndex={active ? 0 : -1}
              onClick={() => onClose(tab.id)}
            >
              <X size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
