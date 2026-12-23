// Semua log lewat sini supaya token dan alamat IP selalu disensor lebih dulu.
//
// IP perlu disensor karena pesan error Node bisa memuatnya, contoh:
// "connect ETIMEDOUT 198.51.100.4:443 - Local (IP-VPS-ANDA:51234)"

let secret = null;

/** Mendaftarkan token supaya tidak pernah tercetak. */
export function setSecret(value) {
  secret = value;
}

export function redact(text) {
  const withoutToken = secret ? text.replaceAll(secret, '[TOKEN]') : text;
  return withoutToken
    .replace(/[\da-f.]*:[\da-f.]*:[\da-f.:]*/gi, (match) => {
      // IPv6 memuat "::" atau minimal 4 titik dua. Ini membedakannya dari jam (12:34:56).
      const isIpv6 = match.includes('::') || match.split(':').length > 4;
      return isIpv6 ? '[IP]' : match;
    })
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[IP]');
}

/**
 * Meringkas error menjadi pesan dan kode saja. Objek error dari discord.js tidak
 * dicetak utuh karena memuat alamat webhook dan isi permintaan.
 */
export function describeError(error) {
  const message = error?.message || error?.errors?.map((cause) => cause.message).join('; ') || String(error);
  return error?.code ? `${message} (kode ${error.code})` : message;
}

function write(level, message) {
  const time = new Date().toLocaleString('sv-SE'); // format: 2026-01-31 13:45:00
  console.log(`${time} [${level}] ${redact(message)}`);
}

export const log = {
  info: (message) => write('INFO', message),
  warn: (message) => write('PERINGATAN', message),
  error: (message, error) => write('ERROR', error ? `${message}: ${describeError(error)}` : message),
};
