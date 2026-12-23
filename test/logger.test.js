import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeError, redact, setSecret } from '../src/logger.js';

test('token disensor di mana pun ia muncul', () => {
  setSecret('rahasia.token.bot');
  assert.equal(redact('login gagal dengan rahasia.token.bot!'), 'login gagal dengan [TOKEN]!');
});

test('alamat IP disensor, termasuk alamat lokal di pesan error Node', () => {
  const cases = [
    ['connect ETIMEDOUT 198.51.100.4:443 - Local (203.0.113.7:51234)', 'connect ETIMEDOUT [IP]:443 - Local ([IP]:51234)'],
    ['connect ENETUNREACH 2001:db8::6810:84e5:443', 'connect ENETUNREACH [IP]'],
    ['Local (2001:db8:c0c:1234:9400:2ff:fe12:3456:0)', 'Local ([IP])'],
    ['alamat [2001:db8::1]:443', 'alamat [[IP]]:443'],
    ['terhubung dari ::ffff:203.0.113.7', 'terhubung dari [IP]'],
  ];
  for (const [input, want] of cases) assert.equal(redact(input), want);
});

test('jam, nomor baris, dan versi biasa tidak ikut disensor', () => {
  for (const text of ['pukul 12:34:56', 'src/index.js:12:34', 'discord.js 14.28.1', 'rasio 3:2']) {
    assert.equal(redact(text), text);
  }
});

test('penjelasan error memuat pesan dan kodenya', () => {
  const error = Object.assign(new Error('Unknown Message'), { code: 10008 });
  assert.equal(describeError(error), 'Unknown Message (kode 10008)');
});

test('error gabungan yang pesannya kosong tetap menampilkan penyebabnya', () => {
  const error = new AggregateError([new Error('connect ECONNREFUSED'), new Error('connect ENETUNREACH')], '');
  error.code = 'ECONNREFUSED';
  assert.equal(describeError(error), 'connect ECONNREFUSED; connect ENETUNREACH (kode ECONNREFUSED)');
});

test('alamat webhook dari Discord tidak ikut tercetak, karena berisi token interaksi', () => {
  const error = Object.assign(new Error('Unknown interaction'), {
    code: 10062,
    url: 'https://discord.com/api/v10/interactions/1/tokenInteraksi/callback',
  });
  assert.ok(!describeError(error).includes('tokenInteraksi'));
});
