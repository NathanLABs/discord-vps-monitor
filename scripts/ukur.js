// Mengukur traffic normal VPS, lalu menyarankan angka batas untuk .env.
//   npm run ukur           mengukur 10 menit
//   npm run ukur -- 60     mengukur 60 menit
// Tekan Ctrl+C untuk berhenti lebih cepat. Hasil sementara tetap ditampilkan.
import { loadConfig } from '../src/config.js';
import { peakAverage, RED_HOLD_MS, suggestLimits } from '../src/ddos.js';
import { formatMbps, formatPps } from '../src/format.js';
import { TrafficMonitor } from '../src/network.js';

const minutes = Number(process.argv[2] ?? 10);
if (!(minutes > 0)) {
  console.error('Tulis lamanya dalam menit, contoh: npm run ukur -- 60');
  process.exit(1);
}

function readInterfaceSetting() {
  try {
    return loadConfig().iface;
  } catch {
    return null; // .env belum diisi pun tidak masalah, interface akan dicari otomatis
  }
}

const mbps = [];
const pps = [];
const totalSeconds = Math.round(minutes * 60);

function showResult() {
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
  const peakMbps = peakAverage(mbps, RED_HOLD_MS / 1000);
  const peakPps = peakAverage(pps, RED_HOLD_MS / 1000);
  const limits = suggestLimits(peakMbps, peakPps);

  console.log(`\n\nHasil dari ${mbps.length} detik pengukuran`);
  console.log(`  Mbps masuk (IPv4)  rata-rata ${formatMbps(average(mbps))}, puncak ${formatMbps(peakMbps)}`);
  console.log(`  Paket masuk        rata-rata ${formatPps(average(pps))}, puncak ${formatPps(peakPps)}`);
  console.log('  (puncak = rata-rata 10 detik tertinggi)');
  console.log('\nSaran untuk .env:');
  console.log(`WASPADA_MBPS=${limits.warnMbps}`);
  console.log(`MERAH_MBPS=${limits.redMbps}`);
  console.log(`WASPADA_PPS=${limits.warnPps}`);
  console.log(`MERAH_PPS=${limits.redPps}`);
  console.log('\nPENTING: MERAH_MBPS harus di bawah kecepatan port VPS (paling tinggi sekitar 80%-nya).');
  console.log('Contoh: port 100 Mbps, isi MERAH_MBPS paling besar 80. Cek kecepatan port di panel provider.');
  process.exit(0);
}

const monitor = new TrafficMonitor(readInterfaceSetting(), (sample) => {
  mbps.push(sample.inMbps);
  if (sample.inPps !== null) pps.push(sample.inPps);
  process.stdout.write(`\r${mbps.length}/${totalSeconds} detik | masuk ${formatMbps(sample.inMbps)}, ${formatPps(sample.inPps)}      `);
  if (mbps.length >= totalSeconds) showResult();
});

process.once('SIGINT', showResult);
console.log(`Mengukur traffic masuk selama ${minutes} menit. Biarkan VPS dipakai seperti biasa.`);
monitor.start();
