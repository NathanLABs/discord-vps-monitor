// Fitur 2: tombol Traffic. Mengirim satu pesan grafik lalu mengeditnya selama 5 menit.
import { MessageFlags } from 'discord.js';
import { isMessageGone } from './discord-errors.js';
import { log } from './logger.js';

const EDIT_INTERVAL_MS = 5_000;
const SESSION_MS = 5 * 60_000;
const MIN_PAUSE_MS = 1_000; // jeda setelah edit yang lambat, supaya Discord tidak dibanjiri

class TrafficSession {
  #endedText = null; // diisi ketika sesi harus berhenti
  #wakeUp = () => {};
  #finished = null;

  constructor(dm, buildMessage) {
    this.dm = dm;
    this.buildMessage = buildMessage;
  }

  async open() {
    this.endsAt = Date.now() + SESSION_MS;
    const message = await this.dm.send(await this.buildMessage({ endsAt: this.endsAt }));
    this.messageId = message.id;
    this.#finished = this.#run(); // sengaja tanpa await: berjalan di latar belakang
  }

  /** Meminta sesi berhenti, lalu menunggu sampai edit terakhirnya selesai. */
  stop(reason) {
    this.#endedText ??= reason;
    this.#wakeUp();
    return this.#finished;
  }

  async #run() {
    let editedAt = Date.now();
    for (;;) {
      // Jadwal dihitung SETELAH edit sebelumnya selesai, jadi dua edit tidak mungkin tumpang tindih.
      const nextEditAt = Math.max(editedAt + EDIT_INTERVAL_MS, Date.now() + MIN_PAUSE_MS);
      await this.#sleepUntil(Math.min(nextEditAt, this.endsAt));

      if (Date.now() >= this.endsAt) {
        this.#endedText ??= 'Selesai: sudah berjalan 5 menit. Tekan **Traffic** di pesan status untuk melihat lagi.';
      }
      if (this.#endedText) break;

      editedAt = Date.now();
      if (!(await this.#edit())) return;
    }
    await this.#edit(); // edit penutup, menandai pesan ini sudah tidak diperbarui lagi
  }

  /** Mengembalikan false jika pesannya sudah hilang, sehingga sesi tidak perlu dilanjutkan. */
  async #edit() {
    try {
      const message = await this.buildMessage({ endsAt: this.endsAt, endedText: this.#endedText });
      await this.dm.messages.edit(this.messageId, message);
    } catch (error) {
      if (isMessageGone(error)) return false;
      log.error('Grafik gagal diperbarui', error);
    }
    return true;
  }

  #sleepUntil(time) {
    if (this.#endedText) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, Math.max(0, time - Date.now()));
      this.#wakeUp = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }
}

/** Memastikan hanya ada satu sesi grafik yang berjalan. */
export class TrafficViewer {
  #session = null;
  #opening = false;

  constructor({ getDm, buildMessage }) {
    this.getDm = getDm;
    this.buildMessage = buildMessage;
  }

  async start() {
    if (this.#opening) return; // klik ganda: sesi baru sedang disiapkan
    this.#opening = true;
    try {
      await this.stop('Dihentikan: tombol Traffic ditekan lagi. Grafik terbaru ada di bawah.');
      const session = new TrafficSession(await this.getDm(), this.buildMessage);
      await session.open();
      this.#session = session;
    } finally {
      this.#opening = false;
    }
  }

  async stop(reason) {
    await this.#session?.stop(reason);
    this.#session = null;
  }
}

export async function handleTrafficButton(interaction, { ownerId, viewer }) {
  if (interaction.user.id !== ownerId) {
    log.warn('Tombol Traffic ditekan akun lain. Ditolak.');
    await interaction.reply({ content: 'Tombol ini hanya untuk pemilik bot.', flags: MessageFlags.Ephemeral });
    return;
  }

  try {
    await interaction.deferUpdate(); // Discord menunggu jawaban paling lama 3 detik
  } catch (error) {
    // Klik ini sudah kedaluwarsa, atau sudah ditangani proses bot lain yang ikut menyala.
    log.error('Klik tombol tidak bisa dijawab, diabaikan', error);
    return;
  }

  try {
    await viewer.start();
  } catch (error) {
    log.error('Grafik gagal dibuat', error);
    await interaction.followUp({
      content: 'Grafik gagal dibuat. Lihat penyebabnya di VPS dengan perintah: `pm2 logs bot-vps`',
      flags: MessageFlags.Ephemeral,
    });
  }
}
