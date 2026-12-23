// DM tiruan untuk tes. Perilakunya meniru Discord: pesan yang tidak ada
// menghasilkan error 10008, dan setiap permintaan bisa dibuat lambat atau gagal.

// Log bot dibungkam selama tes, supaya error yang memang disengaja tidak membuat bingung.
console.log = () => {};

export function discordError(code, status, message) {
  return Object.assign(new Error(message), { code, status });
}

export class FakeDm {
  /** Catatan kejadian berurutan: { type, id, payload, at }. */
  events = [];
  /** Isi dengan error untuk menggagalkan permintaan berikutnya, satu per satu. */
  failures = [];
  editDelayMs = 0;
  maxActiveEdits = 0;

  #existing = new Set();
  #nextId = 1;
  #activeEdits = 0;

  messages = { edit: (id, payload) => this.#edit(id, payload) };

  get sent() {
    return this.events.filter((event) => event.type === 'send');
  }

  get edits() {
    return this.events.filter((event) => event.type === 'edit');
  }

  async send(payload) {
    if (this.failures.length > 0) throw this.failures.shift();
    const id = String(this.#nextId++);
    this.#existing.add(id);
    this.events.push({ type: 'send', id, payload, at: Date.now() });
    return { id };
  }

  remove(id) {
    this.#existing.delete(id);
  }

  async #edit(id, payload) {
    this.events.push({ type: 'edit', id, payload, at: Date.now() });
    this.#activeEdits += 1;
    this.maxActiveEdits = Math.max(this.maxActiveEdits, this.#activeEdits);
    try {
      if (this.editDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.editDelayMs));
      if (this.failures.length > 0) throw this.failures.shift();
      if (!this.#existing.has(id)) throw discordError(10008, 404, 'Unknown Message');
      return { id };
    } finally {
      this.#activeEdits -= 1;
    }
  }
}

/** Memajukan jam buatan sedikit demi sedikit, sambil memberi kesempatan promise berjalan. */
export async function advance(timers, ms, step = 100) {
  for (let elapsed = 0; elapsed < ms; elapsed += step) {
    timers.tick(step);
    await new Promise((resolve) => setImmediate(resolve));
  }
}
