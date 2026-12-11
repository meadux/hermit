// Hermit's logo: a hermit crab and its shell drawn with one even line (currentColor, so white on dark
// themes and black on light ones); only the shell's spiral is orange.
(() => {
  const O = '#FF8A2B';
  const BODY = '<circle cx="82" cy="62" r="34"/>'
    + '<path d="M60 62 A22 22 0 0 1 104 62 A18 18 0 0 1 68 62 A14 14 0 0 1 96 62 A10 10 0 0 1 76 62 A6 6 0 0 1 88 62" stroke="' + O + '" stroke-width="5"/>'
    + '<path d="M26 104 A14 12 0 0 1 54 104 Z"/>'
    + '<path d="M34 93 L25 76"/><path d="M44 92 L40 68"/>'
    + '<circle cx="23" cy="70" r="6.5"/><circle cx="39" cy="62" r="6.5"/>'
    + '<circle cx="22.5" cy="71" r="1.6" fill="currentColor" stroke="none"/><circle cx="38.5" cy="63" r="1.6" fill="currentColor" stroke="none"/>'
    + '<path d="M13 94 L6.22 89.76 A8 8 0 1 0 12.72 86 Z"/>'
    + '<path d="M30 104 L26 112"/><path d="M50 104 L54 112"/>';
  // weight thickens only the white lines, so the logo can sit next to the heavy wordmark; the spiral stays at 5
  function svg(size, { cls = '', label = '', weight = 5 } = {}) {
    const a11y = label ? 'role="img" aria-label="' + label + '"' : 'aria-hidden="true"';
    return '<svg class="mark' + (cls ? ' ' + cls : '') + '" viewBox="0 0 128 128" width="' + size + '" height="' + size + '" '
      + 'fill="none" stroke="currentColor" stroke-width="' + weight + '" stroke-linecap="round" stroke-linejoin="round" ' + a11y + '>' + BODY + '</svg>';
  }
  window.Mark = { svg, body: BODY };
})();
