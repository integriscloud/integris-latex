import { Check, ImagePlus, Plus } from 'lucide-react';
import styles from './demo-wizard.module.css';

/** A field of a wizard step, with its real label and the fictional answer typed in. */
export interface DemoField {
  label: string;
  value: string;
  /** A paragraph (the summary, a motivation): typed faster, on several lines. */
  long?: boolean;
}

/** An item added with the step's "Ajouter" button: an experience, a skill and its level… */
export interface DemoItem {
  title: string;
  detail?: string;
  /** From 1 to 5, drawn as dots (skills). */
  level?: number;
}

/** One screen of a wizard, as the real wizard shows it (its labels come from its messages). */
export interface DemoScreen {
  /** "Étape 5 sur 11" and its place on the bar; none for a one-screen form. */
  progress?: { text: string; current: number; total: number };
  name: string;
  fields?: readonly DemoField[];
  /** Items of a list step, and its "Ajouter…" button. */
  items?: readonly DemoItem[];
  add?: string;
  /** The style step: its colours (the first one chosen), and the photo added (a CV). */
  palette?: string;
  photo?: { label: string; src: string };
  /** A line under the fields, with a check (the last step: everything is complete). */
  note?: string;
  /** Last screen: the button that creates the project ("Créer mon CV"). */
  create?: string;
  /** Played on phones too (their loop is shorter). */
  short?: boolean;
}

/** Where a frame of the demonstration is. */
export interface DemoFrame {
  screen: number;
  /** Characters typed in each field of the screen. */
  typed: readonly number[];
  /** Field being typed, -1 when none. */
  field: number;
  /** Items added so far. */
  items: number;
  photo: boolean;
  /** What the pointer is on, and whether it is pressing it. */
  target: string;
  pressed: boolean;
}

const EMPTY: Omit<DemoFrame, 'screen'> = {
  typed: [],
  field: -1,
  items: 0,
  photo: false,
  target: 'none',
  pressed: false,
};

/**
 * The frames of a wizard filled in, screen after screen, each with the delay before it: the
 * fields typed a few characters at a time, the items added one by one with "Ajouter…", then
 * "Suivant" (or the button that creates the project, on the last screen).
 */
export function wizardFrames(
  screens: readonly DemoScreen[],
  { pace = 1 }: { pace?: number } = {},
): [delay: number, frame: DemoFrame][] {
  const frames: [number, DemoFrame][] = [];
  const ms = (value: number) => Math.round(value * pace);
  screens.forEach((screen, index) => {
    let frame: DemoFrame = { ...EMPTY, screen: index };
    const push = (delay: number, change: Partial<DemoFrame>) => {
      frame = { ...frame, ...change };
      frames.push([ms(delay), frame]);
    };
    push(index === 0 ? 250 : 320, {});
    if (screen.photo) {
      push(380, { target: 'photo' });
      push(160, { pressed: true });
      push(220, { pressed: false, photo: true });
    }
    screen.fields?.forEach((field, at) => {
      push(at === 0 ? 260 : 200, { field: at, target: `field-${at}` });
      const step = field.long ? 7 : 2;
      for (let count = step; count < field.value.length + step; count += step) {
        push(26, {
          typed: Object.assign([...frame.typed], {
            [at]: Math.min(count, field.value.length),
          }),
        });
      }
    });
    screen.items?.forEach((_, at) => {
      push(at === 0 ? 300 : 240, { field: -1, target: 'add' });
      push(140, { pressed: true });
      push(160, { pressed: false, items: at + 1 });
    });
    push(380, { field: -1, target: screen.create ? 'create' : 'next' });
    push(220, { pressed: true });
  });
  return frames;
}

/** The whole wizard filled in: the last frame of its last screen, at rest. */
export function finalFrame(screens: readonly DemoScreen[]): DemoFrame {
  const last = screens.length - 1;
  const screen = screens[last]!;
  return {
    ...EMPTY,
    screen: last,
    typed: screen.fields?.map((field) => field.value.length) ?? [],
    items: screen.items?.length ?? 0,
    photo: Boolean(screen.photo),
  };
}

/**
 * A screen of a wizard, drawn with the real labels: "Étape n sur N" and its bar, the step's name,
 * its fields typed in, its list and "Ajouter…", then "Précédent" and "Suivant". Decorative
 * (inside a picture described as a whole); `data-target` names what the hero's pointer reaches.
 */
export function DemoWizard({
  screen,
  frame,
  labels,
}: {
  screen: DemoScreen;
  frame: DemoFrame;
  labels: { previous: string; next: string };
}) {
  const press = (target: string) =>
    frame.target === target && frame.pressed ? styles.pressed : undefined;
  return (
    <div className={styles.wizard}>
      {screen.progress && (
        <div className={styles.progress}>
          <p className={styles.progressText}>
            <b>{screen.progress.text}</b> · {screen.name}
          </p>
          <progress
            className={styles.bar}
            max={screen.progress.total}
            value={screen.progress.current}
          />
        </div>
      )}
      <p className={styles.title}>{screen.name}</p>
      {screen.palette && (
        <div className={styles.field}>
          <span className={styles.label}>{screen.palette}</span>
          <span className={styles.swatches}>
            {[1, 2, 3, 4, 5, 6].map((swatch) => (
              <i key={swatch} className={styles[`swatch${swatch}`]} />
            ))}
          </span>
        </div>
      )}
      {screen.photo && (
        <span
          className={`${frame.photo ? styles.photoOn : styles.photo} ${press('photo') ?? ''}`}
          data-target="photo"
        >
          {frame.photo ? (
            // The drawn silhouette of the CV templates (no real person), a static file.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className={styles.photoImage}
              src={screen.photo.src}
              width={96}
              height={128}
              alt=""
            />
          ) : (
            <ImagePlus size={16} strokeWidth={1.75} />
          )}
          {screen.photo.label}
          {frame.photo && <Check size={14} strokeWidth={2.25} />}
        </span>
      )}
      {screen.fields?.map((field, index) => (
        <div key={field.label} className={styles.field}>
          <span className={styles.label}>{field.label}</span>
          <span
            className={[
              field.long ? styles.area : styles.input,
              frame.field === index && styles.inputOn,
            ]
              .filter(Boolean)
              .join(' ')}
            data-target={`field-${index}`}
          >
            {field.value.slice(0, frame.typed[index] ?? 0)}
            {frame.field === index && <i className={styles.caret} />}
          </span>
        </div>
      ))}
      {screen.items && (
        <ul className={styles.items}>
          {screen.items.slice(0, frame.items).map((item) => (
            <li key={item.title} className={styles.item}>
              <span className={styles.itemText}>
                <b>{item.title}</b>
                {item.detail && <span className={styles.itemDetail}>{item.detail}</span>}
              </span>
              {item.level !== undefined && (
                <span className={styles.level}>
                  {[1, 2, 3, 4, 5].map((dot) => (
                    <i key={dot} className={dot <= item.level! ? styles.dotOn : styles.dot} />
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {screen.note && (
        <p className={styles.note}>
          <Check size={14} strokeWidth={2.25} />
          {screen.note}
        </p>
      )}
      {screen.add && (
        <span className={`${styles.add} ${press('add') ?? ''}`} data-target="add">
          <Plus size={13} strokeWidth={2.25} />
          {screen.add}
        </span>
      )}
      <div className={styles.nav}>
        {/* A one-screen form has no "Précédent". */}
        {screen.progress ? <span className={styles.previous}>{labels.previous}</span> : <span />}
        <span
          className={`${styles.next} ${press(screen.create ? 'create' : 'next') ?? ''}`}
          data-target={screen.create ? 'create' : 'next'}
        >
          {screen.create ?? labels.next}
        </span>
      </div>
    </div>
  );
}
