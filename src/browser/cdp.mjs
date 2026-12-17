// cdp.mjs — Pure Node 24 Chrome DevTools Protocol client (zero npm dependencies)

export class CdpError extends Error {
  constructor(message, code, data) {
    super(message);
    this.name = 'CdpError';
    this.code = code;
    this.data = data;
  }
}

export class CdpClient {
  constructor(wsUrl, { timeoutMs = 20000, autoDismissDialogs = true } = {}) {
    this.wsUrl = wsUrl;
    this.timeoutMs = timeoutMs;
    this.autoDismissDialogs = autoDismissDialogs;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
  }

  async connect() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return this;
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        reject(new Error(`CDP WebSocket connect timeout (${this.timeoutMs}ms): ${this.wsUrl}`));
      }, this.timeoutMs);

      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });

      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket error on ${this.wsUrl}: ${err?.message || 'connection failed'}`));
      }, { once: true });

      ws.addEventListener('message', (ev) => {
        let msg;
        try {
          msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
        } catch {
          return;
        }
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej, timer: t } = this.pending.get(msg.id);
          clearTimeout(t);
          this.pending.delete(msg.id);
          if (msg.error) {
            rej(new CdpError(msg.error.message || 'CDP error', msg.error.code, msg.error.data));
          } else {
            res(msg.result || {});
          }
          return;
        }
        if (msg.method) {
          this._emit(msg.method, msg.params || {}, msg.sessionId);
          if (msg.method === 'Page.javascriptDialogOpening' && this.autoDismissDialogs) {
            this.send('Page.handleJavaScriptDialog', { accept: true }, msg.sessionId).catch(() => {});
          }
        }
      });

      ws.addEventListener('close', () => {
        this.closed = true;
        for (const [id, { reject: rej, timer: t }] of this.pending.entries()) {
          clearTimeout(t);
          rej(new Error('CDP WebSocket closed before response'));
          this.pending.delete(id);
        }
      });
    });
    return this;
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
    return () => this.listeners.get(method)?.delete(fn);
  }

  _emit(method, params, sessionId) {
    const fns = this.listeners.get(method);
    if (!fns) return;
    for (const fn of fns) {
      try { fn(params, sessionId); } catch {}
    }
  }

  send(method, params = {}, sessionId = undefined, timeoutOverride = undefined) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP WebSocket not open when calling ${method}`));
    }
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    const ms = timeoutOverride ?? this.timeoutMs;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout (${ms}ms) on ${method}`));
      }, ms);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify(payload));
    });
  }

  async close() {
    if (!this.ws) return;
    try { this.ws.close(); } catch {}
    this.ws = null;
  }
}

export async function fetchJson(url, timeoutMs = 3000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status} on ${url}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function listPageTargets(port) {
  const list = await fetchJson(`http://127.0.0.1:${port}/json/list`, 4000);
  return list
    .filter((t) => t.type === 'page' && t.webSocketDebuggerUrl)
    .map((t, idx) => ({
      index: idx,
      id: t.id,
      title: t.title || '',
      url: t.url || '',
      wsUrl: t.webSocketDebuggerUrl,
    }));
}

export function selectTarget(targets, selector) {
  if (!targets.length) throw new Error('Aucun onglet ouvert dans le navigateur autonome.');
  if (selector === undefined || selector === null || selector === '') {
    // Prefer first non-internal page, else index 0
    return targets.find((t) => !t.url.startsWith('chrome://') && !t.url.startsWith('devtools://')) || targets[0];
  }
  const s = String(selector).trim();
  if (/^\d+$/.test(s)) {
    const idx = Number(s);
    if (targets[idx]) return targets[idx];
  }
  const byId = targets.find((t) => t.id === s || t.id.startsWith(s));
  if (byId) return byId;
  const lower = s.toLowerCase();
  const byMatch = targets.find((t) => t.url.toLowerCase().includes(lower) || t.title.toLowerCase().includes(lower));
  if (byMatch) return byMatch;
  throw new Error(`Onglet introuvable pour "${selector}". Utilisez "web-autopilot tabs" pour voir la liste.`);
}

export async function withPage(port, tabSelector, fn, opts = {}) {
  const targets = await listPageTargets(port);
  const target = selectTarget(targets, tabSelector);
  const cdp = new CdpClient(target.wsUrl, opts);
  await cdp.connect();
  try {
    await cdp.send('Page.enable').catch(() => {});
    await cdp.send('Runtime.enable').catch(() => {});
    // Clear any pre-existing dialog quietly if one is stuck
    await cdp.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    return await fn(cdp, target);
  } finally {
    await cdp.close();
  }
}

export async function evalInPage(cdp, expression, { awaitPromise = true, timeoutMs = 20000 } = {}) {
  const res = await cdp.send(
    'Runtime.evaluate',
    {
      expression,
      returnByValue: true,
      awaitPromise,
      userGesture: true,
    },
    undefined,
    timeoutMs,
  );
  if (res.exceptionDetails) {
    const desc =
      res.exceptionDetails.exception?.description ||
      res.exceptionDetails.text ||
      'Unhandled page exception';
    throw new Error(`JS error: ${desc}`);
  }
  return res.result?.value;
}

export async function realMouseClick(cdp, x, y, { button = 'left', clickCount = 1 } = {}) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rx, y: ry, button: 'none' });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rx, y: ry, button, clickCount });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rx, y: ry, button, clickCount });
}

export async function pressKey(cdp, key, modifiers = 0) {
  const keyMap = {
    Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
    Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
    Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
    Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
    Delete: { key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 },
    ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 },
    ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
    ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
    ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 },
    Space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  };
  const info = keyMap[key] || {
    key,
    code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
    windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0,
    text: key.length === 1 ? key : undefined,
  };
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    modifiers,
    key: info.key,
    code: info.code,
    windowsVirtualKeyCode: info.windowsVirtualKeyCode,
    nativeVirtualKeyCode: info.windowsVirtualKeyCode,
    text: info.text,
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    modifiers,
    key: info.key,
    code: info.code,
    windowsVirtualKeyCode: info.windowsVirtualKeyCode,
    nativeVirtualKeyCode: info.windowsVirtualKeyCode,
  });
}

export async function insertTextClean(cdp, text) {
  // Handle multiline text cleanly: insert lines and Shift+Enter between lines for chat editors
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].length > 0) {
      await cdp.send('Input.insertText', { text: lines[i] });
    }
    if (i < lines.length - 1) {
      await pressKey(cdp, 'Enter', 8); // 8 = Shift modifier
    }
  }
}

export async function captureScreenshotSafe(cdp, format = 'png') {
  await cdp.send('Page.bringToFront').catch(() => {});
  // Force repaint so background tabs do not produce a black 4KB PNG
  await evalInPage(
    cdp,
    'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))',
    { timeoutMs: 5000 },
  ).catch(() => {});
  const res = await cdp.send('Page.captureScreenshot', { format, fromSurface: true }, undefined, 15000);
  return Buffer.from(res.data, 'base64');
}

export function buildInteractiveSnapshotScript(maxItems = 120) {
  return `(() => {
    const MAX = ${Number(maxItems) || 120};
    const results = [];
    const seen = new Set();

    function isVisible(el) {
      if (!el || !el.getBoundingClientRect) return false;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.height > 2;
    }

    function isInteractive(el) {
      const tag = (el.tagName || '').toLowerCase();
      if (['a', 'button', 'input', 'textarea', 'select', 'summary'].includes(tag)) return true;
      const role = el.getAttribute && el.getAttribute('role');
      if (['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option'].includes(role)) return true;
      if (el.isContentEditable) return true;
      if (el.getAttribute && el.getAttribute('tabindex') !== null && el.getAttribute('tabindex') !== '-1') return true;
      return false;
    }

    function getLabel(el) {
      const aria = el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder'));
      if (aria && aria.trim()) return aria.trim().slice(0, 140);
      const txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
      if (txt) return txt.slice(0, 140);
      if (el.value && typeof el.value === 'string') return el.value.slice(0, 100);
      return '';
    }

    function walk(root, depth) {
      if (!root || depth > 8 || results.length >= MAX) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      let node = walker.nextNode();
      while (node && results.length < MAX) {
        if (!seen.has(node) && isInteractive(node) && isVisible(node)) {
          seen.add(node);
          const r = node.getBoundingClientRect();
          const tag = node.tagName.toLowerCase();
          const role = node.getAttribute('role') || (node.isContentEditable ? 'textbox' : tag);
          const label = getLabel(node);
          if (label || ['input', 'textarea', 'select'].includes(tag) || node.isContentEditable) {
            const ref = '@e' + (results.length + 1);
            results.push({
              ref,
              tag,
              role,
              label,
              type: node.getAttribute('type') || undefined,
              href: tag === 'a' ? (node.getAttribute('href') || '').slice(0, 160) : undefined,
              disabled: Boolean(node.disabled || node.getAttribute('aria-disabled') === 'true'),
              x: Math.round(r.left + r.width / 2),
              y: Math.round(r.top + r.height / 2),
              w: Math.round(r.width),
              h: Math.round(r.height),
            });
          }
        }
        if (node.shadowRoot) walk(node.shadowRoot, depth + 1);
        node = walker.nextNode();
      }
    }

    walk(document.body || document.documentElement, 0);
    return {
      url: location.href,
      title: document.title,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      elements: results,
    };
  })()`;
}
