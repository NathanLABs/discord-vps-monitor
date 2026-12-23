import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttackDetector, classify, peakAverage, suggestLimits } from '../src/ddos.js';

const LIMITS = { warnMbps: 50, redMbps: 100, warnPps: 10_000, redPps: 20_000 };
const MINUTE = 60_000;

const sample = (inMbps, inPps = 0) => ({ inMbps, inPps, elapsedMs: 1000 });

/** Memasukkan sampel per detik, lalu mengembalikan detik ke berapa saja peringatan dipicu. */
function alertsAt(detector, samples, startTime = 0) {
  const seconds = [];
  samples.forEach((item, index) => {
    if (detector.update(item, startTime + index * 1000)) seconds.push(index + 1);
  });
  return seconds;
}

const repeat = (item, count) => Array(count).fill(item);

test('status mengikuti angka yang paling parah antara Mbps dan PPS', () => {
  const cases = [
    [10, 100, 'normal'],
    [49.9, 9_999, 'normal'],
    [50, 100, 'waspada'],
    [10, 10_000, 'waspada'],
    [100, 100, 'merah'],
    [1, 20_000, 'merah'], // paket kecil: Mbps rendah tapi PPS tinggi
    [60, 25_000, 'merah'],
    [60, null, 'waspada'], // PPS tidak tersedia
    [10, null, 'normal'],
  ];
  for (const [inMbps, inPps, want] of cases) {
    assert.equal(classify({ inMbps, inPps }, LIMITS), want, `${inMbps} Mbps, ${inPps} PPS`);
  }
});

test('peringatan baru dipicu setelah merah bertahan 10 detik', () => {
  const detector = new AttackDetector({ limits: LIMITS });
  assert.deepEqual(alertsAt(detector, repeat(sample(150), 10), MINUTE), [10]);
});

test('satu detik turun dari merah mengulang hitungan dari awal', () => {
  const detector = new AttackDetector({ limits: LIMITS });
  const samples = [...repeat(sample(150), 9), sample(60), ...repeat(sample(150), 9)];
  assert.deepEqual(alertsAt(detector, samples, MINUTE), []);
});

test('waspada saja tidak pernah memicu peringatan', () => {
  const detector = new AttackDetector({ limits: LIMITS });
  assert.deepEqual(alertsAt(detector, repeat(sample(60), 60), MINUTE), []);
});

test('ada jeda 10 menit antar-peringatan walau serangan terus berlangsung', () => {
  const detector = new AttackDetector({ limits: LIMITS });
  const start = 1_000_000;
  const seconds = [];
  for (let i = 0; i < 25 * 60; i += 1) {
    const now = start + i * 1000;
    if (detector.update(sample(150), now)) {
      seconds.push(i);
      detector.alertDone(now);
    }
  }
  assert.deepEqual(seconds, [9, 609, 1209]);
});

test('jeda tetap berlaku setelah bot restart', () => {
  const sentAt = 1_000_000;
  const detector = new AttackDetector({ limits: LIMITS, lastAlertAt: sentAt });
  assert.deepEqual(alertsAt(detector, repeat(sample(150), 60), sentAt + 2 * MINUTE), []);
  assert.deepEqual(alertsAt(detector, repeat(sample(150), 1), sentAt + 10 * MINUTE), [1]);
});

test('tidak memicu peringatan kedua selama yang pertama masih dikirim', () => {
  const detector = new AttackDetector({ limits: LIMITS });
  // alertDone() belum dipanggil: DM masih dicoba karena jaringan sedang padat.
  assert.deepEqual(alertsAt(detector, repeat(sample(150), 1500), MINUTE), [10]);
});

test('jam VPS yang mundur tidak mematikan peringatan', () => {
  const detector = new AttackDetector({ limits: LIMITS, lastAlertAt: 9_000_000_000 });
  assert.deepEqual(alertsAt(detector, repeat(sample(150), 10), MINUTE), [10]);
});

test('puncak dihitung dari rata-rata 10 detik, sehingga lonjakan 1 detik tidak merusak hasil', () => {
  const values = [...repeat(2, 30), 102, ...repeat(2, 30)];
  assert.equal(peakAverage(values, 10), 12);
  assert.equal(peakAverage([4, 6], 10), 5); // data masih pendek
  assert.equal(peakAverage([], 10), 0);
});

test('saran batas: waspada 2x puncak normal, merah 2x waspada, dibulatkan ke atas', () => {
  assert.deepEqual(suggestLimits(73, 12_300), { warnMbps: 150, redMbps: 300, warnPps: 25_000, redPps: 50_000 });
});

test('saran batas untuk VPS sepi tidak lebih kecil dari angka bawaan', () => {
  assert.deepEqual(suggestLimits(0.2, 15), { warnMbps: 50, redMbps: 100, warnPps: 10_000, redPps: 20_000 });
});
