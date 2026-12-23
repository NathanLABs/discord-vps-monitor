// Menilai apakah traffic masuk terlihat normal, dan kapan peringatan perlu dikirim.

/** Dipakai jika batas tidak diisi di .env. */
export const DEFAULT_LIMITS = { warnMbps: 50, redMbps: 100, warnPps: 10_000, redPps: 20_000 };

export const RED_HOLD_MS = 10_000; // merah harus bertahan selama ini
export const ALERT_COOLDOWN_MS = 10 * 60_000; // jeda minimal antar-peringatan

/**
 * Cukup SALAH SATU angka yang melewati batas. Ini disengaja: serangan volumetrik
 * terlihat dari Mbps, sedangkan SYN flood memakai paket kecil sehingga Mbps-nya
 * rendah tapi PPS-nya sangat tinggi.
 */
export function classify({ inMbps, inPps }, limits) {
  const pps = inPps ?? 0;
  if (inMbps >= limits.redMbps || pps >= limits.redPps) return 'merah';
  if (inMbps >= limits.warnMbps || pps >= limits.warnPps) return 'waspada';
  return 'normal';
}

export class AttackDetector {
  level = 'normal';
  #redMs = 0;
  #sending = false;

  // -Infinity = belum pernah mengirim peringatan, jadi jedanya selalu dianggap sudah lewat.
  constructor({ limits, lastAlertAt = -Infinity }) {
    this.limits = limits;
    this.lastAlertAt = lastAlertAt;
  }

  /** Dipanggil setiap detik. Mengembalikan true jika peringatan harus dikirim sekarang. */
  update(sample, now = Date.now()) {
    this.level = classify(sample, this.limits);
    this.#redMs = this.level === 'merah' ? this.#redMs + sample.elapsedMs : 0;

    // Selisih negatif berarti jam VPS dimundurkan. Anggap jedanya sudah lewat.
    const sinceLastAlert = now - this.lastAlertAt;
    const cooldownOver = sinceLastAlert >= ALERT_COOLDOWN_MS || sinceLastAlert < 0;

    if (this.#sending || this.#redMs < RED_HOLD_MS || !cooldownOver) return false;
    this.#sending = true;
    return true;
  }

  /** Dipanggil setelah peringatan selesai dikirim. Jeda 10 menit dimulai dari sini. */
  alertDone(now = Date.now()) {
    this.#sending = false;
    this.lastAlertAt = now;
  }
}

/** Rata-rata tertinggi selama `size` detik berturut-turut. Dipakai oleh `npm run ukur`. */
export function peakAverage(values, size) {
  if (values.length === 0) return 0;
  const width = Math.min(size, values.length);
  let sum = values.slice(0, width).reduce((total, value) => total + value, 0);
  let highest = sum;
  for (let i = width; i < values.length; i += 1) {
    sum += values[i] - values[i - width];
    highest = Math.max(highest, sum);
  }
  return highest / width;
}

/** Membulatkan ke atas menjadi dua angka penting, contoh: 146 -> 150. */
function roundUp(value) {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
  return Math.ceil(value / step) * step;
}

/** Waspada = 2x puncak normal, merah = 2x waspada, tapi tidak di bawah angka bawaan. */
export function suggestLimits(peakMbps, peakPps) {
  const warnMbps = roundUp(Math.max(peakMbps * 2, DEFAULT_LIMITS.warnMbps));
  const warnPps = roundUp(Math.max(peakPps * 2, DEFAULT_LIMITS.warnPps));
  return { warnMbps, redMbps: warnMbps * 2, warnPps, redPps: warnPps * 2 };
}
