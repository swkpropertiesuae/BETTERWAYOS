import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isTrustedApiOrigin, parseApiOrigin } from './server-trust.ts';

test('parses and normalises https origins', () => {
  assert.equal(parseApiOrigin('os.betterwaymortgages.com/'), 'https://os.betterwaymortgages.com');
  assert.equal(parseApiOrigin(' HTTPS://BetterwayOS.vercel.app/api '), 'https://betterwayos.vercel.app');
});

test('rejects cleartext http outside dev localhost', () => {
  assert.equal(parseApiOrigin('http://betterwayos.vercel.app'), null);
  assert.equal(parseApiOrigin('http://evil.example', true), null);
  assert.equal(parseApiOrigin('http://localhost:3000', true), 'http://localhost:3000');
  assert.equal(parseApiOrigin('http://localhost:3000', false), null);
});

test('rejects credentials in the URL and junk', () => {
  assert.equal(parseApiOrigin('https://user:pw@betterwayos.vercel.app'), null);
  assert.equal(parseApiOrigin('javascript:alert(1)'), null);
  assert.equal(parseApiOrigin(''), null);
});

test('only hardcoded or build-time hosts are trusted in production', () => {
  assert.equal(isTrustedApiOrigin('https://os.betterwaymortgages.com'), true);
  assert.equal(isTrustedApiOrigin('https://os.betterwaymortgages.ae'), true);
  assert.equal(isTrustedApiOrigin('https://os.betterwaymortgages.ae.evil.com'), false);
  assert.equal(isTrustedApiOrigin('https://betterwayos.vercel.app.evil.com'), false);
  assert.equal(isTrustedApiOrigin('https://staging.example.com'), false);
  assert.equal(isTrustedApiOrigin('https://staging.example.com', ['staging.example.com']), true);
  assert.equal(isTrustedApiOrigin('http://localhost:3000', [], false), false);
  assert.equal(isTrustedApiOrigin('http://localhost:3000', [], true), true);
});
