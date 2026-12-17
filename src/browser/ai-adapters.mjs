// ai-adapters.mjs — Web AI chat adapters (ChatGPT, Claude.ai, Grok, Gemini)
// Supports status inspection, sending prompts, subscribing/watching for complete replies,
// and autonomous multi-AI collaboration rounds.

import {
  CdpClient,
  evalInPage,
  insertTextClean,
  listPageTargets,
  pressKey,
  realMouseClick,
} from './cdp.mjs';

export const AI_PROVIDERS = {
  chatgpt: {
    name: 'ChatGPT',
    url: 'https://chatgpt.com/',
    hostMatch: ['chatgpt.com', 'chat.openai.com'],
    inputSelectors: [
      '#prompt-textarea',
      'div.ProseMirror[contenteditable="true"]',
      'textarea[data-id="root"]',
      'div[contenteditable="true"][role="textbox"]',
    ],
    sendSelectors: [
      'button[data-testid="send-button"]',
      'button[aria-label*="Send"]',
      'button[aria-label*="Envoyer"]',
      'button[type="submit"]',
    ],
    stopSelectors: [
      'button[data-testid="stop-button"]',
      'button[aria-label*="Stop"]',
      'button[aria-label*="Arrêter"]',
    ],
    assistantSelectors: [
      '[data-response-body]',
      '[data-chatgpt-selection-message-id] [data-markdown-text-style="assistant-message"]',
      '[data-message-author-role="assistant"] .markdown',
      '[data-message-author-role="assistant"]',
      'article[data-testid^="conversation-turn-"] .markdown',
    ],
    loginIndicators: [
      'button[data-testid="login-button"]',
      'a[href*="/auth/login"]',
    ],
    submitMode: 'enter_or_button',
  },

  claude: {
    name: 'Claude.ai',
    url: 'https://claude.ai/new',
    hostMatch: ['claude.ai'],
    inputSelectors: [
      'div.ProseMirror[contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
      'fieldset div[contenteditable="true"]',
    ],
    sendSelectors: [
      'button[aria-label*="Send Message"]',
      'button[aria-label*="Send message"]',
      'button[aria-label*="Envoyer"]',
      'button[type="submit"]',
    ],
    stopSelectors: [
      'button[aria-label*="Stop Response"]',
      'button[aria-label*="Stop response"]',
      'button[aria-label*="Arrêter"]',
    ],
    assistantSelectors: [
      '[data-testid="assistant-message"]',
      '[data-is-streaming] .font-claude-response',
      '.font-claude-response',
      '[data-testid="chat-message-content"]',
      '.font-claude-message',
    ],
    loginIndicators: [
      'input[name="email"]',
      'button[data-testid="login-button"]',
    ],
    submitMode: 'enter_or_button',
  },

  grok: {
    name: 'Grok',
    url: 'https://grok.com/',
    hostMatch: ['grok.com', 'x.com/i/grok'],
    inputSelectors: [
      'div.ProseMirror[contenteditable="true"]',
      'textarea[aria-label*="Grok"]',
      'textarea[placeholder*="Ask"]',
      'textarea[placeholder*="Demander"]',
      'textarea',
      'div[contenteditable="true"]',
    ],
    sendSelectors: [
      'button[type="submit"]',
      'button[aria-label*="Submit"]',
      'button[aria-label*="Send"]',
      'button[aria-label*="Envoyer"]',
    ],
    stopSelectors: [
      'button[aria-label*="Stop"]',
      'button[aria-label*="Arrêter"]',
    ],
    assistantSelectors: [
      '[data-testid="assistant-message"]',
      '.message-bubble .response-content-markdown',
      '.response-content-markdown',
      '[data-testid="message-text"]',
      'main .markdown',
    ],
    loginIndicators: [
      'a[href*="accounts.x.ai"]',
      'button[data-testid="login"]',
    ],
    submitMode: 'enter_or_button',
  },

  gemini: {
    name: 'Gemini',
    url: 'https://gemini.google.com/app',
    hostMatch: ['gemini.google.com'],
    inputSelectors: [
      'rich-textarea div.ql-editor[contenteditable="true"]',
      'div.ql-editor[contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
    ],
    sendSelectors: [
      'button.send-button',
      'button[aria-label*="Send message"]',
      'button[aria-label*="Envoyer"]',
    ],
    stopSelectors: [
      'button[aria-label*="Stop response"]',
      'button[aria-label*="Arrêter"]',
      '.stop-icon',
    ],
    assistantSelectors: [
      'model-response .markdown',
      'model-response message-content',
      'message-content .markdown',
      '.response-content .markdown',
    ],
    loginIndicators: [
      'a[href*="accounts.google.com/ServiceLogin"]',
    ],
    submitMode: 'enter_or_button',
  },
};

export function normalizeProvider(name) {
  const key = String(name || '').toLowerCase().trim();
  const aliases = {
    gpt: 'chatgpt',
    openai: 'chatgpt',
    'chatgpt.com': 'chatgpt',
    'claude.ai': 'claude',
    anthropic: 'claude',
    'grok.com': 'grok',
    xai: 'grok',
    'gemini.google.com': 'gemini',
    google: 'gemini',
  };
  const resolved = aliases[key] || key;
  if (!AI_PROVIDERS[resolved]) {
    throw new Error(`Fournisseur IA inconnu: "${name}". Supportés : ${Object.keys(AI_PROVIDERS).join(', ')}`);
  }
  return resolved;
}

export async function findOrOpenAiTab(port, providerKey, { openIfMissing = true } = {}) {
  const cfg = AI_PROVIDERS[providerKey];
  const targets = await listPageTargets(port);
  const match = targets.find((t) => cfg.hostMatch.some((h) => t.url.toLowerCase().includes(h)));
  if (match) return { target: match, opened: false };
  if (!openIfMissing) return { target: null, opened: false };

  // Open new tab cleanly via browser-level Target.createTarget
  const ver = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json());
  const browserCdp = new CdpClient(ver.webSocketDebuggerUrl);
  await browserCdp.connect();
  let targetId;
  try {
    const created = await browserCdp.send('Target.createTarget', { url: cfg.url });
    targetId = created.targetId;
  } finally {
    await browserCdp.close();
  }

  // Wait until target appears in /json/list
  for (let i = 0; i < 20; i++) {
    const fresh = await listPageTargets(port);
    const found = fresh.find((t) => t.id === targetId);
    if (found) {
      // Wait briefly for initial load
      const pageCdp = new CdpClient(found.wsUrl);
      await pageCdp.connect();
      try {
        await pageCdp.send('Page.enable').catch(() => {});
        for (let j = 0; j < 60; j++) {
          const state = await evalInPage(
            pageCdp,
            '({ readyState: document.readyState, url: location.href })',
          ).catch(() => null);
          const onProvider = state && cfg.hostMatch.some((host) => state.url.toLowerCase().includes(host));
          const loaded = state && (state.readyState === 'complete' || state.readyState === 'interactive');
          if (onProvider && loaded) break;
          await new Promise((r) => setTimeout(r, 400));
        }
      } finally {
        await pageCdp.close();
      }
      return { target: found, opened: true };
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Impossible d'ouvrir l'onglet pour ${cfg.name}`);
}

export async function inspectAiTab(cdp, providerKey) {
  const cfg = AI_PROVIDERS[providerKey];
  return await evalInPage(
    cdp,
    `((cfg) => {
      function isVisible(el) {
        if (!el || !el.getBoundingClientRect) return false;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 2 && r.height > 2;
      }

      function findFirst(selectors) {
        for (const s of selectors) {
          try {
            const list = document.querySelectorAll(s);
            for (const el of list) {
              if (isVisible(el)) return { el, selector: s };
            }
          } catch {}
        }
        return null;
      }

      function collectMessages(selectors) {
        for (const s of selectors) {
          try {
            const nodes = Array.from(document.querySelectorAll(s));
            const texts = nodes
              .map((n) => (n.innerText || n.textContent || '').trim())
              .filter((t) => t.length > 0);
            if (texts.length > 0) return { selector: s, messages: texts };
          } catch {}
        }
        return { selector: null, messages: [] };
      }

      const url = location.href;
      const title = document.title;
      const bodyText = (document.body?.innerText || '').slice(0, 1200);
      const isChallenge =
        /just a moment|checking your browser|verify you are human|cloudflare|turnstile/i.test(title + ' ' + bodyText);
      const inputFound = findFirst(cfg.inputSelectors);
      const stopFound = findFirst(cfg.stopSelectors);
      const loginFound = findFirst(cfg.loginIndicators);
      const isAuthUrl = /\\/login|\\/auth|accounts\\.google\\.com|accounts\\.x\\.ai/i.test(url);
      const hasLoginCopy = /sign in|log in|sign up|se connecter|s’inscrire|s'inscrire|adresse e-mail|continue with google|continuer avec google/i.test(bodyText);

      // Claude also marks active streaming with [data-is-streaming="true"]
      const streamingAttr = Boolean(document.querySelector('[data-is-streaming="true"]'));
      const streaming = Boolean(stopFound || streamingAttr);

      const collected = collectMessages(cfg.assistantSelectors);
      const lastMessage = collected.messages.length ? collected.messages[collected.messages.length - 1] : '';

      let status = 'unknown';
      if (isChallenge) status = 'challenge';
      else if (isAuthUrl || (!inputFound && (loginFound || hasLoginCopy))) status = 'login_required';
      else if (inputFound && streaming) status = 'streaming';
      else if (inputFound) status = 'ready';

      const rect = inputFound ? inputFound.el.getBoundingClientRect() : null;
      return {
        provider: cfg.name,
        url,
        title,
        status,
        streaming,
        hasInput: Boolean(inputFound),
        inputSelector: inputFound?.selector || null,
        inputCenter: rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null,
        assistantCount: collected.messages.length,
        lastMessageLength: lastMessage.length,
        lastMessagePreview: lastMessage.slice(0, 200),
        lastMessage,
        messages: collected.messages,
      };
    })(${JSON.stringify(cfg)})`,
  );
}

export async function sendPromptToAi(cdp, providerKey, prompt) {
  const cfg = AI_PROVIDERS[providerKey];
  const before = await inspectAiTab(cdp, providerKey);
  if (before.status === 'login_required') {
    throw new Error(`${cfg.name} demande une connexion (URL: ${before.url}). Connectez-vous une seule fois dans la fenêtre Chrome autonome.`);
  }
  if (before.status === 'challenge' || /__cf_chl|cf_chl_|challenges\.cloudflare/.test(before.url || '')) {
    throw new Error(
      `${cfg.name} : contrôle Cloudflare en cours (${String(before.url || '').split('?')[0]}). ` +
      `Ouvrez la fenêtre autonome et validez-le une fois : ai-bridge nav open ${cfg.url}`,
    );
  }
  if (!before.hasInput || !before.inputCenter) {
    throw new Error(`Champ de saisie introuvable sur ${cfg.name} (URL: ${before.url}, status: ${before.status}).`);
  }

  await cdp.send('Page.bringToFront').catch(() => {});
  await realMouseClick(cdp, before.inputCenter.x, before.inputCenter.y);
  await new Promise((r) => setTimeout(r, 150));

  // Focus explicitly via DOM too
  await evalInPage(
    cdp,
    `((sel) => {
      const el = document.querySelector(sel);
      if (el) { el.focus(); }
      return Boolean(el);
    })(${JSON.stringify(before.inputSelector)})`,
  );

  // Clear existing draft cleanly (Ctrl+A, Backspace)
  await pressKey(cdp, 'a', 2); // 2 = Control
  await pressKey(cdp, 'Backspace');
  await new Promise((r) => setTimeout(r, 80));

  // Insert text with real CDP Input.insertText (React / ProseMirror / Quill compatible)
  await insertTextClean(cdp, prompt);
  await new Promise((r) => setTimeout(r, 250));

  // Try clicking visible enabled send button first; fallback to Enter
  const sendBtn = await evalInPage(
    cdp,
    `((selectors) => {
      for (const s of selectors) {
        const list = document.querySelectorAll(s);
        for (const el of list) {
          const st = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          const disabled = Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true');
          if (st.display !== 'none' && st.visibility !== 'hidden' && r.width > 4 && r.height > 4 && !disabled) {
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, selector: s };
          }
        }
      }
      return null;
    })(${JSON.stringify(cfg.sendSelectors)})`,
  );

  if (sendBtn) {
    await realMouseClick(cdp, sendBtn.x, sendBtn.y);
  } else {
    await pressKey(cdp, 'Enter');
  }

  return before;
}

export async function waitForCompleteReply(
  cdp,
  providerKey,
  beforeState,
  { timeoutSec = 180, stableMs = 2600, pollMs = 600 } = {},
) {
  const startTime = Date.now();
  const deadline = startTime + timeoutSec * 1000;
  const prevCount = beforeState.assistantCount || 0;
  const prevLast = beforeState.lastMessage || '';

  let sawActivity = false;
  let lastText = '';
  let lastChangeAt = 0;

  while (Date.now() < deadline) {
    const snap = await inspectAiTab(cdp, providerKey);
    const curCount = snap.assistantCount || 0;
    const curLast = snap.lastMessage || '';
    const hasNewReply = curCount > prevCount || (curLast.length > 0 && curLast !== prevLast);

    if (snap.streaming || hasNewReply) {
      sawActivity = true;
    }

    if (hasNewReply) {
      if (curLast !== lastText) {
        lastText = curLast;
        lastChangeAt = Date.now();
      }
      const quietFor = Date.now() - lastChangeAt;
      if (!snap.streaming && lastText.length > 0 && quietFor >= stableMs) {
        return {
          status: 'completed',
          provider: providerKey,
          url: snap.url,
          reply: lastText,
          assistantCount: curCount,
          durationMs: Date.now() - startTime,
        };
      }
    }

    // If after 15s nothing started and no streaming, surface a helpful signal
    if (!sawActivity && Date.now() - startTime > 15000 && !hasNewReply) {
      // One gentle retry with Enter in case the send button needed focus
      await pressKey(cdp, 'Enter').catch(() => {});
      sawActivity = true;
    }

    await new Promise((r) => setTimeout(r, pollMs));
  }

  return {
    status: 'timeout',
    provider: providerKey,
    reply: lastText || '',
    durationMs: Date.now() - startTime,
  };
}

export async function watchAiReplies(
  cdp,
  providerKey,
  { timeoutSec = 300, stableMs = 2600, pollMs = 800, onReply } = {},
) {
  const initial = await inspectAiTab(cdp, providerKey);
  let knownCount = initial.assistantCount || 0;
  let knownLast = initial.lastMessage || '';
  let candidateText = '';
  let candidateChangedAt = 0;
  const deadline = timeoutSec > 0 ? Date.now() + timeoutSec * 1000 : Infinity;

  while (Date.now() < deadline) {
    const snap = await inspectAiTab(cdp, providerKey);
    const curCount = snap.assistantCount || 0;
    const curLast = snap.lastMessage || '';
    const isNew = curCount > knownCount || (curLast.length > 0 && curLast !== knownLast);

    if (isNew) {
      if (curLast !== candidateText) {
        candidateText = curLast;
        candidateChangedAt = Date.now();
      }
      if (!snap.streaming && candidateText.length > 0 && Date.now() - candidateChangedAt >= stableMs) {
        knownCount = curCount;
        knownLast = candidateText;
        const event = {
          event: 'assistant_reply',
          timestamp: new Date().toISOString(),
          provider: providerKey,
          url: snap.url,
          assistantCount: curCount,
          reply: candidateText,
        };
        if (onReply) await onReply(event);
        candidateText = '';
      }
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}
