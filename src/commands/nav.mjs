// nav.mjs — pilotage complet du navigateur autonome (tabs, open, read, snapshot, click,
// type, press, eval, wait, shot). Permet à un agent de tout faire sans intervention humaine.

import fs from 'node:fs';
import path from 'node:path';
import {
  CdpClient,
  captureScreenshotSafe,
  buildInteractiveSnapshotScript,
  evalInPage,
  insertTextClean,
  listPageTargets,
  pressKey,
  realMouseClick,
  selectTarget,
  withPage,
} from '../browser/cdp.mjs';
import { ensurePort } from '../browser/client.mjs';
import { dismissOverlays } from '../browser/autonomy.mjs';
import { stateDir } from '../paths.mjs';
import { print } from '../output.mjs';

const snapshotFile = (env) => path.join(stateDir(env), 'last-snapshot.json');

function readSnapshot(env) {
  try {
    return JSON.parse(fs.readFileSync(snapshotFile(env), 'utf8'));
  } catch {
    return null;
  }
}

/** Coordonnées d'un élément : @eN (dernier snapshot), sélecteur CSS, ou texte visible. */
async function resolveTargetCoords(cdp, selectorOrRef, env) {
  const s = String(selectorOrRef || '').trim();
  if (s.startsWith('@e')) {
    const snap = readSnapshot(env);
    const el = snap?.elements?.find((e) => e.ref === s);
    if (!el) throw new Error(`Ref ${s} introuvable. Lancez "ai-bridge nav snapshot" d'abord.`);
    return { x: el.x, y: el.y, label: el.label, ref: s };
  }
  const found = await evalInPage(
    cdp,
    `((q) => {
      function vis(el) {
        if (!el || !el.getBoundingClientRect) return false;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return r.width > 2 && r.height > 2;
      }
      try {
        const el = document.querySelector(q);
        if (el && vis(el)) {
          el.scrollIntoView({ block: 'center', inline: 'center' });
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, match: 'css' };
        }
      } catch {}
      const exactOnly = q.length <= 6;
      const ql = q.toLowerCase();
      let best = null;
      function walk(root, depth) {
        if (!root || depth > 8) return;
        const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let n = tw.nextNode();
        while (n) {
          if (vis(n)) {
            const label = (n.getAttribute('aria-label') || n.innerText || n.textContent || '').replace(/\\s+/g, ' ').trim();
            const ll = label.toLowerCase();
            const ok = exactOnly ? ll === ql : ll.includes(ql);
            if (ok && label.length < 200) {
              const r = n.getBoundingClientRect();
              const area = r.width * r.height;
              if (!best || area < best.area) best = { el: n, area };
            }
          }
          if (n.shadowRoot) walk(n.shadowRoot, depth + 1);
          n = tw.nextNode();
        }
      }
      walk(document.body || document.documentElement, 0);
      if (best) {
        best.el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = best.el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, match: 'text' };
      }
      return null;
    })(${JSON.stringify(s)})`,
  );
  if (!found) throw new Error(`Élément introuvable pour "${s}"`);
  return found;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function run({ args = [], flags = {}, config, json = false, env = process.env } = {}) {
  const sub = args[0] || 'tabs';
  const rest = args.slice(1);
  const port = await ensurePort(config);

  if (sub === 'tabs') {
    const targets = await listPageTargets(port);
    const pages = targets.map((t) => ({ index: t.index, id: t.id, title: t.title, url: t.url }));
    print(json ? pages : pages.map((p, i) => `${i}: ${p.title} — ${p.url}`).join('\n') || '(aucun onglet)', { json });
    return 0;
  }

  if (sub === 'open') {
    const raw = rest[0];
    if (!raw) throw new Error('Usage: ai-bridge nav open <url> [--new]');
    const url = /^https?:\/\/|^about:|^file:|^chrome:/i.test(raw) ? raw : `https://${raw}`;

    if (flags.new) {
      const ver = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json());
      const bcdp = new CdpClient(ver.webSocketDebuggerUrl);
      await bcdp.connect();
      try {
        await bcdp.send('Target.createTarget', { url });
      } finally {
        await bcdp.close();
      }
      print(json ? { opened: true, newTab: true, url } : `ouvert (nouvel onglet): ${url}`, { json });
      return 0;
    }

    const res = await withPage(port, flags.tab, async (cdp) => {
      await cdp.send('Page.navigate', { url });
      for (let i = 0; i < 40; i++) {
        const st = await evalInPage(cdp, '({ readyState: document.readyState, url: location.href, title: document.title })').catch(() => null);
        if (st && (st.readyState === 'complete' || st.readyState === 'interactive') && st.url !== 'about:blank') {
          await dismissOverlays(cdp);
          return st;
        }
        await sleep(250);
      }
      return evalInPage(cdp, '({ readyState: document.readyState, url: location.href, title: document.title })');
    });
    print(json ? res : `${res.title}\n${res.url}`, { json });
    return 0;
  }

  if (sub === 'snapshot') {
    const maxItems = Number(flags.max || 120);
    const snap = await withPage(port, flags.tab, async (cdp, target) => {
      await dismissOverlays(cdp);
      const data = await evalInPage(cdp, buildInteractiveSnapshotScript(maxItems));
      return { tabId: target.id, ...data };
    });
    fs.mkdirSync(stateDir(env), { recursive: true });
    fs.writeFileSync(snapshotFile(env), JSON.stringify(snap, null, 2));
    if (json) {
      print(snap, { json: true });
    } else {
      const lines = [
        `URL: ${snap.url}`,
        `Title: ${snap.title} (${snap.viewport?.width}x${snap.viewport?.height})`,
        `Interactifs (${snap.elements?.length || 0}):`,
        ...(snap.elements || []).map((el) => `  ${el.ref} <${el.role}> "${el.label}" (${Math.round(el.x)},${Math.round(el.y)})${el.disabled ? ' [disabled]' : ''}`),
      ];
      print(lines.join('\n'), { json: false });
    }
    return 0;
  }

  if (sub === 'read') {
    const maxLen = Number(flags.max || 8000);
    const selector = flags.selector || null;
    const res = await withPage(port, flags.tab, async (cdp) =>
      evalInPage(
        cdp,
        `((sel, maxLen) => {
          const node = sel ? document.querySelector(sel) : document.body;
          const text = (node?.innerText || '').trim();
          return { url: location.href, title: document.title, length: text.length, text: text.slice(0, maxLen), truncated: text.length > maxLen };
        })(${JSON.stringify(selector)}, ${maxLen})`,
      ),
    );
    print(json ? res : res.text, { json });
    return 0;
  }

  if (sub === 'click') {
    const target = rest[0];
    if (!target) throw new Error('Usage: ai-bridge nav click <@eN|css|texte> [--tab <ref>]');
    const res = await withPage(port, flags.tab, async (cdp) => {
      const pos = await resolveTargetCoords(cdp, target, env);
      await cdp.send('Page.bringToFront').catch(() => {});
      await realMouseClick(cdp, pos.x, pos.y);
      return { clicked: target, ...pos };
    });
    print(json ? res : `cliqué: ${target} (${res.match || 'ref'})`, { json });
    return 0;
  }

  if (sub === 'type') {
    const target = rest[0];
    const text = rest.slice(1).join(' ');
    if (!target || !text) throw new Error('Usage: ai-bridge nav type <@eN|css> <texte> [--clear] [--enter]');
    const res = await withPage(port, flags.tab, async (cdp) => {
      const pos = await resolveTargetCoords(cdp, target, env);
      await cdp.send('Page.bringToFront').catch(() => {});
      await realMouseClick(cdp, pos.x, pos.y);
      await sleep(120);
      if (flags.clear) {
        await pressKey(cdp, 'a', 2);
        await pressKey(cdp, 'Backspace');
      }
      await insertTextClean(cdp, text);
      if (flags.enter) {
        await sleep(120);
        await pressKey(cdp, 'Enter');
      }
      return { typed: true, chars: text.length, enter: Boolean(flags.enter), ...pos };
    });
    print(json ? res : `tapé ${res.chars} caractères${res.enter ? ' + Entrée' : ''}`, { json });
    return 0;
  }

  if (sub === 'press') {
    const key = rest[0];
    if (!key) throw new Error('Usage: ai-bridge nav press <Enter|Escape|Tab|...>');
    await withPage(port, flags.tab, async (cdp) => pressKey(cdp, key));
    print(json ? { pressed: key } : `pressé: ${key}`, { json });
    return 0;
  }

  if (sub === 'eval') {
    const expr = rest.join(' ');
    if (!expr) throw new Error('Usage: ai-bridge nav eval "<expression JS>"');
    const value = await withPage(port, flags.tab, async (cdp) => evalInPage(cdp, expr));
    print(json ? { value } : value, { json });
    return 0;
  }

  if (sub === 'wait') {
    const timeoutSec = Number(flags.timeout || 30);
    const text = flags.text ? String(flags.text) : null;
    const selector = flags.selector ? String(flags.selector) : null;
    if (!text && !selector) throw new Error('Usage: ai-bridge nav wait --text <str> | --selector <css> [--timeout 30]');
    const res = await withPage(port, flags.tab, async (cdp) => {
      const deadline = Date.now() + timeoutSec * 1000;
      while (Date.now() < deadline) {
        const ok = await evalInPage(
          cdp,
          `((txt, sel) => {
            const okTxt = !txt || (document.body?.innerText || '').includes(txt);
            const okSel = !sel || Boolean(document.querySelector(sel));
            return okTxt && okSel;
          })(${JSON.stringify(text)}, ${JSON.stringify(selector)})`,
        );
        if (ok) return { matched: true, text, selector };
        await sleep(350);
      }
      throw new Error(`Timeout (${timeoutSec}s) en attente de ${text || selector}`);
    });
    print(json ? res : `trouvé: ${text || selector}`, { json });
    return 0;
  }

  if (sub === 'shot') {
    const outPath = rest[0];
    if (!outPath) throw new Error('Usage: ai-bridge nav shot <fichier.png> [--tab <ref>]');
    const abs = path.resolve(outPath);
    const res = await withPage(port, flags.tab, async (cdp, target) => {
      const buf = await captureScreenshotSafe(cdp, 'png');
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, buf);
      return { saved: abs, bytes: buf.length, tabTitle: target.title, tabUrl: target.url };
    });
    print(json ? res : `capture: ${res.saved} (${res.bytes} octets)`, { json });
    return 0;
  }

  throw new Error(`Sous-commande nav inconnue: "${sub}". Voir "ai-bridge help nav".`);
}
