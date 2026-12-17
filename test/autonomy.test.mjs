import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COOKIE_SELECTORS, OVERLAY_SCRIPT } from '../src/browser/autonomy.mjs';

test('sélecteurs cookies : bannières connues couvertes', () => {
  assert.ok(COOKIE_SELECTORS.includes('#onetrust-accept-btn-handler'));
  assert.ok(COOKIE_SELECTORS.length >= 8);
  for (const sel of COOKIE_SELECTORS) assert.equal(typeof sel, 'string');
});

test('script overlay : valide et contient les sélecteurs', () => {
  assert.match(OVERLAY_SCRIPT, /onetrust-accept-btn-handler/);
  assert.match(OVERLAY_SCRIPT, /cookie-text/);
  // le script doit être une expression JS valide
  assert.doesNotThrow(() => new Function(`return ${OVERLAY_SCRIPT}`));
});

test('script overlay : détecte une bannière OneTrust simulée', () => {
  const clicked = [];
  const fakeEl = {
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    getBoundingClientRect: () => ({ width: 100, height: 30, left: 0, top: 0 }),
    getAttribute: (n) => (n === 'aria-label' ? 'Accept all' : null),
    innerText: 'Accept all',
    click() { clicked.push('btn'); },
  };
  const sandbox = {
    document: {
      querySelector: (sel) => (sel === '#onetrust-accept-btn-handler' ? fakeEl : null),
      querySelectorAll: () => [],
      body: {},
    },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
  };
  const fn = new Function('document', 'getComputedStyle', `return ${OVERLAY_SCRIPT}`);
  const res = fn(sandbox.document, sandbox.getComputedStyle);
  assert.equal(res, 'cookie:#onetrust-accept-btn-handler');
  assert.deepEqual(clicked, ['btn']);
});
