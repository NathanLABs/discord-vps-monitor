// Mengirim DM peringatan. Dipisah karena punya masalah khusus: saat serangan
// sungguhan, jaringan VPS sering macet sehingga percobaan pertama bisa gagal.
import { isRejected } from './discord-errors.js';
import { log } from './logger.js';

const RETRY_MS = 30_000;

/** Mencoba sampai terkirim. Mengembalikan false jika Discord menolak pesannya. */
export async function deliverAlert({ getDm, message }) {
  // Nonce yang sama dipakai di semua percobaan. Kalau percobaan pertama ternyata sampai
  // tapi jawabannya hilang di jalan, Discord akan membuang kiriman yang kedua.
  const nonce = String(Date.now());
  for (;;) {
    try {
      const dm = await getDm();
      await dm.send({ ...message, nonce, enforceNonce: true });
      return true;
    } catch (error) {
      log.error('Peringatan gagal dikirim', error);
      if (isRejected(error)) return false;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }
}
