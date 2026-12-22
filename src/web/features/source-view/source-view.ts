import { clear, h } from '../../shared/dom.js';
import { mayHoldJsx } from './jsx.js';
import { splitIntoLines } from './lines.js';
import { changedLines } from './marks.js';
import { tokenize } from './tokenizer.js';
import type { Token } from './tokens.js';

export interface SourceView {
  /** The scrollable element to put in a panel. */
  readonly element: HTMLElement;
  /** Fills the pre-sized rows with highlighted code. Falls back to plain text if highlighting fails. */
  showCode(code: string): void;
  /** Grey bars with the real line numbers, so the final code takes exactly the same space. */
  showPlaceholder(): void;
  /** Replaces the lines with a short message, for example when the source could not be loaded. */
  showMessage(content: Node): void;
  /** Marks the lines (1-based, inside this symbol) that contain calls. */
  setCallLines(lines: readonly number[]): void;
  /** Marks the lines of the row the user is looking at more strongly. */
  setActiveLines(lines: readonly number[]): void;
  /** Scrolls the source, and only the source, so the line is visible. */
  reveal(line: number): void;
}

const BAR_WIDTHS = [62, 38, 74, 51, 29, 66, 44, 80, 35, 58];

function tokensToFragment(tokens: readonly Token[]): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const token of tokens) {
    if (token.type === 'plain') fragment.append(document.createTextNode(token.text));
    else fragment.append(h('span', { class: `tok-${token.type}`, text: token.text }));
  }
  return fragment;
}

/** Highlighted lines, or null when the tokenizer failed and plain text should be used instead. */
function highlight(code: string, jsx: boolean): Token[][] | null {
  try {
    return splitIntoLines(tokenize(code, { jsx }));
  } catch {
    return null;
  }
}

/** Shows the lines of a symbol. The path of its `file` tells in which language they are written. */
export function createSourceView(startLine: number, lineCount: number, label: string, file: string): SourceView {
  const jsx = mayHoldJsx(file);
  const element = h('div', { class: 'src', attrs: { role: 'group', tabindex: '0', 'aria-label': label } });
  let rows: HTMLElement[] = [];
  let codeCells: HTMLElement[] = [];
  let callLines: ReadonlySet<number> = new Set();
  let activeLines: ReadonlySet<number> = new Set();
  /** The marks currently painted on `rows`; a fresh build starts with none. */
  let shownCall: ReadonlySet<number> = new Set();
  let shownActive: ReadonlySet<number> = new Set();
  let count = Math.max(lineCount, 1);

  function build(total: number, placeholder: boolean): void {
    clear(element);
    count = total;
    const digits = String(startLine + total - 1).length;
    element.style.setProperty('--digits', String(digits));
    element.classList.toggle('is-placeholder', placeholder);
    rows = [];
    codeCells = [];
    shownCall = new Set();
    shownActive = new Set();
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < total; index += 1) {
      const code = h('span', { class: 'code' });
      if (placeholder) code.append(h('span', { class: 'bar', attrs: { style: `--w:${BAR_WIDTHS[index % BAR_WIDTHS.length] ?? 50}%` } }));
      const row = h('div', { class: 'line' }, [h('span', { class: 'no', text: String(startLine + index), attrs: { 'aria-hidden': 'true' } }), code]);
      rows.push(row);
      codeCells.push(code);
      fragment.append(row);
    }
    element.append(fragment);
    applyMarks();
  }

  function applyMarks(): void {
    for (const line of changedLines(shownCall, callLines)) rows[line - 1]?.classList.toggle('is-call', callLines.has(line));
    for (const line of changedLines(shownActive, activeLines)) rows[line - 1]?.classList.toggle('is-active', activeLines.has(line));
    shownCall = callLines;
    shownActive = activeLines;
  }

  build(count, true);

  return {
    element,
    showPlaceholder: () => build(count, true),
    showCode(code) {
      const lines = highlight(code, jsx);
      const texts = code.split('\n');
      if (texts.length !== rows.length) build(texts.length, false);
      element.classList.remove('is-placeholder');
      codeCells.forEach((cell, index) => {
        clear(cell);
        const tokens = lines?.[index];
        if (tokens) cell.append(tokensToFragment(tokens));
        else cell.textContent = texts[index] ?? '';
      });
    },
    showMessage(content) {
      clear(element);
      rows = [];
      codeCells = [];
      shownCall = new Set();
      shownActive = new Set();
      element.classList.remove('is-placeholder');
      element.append(h('div', { class: 'src-message' }, [content]));
    },
    setCallLines(lines) {
      callLines = new Set(lines);
      applyMarks();
    },
    setActiveLines(lines) {
      activeLines = new Set(lines);
      applyMarks();
    },
    reveal(line) {
      const row = rows[line - 1];
      if (!row) return;
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      const margin = row.offsetHeight * 2;
      if (top - margin < element.scrollTop) element.scrollTop = Math.max(0, top - margin);
      else if (bottom + margin > element.scrollTop + element.clientHeight) element.scrollTop = bottom + margin - element.clientHeight;
    },
  };
}
