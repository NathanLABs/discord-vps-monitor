// Membaca traffic jaringan langsung dari Linux (folder /proc/net).
//
// Isi file-file ini adalah TOTAL sejak VPS menyala, bukan kecepatan.
// Kecepatan didapat dari selisih dua bacaan dibagi waktu di antaranya.
import { readFileSync } from 'node:fs';
import { log } from './logger.js';

const SAMPLE_INTERVAL_MS = 1000;

// 61 titik = 60 jeda, jadi garis grafik pas dari -60 detik sampai sekarang.
const SAMPLES_KEPT = 61;

/** Mengambil total byte IPv4 dari bagian IpExt di /proc/net/netstat. */
export function parseIpv4Octets(text) {
  // Setiap bagian terdiri dari 2 baris: baris nama kolom, lalu baris angkanya.
  const [names, values] = text
    .split('\n')
    .filter((line) => line.startsWith('IpExt:'))
    .map((line) => line.trim().split(/\s+/));

  const read = (name) => Number(values?.[names.indexOf(name)]);
  const result = { inOctets: read('InOctets'), outOctets: read('OutOctets') };
  if (!Number.isFinite(result.inOctets) || !Number.isFinite(result.outOctets)) {
    throw new Error('Bagian IpExt (InOctets/OutOctets) tidak ditemukan di /proc/net/netstat.');
  }
  return result;
}

/** Memecah /proc/net/dev menjadi [namaInterface, daftarAngka]. */
function parseNetDev(text) {
  return text
    .split('\n')
    .filter((line) => line.includes(':'))
    .map((line) => {
      const [name, numbers] = line.split(':');
      return [name.trim(), numbers.trim().split(/\s+/).map(Number)];
    });
}

/** Mengambil total paket satu interface. Angka ini mencakup IPv4 dan IPv6. */
export function parsePackets(text, iface) {
  const row = parseNetDev(text).find(([name]) => name === iface);
  if (!row) return null;
  // Kolom 0-7 adalah data masuk, 8-15 data keluar. "packets" ada di urutan kedua.
  return { inPackets: row[1][1], outPackets: row[1][9] };
}

export function listInterfaces(text) {
  return parseNetDev(text)
    .map(([name]) => name)
    .filter((name) => name !== 'lo');
}

/** Interface utama = interface yang dipakai VPS untuk menuju internet (default route). */
export function findMainInterface(text) {
  const defaults = text
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((cols) => cols[1] === '00000000' && cols[7] === '00000000')
    .sort((a, b) => Number(a[6]) - Number(b[6])); // metric terkecil = prioritas tertinggi
  return defaults[0]?.[0] ?? null;
}

/** Membaca semua counter saat ini. `fixedInterface` berasal dari INTERFACE di .env (boleh kosong). */
export function readCounters(fixedInterface = null) {
  // Default route dibaca ulang setiap kali, karena saat VPS baru menyala jaringannya bisa belum siap.
  const iface = fixedInterface ?? findMainInterface(readFileSync('/proc/net/route', 'utf8'));
  const packets = iface ? parsePackets(readFileSync('/proc/net/dev', 'utf8'), iface) : null;
  return {
    time: performance.now(), // jam yang tidak ikut berubah saat jam VPS disetel ulang
    iface: packets ? iface : null,
    ...parseIpv4Octets(readFileSync('/proc/net/netstat', 'utf8')),
    ...packets,
  };
}

/** Mengubah dua bacaan counter menjadi kecepatan per detik. */
export function computeRates(before, after) {
  const elapsedMs = after.time - before.time;
  // Counter hanya bisa mundur kalau di-reset, misalnya interface dibuat ulang.
  const perSecond = (from, to) => (to >= from ? ((to - from) * 1000) / elapsedMs : 0);
  const toMbps = (bytesPerSecond) => (bytesPerSecond * 8) / 1_000_000;
  const sameInterface = after.iface !== null && after.iface === before.iface;

  return {
    elapsedMs,
    inMbps: toMbps(perSecond(before.inOctets, after.inOctets)),
    outMbps: toMbps(perSecond(before.outOctets, after.outOctets)),
    inPps: sameInterface ? perSecond(before.inPackets, after.inPackets) : null,
    outPps: sameInterface ? perSecond(before.outPackets, after.outPackets) : null,
  };
}

/** Mengambil data setiap 1 detik di latar belakang dan menyimpan 60 detik terakhir. */
export class TrafficMonitor {
  samples = [];
  #previous;

  constructor(fixedInterface, onSample) {
    this.fixedInterface = fixedInterface;
    this.onSample = onSample;
  }

  get latest() {
    return this.samples.at(-1) ?? null;
  }

  start() {
    this.#previous = readCounters(this.fixedInterface);
    this.#reportInterface();
    setInterval(() => this.#takeSample(), SAMPLE_INTERVAL_MS);
  }

  #reportInterface() {
    if (this.#previous.iface) {
      log.info(`Interface utama: ${this.#previous.iface}`);
      return;
    }
    const available = listInterfaces(readFileSync('/proc/net/dev', 'utf8')).join(', ');
    log.warn(
      this.fixedInterface
        ? `INTERFACE=${this.fixedInterface} di .env tidak ada di VPS ini. Pilihan yang ada: ${available}`
        : `Interface utama belum ditemukan, akan terus dicari. Jika tetap kosong, isi INTERFACE di .env. Pilihan yang ada: ${available}`,
    );
  }

  #takeSample() {
    const current = readCounters(this.fixedInterface);
    const sample = { time: current.time, iface: current.iface, ...computeRates(this.#previous, current) };
    this.#previous = current;

    this.samples.push(sample);
    if (this.samples.length > SAMPLES_KEPT) this.samples.shift();
    this.onSample(sample);
  }
}
