const stroke = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const solid = body => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;

/** The four answer blocks. Order matches the answer index. */
export const BLOCK_PATHS = [
    'M3 21V12a9 9 0 0 1 18 0v9h-6v-9a3 3 0 0 0-6 0v9z',
    'M12 1.8c4.2 5 7.4 8.6 7.4 12.9a7.4 7.4 0 0 1-14.8 0C4.6 10.4 7.8 6.8 12 1.800z',
    'M12 11.200a4.8 4.8 0 1 1 5.2-5a4.8 4.8 0 1 1-1.2 9.300a4.4 4.4 0 1 1-8 0A4.8 4.8 0 1 1 6.8 6.200a4.8 4.8 0 0 1 5.2-4.700z',
    'M21 14.600A9.5 9.5 0 1 1 9.4 3a7.6 7.6 0 0 0 11.6 11.600z'
];
export const BLOCKS = [
    { key: 'a', name: 'Arch' }, { key: 'b', name: 'Drop' }, { key: 'c', name: 'Clover' }, { key: 'd', name: 'Moon' }
].map((block, i) => ({ ...block, svg: solid(`<path d="${BLOCK_PATHS[i]}"/>`) }));

export const icons = {
    sound: stroke('<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.200a8.2 8.2 0 0 1 0 11.6"/>'),
    muted: stroke('<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500z" fill="currentColor"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>'),
    full: stroke('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    close: stroke('<path d="M6 6l12 12M18 6L6 18"/>'),
    check: stroke('<path d="M5 12.500l4.5 4.500L19 7.5" stroke-width="3"/>'),
    cross: stroke('<path d="M7 7l10 10M17 7L7 17" stroke-width="3"/>'),
    edit: stroke('<path d="M4 20l1-4.500L16 4.500l3.5 3.500L8.5 19z"/>'),
    trash: stroke('<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>'),
    copy: stroke('<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    open: stroke('<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>'),
    plus: stroke('<path d="M12 5v14M5 12h14"/>'),
    dice: stroke('<rect x="4" y="4" width="16" height="16" rx="5"/><path d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01" stroke-width="3"/>'),
    replay: stroke('<path d="M4 5v5h5"/><path d="M4.6 10A8 8 0 1 1 4 14"/>'),
    list: stroke('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
    flame: solid('<path d="M12.5 2c.5 4-4.8 6-4.8 11 0 1 .3 1.9.7 2.6-1.7-.7-2.3-2.3-2.3-3.700C4.2 14 3.9 21.5 12 22c7.5 0 8.8-6.2 7-10-.9-2-1.5-2.4-1.7-4-1 .6-1.5 1.7-1.5 2.800C14.4 8.8 14.8 4.5 12.5 2z"/>'),
    target: stroke('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>'),
    bolt: solid('<path d="M13.5 2L4.5 14H11l-1 8 9.5-12.500H13z"/>')
};

/** Fills every <i data-icon="name"> under `root`. */
export function hydrateIcons(root = document) {
    for (const el of root.querySelectorAll('[data-icon]')) el.innerHTML = icons[el.dataset.icon] ?? '';
    for (const el of root.querySelectorAll('[data-block]')) el.innerHTML = BLOCKS[el.dataset.block].svg;
}
