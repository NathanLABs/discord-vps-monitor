import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { handleTrafficButton, TrafficViewer } from '../src/traffic.js';
import { advance, discordError, FakeDm } from './helpers/fake-dm.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const START = 1_000_000;

let dm;
let viewer;

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  dm = new FakeDm();
  viewer = new TrafficViewer({ getDm: async () => dm, buildMessage: async (view) => view });
});
afterEach(() => mock.timers.reset());

const secondsOf = (events) => events.map((event) => (event.at - START) / SECOND);

test('satu pesan diedit setiap 5 detik, lalu berhenti otomatis setelah 5 menit', async () => {
  await viewer.start();
  await advance(mock.timers, 7 * MINUTE);

  assert.equal(dm.sent.length, 1);
  assert.deepEqual(new Set(dm.edits.map((event) => event.id)), new Set(['1']));
  assert.deepEqual(secondsOf(dm.edits), Array.from({ length: 60 }, (_, i) => (i + 1) * 5));

  const live = dm.edits.slice(0, -1);
  assert.ok(live.every((event) => !event.payload.endedText), 'edit biasa belum boleh bertanda selesai');
  assert.match(dm.edits.at(-1).payload.endedText, /5 menit/);
});

test('edit baru tidak dimulai sebelum edit lama selesai, walau Discord lambat', async () => {
  dm.editDelayMs = 12 * SECOND;
  await viewer.start();
  await advance(mock.timers, MINUTE);

  assert.equal(dm.maxActiveEdits, 1);
  // 12 detik menunggu Discord + 1 detik jeda, bukan langsung menyusul edit yang tertinggal.
  assert.deepEqual(secondsOf(dm.edits), [5, 18, 31, 44, 57]);
});

test('tombol ditekan lagi: sesi lama ditutup dulu, setelah itu hanya pesan baru yang diedit', async () => {
  await viewer.start();
  await advance(mock.timers, 12 * SECOND);
  await viewer.start();
  await advance(mock.timers, 11 * SECOND);

  const history = dm.events.map(({ type, id, payload }) => `${type} ${id}${payload.endedText ? ' (berhenti)' : ''}`);
  assert.deepEqual(history, ['send 1', 'edit 1', 'edit 1', 'edit 1 (berhenti)', 'send 2', 'edit 2', 'edit 2']);
});

test('sesi lama yang edit-nya masih berjalan ditunggu sampai selesai', async () => {
  dm.editDelayMs = 3 * SECOND;
  await viewer.start();
  await advance(mock.timers, 6 * SECOND); // edit pertama sedang berjalan (detik 5-8)
  const second = viewer.start();
  await advance(mock.timers, 10 * SECOND);
  await second;

  assert.equal(dm.maxActiveEdits, 1);
  assert.equal(dm.sent.length, 2);
});

test('klik beruntun dengan cepat hanya membuat satu sesi', async () => {
  await Promise.all([viewer.start(), viewer.start(), viewer.start()]);
  await advance(mock.timers, 5 * SECOND);
  assert.equal(dm.sent.length, 1);
  assert.equal(dm.edits.length, 1);
});

test('sesi berhenti jika pesannya hilang', async () => {
  await viewer.start();
  dm.remove('1');
  await advance(mock.timers, MINUTE);
  assert.equal(dm.edits.length, 1);
});

test('gangguan sementara dari Discord tidak menghentikan sesi', async () => {
  await viewer.start();
  dm.failures.push(discordError(0, 500, 'Internal Server Error'));
  await advance(mock.timers, 15 * SECOND);
  assert.deepEqual(secondsOf(dm.edits), [5, 10, 15]);
});

test('jika pesan pertama gagal dikirim, tombol tetap bisa dipakai lagi', async () => {
  dm.failures.push(discordError(0, 500, 'Internal Server Error'));
  await assert.rejects(viewer.start(), /Internal Server Error/);
  await viewer.start();
  assert.equal(dm.sent.length, 1);
});

/** Tombol tiruan. Mencatat cara bot menjawab. */
function pressBy(userId, { ackError } = {}) {
  const answers = [];
  return {
    answers,
    customId: 'traffic',
    user: { id: userId },
    isButton: () => true,
    deferUpdate: async () => {
      if (ackError) throw ackError;
      answers.push('diterima');
    },
    reply: async (payload) => answers.push(payload.content),
    followUp: async (payload) => answers.push(payload.content),
  };
}

test('pemilik bot bisa memakai tombol', async () => {
  const press = pressBy('111');
  await handleTrafficButton(press, { ownerId: '111', viewer });
  assert.deepEqual(press.answers, ['diterima']);
  assert.equal(dm.sent.length, 1);
});

test('orang lain ditolak dan tidak ada grafik yang dikirim', async () => {
  const press = pressBy('222');
  await handleTrafficButton(press, { ownerId: '111', viewer });
  assert.equal(press.answers.length, 1);
  assert.match(press.answers[0], /pemilik/);
  assert.equal(dm.sent.length, 0);
});

test('jika grafik gagal dibuat, pemilik diberi tahu lewat Discord', async () => {
  dm.failures.push(discordError(0, 500, 'Internal Server Error'));
  const press = pressBy('111');
  await handleTrafficButton(press, { ownerId: '111', viewer });
  assert.equal(press.answers.length, 2);
  assert.match(press.answers[1], /gagal/);
});

test('klik yang sudah dijawab proses lain tidak membuat grafik ganda', async () => {
  const ackError = discordError(40060, 400, 'Interaction has already been acknowledged.');
  await handleTrafficButton(pressBy('111', { ackError }), { ownerId: '111', viewer });
  assert.equal(dm.sent.length, 0);
});
