import type { Locale } from '@/shared/i18n/types';
import { translate } from '@/shared/i18n/translate';
import type { DiagramPalette } from './diagrams';
import { renderDiagram } from './diagrams';
import { highlightCode } from './highlight';

export interface ReaderOptions {
  codeWrap: boolean;
  showCodeLanguage: boolean;
  highlight: boolean;
}

function detectLanguage(element: Element | null): string | null {
  if (!element) return null;
  for (const token of element.className.split(/\s+/)) {
    const lowered = token.toLowerCase();
    for (const prefix of ['language-', 'lang-', 'highlight-source-']) {
      if (lowered.startsWith(prefix) && lowered.length > prefix.length) {
        return lowered.slice(prefix.length);
      }
    }
  }
  return null;
}

// Shiki/VitePress put the language on a wrapper and leave the theme classes on the
// `<pre>`, so the fence language is one or two levels up rather than in the block.
function wrapperLanguage(pre: Element): string | null {
  let node = pre.parentElement;
  for (let depth = 0; node && depth < 2; depth += 1, node = node.parentElement) {
    const language = detectLanguage(node);
    if (language) return language;
  }
  return null;
}

const COPY_ICON =
  '<svg class="icon-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
const DONE_ICON =
  '<svg class="icon-done" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5"/></svg>';

function createCopyButton(doc: Document, locale: Locale): HTMLButtonElement {
  const label = translate(locale, 'reader.codeCopy');
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'code-copy';
  button.setAttribute('aria-label', label);
  button.setAttribute('title', label);
  button.dataset['copyLabel'] = label;
  button.dataset['copiedLabel'] = translate(locale, 'reader.codeCopied');
  button.innerHTML = `${COPY_ICON}${DONE_ICON}`;
  return button;
}

const MAX_CODE_HTML_CHECK = 400_000;

// Cheap gate for the document memo: an article without a code block should not be
// rebuilt just because the highlighter finished loading.
export function containsCode(html: string | null): boolean {
  return html !== null && html.length <= MAX_CODE_HTML_CHECK && /<\s*pre[\s>]/i.test(html);
}

// Same gate for mermaid fences: the diagram runtime is only fetched for a body
// that carries one.
export function containsDiagram(html: string | null): boolean {
  return html !== null && html.length <= MAX_CODE_HTML_CHECK && /language-mermaid/i.test(html);
}

export function transformCodeBlocks(
  html: string,
  options: ReaderOptions,
  locale: Locale = 'en',
  palette: DiagramPalette | null = null,
): string {
  const doc = new DOMParser().parseFromString(`<div id="__body">${html}</div>`, 'text/html');
  const root = doc.getElementById('__body');
  if (!root) return html;

  for (const pre of Array.from(root.querySelectorAll('pre'))) {
    if (pre.parentElement?.classList.contains('code')) continue;

    const code = pre.querySelector('code');
    const language = detectLanguage(code) ?? detectLanguage(pre) ?? wrapperLanguage(pre);
    const source = (code ?? pre).textContent;
    // The diagram is drawn here, in the host realm: the body document runs no
    // scripts, so the renderer can never live inside the iframe.
    const diagram = language === 'mermaid' && palette ? renderDiagram(source, palette) : null;

    if (!diagram && options.highlight && code) {
      const highlighted = highlightCode(code.textContent, language);
      if (highlighted) {
        code.innerHTML = highlighted;
        code.classList.add('hljs');
      }
    }

    const container = doc.createElement('div');
    container.className = 'code';

    const meta = doc.createElement('div');
    meta.className = 'code-meta';
    if (options.showCodeLanguage && language) {
      const lang = doc.createElement('span');
      lang.className = 'code-lang';
      lang.textContent = language;
      meta.appendChild(lang);
    }
    const copyButton = createCopyButton(doc, locale);
    // A rendered diagram keeps no <pre>, so the button carries what it copies.
    if (diagram) copyButton.dataset['code'] = source;
    meta.appendChild(copyButton);

    pre.replaceWith(container);
    container.appendChild(meta);
    if (diagram) {
      const figure = doc.createElement('div');
      figure.className = 'code-diagram';
      const image = doc.createElement('img');
      // A data URL keeps the diagram inside the body CSP (`img-src … data:`) and
      // gives it the article's own zoom: a wide graph stays legible in the
      // lightbox instead of being squeezed into the column.
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(diagram)}`;
      image.alt = translate(locale, 'reader.diagram');
      figure.appendChild(image);
      container.appendChild(figure);
    } else {
      container.appendChild(pre);
    }
  }

  return root.innerHTML;
}
