// Arti kode error dari Discord yang perlu ditangani berbeda.
import { RESTJSONErrorCodes as Codes } from 'discord.js';

/** Pesan sudah dihapus, atau dulu dikirim oleh bot lain (misalnya TOKEN diganti). */
export function isMessageGone(error) {
  return error.code === Codes.UnknownMessage || error.code === Codes.CannotEditMessageAuthoredByAnotherUser;
}

/** Discord menolak permintaannya. Mencoba lagi tidak akan membantu. */
export function isRejected(error) {
  return error.status >= 400 && error.status < 500 && error.status !== 429;
}

/** Bot tidak diizinkan mengirim DM ke pemilik. */
export function isDmBlocked(error) {
  return (
    error.code === Codes.CannotSendMessagesToThisUser ||
    error.code === Codes.CannotSendMessagesToThisUserDueToHavingNoMutualGuilds
  );
}
