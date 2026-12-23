import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadImage } from '@napi-rs/canvas';
import { niceScale, renderChart, toPoints } from '../src/chart.js';

test('skala sumbu Y memakai angka bulat dan selalu di atas nilai tertinggi', () => {
  const cases = [
    [0, { top: 1, step: 0.25 }], // VPS sepi: minimal 1 Mbps supaya riak kecil tidak terlihat seperti lonjakan
    [0.4, { top: 1, step: 0.25 }],
    [12.3, { top: 15, step: 5 }],
    [100, { top: 150, step: 50 }],
    [940, { top: 1000, step: 250 }],
  ];
  for (const [highest, want] of cases) assert.deepEqual(niceScale(highest), want, `nilai tertinggi ${highest}`);
});

test('data terbaru di tepi kanan, data 60 detik lalu di tepi kiri', () => {
  const area = { left: 100, right: 700, top: 50, bottom: 350 };
  const samples = [
    { time: 40_000, inMbps: 0 },
    { time: 70_000, inMbps: 5 },
    { time: 100_000, inMbps: 10 },
  ];
  assert.deepEqual(toPoints(samples, 'inMbps', 10, area), [
    [100, 350], // 60 detik lalu, nilai 0 = kiri bawah
    [400, 200], // 30 detik lalu, setengah skala = tengah
    [700, 50], // sekarang, nilai penuh = kanan atas
  ]);
});

test('hasilnya gambar WebP yang bisa dibuka, termasuk saat data masih kosong atau baru sedikit', async () => {
  const sample = (second) => ({ time: second * 1000, inMbps: second % 7, outMbps: second % 3 });
  for (const count of [0, 1, 61]) {
    const file = await renderChart(Array.from({ length: count }, (_, i) => sample(i)));
    assert.equal(file.subarray(8, 12).toString(), 'WEBP');
    const image = await loadImage(file);
    assert.deepEqual([image.width, image.height], [1280, 720]);
  }
});
