// Fitur 1: satu pesan status di DM yang terus diedit.
import { isMessageGone } from './discord-errors.js';
import { log } from './logger.js';

export class StatusMessage {
  constructor({ getDm, buildMessage, state }) {
    this.getDm = getDm;
    this.buildMessage = buildMessage;
    this.state = state;
  }

  /** Mengedit pesan status yang lama, atau mengirim baru jika belum ada atau sudah terhapus. */
  async update() {
    const message = await this.buildMessage();
    const dm = await this.getDm();
    const savedId = this.state.get('statusMessageId');

    if (savedId) {
      try {
        await dm.messages.edit(savedId, message);
        return;
      } catch (error) {
        // Kirim ulang HANYA jika pesannya benar-benar hilang. Kalau setiap error dianggap
        // "hilang", satu gangguan jaringan saja sudah membuat pesan status ganda.
        if (!isMessageGone(error)) throw error;
        log.warn('Pesan status lama tidak ditemukan. Mengirim yang baru.');
      }
    }

    const sent = await dm.send(message);
    this.state.set({ statusMessageId: sent.id });
  }
}
