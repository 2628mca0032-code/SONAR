'use strict';
const glyphs={
 settings:'<path d="m9.6 4 .6-2h3.6l.6 2 2.2 1.3 2.2-.5 1.9 3.3-1.5 1.6v4.6l1.5 1.6-1.9 3.3-2.2-.5-2.2 1.3-.6 2h-3.6l-.6-2-2.2-1.3-2.2.5-1.9-3.3 1.5-1.6V9.7L3.3 8.1l1.9-3.3 2.2.5Z"/><circle cx="12" cy="12" r="3.3"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/>',
 moon:'<path d="M20.8 14A9 9 0 1 1 10 3a8.1 8.1 0 0 0 10.8 11Z"/>',
 search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
 edit:'<path d="M14 5l5 5M4 21l5-1L21 8a2 2 0 0 0 0-3l-2-2a2 2 0 0 0-3 0L4 15Z"/>',
 expand:'<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"/>',

 bus:'<rect x="5" y="3" width="14" height="16" rx="3"/><path d="M5 12h14M5 6h14M7 19v2m10-2v2M3 8v3m18-3v3M8.5 15.5h.1m6.8 0h.1"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
 northeast:'<path d="M6 18 18 6H7m11 0v11"/>',
 back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 14h.1m3.9 0h.1m3.9 0h.1M8 17h.1m3.9 0h.1"/>',
 pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>',
 target:'<circle cx="12" cy="12" r="7.4"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
 route:'<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M9 6h8a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h8"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-8.5 16-8.5 16 0"/>',
 logout:'<path d="M9 4H4v16h5m0-8h12m-5-5 5 5-5 5"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
 chevron:'<path d="m6 9 6 6 6-6"/>',
 right:'<path d="m9 6 6 6-6 6"/>',
 cap:'<path d="m2 9 10-5 10 5-10 5L2 9Zm4 2v6q6 5 12 0v-6m4-2v7"/>',
 radio:'<circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
 close:'<path d="m5 5 14 14m0-14L5 19"/>',check:'<path d="m4 12 5 5L20 6"/>',
 layers:'<path d="m2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
 fit:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
 pause:'<path d="M8 5v14m8-14v14" stroke-width="3.5"/>',
 play:'<path fill="currentColor" d="M6 4v16l13-8Z"/>',plus:'<path d="M5 12h14M12 5v14"/>',
 minus:'<path d="M5 12h14"/>',repeat:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/>',
 map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Zm6-3v15m6-12v15"/>',
 nav:'<path d="m3 11 18-8-8 18-2-8-8-2Z"/>',
 alerts:'<path d="M5 11c0-10 14-10 14 0l2 6H3Zm5 9h4M12 3v1"/>',
 information:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.2"/>',
 eye:'<path d="M2 12q10-16 20 0-10 16-20 0Z"/><circle cx="12" cy="12" r="3"/>',
 up:'<path d="M12 20V4m-7 7 7-7 7 7"/>'
};
function icon(name,w=19) {
  return '<svg class="ic" aria-hidden="true" width="'+w+'" height="'+w+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+glyphs[name]+'</svg>';
}
function escapeHTML(input) {
  return String(input??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
const esc=escapeHTML;

