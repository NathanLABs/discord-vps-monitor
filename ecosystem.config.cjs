// Pengaturan PM2. Dipakai dengan: pm2 start ecosystem.config.cjs
module.exports = {
  apps: [
    {
      name: 'bot-vps',
      script: 'src/index.js',
      cwd: __dirname,
      exec_mode: 'fork', // harus satu proses, kalau lebih pesannya akan ganda
      restart_delay: 10_000, // jika bot mati sendiri, tunggu 10 detik sebelum dinyalakan lagi
      stop_exit_codes: [78], // .env salah: berhenti dan tunggu diperbaiki, jangan diulang terus
      kill_timeout: 6_000, // beri waktu untuk menutup sesi grafik saat restart
      max_memory_restart: '350M',
    },
  ],
};
