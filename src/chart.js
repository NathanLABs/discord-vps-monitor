// Menggambar grafik garis traffic menjadi gambar.
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { formatMbps, formatNumber } from './format.js';

// Banyak VPS tidak punya font sama sekali, akibatnya tulisan di gambar menjadi kosong.
// Karena itu font dibawa sendiri lewat paket dejavu-fonts-ttf.
const fontFile = (name) => fileURLToPath(import.meta.resolve(`dejavu-fonts-ttf/ttf/${name}.ttf`));
GlobalFonts.registerFromPath(fontFile('DejaVuSans'), 'Grafik');
GlobalFonts.registerFromPath(fontFile('DejaVuSans-Bold'), 'Grafik Tebal');

const WIDTH = 1280;
const HEIGHT = 720;
const AREA = { left: 150, right: 1225, top: 185, bottom: 625 };
const WINDOW_SECONDS = 60;

const COLOR = { background: '#1e1f22', grid: '#34363c', axis: '#565a63', text: '#efefef', muted: '#a9acb4' };

// Output digambar terakhir dan lebih tipis. Jadi saat kedua garis berimpit (misalnya
// traffic loopback, yang masuk dan keluarnya sama besar), Input tetap terlihat di tepinya.
const SERIES = [
  { key: 'inMbps', label: 'Input', color: '#338ced', width: 8 },
  { key: 'outMbps', label: 'Output', color: '#e76624', width: 4 },
];

/** Memilih skala sumbu Y dengan angka yang enak dibaca, minimal sampai 1 Mbps. */
export function niceScale(highest) {
  const target = Math.max(highest * 1.05, 1);
  const roughStep = target / 4;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((value) => value >= roughStep);
  return { top: Math.ceil(target / step) * step, step };
}

/** Mengubah data menjadi titik [x, y]. Data terbaru selalu di tepi kanan. */
export function toPoints(samples, key, top, area) {
  const newest = samples.at(-1)?.time;
  return samples.map((sample) => {
    const secondsAgo = (newest - sample.time) / 1000;
    return [
      area.right - (secondsAgo / WINDOW_SECONDS) * (area.right - area.left),
      area.bottom - (sample[key] / top) * (area.bottom - area.top),
    ];
  });
}

function drawText(ctx, text, x, y, { font = '30px Grafik', color = COLOR.muted, align = 'left' } = {}) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function drawHeader(ctx, latest) {
  drawText(ctx, 'Traffic IPv4', 40, 68, { font: '42px "Grafik Tebal"', color: COLOR.text });
  drawText(ctx, 'Mbps, 60 detik terakhir', WIDTH - 40, 66, { align: 'right' });

  let x = 40;
  for (const { key, label, color } of SERIES) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + 12, 124, 12, 0, 2 * Math.PI);
    ctx.fill();
    drawText(ctx, label, x + 38, 136, { font: '34px Grafik' });
    x += 38 + ctx.measureText(label).width + 16;
    const value = latest ? formatMbps(latest[key]) : '-';
    drawText(ctx, value, x, 136, { font: '34px "Grafik Tebal"', color: COLOR.text });
    x += ctx.measureText(value).width + 60;
  }
}

function drawAxes(ctx, scale) {
  const rows = Math.round(scale.top / scale.step);
  for (let row = 0; row <= rows; row += 1) {
    const y = AREA.bottom - (row / rows) * (AREA.bottom - AREA.top);
    ctx.fillStyle = row === 0 ? COLOR.axis : COLOR.grid;
    ctx.fillRect(AREA.left, Math.round(y) - 1, AREA.right - AREA.left, 2);
    drawText(ctx, formatNumber(row * scale.step, 2), AREA.left - 20, y + 11, { align: 'right' });
  }
  for (const seconds of [60, 45, 30, 15, 0]) {
    const x = AREA.right - (seconds / WINDOW_SECONDS) * (AREA.right - AREA.left);
    const label = seconds === 0 ? 'sekarang' : `-${seconds} dtk`;
    drawText(ctx, label, seconds === 0 ? WIDTH - 20 : x, AREA.bottom + 50, { align: seconds === 0 ? 'right' : 'center' });
  }
}

function drawSeries(ctx, samples, top, { key, color, width }) {
  const points = toPoints(samples, key, top, AREA);

  ctx.save();
  ctx.beginPath();
  ctx.rect(AREA.left, 0, WIDTH, HEIGHT); // data yang lebih tua dari 60 detik tidak boleh menimpa sumbu Y
  ctx.clip();
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  const [x, y] = points.at(-1);
  ctx.beginPath();
  ctx.arc(x, y, width + 5, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

/** Membuat gambar dari data per detik. Hasilnya Buffer berisi file WebP. */
export async function renderChart(samples) {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = COLOR.background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const highest = Math.max(0, ...samples.flatMap((sample) => [sample.inMbps, sample.outMbps]));
  const scale = niceScale(highest);
  drawHeader(ctx, samples.at(-1));
  drawAxes(ctx, scale);
  if (samples.length > 0) SERIES.forEach((series) => drawSeries(ctx, samples, scale.top, series));

  if (samples.length < WINDOW_SECONDS) {
    const text = `Baru menyala, data terkumpul ${samples.length} dari ${WINDOW_SECONDS} detik`;
    drawText(ctx, text, AREA.left + 24, AREA.top + 44, { font: '28px Grafik' });
  }
  // WebP sekitar 3x lebih kecil dari PNG. Ini penting karena unggahan gambar tiap 5 detik
  // ikut tercatat sebagai Output VPS, dan akan terlihat sebagai lonjakan di grafiknya sendiri.
  return canvas.encode('webp', 80);
}
