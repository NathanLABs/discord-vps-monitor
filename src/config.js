// Membaca dan memeriksa file .env.
//
// Isinya sengaja tidak dimasukkan ke process.env, supaya token hanya ada di
// dalam program ini dan tidak ikut terlihat di `pm2 env` atau proses lain.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { DEFAULT_LIMITS } from './ddos.js';

export const ROOT = path.resolve(import.meta.dirname, '..');

/** Kesalahan yang harus diperbaiki pengguna di file .env. */
export class ConfigError extends Error {}

export function parseConfig(text) {
  const env = parseEnv(text.replace(/^\uFEFF/, '')); // Notepad kadang menambah tanda BOM di awal file
  const problems = [];
  const read = (name) => (env[name] ?? '').trim();

  const readNumber = (name, fallback) => {
    const value = read(name);
    if (value === '') return fallback;
    if (/^[1-9]\d*$/.test(value)) return Number(value);
    problems.push(`${name} harus angka bulat lebih dari 0, tanpa titik atau koma. Contoh: 50000, bukan 50.000`);
    return fallback;
  };

  const token = read('TOKEN');
  if (token === '') {
    problems.push('TOKEN belum diisi.');
  } else if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
    problems.push('TOKEN bukan token bot. Token bot terdiri dari 3 bagian yang dipisah titik (jangan tertukar dengan Client Secret).');
  }

  const ownerId = read('OWNER_ID');
  if (!/^\d{17,20}$/.test(ownerId)) {
    problems.push('OWNER_ID harus berupa 17-20 digit angka, bukan username.');
  }

  const limits = {
    warnMbps: readNumber('WASPADA_MBPS', DEFAULT_LIMITS.warnMbps),
    redMbps: readNumber('MERAH_MBPS', DEFAULT_LIMITS.redMbps),
    warnPps: readNumber('WASPADA_PPS', DEFAULT_LIMITS.warnPps),
    redPps: readNumber('MERAH_PPS', DEFAULT_LIMITS.redPps),
  };
  if (limits.redMbps <= limits.warnMbps) problems.push('MERAH_MBPS harus lebih besar dari WASPADA_MBPS.');
  if (limits.redPps <= limits.warnPps) problems.push('MERAH_PPS harus lebih besar dari WASPADA_PPS.');

  const statusMinutes = readNumber('STATUS_MENIT', 30);
  if (statusMinutes > 1440) problems.push('STATUS_MENIT paling besar 1440 (24 jam).');

  if (problems.length > 0) {
    throw new ConfigError(`File .env perlu diperbaiki:\n- ${problems.join('\n- ')}`);
  }
  return { token, ownerId, limits, statusMinutes, iface: read('INTERFACE') || null };
}

export function loadConfig() {
  const file = path.join(ROOT, '.env');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new ConfigError('File .env belum ada. Jalankan: cp .env.example .env lalu isi dengan: nano .env');
    }
    throw new ConfigError(`File .env tidak bisa dibaca (${error.code}). Pastikan pemiliknya adalah user yang menjalankan bot.`);
  }
  const readableByOthers = (statSync(file).mode & 0o077) !== 0;
  return { ...parseConfig(text), readableByOthers };
}
