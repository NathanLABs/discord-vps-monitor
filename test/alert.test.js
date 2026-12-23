import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { deliverAlert } from '../src/alert.js';
import { advance, discordError, FakeDm } from './helpers/fake-dm.js';

let dm;

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  dm = new FakeDm();
});
afterEach(() => mock.timers.reset());

const deliver = () => deliverAlert({ getDm: async () => dm, message: { content: 'peringatan' } });

test('dicoba terus sampai terkirim, karena jaringan bisa macet saat serangan', async () => {
  const networkError = () => Object.assign(new Error('getaddrinfo EAI_AGAIN discord.com'), { code: 'EAI_AGAIN' });
  dm.failures.push(networkError(), networkError(), discordError(0, 502, 'Bad Gateway'));
  const delivery = deliver();
  await advance(mock.timers, 2 * 60_000);
  assert.equal(await delivery, true);
  assert.equal(dm.sent.length, 1);
});

test('semua percobaan memakai nonce yang sama, supaya Discord membuang kiriman ganda', async () => {
  const nonces = [];
  const send = dm.send.bind(dm);
  dm.send = async (payload) => {
    assert.equal(payload.enforceNonce, true);
    nonces.push(payload.nonce);
    return send(payload);
  };
  dm.failures.push(new Error('timeout'));
  const delivery = deliver();
  await advance(mock.timers, 60_000);
  await delivery;
  assert.equal(nonces.length, 2);
  assert.equal(nonces[0], nonces[1]);
});

test('berhenti mencoba jika Discord menolak, misalnya DM ditutup', async () => {
  dm.failures.push(discordError(50007, 403, 'Cannot send messages to this user'));
  assert.equal(await deliver(), false);
  await advance(mock.timers, 60_000);
  assert.equal(dm.sent.length, 0);
});
