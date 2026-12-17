import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserBinaries, chromeProfileDir, appHome, expandHome } from '../src/paths.mjs';

test('expandHome', () => {
  assert.equal(expandHome('~/x', '/home/u'), '/home/u/x');
  assert.equal(expandHome('/abs', '/home/u'), '/abs');
});

test('appHome respecte AI_BRIDGE_HOME', () => {
  assert.equal(appHome({ AI_BRIDGE_HOME: '/tmp/ab' }, '/home/u'), '/tmp/ab');
  assert.equal(appHome({}, '/home/u'), '/home/u/.ai-bridge');
});

test('profils par OS', () => {
  const linux = chromeProfileDir({ platform: 'linux', env: {}, home: '/home/u' });
  assert.equal(linux, '/home/u/.config/google-chrome-agent');
  const mac = chromeProfileDir({ platform: 'darwin', env: {}, home: '/Users/u' });
  assert.ok(mac.includes('Library'));
  const win = chromeProfileDir({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, home: 'C:\\Users\\u' });
  assert.ok(win.includes('google-chrome-agent'));
});

test('binaires par OS', () => {
  assert.ok(browserBinaries('chrome', { platform: 'darwin' }).some((b) => b.includes('Google Chrome.app')));
  assert.ok(browserBinaries('chrome', { platform: 'win32', env: { ProgramFiles: 'C:\\Program Files' } }).some((b) => b.endsWith('chrome.exe')));
  assert.ok(browserBinaries('chrome', { platform: 'linux' }).some((b) => b.includes('google-chrome')));
  assert.ok(browserBinaries('chromium', { platform: 'linux' }).includes('/usr/bin/chromium'));
});
