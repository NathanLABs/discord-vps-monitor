import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { StateFile } from '../src/state.js';
import { StatusMessage } from '../src/status.js';
import { discordError, FakeDm } from './helpers/fake-dm.js';

let dm;
let folder;
let file;

beforeEach(() => {
  dm = new FakeDm();
  folder = mkdtempSync(path.join(tmpdir(), 'bot-vps-'));
  file = path.join(folder, 'data', 'state.json');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** Membuat ulang semua objek dari nol, sama seperti bot yang baru dinyalakan. */
const startBot = () =>
  new StatusMessage({
    getDm: async () => dm,
    buildMessage: async () => ({ content: 'status' }),
    state: new StateFile(file),
  });

const history = () => dm.events.map(({ type, id }) => `${type} ${id}`);

test('pesan pertama dikirim, berikutnya pesan yang sama diedit', async () => {
  const status = startBot();
  await status.update();
  await status.update();
  assert.deepEqual(history(), ['send 1', 'edit 1']);
});

test('setelah bot restart, pesan yang sama tetap dipakai', async () => {
  await startBot().update();
  await startBot().update();
  assert.deepEqual(history(), ['send 1', 'edit 1']);
});

test('jika pesannya terhapus, pesan baru dikirim dan dipakai seterusnya', async () => {
  await startBot().update();
  dm.remove('1');
  await startBot().update();
  await startBot().update();
  assert.deepEqual(history(), ['send 1', 'edit 1', 'send 2', 'edit 2']);
});

test('gangguan sementara tidak membuat pesan status ganda', async () => {
  await startBot().update();
  dm.failures.push(discordError(0, 503, 'Service Unavailable'));
  await assert.rejects(startBot().update(), /Service Unavailable/);
  await startBot().update();
  assert.deepEqual(history(), ['send 1', 'edit 1', 'edit 1']);
});

test('menyimpan satu data tidak menghapus data lain', () => {
  new StateFile(file).set({ statusMessageId: '42' });
  new StateFile(file).set({ lastAlertAt: 1000 });
  const state = new StateFile(file);
  assert.equal(state.get('statusMessageId'), '42');
  assert.equal(state.get('lastAlertAt'), 1000);
});

test('jika folder data tidak bisa ditulis, bot tetap memakai pesan yang sama selama menyala', async () => {
  const notAFolder = path.join(folder, 'bukan-folder');
  writeFileSync(notAFolder, '');
  file = path.join(notAFolder, 'state.json');
  const status = startBot();
  await status.update();
  await status.update();
  assert.deepEqual(history(), ['send 1', 'edit 1']);
});

test('file data yang rusak dianggap kosong, bot tetap bisa menyala', () => {
  new StateFile(file).set({ statusMessageId: '42' });
  writeFileSync(file, '{"statusMess');
  const state = new StateFile(file);
  assert.equal(state.get('statusMessageId'), undefined);
  state.set({ statusMessageId: '43' });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { statusMessageId: '43' });
});
