// ── Utils ─────────────────────────────────────────────────────────────────────
// Escapes untrusted text (AI answers, spreadsheet values) before it reaches innerHTML.
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { escapeHtml };
}
