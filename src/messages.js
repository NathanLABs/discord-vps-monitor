// Isi semua pesan yang dikirim bot. Ubah file ini jika ingin mengganti tulisannya.
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, TimestampStyles, time } from 'discord.js';
import { formatGb, formatMbps, formatNumber, formatPps, formatUptime } from './format.js';

export const TRAFFIC_BUTTON_ID = 'traffic';

const CHART_FILE = 'traffic.webp';

const LEVELS = {
  normal: { label: '🟢 Normal', color: 0x0aac23 },
  waspada: { label: '🟡 Waspada', color: 0xfbb315 },
  merah: { label: '🔴 Kemungkinan DDoS', color: 0xdc3c3d },
};

const NOT_ALWAYS_ATTACK =
  'Ini baru **kemungkinan**. Traffic tinggi juga bisa berasal dari pengunjung yang ramai, backup, atau download biasa.';

const field = (name, value) => ({ name, value, inline: true });

/** Pesan status: CPU, RAM, disk, uptime, waktu update, dan satu tombol. */
export function statusMessage(system, statusMinutes) {
  const { memory, disk } = system;
  const now = new Date();
  const embed = new EmbedBuilder()
    .setTitle('🖥️ Status VPS')
    .setColor(0x338ced)
    .addFields(
      field('CPU', `${formatNumber(system.cpuPercent, 1)}% (${system.cpuCores} core)`),
      field('RAM', `${formatGb(memory.usedBytes)} / ${formatGb(memory.totalBytes)} (${formatNumber((100 * memory.usedBytes) / memory.totalBytes)}%)`),
      field('Disk', `${formatGb(disk.usedBytes)} / ${formatGb(disk.totalBytes)} (${formatNumber(disk.percent)}%)`),
      field('Uptime', formatUptime(system.uptimeSeconds)),
      // Format waktu Discord otomatis mengikuti zona waktu di HP atau PC Anda.
      field('Update terakhir', `${time(now, TimestampStyles.LongDateTime)}\n${time(now, TimestampStyles.RelativeTime)}`),
    )
    .setFooter({ text: `Diperbarui otomatis setiap ${statusMinutes} menit` });

  const button = new ButtonBuilder().setCustomId(TRAFFIC_BUTTON_ID).setLabel('Traffic').setStyle(ButtonStyle.Primary);
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(button)] };
}

/** Pesan grafik. `endedText` hanya diisi pada edit terakhir. */
export function trafficMessage({ sample, level, chart, endsAt, endedText }) {
  const { label, color } = LEVELS[level];
  const lines = [
    endedText
      ? `⏹️ ${endedText}`
      : `Diperbarui setiap 5 detik. Berhenti otomatis ${time(new Date(endsAt), TimestampStyles.RelativeTime)}.`,
  ];
  if (level === 'merah') lines.push(NOT_ALWAYS_ATTACK);

  const embed = new EmbedBuilder()
    .setTitle('📈 Traffic VPS')
    .setColor(color)
    .setDescription(lines.join('\n'))
    .addFields(
      field('Status', label),
      field('Input (IPv4)', formatMbps(sample.inMbps)),
      field('Output (IPv4)', formatMbps(sample.outMbps)),
      field('Interface', sample.iface ?? 'tidak ditemukan'),
      field('Paket masuk', formatPps(sample.inPps)),
      field('Paket keluar', formatPps(sample.outPps)),
    )
    .setImage(`attachment://${CHART_FILE}`)
    .setFooter({
      text:
        'Mbps: hanya IPv4, dari semua interface termasuk loopback (127.0.0.1).\n' +
        'PPS (paket per detik): IPv4 dan IPv6, hanya dari interface utama.',
    });
  // `files` tanpa `attachments` membuat Discord mengganti gambar lama, bukan menumpuknya.
  return { embeds: [embed], files: [new AttachmentBuilder(chart, { name: CHART_FILE })] };
}

/** DM peringatan. Angkanya adalah rata-rata selama status merah bertahan. */
export function alertMessage({ inMbps, inPps, limits, cooldownMinutes }) {
  const now = new Date();
  const embed = new EmbedBuilder()
    .setTitle('🔴 Kemungkinan DDoS')
    .setColor(LEVELS.merah.color)
    .setDescription(
      `Traffic masuk melewati batas merah selama 10 detik berturut-turut.\n\n${NOT_ALWAYS_ATTACK}\n\n` +
        'Tekan **Traffic** di pesan status untuk melihat grafiknya.',
    )
    .addFields(
      field('Mbps masuk (IPv4)', `${formatMbps(inMbps)}\nbatas merah: ${formatMbps(limits.redMbps)}`),
      field('Paket masuk', `${formatPps(inPps)}\nbatas merah: ${formatPps(limits.redPps)}`),
      field('Terdeteksi', time(now, TimestampStyles.LongDateTime)),
    )
    .setFooter({ text: `Peringatan berikutnya paling cepat ${cooldownMinutes} menit setelah ini` });
  return { embeds: [embed] };
}
