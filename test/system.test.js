import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatGb, formatMbps, formatPps, formatUptime } from '../src/format.js';
import { cpuPercent, parseCpuTimes, parseMemory } from '../src/system.js';

test('pemakaian CPU dihitung dari selisih dua bacaan, waktu menunggu disk dianggap menganggur', () => {
  //                                   user nice system idle iowait irq softirq steal
  const before = parseCpuTimes('cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 1 2 3 4\n');
  const after = parseCpuTimes('cpu  140 0 150 740 160 0 5 5 0 0\ncpu0 1 2 3 4\n');
  assert.equal(cpuPercent(before, after), 50);
});

test('CPU 0% jika counter belum bergerak', () => {
  const times = parseCpuTimes('cpu  100 0 100 700 100 0 0 0 0 0\n');
  assert.equal(cpuPercent(times, times), 0);
});

test('RAM terpakai = total dikurangi MemAvailable, bukan MemFree', () => {
  const text = 'MemTotal:        2000 kB\nMemFree:          100 kB\nMemAvailable:    1500 kB\n';
  assert.deepEqual(parseMemory(text), { totalBytes: 2000 * 1024, usedBytes: 500 * 1024 });
});

test('angka ditulis dengan format Indonesia', () => {
  assert.equal(formatMbps(0.053), '0,05 Mbps');
  assert.equal(formatMbps(12.34), '12,3 Mbps');
  assert.equal(formatMbps(1234.5), '1.234,5 Mbps');
  assert.equal(formatPps(12345.6), '12.346 PPS');
  assert.equal(formatPps(null), 'tidak tersedia');
  assert.equal(formatGb(1.5 * 1024 ** 3), '1,5 GB');
});

test('uptime ditulis dalam hari, jam, dan menit', () => {
  assert.equal(formatUptime(12 * 86_400 + 3 * 3600 + 5 * 60 + 59), '12 hari 3 jam 5 menit');
  assert.equal(formatUptime(3 * 3600), '3 jam 0 menit');
  assert.equal(formatUptime(59), '0 menit');
});
