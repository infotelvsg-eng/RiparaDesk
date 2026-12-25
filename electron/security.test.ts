import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isSafeExternalDesktopUrl,
  isSameLocalAppOrigin,
  sanitizeDesktopUpdateFeedUrl,
} from './security';

test('isSameLocalAppOrigin allows only exact local HTTP origin on the active embedded server port', () => {
  assert.equal(isSameLocalAppOrigin('http://127.0.0.1:3000/', 3000), true);
  assert.equal(isSameLocalAppOrigin('http://localhost:3000/stampa?id=1', 3000), true);

  assert.equal(isSameLocalAppOrigin('http://127.0.0.1:3001/', 3000), false);
  assert.equal(isSameLocalAppOrigin('https://127.0.0.1:3000/', 3000), false);
  assert.equal(isSameLocalAppOrigin('http://192.168.1.5:3000/', 3000), false);
  assert.equal(isSameLocalAppOrigin('file:///C:/Windows/win.ini', 3000), false);
  assert.equal(isSameLocalAppOrigin('javascript:alert(1)', 3000), false);
});

test('isSafeExternalDesktopUrl permits strictly HTTPS URLs and blocks unsafe schemes', () => {
  assert.equal(isSafeExternalDesktopUrl('https://wa.me/393331234567'), true);
  assert.equal(isSafeExternalDesktopUrl('https://accounts.google.com/o/oauth2/v2/auth'), true);

  assert.equal(isSafeExternalDesktopUrl('http://example.com'), false);
  assert.equal(isSafeExternalDesktopUrl('file:///C:/Users/test'), false);
  assert.equal(isSafeExternalDesktopUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalDesktopUrl('cmd://calc.exe'), false);
  assert.equal(isSafeExternalDesktopUrl('https://example.com/\nnewline'), false);
  assert.equal(isSafeExternalDesktopUrl(''), false);
});

test('sanitizeDesktopUpdateFeedUrl requires public HTTPS update server and rejects private/loopback hosts', () => {
  assert.equal(
    sanitizeDesktopUpdateFeedUrl('https://updates.riparadesk.it/win/'),
    'https://updates.riparadesk.it/win'
  );

  assert.equal(sanitizeDesktopUpdateFeedUrl('http://updates.riparadesk.it/win'), null);
  assert.equal(sanitizeDesktopUpdateFeedUrl('https://localhost/win'), null);
  assert.equal(sanitizeDesktopUpdateFeedUrl('https://127.0.0.1/win'), null);
  assert.equal(sanitizeDesktopUpdateFeedUrl('https://192.168.1.10/win'), null);
  assert.equal(sanitizeDesktopUpdateFeedUrl('https://169.254.169.254/latest'), null);
  assert.equal(sanitizeDesktopUpdateFeedUrl('file:///C:/updates'), null);
});
