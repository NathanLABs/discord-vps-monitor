# Bot Pemantau VPS

[English](README.md) | **Bahasa Indonesia**

Bot Discord yang memantau VPS Ubuntu Anda dan melapor lewat DM:

- **Status otomatis**: CPU, RAM, disk, dan uptime dalam satu pesan yang diperbarui setiap 30 menit.
- **Tombol Traffic**: grafik traffic IPv4 langsung selama 5 menit, diperbarui setiap 5 detik.
- **Indikasi DDoS**: DM peringatan jika traffic masuk sangat tinggi selama 10 detik.

Bot hanya membaca data. Bot tidak bisa menjalankan perintah terminal dan tidak membuka port apa pun.

**Isi panduan**

1. [Pasang bot](#1-pasang-bot)
2. [Menentukan batas DDoS](#2-menentukan-batas-ddos)
3. [Arti angka di grafik](#3-arti-angka-di-grafik)
4. [Cara mengetes](#4-cara-mengetes)
5. [Error umum dan solusinya](#5-error-umum-dan-solusinya)
6. [Perintah sehari-hari](#6-perintah-sehari-hari)
7. [Keamanan](#7-keamanan)

---

## 1. Pasang bot

Kerjakan langkahnya berurutan.

### Langkah 1: Buat bot di Discord

1. Buka <https://discord.com/developers/applications>, klik **New Application**, beri nama, lalu klik **Create**.
2. Buka menu **Bot**, klik **Reset Token**, lalu salin tokennya. Token hanya ditampilkan sekali, jadi simpan dulu di tempat aman.
   Bagian *Privileged Gateway Intents* biarkan mati semua.
3. Buka menu **OAuth2**, cari **OAuth2 URL Generator**, lalu centang **bot** saja. Izin (*Bot Permissions*) tidak perlu dicentang.
4. Salin link di bagian bawah, buka di browser, lalu pilih server Anda.
   Belum punya server? Buat server pribadi lewat tombol **+** di Discord.

> **Kenapa harus diundang ke server?** Discord hanya mengizinkan bot mengirim DM ke orang yang berada di server yang sama dengannya.

Ambil juga ID akun Anda:

1. Di Discord, buka **User Settings > Advanced**, lalu nyalakan **Developer Mode**.
2. Klik kanan foto profil Anda, pilih **Copy User ID**. Hasilnya berupa 17-20 digit angka.

### Langkah 2: Pasang Node.js dan PM2 di VPS

Masuk ke VPS seperti biasa. Jika `node -v` sudah menampilkan `v22` atau lebih tinggi, jangan pasang ulang Node.js, cukup jalankan baris terakhir. Dengan begitu aplikasi lain yang memakai Node.js di VPS Anda tidak terganggu.

```bash
sudo apt update
sudo apt install -y curl nano
curl -fsSL https://deb.nodesource.com/setup_24.x -o nodesource_setup.sh
sudo -E bash nodesource_setup.sh
sudo apt install -y nodejs
sudo npm install -g pm2
```

Periksa hasilnya. Angkanya harus `v22` atau lebih tinggi:

```bash
node -v
```

### Langkah 3: Buat user khusus untuk bot

```bash
sudo useradd --create-home --shell /bin/bash botvps
```

User `botvps` tidak punya password dan tidak punya hak `sudo`. Kalau suatu saat ada celah di bot, kerusakannya tidak bisa menyebar ke seluruh VPS.

### Langkah 4: Kirim file bot ke VPS

**Di PC Windows**, buka folder yang berisi folder `bot-vps`. Jika Anda mengunduh proyek ini sebagai ZIP, ganti dulu nama folder hasil ekstraknya menjadi `bot-vps`. Klik kanan di area kosong, pilih **Open in Terminal**, lalu jalankan perintah ini. Ganti `root` dan `IP_VPS` dengan milik Anda:

```powershell
scp -r bot-vps root@IP_VPS:
```

Titik dua di akhir harus ada. Jika port SSH Anda bukan 22, pakai `scp -P NOMOR_PORT -r bot-vps root@IP_VPS:`.

**Di VPS**, pindahkan ke user `botvps`:

```bash
sudo cp -r ~/bot-vps /home/botvps/
sudo chown -R botvps:botvps /home/botvps/bot-vps
```

### Langkah 5: Pasang dan isi `.env`

Masuk sebagai user `botvps`. Jalankan baris ini **sendirian**, lalu tunggu sampai awal baris terminal berubah menjadi `botvps@...`:

```bash
sudo -iu botvps
```

Setelah itu baru jalankan sisanya:

```bash
cd bot-vps
npm ci
cp .env.example .env
chmod 600 .env
nano .env
```

Isi `TOKEN` dan `OWNER_ID` tanpa spasi. Batas DDoS biarkan dulu. Simpan dengan `Ctrl+O`, `Enter`, lalu keluar dengan `Ctrl+X`.

### Langkah 6: Coba jalankan

```bash
npm start
```

Jika berhasil, tampilannya seperti ini dan pesan **Status VPS** masuk ke DM Anda:

```
2026-12-23 19:44:08 [INFO] Batas waspada: 50 Mbps atau 10000 PPS. Batas merah: 100 Mbps atau 20000 PPS.
2026-12-23 19:44:08 [INFO] Interface utama: eth0
2026-12-23 19:44:08 [INFO] Bot tersambung ke Discord.
2026-12-23 19:44:10 [INFO] Pesan status diperbarui.
```

Tekan `Ctrl+C` untuk berhenti sebelum lanjut. Kalau tidak, nanti ada dua bot yang menyala bersamaan.

### Langkah 7: Nyalakan otomatis dengan PM2

Masih sebagai `botvps`:

```bash
pm2 start ecosystem.config.cjs
pm2 save
exit
```

Setelah `exit`, Anda kembali ke user awal. Daftarkan PM2 supaya ikut menyala saat VPS menyala:

```bash
sudo pm2 startup systemd -u botvps --hp /home/botvps
```

Untuk memastikan, restart VPS dengan `sudo reboot`. Dalam 1-2 menit, waktu "Update terakhir" di DM akan berubah.

> **Tips:** semat (*pin*) pesan status di DM supaya tombol Traffic mudah ditemukan.

---

## 2. Menentukan batas DDoS

Angka bawaan (50/100 Mbps dan 10.000/20.000 PPS) hanya titik awal. Batas yang benar bergantung pada traffic normal VPS Anda.

**1. Ukur saat VPS sedang ramai.** Lebih lama lebih baik, misalnya 60 menit. Masuk dulu dengan `sudo -iu botvps`, lalu jalankan ini dan biarkan terminal terbuka:

```bash
cd bot-vps
npm run ukur -- 60
```

**2. Buka `.env` dengan `nano .env`, lalu ganti 4 baris batasnya dengan saran yang muncul.** Rumusnya:

| Batas | Rumus | Contoh: puncak normal 30 Mbps dan 4.000 PPS |
|---|---|---|
| Waspada | 2 x puncak normal, paling kecil 50 Mbps dan 10.000 PPS | 60 Mbps dan 10.000 PPS |
| Merah | 2 x batas waspada | 120 Mbps dan 20.000 PPS |

"Puncak normal" adalah rata-rata 10 detik tertinggi, sesuai dengan peringatan yang juga butuh 10 detik.

**3. Bandingkan dengan kecepatan port VPS** (lihat di panel provider). `MERAH_MBPS` paling tinggi sekitar 80% dari kecepatan port. Jika lebih, batas merah tidak akan pernah tercapai karena jaringannya sudah penuh lebih dulu. Contoh untuk port 100 Mbps: `MERAH_MBPS=80` dan `WASPADA_MBPS=40`.

**4. Terapkan:** `pm2 restart bot-vps`

Tulis angka bulat tanpa titik atau koma: `50000`, bukan `50.000`.

**Kenapa ada Mbps dan PPS?** Ada serangan yang memenuhi jaringan dengan data besar (Mbps naik), ada juga yang mengirim jutaan paket kecil (PPS naik tapi Mbps rendah). Karena itu, status berubah jika **salah satu** batas terlewati.

**Keterbatasan yang perlu diketahui**

- Merah berarti *kemungkinan* DDoS. Pengunjung ramai, backup, dan download besar juga bisa memicunya.
- Bot hanya memberi tahu, tidak menahan serangan. Untuk perlindungan, hubungi provider VPS Anda.
- Pada serangan besar, jaringan VPS bisa macet total sehingga DM terlambat. Bot terus mencoba mengirim setiap 30 detik. Untuk VPS penting, tambahkan juga pemantau dari luar VPS.

---

## 3. Arti angka di grafik

| Angka | Sumber | Yang dihitung |
|---|---|---|
| Input dan Output (Mbps) | `InOctets` dan `OutOctets` di bagian `IpExt`, `/proc/net/netstat` | Hanya **IPv4**, dari **semua** interface |
| Paket masuk dan keluar (PPS) | `/proc/net/dev` | **IPv4 dan IPv6**, hanya dari interface utama |

**Traffic loopback ikut terhitung di Mbps.** Loopback (`127.0.0.1`) adalah traffic antar-program di dalam VPS, misalnya Nginx ke aplikasi atau aplikasi ke database. Traffic ini tercatat sebagai Input dan Output sekaligus: mengirim 50 MB lewat `127.0.0.1` menambah 50 MB di keduanya, padahal tidak ada yang keluar ke internet. PPS tidak terpengaruh.

**Docker dan VPN juga memengaruhi Mbps.** Data yang dikirim container ke internet melewati VPS sebagai "penerus", sehingga ikut tercatat sebagai Input. Jadi di VPS dengan Docker atau VPN, Input bisa terlihat tinggi walau traffic masuk dari internet kecil.

Kedua hal ini tidak membuat batas DDoS salah selama Anda memakai hasil `npm run ukur`, karena sumber angkanya sama.

**Hal lain yang normal**

- Garis Output naik sekitar 0,2 Mbps setiap 5 detik. Itu bot yang sedang mengunggah gambar grafik.
- Traffic IPv6 tidak muncul di Mbps, tapi muncul di PPS.

---

## 4. Cara mengetes

Semua tes di bawah aman dan tidak ada yang menyerang siapa pun. Masuk dulu dengan `sudo -iu botvps`, lalu pindah ke folder bot dengan `cd bot-vps`.

### Tes otomatis

```bash
npm test
```

Hasil yang benar: `fail 0`. Tes ini tidak memakai token dan tidak mengirim apa pun ke Discord.

### Fitur 1: Status otomatis

| Yang dites | Caranya | Hasil yang benar |
|---|---|---|
| Pesan yang sama dipakai setelah restart | `pm2 restart bot-vps` | "Update terakhir" berubah, tidak ada pesan baru |
| Update berkala | Isi `STATUS_MENIT=1` di `.env`, restart, tunggu 2 menit | Pesan berubah tiap menit. Kembalikan ke 30 setelahnya |
| Pesan terhapus | `nano data/state.json`, ganti 3 angka terakhir `statusMessageId`, simpan, restart | Bot mengirim pesan status baru |

Tes terakhir memakai cara itu karena di DM Anda tidak bisa menghapus pesan milik bot. ID yang salah memberi efek yang sama seperti pesan yang sudah hilang.

### Fitur 2: Tombol Traffic

1. Tekan **Traffic**. Grafik muncul, lalu berubah setiap 5 detik.
2. Buat traffic dengan download biasa. File ini langsung dibuang, tidak memenuhi disk (memakai kuota sekitar 100 MB):

   ```bash
   curl -4 -o /dev/null --limit-rate 1M https://sin-speed.hetzner.com/100MB.bin
   ```

   Garis Input naik ke sekitar 8-10 Mbps. `-4` memaksa IPv4, karena grafik hanya menghitung IPv4.
3. Tekan **Traffic** lagi. Pesan lama ditandai "Dihentikan" dan hanya pesan baru yang bergerak.
4. Diamkan 5 menit. Pesan ditandai "Selesai".

### Fitur 3: Indikasi DDoS

Caranya bukan membuat serangan, melainkan **menurunkan batas sementara**:

1. Di `.env`, isi `WASPADA_MBPS=2` dan `MERAH_MBPS=4`, lalu `pm2 restart bot-vps`.
2. Tekan **Traffic**, lalu jalankan `curl` di atas. Status berubah menjadi 🔴 Kemungkinan DDoS.
3. Setelah sekitar 10 detik, DM peringatan masuk.
4. Hentikan `curl` dengan `Ctrl+C`, lalu jalankan lagi. Tidak ada DM kedua, karena jedanya 10 menit.
5. **Kembalikan batas semula**, lalu `pm2 restart bot-vps`.

Untuk mengetes PPS, ulangi dengan `WASPADA_PPS=20` dan `MERAH_PPS=50`. DM berikutnya baru muncul setelah jeda 10 menit lewat, tapi warna status langsung berubah.

### Keamanan

| Yang dites | Caranya | Hasil yang benar |
|---|---|---|
| Tombol hanya untuk pemilik | Ganti 1 angka di `OWNER_ID`, restart, tekan tombol di pesan lama | "Tombol ini hanya untuk pemilik bot." Kembalikan setelahnya |
| Bot menolak root | `exit`, lalu `sudo node /home/botvps/bot-vps/src/index.js` | "Bot tidak boleh dijalankan sebagai root" |
| Log bersih | `pm2 logs bot-vps --lines 100` | Tidak ada token, dan alamat IP tertulis `[IP]` |

---

## 5. Error umum dan solusinya

Langkah pertama selalu sama: baca log dengan `pm2 logs bot-vps`. Sebagian besar pesan error sudah menyebutkan solusinya.

### Saat memasang

| Pesan atau gejala | Solusi |
|---|---|
| `node: command not found` atau `pm2: command not found` | Ulangi langkah 2. |
| `sudo: command not found` | Anda sudah masuk sebagai root. Hapus kata `sudo`, dan ganti `sudo -iu botvps` dengan `su - botvps`. |
| `EBADENGINE` atau `Not compatible with your version of node/npm` | Node.js terlalu lama. Ulangi langkah 2. |
| `Cannot find package 'discord.js'` | `npm ci` belum dijalankan di folder `bot-vps`. |
| `Cannot find native binding` | Folder `node_modules` ikut tersalin dari Windows. Jalankan `rm -rf node_modules && npm ci` di VPS. |
| `EACCES: permission denied` | Ada file milik root. Jalankan `sudo chown -R botvps:botvps /home/botvps/bot-vps`. |

### Saat bot menyala

| Pesan atau gejala | Solusi |
|---|---|
| `File .env belum ada` atau `File .env perlu diperbaiki` | Ikuti daftar yang tertulis di log. |
| `TOKEN ditolak Discord` | Buat token baru lewat **Bot > Reset Token**, perbarui `.env`, lalu `pm2 restart bot-vps`. |
| `Cannot send messages to this user` (kode 50007) atau `no mutual guilds` (kode 50278) | Pastikan bot ada di server yang Anda ikuti. Lalu klik kanan ikon server, pilih **Privacy Settings**, dan nyalakan **Direct Messages**. |
| `Invalid Recipient(s)` (kode 50033) | `OWNER_ID` salah. Salin ulang dengan **Copy User ID**. |
| `Belum bisa tersambung ke Discord` | Internet atau DNS VPS bermasalah. Bot mencoba lagi sendiri setiap 10 detik. Cek dengan `curl -I https://discord.com`. |
| Status `stopped` di `pm2 ls` | Isi `.env` salah, jadi bot sengaja berhenti. Baca log, perbaiki, lalu `pm2 restart bot-vps`. |

### Saat dipakai

| Gejala | Solusi |
|---|---|
| "This interaction failed" saat tombol ditekan | Bot sedang mati. Cek `pm2 ls`, lalu `pm2 restart bot-vps`. |
| Pesan Traffic muncul dobel | Ada dua bot menyala. Tutup `npm start` yang masih terbuka, dan pastikan token yang sama tidak dipakai di VPS lain. |
| Bot tidak hidup setelah VPS restart | Ulangi langkah 7. Yang sering terlewat adalah `pm2 save`. |
| PPS "tidak tersedia" | Lihat nama interface dengan `ip route show default`, isi `INTERFACE=` di `.env`, lalu restart. |
| Kuning atau merah terus padahal normal | Batas terlalu rendah, atau VPS memakai Docker, VPN, atau banyak loopback. Ukur ulang ([bagian 2](#2-menentukan-batas-ddos)). |
| Status di grafik merah, tapi tidak ada DM | Merah belum bertahan 10 detik tanpa putus, atau jeda 10 menit belum lewat. |

---

## 6. Perintah sehari-hari

Masuk dulu dengan `sudo -iu botvps`.

| Tujuan | Perintah |
|---|---|
| Melihat apakah bot menyala | `pm2 ls` |
| Melihat log | `pm2 logs bot-vps` (keluar dengan `Ctrl+C`) |
| Menerapkan perubahan `.env` | `pm2 restart bot-vps` |
| Mematikan bot | `pm2 stop bot-vps` |

**Memperbarui kode bot:** ulangi langkah 4, masuk dengan `sudo -iu botvps`, lalu:

```bash
cd bot-vps
npm ci
pm2 restart bot-vps
```

File `.env` dan folder `data` di VPS tidak akan tertimpa.

**Punya beberapa VPS?** Buat satu bot untuk setiap VPS. Satu token tidak bisa dipakai bersama.

---

## 7. Keamanan

- Jangan membagikan isi `.env`. Jika token bocor, segera klik **Reset Token** di Developer Portal.
- Hanya akun `OWNER_ID` yang bisa memakai tombol.
- Token dan alamat IP disensor di semua log. Pesan Discord juga tidak memuat IP atau nama host VPS.
- Bot menolak berjalan sebagai root.
- Opsional, supaya orang lain tidak bisa mengundang bot Anda: di Developer Portal buka menu **Installation**, ubah **Install Link** menjadi **None**, simpan, lalu di menu **Bot** matikan **Public Bot**.

---

## Isi folder

| File | Fungsi |
|---|---|
| `src/index.js` | Titik awal, menyambungkan semua bagian |
| `src/network.js` | Membaca traffic per detik |
| `src/ddos.js` | Menentukan status Normal, Waspada, atau Merah |
| `src/alert.js` | Mengirim DM peringatan |
| `src/traffic.js` | Tombol Traffic dan sesi 5 menit |
| `src/chart.js` | Menggambar grafik |
| `src/status.js` | Mengirim dan mengedit pesan status |
| `src/system.js` | Membaca CPU, RAM, disk (partisi `/`), dan uptime |
| `src/messages.js` | Semua tulisan yang tampil di Discord |
| `src/config.js` | Membaca dan memeriksa `.env` |
| `src/state.js` | Menyimpan ID pesan di `data/state.json` |
| `src/logger.js` | Menulis log dan menyensor token serta IP |
| `src/discord-errors.js` | Arti kode error Discord |
| `src/format.js` | Format angka Indonesia |
| `scripts/ukur.js` | Mengukur traffic normal |
| `test/` | Tes otomatis |
| `ecosystem.config.cjs` | Pengaturan PM2 |
