import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigError, parseConfig } from '../src/config.js';

// Token karangan. Token asli juga terdiri dari 3 bagian yang dipisah titik.
const TOKEN = 'bagian-satu.bagian_dua.bagian-tiga';
const OWNER_ID = '123456789012345678';
const VALID = `TOKEN=${TOKEN}\nOWNER_ID=${OWNER_ID}\n`;

/** Mengambil daftar masalah dari sebuah isi .env yang salah. */
function problemsOf(text) {
  try {
    parseConfig(text);
  } catch (error) {
    assert.ok(error instanceof ConfigError, `harus ConfigError, bukan ${error}`);
    return error.message;
  }
  return assert.fail('seharusnya ditolak');
}

test('cukup mengisi TOKEN dan OWNER_ID, sisanya memakai angka bawaan', () => {
  assert.deepEqual(parseConfig(VALID), {
    token: TOKEN,
    ownerId: OWNER_ID,
    limits: { warnMbps: 50, redMbps: 100, warnPps: 10_000, redPps: 20_000 },
    statusMinutes: 30,
    iface: null,
  });
});

test('nilai opsional dibaca dari .env', () => {
  const config = parseConfig(
    `${VALID}WASPADA_MBPS=200\nMERAH_MBPS=400\nWASPADA_PPS=30000\nMERAH_PPS=60000\nSTATUS_MENIT=1\nINTERFACE=ens3\n`,
  );
  assert.deepEqual(config.limits, { warnMbps: 200, redMbps: 400, warnPps: 30_000, redPps: 60_000 });
  assert.equal(config.statusMinutes, 1);
  assert.equal(config.iface, 'ens3');
});

test('file yang disimpan dari Notepad Windows (BOM dan CRLF) tetap terbaca', () => {
  const config = parseConfig(`\uFEFFTOKEN="${TOKEN}"\r\nOWNER_ID=${OWNER_ID}\r\nMERAH_MBPS=300\r\n`);
  assert.equal(config.token, TOKEN);
  assert.equal(config.ownerId, OWNER_ID);
  assert.equal(config.limits.redMbps, 300);
});

test('semua masalah dilaporkan sekaligus', () => {
  const message = problemsOf('TOKEN=\nOWNER_ID=\n');
  assert.match(message, /TOKEN/);
  assert.match(message, /OWNER_ID/);
});

test('OWNER_ID berupa username ditolak', () => {
  assert.match(problemsOf(`TOKEN=${TOKEN}\nOWNER_ID=namasaya\n`), /OWNER_ID/);
});

test('Client Secret yang tertukar dengan token ditolak tanpa membocorkan isinya', () => {
  const secret = 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE';
  const message = problemsOf(`TOKEN=${secret}\nOWNER_ID=${OWNER_ID}\n`);
  assert.match(message, /TOKEN/);
  assert.ok(!message.includes(secret));
});

test('titik sebagai pemisah ribuan ditolak, karena 50.000 akan terbaca 50', () => {
  assert.match(problemsOf(`${VALID}MERAH_PPS=50.000\n`), /MERAH_PPS/);
  assert.match(problemsOf(`${VALID}MERAH_MBPS=1.000\n`), /MERAH_MBPS/);
});

test('angka nol dan negatif ditolak', () => {
  assert.match(problemsOf(`${VALID}WASPADA_MBPS=0\n`), /WASPADA_MBPS/);
  assert.match(problemsOf(`${VALID}STATUS_MENIT=-5\n`), /STATUS_MENIT/);
});

test('jarak update status dibatasi 24 jam, karena timer Node meluap untuk angka yang sangat besar', () => {
  assert.equal(parseConfig(`${VALID}STATUS_MENIT=1440\n`).statusMinutes, 1440);
  assert.match(problemsOf(`${VALID}STATUS_MENIT=1441\n`), /STATUS_MENIT/);
});

test('batas merah harus lebih besar dari batas waspada', () => {
  assert.match(problemsOf(`${VALID}WASPADA_MBPS=100\nMERAH_MBPS=100\n`), /MERAH_MBPS/);
  assert.match(problemsOf(`${VALID}WASPADA_PPS=30000\n`), /MERAH_PPS/); // bawaan merah hanya 20.000
});
