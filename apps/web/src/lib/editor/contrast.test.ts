import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Colors of the code (docs/spec.md, "Éditeur : onglets et affichage"): every color of the LaTeX
// syntax reaches 4.5:1 (WCAG AA) on the background of the editor, in each theme.

const tokens = readFileSync(
  new URL('../../../../../packages/ui/src/tokens.css', import.meta.url),
  'utf8',
);
const editorCss = readFileSync(
  new URL('../../components/editor/editor.module.css', import.meta.url),
  'utf8',
);

/** Custom properties declared in a block of CSS. */
function properties(block: string): Map<string, string> {
  return new Map(
    [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [
      name!,
      value!.trim(),
    ]),
  );
}

const root = properties(tokens.slice(tokens.indexOf(':root'), tokens.indexOf('@media')));
/** The block of a selector that declares colors of the code (`--cm-fond`). */
const blockOf = (selector: string) => {
  let start = editorCss.indexOf(`${selector} {`);
  while (start >= 0) {
    const block = editorCss.slice(start, editorCss.indexOf('}', start));
    if (block.includes('--cm-')) return block;
    start = editorCss.indexOf(`${selector} {`, start + 1);
  }
  throw new Error(`No colors for ${selector}`);
};
const themes = {
  light: properties(blockOf('.code')),
  dark: new Map([
    ...properties(blockOf('.code')),
    ...properties(blockOf(".code[data-editor-theme='dark']")),
  ]),
  contrast: new Map([
    ...properties(blockOf('.code')),
    ...properties(blockOf(".code[data-editor-theme='contrast']")),
  ]),
};

/** A color: hexadecimal, or a variable of the tokens followed to its value. */
function resolve(value: string, theme: Map<string, string>): string {
  const variable = /^var\((--[\w-]+)\)$/.exec(value);
  if (!variable) return value;
  const next = theme.get(variable[1]!) ?? root.get(variable[1]!);
  if (!next) throw new Error(`Unknown ${variable[1]}`);
  return resolve(next, theme);
}

function luminance(hex: string): number {
  const digits = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((at) => {
    const channel = Number.parseInt(digits.slice(at, at + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
};

describe('colors of the code', () => {
  for (const [name, theme] of Object.entries(themes)) {
    it(`reach 4.5:1 on the background of the "${name}" theme`, () => {
      const background = resolve(theme.get('--cm-fond')!, theme);
      for (const color of [
        '--cm-texte',
        '--cm-commande',
        '--cm-argument',
        '--cm-math',
        '--cm-commentaire',
      ]) {
        const value = resolve(theme.get(color)!, theme);
        expect(contrast(value, background), `${name} ${color} ${value}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    });
  }

  it('shows the commands in blue, no longer in the green of the interface', () => {
    const command = resolve(themes.light.get('--cm-commande')!, themes.light);
    const [r, g, b] = [0, 2, 4].map((at) => Number.parseInt(command.slice(1 + at, 3 + at), 16));
    expect(b!).toBeGreaterThan(r! + 60);
    expect(b!).toBeGreaterThan(g! + 60);
  });
});
