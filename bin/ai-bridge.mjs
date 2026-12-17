#!/usr/bin/env node
// ai-bridge — CLI pont IA local ↔ IA web (ChatGPT, Claude, Grok, Gemini).
// Zéro dépendance npm. Node >= 22.

import { main } from '../src/cli.mjs';

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code ?? 0;
  })
  .catch((err) => {
    process.stderr.write(`ai-bridge: ${err?.message || err}\n`);
    if (process.env.AI_BRIDGE_DEBUG) process.stderr.write(`${err?.stack || ''}\n`);
    process.exitCode = 1;
  });
