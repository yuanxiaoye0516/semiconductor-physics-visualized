import katex from 'katex';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Renders mixed Chinese prose and inline `$...$` LaTeX fragments using KaTeX HTML-only mode
 * (zero `.katex-mathml` hidden copy nodes, zero raw `_` / `^` leaks).
 */
export function renderRichText(host: HTMLElement, text: string): void {
  host.innerHTML = '';
  const parts = text.split(/(\$[^$]+\$)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('$') && part.endsWith('$') && part.length >= 2) {
      const span = document.createElement('span');
      span.className = 'rt-math';
      katex.render(part.slice(1, -1), span, { throwOnError: false, output: 'html' });
      host.appendChild(span);
    } else {
      host.appendChild(document.createTextNode(part));
    }
  }
}

/**
 * Typesets SVG `<text>` labels containing lightweight `_sub`, `_{sub}`, `^sup`, `^{sup}` markers
 * into real typographic `<tspan>` subscripts/superscripts with proper baseline restoration.
 */
export function setSvgMathText(textEl: SVGTextElement, raw: string): void {
  textEl.textContent = '';
  let i = 0;
  let pendingShift = 0;
  let buf = '';

  const flushPlain = () => {
    if (!buf) return;
    const t = document.createElementNS(SVG_NS, 'tspan');
    if (pendingShift !== 0) {
      t.setAttribute('dy', String(-pendingShift));
      pendingShift = 0;
    }
    t.textContent = buf;
    textEl.appendChild(t);
    buf = '';
  };

  while (i < raw.length) {
    const ch = raw[i];
    if ((ch === '_' || ch === '^') && i + 1 < raw.length) {
      // Skip lone underscore surrounded by spaces
      if (raw[i + 1] === ' ') {
        buf += ch;
        i++;
        continue;
      }
      flushPlain();
      const isSub = ch === '_';
      let token = '';
      if (raw[i + 1] === '{') {
        const end = raw.indexOf('}', i + 2);
        if (end !== -1) {
          token = raw.slice(i + 2, end);
          i = end + 1;
        } else {
          token = raw[i + 1];
          i += 2;
        }
      } else {
        token = raw[i + 1];
        i += 2;
      }
      const shift = isSub ? 2.6 : -3.4;
      const t = document.createElementNS(SVG_NS, 'tspan');
      t.setAttribute('dy', String(shift - pendingShift));
      t.setAttribute('font-size', '74%');
      t.textContent = token;
      textEl.appendChild(t);
      pendingShift = shift;
      continue;
    }
    buf += ch;
    i++;
  }
  flushPlain();
}
