'use client';

import { Ellipsis, type LucideIcon } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button, type ButtonVariant } from '../button/Button';
import { IconButton } from '../icon-button/IconButton';
import { useAnchoredPanel } from '../editor/use-anchored-panel';
import { useDismiss } from '../editor/use-dismiss';
import styles from './row-menu.module.css';

/** One action of a row of the file tree. */
export interface TreeMenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  tone?: 'danger';
  /** Folders: also shown as a button while the row is hovered or focused. */
  quick?: boolean;
  /** Accessible name of that button when the label alone is ambiguous ("… in chapters"). */
  quickLabel?: string;
}

export interface RowMenuProps {
  /** Accessible name of the "…" button, e.g. "Actions de chapitres". */
  label: string;
  items: readonly TreeMenuItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * A button with this visible text (and `icon`) instead of "…": e.g. "Nouveau projet". `label`
   * stays the name of the menu.
   */
  text?: string;
  icon?: LucideIcon;
  variant?: ButtonVariant;
  /** Content of a plain button instead of "…" or `text` (e.g. the avatar and name of the user). */
  trigger?: ReactNode;
  triggerClassName?: string;
  /** Class of the wrapper of the button (its size in a flex row). */
  className?: string;
  /** Edge of the button the menu lines up with: right (`end`, default) or left. */
  align?: 'start' | 'end';
}

/**
 * "…" menu of a row: a real menu (arrow keys, Home, End, Escape), against its button (under it,
 * or above it when the room is there), following it when the page or a pane scrolls. Closed by a
 * click outside, Escape or Tab. Rendered at the end of the document (portal): no ancestor (a
 * scrolling pane, a block with its own stacking context, such as an animated one) can clip it or
 * paint over it.
 */
export function RowMenu({
  label,
  items,
  open,
  onOpenChange,
  text,
  icon: Icon,
  variant,
  trigger,
  triggerClassName,
  className,
  align = 'end',
}: RowMenuProps) {
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const close = () => onOpenChange(false);
  useDismiss(root, open, close, list);

  useAnchoredPanel(button, list, open, align);

  // The first item takes the focus.
  useLayoutEffect(() => {
    if (!open) return;
    list.current
      ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
      ?.focus({ preventScroll: true });
  }, [open]);

  const keyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')].filter(
      (item) => !item.disabled,
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const focus = (next: number) =>
      buttons[(next + buttons.length) % buttons.length]?.focus({ preventScroll: true });
    if (event.key === 'ArrowDown') focus(index + 1);
    else if (event.key === 'ArrowUp') focus(index - 1);
    else if (event.key === 'Home') focus(0);
    else if (event.key === 'End') focus(buttons.length - 1);
    else if (event.key === 'Escape') {
      close();
      button.current?.focus();
    } else if (event.key === 'Tab') {
      close();
      return;
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <span ref={root} className={[styles.root, className].filter(Boolean).join(' ')}>
      {trigger ? (
        <button
          ref={button}
          type="button"
          className={triggerClassName}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => onOpenChange(!open)}
        >
          {trigger}
        </button>
      ) : text ? (
        <Button
          ref={button}
          variant={variant}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => onOpenChange(!open)}
        >
          {Icon && <Icon size={20} strokeWidth={1.75} aria-hidden="true" />}
          {text}
        </Button>
      ) : (
        <IconButton
          ref={button}
          icon={Ellipsis}
          label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => onOpenChange(!open)}
        />
      )}
      {open &&
        createPortal(
          <ul
            ref={list}
            id={id}
            role="menu"
            aria-label={label}
            className={styles.menu}
            onKeyDown={keyDown}
          >
            {items.map((item) => (
              <li key={item.id} role="none">
                <button
                  type="button"
                  role="menuitem"
                  className={styles.item}
                  data-tone={item.tone}
                  disabled={item.disabled}
                  onClick={() => {
                    close();
                    // Focus back on "…": a dialog opened by the action returns there when closed.
                    button.current?.focus();
                    item.onSelect();
                  }}
                >
                  <item.icon size={18} strokeWidth={1.75} aria-hidden="true" />
                  {item.label}
                </button>
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </span>
  );
}
