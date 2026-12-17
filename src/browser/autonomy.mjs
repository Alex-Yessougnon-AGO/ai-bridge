// autonomy.mjs — ce qui évite toute intervention humaine dans le navigateur :
// fermeture automatique des bannières de cookies / consentement, scripts d'overlay.

import { evalInPage } from './cdp.mjs';

/** Sélecteurs connus des bannières de consentement (OneTrust, Truste, Cookiebot, variantes). */
export const COOKIE_SELECTORS = [
  '#onetrust-accept-btn-handler',
  '#accept-recommended-btn-handler',
  '#truste-consent-button',
  '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll',
  '#cookie-consent-accept',
  '#cookieConsentAccept',
  'button[data-testid="cookie-policy-manage-dialog-accept-button"]',
  'button[data-testid="accept-all-cookies"]',
  'button[aria-label="Accept all cookies"]',
  'button[aria-label="Accepter tous les cookies"]',
  'button[aria-label="Accept all"]',
  'button[aria-label="Tout accepter"]',
];

/** Script injecté dans la page : clique la première bannière cookies visible. Retourne le sélecteur ou null. */
export const OVERLAY_SCRIPT = `(() => {
  const known = ${JSON.stringify(COOKIE_SELECTORS)};
  const vis = (el) => {
    if (!el) return false;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  };
  const labelOf = (el) =>
    (el.getAttribute('aria-label') || el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();

  for (const sel of known) {
    let el = null;
    try { el = document.querySelector(sel); } catch {}
    if (el && vis(el)) { el.click(); return 'cookie:' + sel; }
  }

  const RE = /^(accept all( cookies)?|accept|tout accepter|accepter tout|accepter( tous les cookies)?|j'accepte|i agree|agree|got it|allow all|ok, got it)$/i;
  const buttons = [...document.querySelectorAll('button, [role="button"]')].filter(vis);
  for (const b of buttons) {
    const label = labelOf(b);
    if (!RE.test(label)) continue;
    let inConsentContext = false;
    let n = b;
    for (let i = 0; i < 6 && n; i++, n = n.parentElement) {
      const cls = typeof n.className === 'string' ? n.className : '';
      if (/cookie|consent|gdpr|onetrust|privac/i.test((n.id || '') + ' ' + cls)) { inConsentContext = true; break; }
    }
    if (inConsentContext) { b.click(); return 'cookie-text:' + label; }
  }
  return null;
})()`;

/**
 * Ferme les bannières cookies visibles sur la page courante (silencieux, jamais bloquant).
 * @returns {Promise<string|null>} ce qui a été cliqué, ou null
 */
export async function dismissOverlays(cdp) {
  try {
    return await evalInPage(cdp, OVERLAY_SCRIPT, { timeoutMs: 4000 });
  } catch {
    return null;
  }
}
