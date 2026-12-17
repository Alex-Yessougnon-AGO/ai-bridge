import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanStaleLocks } from '../src/browser/browser-manager.mjs';

const makeProfile = (pid) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-prof-'));
  fs.symlinkSync(`host-${pid}`, path.join(dir, 'SingletonLock'));
  fs.symlinkSync('cookie', path.join(dir, 'SingletonCookie'));
  fs.symlinkSync('/tmp/sock', path.join(dir, 'SingletonSocket'));
  return dir;
};

test('nettoie un verrou périmé (pid mort)', () => {
  const dir = makeProfile(999999);
  assert.equal(cleanStaleLocks(dir), true);
  const exists = (f) => { try { fs.lstatSync(path.join(dir, f)); return true; } catch { return false; } };
  assert.equal(exists('SingletonLock'), false);
  assert.equal(exists('SingletonCookie'), false);
});

test('ne touche pas un verrou vivant', () => {
  const dir = makeProfile(process.pid);
  assert.equal(cleanStaleLocks(dir), false);
  const exists = (f) => { try { fs.lstatSync(path.join(dir, f)); return true; } catch { return false; } };
  assert.equal(exists('SingletonLock'), true);
});

test('profil sans verrou → false', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-prof-'));
  assert.equal(cleanStaleLocks(dir), false);
});
