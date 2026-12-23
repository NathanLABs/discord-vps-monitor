// Membaca CPU, RAM, disk, dan uptime. Semuanya cukup dengan membaca file,
// jadi bot tidak pernah menjalankan perintah terminal.
import { readFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import os from 'node:os';

const CPU_MEASURE_MS = 2_000;

export function parseCpuTimes(text) {
  // Kolom: user nice system idle iowait irq softirq steal. Sisanya (guest) sudah termasuk di user.
  const times = text.split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number);
  return { idle: times[3] + times[4], total: times.reduce((sum, time) => sum + time, 0) };
}

export function cpuPercent(before, after) {
  const total = after.total - before.total;
  return total > 0 ? 100 * (1 - (after.idle - before.idle) / total) : 0;
}

export function parseMemory(text) {
  const read = (name) => Number(text.match(new RegExp(`^${name}:\\s+(\\d+) kB`, 'm'))[1]) * 1024;
  const totalBytes = read('MemTotal');
  // MemAvailable, bukan MemFree: cache disk bisa dilepas kapan saja, jadi tidak dihitung terpakai.
  return { totalBytes, usedBytes: totalBytes - read('MemAvailable') };
}

export async function readSystem() {
  const before = parseCpuTimes(readFileSync('/proc/stat', 'utf8'));
  await new Promise((resolve) => setTimeout(resolve, CPU_MEASURE_MS));
  const after = parseCpuTimes(readFileSync('/proc/stat', 'utf8'));

  const disk = await statfs('/');
  const diskUsed = (disk.blocks - disk.bfree) * disk.bsize;
  const diskAvailable = disk.bavail * disk.bsize;

  return {
    cpuPercent: cpuPercent(before, after),
    cpuCores: os.availableParallelism(),
    memory: parseMemory(readFileSync('/proc/meminfo', 'utf8')),
    disk: {
      totalBytes: disk.blocks * disk.bsize,
      usedBytes: diskUsed,
      percent: (100 * diskUsed) / (diskUsed + diskAvailable), // cara hitung yang sama dengan `df`
    },
    uptimeSeconds: os.uptime(),
  };
}
