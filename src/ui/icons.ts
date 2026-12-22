const svg = (body: string, fill = false): string =>
  `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" ${
    fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"'
  }>${body}</svg>`;

export const icons = {
  play: svg('<path d="M4 2.6v10.8L13.2 8z"/>', true),
  pause: svg('<rect x="3.4" y="2.6" width="3.4" height="10.8" rx="1"/><rect x="9.2" y="2.6" width="3.4" height="10.8" rx="1"/>', true),
  back: svg('<path d="M10.5 3.2 5.2 8l5.3 4.8z"/><rect x="2.8" y="3.2" width="1.8" height="9.6" rx=".6"/>', true),
  step: svg('<path d="M5.5 3.2 10.8 8l-5.3 4.8z"/><rect x="11.4" y="3.2" width="1.8" height="9.6" rx=".6"/>', true),
  reset: svg('<path d="M3 8a5 5 0 1 0 1.6-3.7"/><path d="M3 2.6v3h3"/>'),
  guide: svg('<path d="M8 3.8C6.6 2.9 4.6 2.6 2.4 2.8v9.4c2.2-.2 4.2.1 5.6 1 1.4-.9 3.4-1.2 5.6-1V2.8c-2.2-.2-4.2.1-5.6 1z"/><path d="M8 3.8v9.4"/>'),
  quiz: svg('<circle cx="8" cy="8" r="6"/><path d="M6.2 6.3c.2-1 .9-1.5 1.8-1.5 1.1 0 1.8.7 1.8 1.6 0 1.3-1.8 1.4-1.8 2.7"/><path d="M8 11.3v.1"/>'),
  share: svg('<circle cx="4" cy="8" r="1.8"/><circle cx="12" cy="3.8" r="1.8"/><circle cx="12" cy="12.2" r="1.8"/><path d="m5.6 7.1 4.8-2.5M5.6 8.9l4.8 2.5"/>'),
  menu: svg('<circle cx="3.4" cy="8" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="12.6" cy="8" r="1.4"/>', true),
  undo: svg('<path d="M5.6 3 2.6 6l3 3"/><path d="M2.8 6h6.4a3.6 3.6 0 0 1 0 7.2H6"/>'),
  redo: svg('<path d="m10.4 3 3 3-3 3"/><path d="M13.2 6H6.8a3.6 3.6 0 0 0 0 7.2H10"/>'),
  check: svg('<path d="m3 8.6 3.2 3.2L13 4.6"/>'),
  cross: svg('<path d="m4 4 8 8M12 4l-8 8"/>'),
};
