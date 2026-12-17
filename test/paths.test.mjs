import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { browserBinaries, chromeProfileDir, appHome, expandHome } from '../src/paths.mjs';

// Normalise les séparateurs pour comparer Linux/macOS/Windows.
const norm = (p) => p.split(path.sep).join('/');

test('expandHome', () => {
  assert.equal(norm(expandHome('~/x', '/home/u')), '/home/u/x');
  assert.equal(norm(expandHome('/abs', '/home/u')), norm(path.resolve('/abs')));
});

test('appHome respecte AI_BRIDGE_HOME', () => {
  assert.equal(norm(appHome({ AI_BRIDGE_HOME: '/tmp/ab' }, '/home/u')), norm(path.resolve('/tmp/ab')));
  assert.equal(norm(appHome({}, '/home/u')), '/home/u/.ai-bridge');
});

test('profils par OS', () => {
  const linux = chromeProfileDir({ platform: 'linux', env: {}, home: '/home/u' });
  assert.equal(norm(linux), '/home/u/.config/google-chrome-agent');
  const mac = chromeProfileDir({ platform: 'darwin', env: {}, home: '/Users/u' });
  assert.ok(norm(mac).includes('Library'));
  const win = chromeProfileDir({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, home: 'C:\\Users\\u' });
  assert.ok(norm(win).endsWith('google-chrome-agent'));
});

test('binaires par OS', () => {
  assert.ok(browserBinaries('chrome', { platform: 'darwin' }).some((b) => norm(b).includes('Google Chrome.app')));
  assert.ok(browserBinaries('chrome', { platform: 'win32', env: { ProgramFiles: 'C:\\Program Files' } }).some((b) => norm(b).endsWith('chrome.exe')));
  assert.ok(browserBinaries('chrome', { platform: 'linux' }).some((b) => norm(b).includes('google-chrome')));
  assert.ok(browserBinaries('chromium', { platform: 'linux' }).includes('/usr/bin/chromium'));
});
