// memory.mjs — mémoire partagée : réponses archivées, LEARNINGS, journal mensuel, inbox.

import fs from 'node:fs';
import path from 'node:path';
import { appHome, inboxFile, learningFile, memoryDir, repliesDir } from './paths.mjs';

const INBOX_HEADER = '# AI-BRIDGE inbox — une question par ligne (lignes # ignorées)\n\n';
const LEARNINGS_HEADER = '# LEARNINGS — mémoire partagée (format: - AAAA-MM-JJ [source] décision)\n\n';

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

export function today(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/** Archive une réponse (Markdown) dans replies/. @returns {string|null} chemin du fichier */
export function saveReply({ provider, question, reply, status = 'completed', durationMs = 0, now = new Date() }, env = process.env) {
  const dir = repliesDir(env);
  ensureDir(dir);
  const stamp = `${today(now)}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  const file = path.join(dir, `${stamp}-${provider}.md`);
  const body = [
    `# ${provider} — ${stamp}`,
    '',
    `- statut: ${status}`,
    `- durée: ${Math.round(durationMs / 1000)}s`,
    `- question: ${question.replace(/\s+/g, ' ').slice(0, 300)}`,
    '',
    '## Question',
    '',
    question,
    '',
    '## Réponse',
    '',
    reply || '*(vide)*',
    '',
  ].join('\n');
  fs.writeFileSync(file, body);
  return file;
}

/** Ajoute une ligne à LEARNINGS.md */
export function addLearning(text, { source = 'manual', now = new Date() } = {}, env = process.env) {
  const dir = memoryDir(env);
  ensureDir(dir);
  const file = learningFile(env);
  if (!fs.existsSync(file)) fs.writeFileSync(file, LEARNINGS_HEADER);
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  fs.appendFileSync(file, `- ${today(now)} [${source}] ${clean}\n`);
  return file;
}

export function listLearnings(env = process.env) {
  try {
    return fs
      .readFileSync(learningFile(env), 'utf8')
      .split('\n')
      .filter((l) => l.startsWith('- '));
  } catch {
    return [];
  }
}

/** Ajoute une note au journal mensuel (memory/YYYY-MM.md) */
export function addJournal(text, { now = new Date() } = {}, env = process.env) {
  const dir = memoryDir(env);
  ensureDir(dir);
  const file = path.join(dir, `${now.toISOString().slice(0, 7)}.md`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, `# Journal — ${now.toISOString().slice(0, 7)}\n\n`);
  fs.appendFileSync(file, `- ${text}\n`);
  return file;
}

// ---- inbox ----
export function ensureInbox(env = process.env) {
  const file = inboxFile(env);
  if (!fs.existsSync(file)) {
    ensureDir(appHome(env));
    fs.writeFileSync(file, INBOX_HEADER);
  }
  return file;
}

/** Lit les questions en attente dans inbox.md (ignore vides et #). */
export function readInbox(env = process.env) {
  const file = inboxFile(env);
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

/** Vide l'inbox après traitement (réécrit l'en-tête). */
export function clearInbox(env = process.env) {
  const file = inboxFile(env);
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, INBOX_HEADER);
  return file;
}

/** Crée l'arborescence ~/.ai-bridge (idempotent). */
export function ensureHome(env = process.env) {
  ensureDir(appHome(env));
  ensureDir(memoryDir(env));
  ensureDir(repliesDir(env));
  ensureDir(path.join(appHome(env), 'logs'));
  ensureDir(path.join(appHome(env), 'state'));
  if (!fs.existsSync(learningFile(env))) fs.writeFileSync(learningFile(env), LEARNINGS_HEADER);
  if (!fs.existsSync(inboxFile(env))) fs.writeFileSync(inboxFile(env), INBOX_HEADER);
}
