// Contact details assembled at runtime so the address never appears as plain
// text (or as a mailto: link) in the HTML, JS or locale files that scrapers read.
// Each part is stored as reversed character codes. Nothing writes the address
// into a page's HTML either, except the reveal button below when a visitor
// presses it: the 3D site draws it on the canvas, which holds no text to read.
const PARTS = [[111, 102, 110, 105], [108, 101, 105, 99, 100, 114, 111, 110], [109, 111, 99]];
const decode = (p) => String.fromCharCode(...[...p].reverse());

export const email = () => `${decode(PARTS[0])}@${decode(PARTS[1])}.${decode(PARTS[2])}`;
/** Open the visitor's mail app, optionally with a prefilled subject and body. */
export const openMail = ({ subject, body } = {}) => {
  const q = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body)}`].filter(Boolean);
  window.location.href = `${'mai'}${'lto'}:${email()}${q.length ? `?${q.join('&')}` : ''}`;
};

// Social profiles, shown as icons only (no text labels). To add a network,
// add an entry here, a matching glyph in SOCIAL_ICONS (main.js) and an inline
// SVG link in the index.html / privacy.html fallbacks. `label` is the
// accessible name / tooltip.
export const SOCIALS = [
  { id: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/nordcielinc/' },
  { id: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/company/nordciel/' },
];

/**
 * Wire up the page's email controls. Neither puts the address in the page
 * until a visitor acts, so a crawler does not find it, even one that runs
 * scripts; and both ignore clicks made by a script rather than a person.
 *
 *   <a data-email>             opens the visitor's mail app when pressed. It keeps
 *                              its own text (give it a label with data-i18n);
 *                              data-email-subject / data-email-body prefill the
 *                              message (set them with data-i18n-attr to translate).
 *   <button data-email-reveal> is replaced by the address, as text, when pressed:
 *                              for visitors with no mail app to open.
 */
export function applyEmailLinks(root = document) {
  root.querySelectorAll('[data-email]').forEach((a) => {
    a.href = '#';
    if (a.dataset.emailBound) return;
    a.dataset.emailBound = '1';
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (e.isTrusted) openMail({ subject: a.dataset.emailSubject, body: a.dataset.emailBody });
    });
  });
  root.querySelectorAll('[data-email-reveal]').forEach((b) => {
    if (b.dataset.emailBound) return;
    b.dataset.emailBound = '1';
    b.addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      const shown = document.createElement('span');
      shown.className = 'email-shown';
      shown.tabIndex = -1;
      shown.textContent = email();
      b.replaceWith(shown);
      shown.focus();
    });
  });
}
