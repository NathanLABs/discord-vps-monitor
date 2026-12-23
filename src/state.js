// Menyimpan data kecil yang harus tetap ada setelah bot restart:
// ID pesan status dan waktu peringatan terakhir.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { log } from './logger.js';

export class StateFile {
  #data = {};

  constructor(file) {
    this.file = file;
    try {
      this.#data = { ...JSON.parse(readFileSync(file, 'utf8')) };
    } catch (error) {
      if (error.code !== 'ENOENT') log.error(`${path.basename(file)} tidak terbaca, dimulai dari kosong`, error);
    }
  }

  get(key) {
    return this.#data[key];
  }

  set(values) {
    this.#data = { ...this.#data, ...values };
    try {
      // Tulis ke file sementara lalu ganti namanya, supaya file asli tidak pernah setengah jadi.
      const temporary = `${this.file}.tmp`;
      mkdirSync(path.dirname(this.file), { recursive: true });
      writeFileSync(temporary, `${JSON.stringify(this.#data, null, 2)}\n`);
      renameSync(temporary, this.file);
    } catch (error) {
      // Bot tetap jalan dengan data di memori. Akibatnya hanya terasa setelah restart.
      log.error(`Gagal menyimpan ${path.basename(this.file)}. Periksa pemilik folder dan sisa disk`, error);
    }
  }
}
