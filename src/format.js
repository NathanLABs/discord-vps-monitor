// Menulis angka dengan format Indonesia (koma untuk desimal, titik untuk ribuan).

export function formatNumber(value, maximumFractionDigits = 0) {
  return value.toLocaleString('id-ID', { maximumFractionDigits });
}

export function formatMbps(mbps) {
  return `${formatNumber(mbps, mbps < 10 ? 2 : 1)} Mbps`;
}

/** PPS bernilai null jika interface utama tidak ditemukan. */
export function formatPps(pps) {
  return pps === null ? 'tidak tersedia' : `${formatNumber(pps)} PPS`;
}

/** Memakai 1 GB = 1024³ byte, sama seperti `free -h` dan `df -h`. */
export function formatGb(bytes) {
  return `${formatNumber(bytes / 1024 ** 3, 1)} GB`;
}

export function formatUptime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const parts = [];
  if (days > 0) parts.push(`${days} hari`);
  if (days > 0 || hours > 0) parts.push(`${hours} jam`);
  parts.push(`${minutes % 60} menit`);
  return parts.join(' ');
}
