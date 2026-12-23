// Titik awal bot. File ini menyambungkan semua bagian:
//   network.js  -> data traffic per detik  -> ddos.js   -> alert.js (DM peringatan)
//   system.js   -> CPU, RAM, disk          -> status.js (pesan status)
//   tombol Traffic                         -> traffic.js (grafik langsung)
import path from 'node:path';
import { Client, Events } from 'discord.js';
import { deliverAlert } from './alert.js';
import { renderChart } from './chart.js';
import { ConfigError, loadConfig, ROOT } from './config.js';
import { ALERT_COOLDOWN_MS, AttackDetector, RED_HOLD_MS } from './ddos.js';
import { isDmBlocked } from './discord-errors.js';
import { log, setSecret } from './logger.js';
import { alertMessage, statusMessage, TRAFFIC_BUTTON_ID, trafficMessage } from './messages.js';
import { TrafficMonitor } from './network.js';
import { StateFile } from './state.js';
import { StatusMessage } from './status.js';
import { readSystem } from './system.js';
import { handleTrafficButton, TrafficViewer } from './traffic.js';

// Kode keluar khusus "perlu diperbaiki pengguna". PM2 tidak akan menyalakan ulang bot
// untuk kode ini (lihat stop_exit_codes di ecosystem.config.cjs).
const EXIT_NEEDS_USER = 78;
const STATUS_RETRY_MS = 60_000;
const SHUTDOWN_LIMIT_MS = 4_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function exitNeedsUser(message) {
  log.error(message);
  process.exit(EXIT_NEEDS_USER);
}

function crash(error) {
  log.error('Error tidak terduga, bot dihentikan', error);
  process.exit(1); // PM2 akan menyalakannya lagi
}
process.on('uncaughtException', crash);
process.on('unhandledRejection', crash);

function loadConfigOrExit() {
  if (process.platform !== 'linux') exitNeedsUser('Bot ini hanya bisa berjalan di Linux.');
  if (process.getuid() === 0) exitNeedsUser('Bot tidak boleh dijalankan sebagai root. Masuk sebagai user biasa dulu, contoh: sudo -iu botvps');
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) return exitNeedsUser(error.message);
    throw error;
  }
}

const config = loadConfigOrExit();
setSecret(config.token);
if (config.readableByOthers) log.warn('File .env bisa dibaca user lain di VPS ini. Jalankan: chmod 600 .env');

const state = new StateFile(path.join(ROOT, 'data', 'state.json'));

// Tombol dan DM tidak memerlukan intent apa pun, jadi bot meminta izin sesedikit mungkin.
// enforceNonce mencegah pesan terkirim dua kali saat discord.js mengulang permintaan yang timeout.
const client = new Client({ intents: [], enforceNonce: true });
const getDm = () => client.users.createDM(config.ownerId);

// --- Fitur 3: pemantauan di latar belakang ---

const detector = new AttackDetector({ limits: config.limits, lastAlertAt: state.get('lastAlertAt') });
const monitor = new TrafficMonitor(config.iface, (sample) => {
  if (detector.update(sample)) sendAlert();
});

async function sendAlert() {
  log.warn('Status merah bertahan 10 detik. Mengirim peringatan.');
  const recent = monitor.samples.slice(-RED_HOLD_MS / 1000);
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const message = alertMessage({
    inMbps: average(recent.map((sample) => sample.inMbps)),
    inPps: recent.some((sample) => sample.inPps === null) ? null : average(recent.map((sample) => sample.inPps)),
    limits: config.limits,
    cooldownMinutes: ALERT_COOLDOWN_MS / 60_000,
  });

  const delivered = await deliverAlert({ getDm, message });
  detector.alertDone();
  state.set({ lastAlertAt: detector.lastAlertAt });
  if (delivered) log.info('Peringatan terkirim.');
}

// --- Fitur 1: pesan status ---

const status = new StatusMessage({
  getDm,
  buildMessage: async () => statusMessage(await readSystem(), config.statusMinutes),
  state,
});

async function keepStatusUpdated() {
  for (;;) {
    let waitMs = config.statusMinutes * 60_000;
    try {
      await status.update();
      log.info('Pesan status diperbarui.');
    } catch (error) {
      log.error('Pesan status gagal diperbarui, dicoba lagi 1 menit lagi', error);
      if (isDmBlocked(error)) {
        log.error('Discord melarang bot mengirim DM ke Anda. Undang bot ke server yang Anda ikuti, lalu izinkan DM dari anggota server itu.');
      }
      waitMs = STATUS_RETRY_MS;
    }
    await sleep(waitMs);
  }
}

// --- Fitur 2: tombol Traffic ---

const viewer = new TrafficViewer({
  getDm,
  buildMessage: async (view) =>
    trafficMessage({
      ...view,
      sample: monitor.latest ?? { inMbps: 0, outMbps: 0, inPps: null, outPps: null, iface: null },
      level: detector.level,
      chart: await renderChart(monitor.samples),
    }),
});

client.on(Events.InteractionCreate, (interaction) => {
  if (!interaction.isButton() || interaction.customId !== TRAFFIC_BUTTON_ID) return;
  handleTrafficButton(interaction, { ownerId: config.ownerId, viewer }).catch((error) => {
    log.error('Tombol Traffic gagal diproses', error);
  });
});

// --- Koneksi ke Discord ---

client.once(Events.ClientReady, () => {
  log.info('Bot tersambung ke Discord.');
  keepStatusUpdated();
});
client.on(Events.Error, (error) => log.error('Gangguan pada discord.js', error));
client.on(Events.ShardError, (error) => log.error('Gangguan koneksi ke Discord, mencoba menyambung lagi', error));
client.on(Events.ShardDisconnect, ({ code }) => {
  log.error(`Discord memutus bot secara permanen (kode ${code}).`);
  process.exit(1);
});
client.rest.on('rateLimited', ({ timeToReset }) => {
  log.warn(`Discord meminta bot melambat. Menunggu ${timeToReset} ms.`);
});

async function shutDown() {
  log.info('Bot dimatikan.');
  await Promise.race([viewer.stop('Dihentikan: bot dimatikan atau dimuat ulang.'), sleep(SHUTDOWN_LIMIT_MS)]);
  process.exit(0);
}
process.once('SIGINT', shutDown); // Ctrl+C dan `pm2 restart`
process.once('SIGTERM', shutDown); // VPS dimatikan

const { warnMbps, redMbps, warnPps, redPps } = config.limits;
log.info(`Batas waspada: ${warnMbps} Mbps atau ${warnPps} PPS. Batas merah: ${redMbps} Mbps atau ${redPps} PPS.`);
monitor.start();

try {
  await client.login(config.token);
} catch (error) {
  if (error.code === 'TokenInvalid') exitNeedsUser('TOKEN ditolak Discord. Buat token baru di Developer Portal lalu isi ulang .env.');
  log.error('Belum bisa tersambung ke Discord', error);
  process.exit(1);
}
