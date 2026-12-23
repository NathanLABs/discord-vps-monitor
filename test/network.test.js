import { once } from 'node:events';
import net from 'node:net';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRates,
  findMainInterface,
  listInterfaces,
  parseIpv4Octets,
  parsePackets,
  readCounters,
} from '../src/network.js';

const NETSTAT = `TcpExt: SyncookiesSent SyncookiesRecv InOctets
TcpExt: 1 2 999
IpExt: InNoRoutes InTruncatedPkts InMcastPkts OutMcastPkts InBcastPkts OutBcastPkts InOctets OutOctets InMcastOctets
IpExt: 0 0 0 0 0 0 12381 13409 0
`;

const NET_DEV = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:    6453      81    0    0    0     0          0         0     6453      81    0    0    0     0       0          0
 veth0:     100       1    0    0    0     0          0         0      200       2    0    0    0     0       0          0
  eth0:123456789     30    0    0    0     0          0         4     8338      45    0    0    0     0       0          0
`;

test('mengambil InOctets dan OutOctets dari bagian IpExt, bukan TcpExt', () => {
  assert.deepEqual(parseIpv4Octets(NETSTAT), { inOctets: 12381, outOctets: 13409 });
});

test('kolom dicari berdasarkan nama, karena urutannya bisa beda antar versi kernel', () => {
  const text = 'IpExt: OutOctets KolomBaru InOctets\nIpExt: 20 7 10\n';
  assert.deepEqual(parseIpv4Octets(text), { inOctets: 10, outOctets: 20 });
});

test('memberi pesan jelas jika bagian IpExt tidak ada', () => {
  assert.throws(() => parseIpv4Octets('TcpExt: A\nTcpExt: 1\n'), /IpExt/);
});

test('mengambil jumlah paket masuk dan keluar dari interface yang tepat', () => {
  // eth0 tidak boleh tertukar dengan veth0, dan angka boleh menempel di titik dua.
  assert.deepEqual(parsePackets(NET_DEV, 'eth0'), { inPackets: 30, outPackets: 45 });
  assert.equal(parsePackets(NET_DEV, 'ens3'), null);
});

test('daftar interface tidak menyertakan loopback', () => {
  assert.deepEqual(listInterfaces(NET_DEV), ['veth0', 'eth0']);
});

test('interface utama adalah default route dengan metric terkecil', () => {
  const route = `Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT
docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0
wlan0\t00000000\t0101A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0
ens3\t00000000\t017100CB\t0003\t0\t0\t100\t00000000\t0\t0\t0
`;
  assert.equal(findMainInterface(route), 'ens3');
});

test('interface utama null jika jaringan belum siap', () => {
  assert.equal(findMainInterface('Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\n'), null);
});

const BEFORE = { time: 1000, iface: 'eth0', inOctets: 0, outOctets: 0, inPackets: 0, outPackets: 0 };

test('1.250.000 byte dalam 1 detik adalah 10 Mbps', () => {
  const after = { time: 2000, iface: 'eth0', inOctets: 1_250_000, outOctets: 125_000, inPackets: 900, outPackets: 300 };
  assert.deepEqual(computeRates(BEFORE, after), { elapsedMs: 1000, inMbps: 10, outMbps: 1, inPps: 900, outPps: 300 });
});

test('memakai waktu sebenarnya, bukan menganggap selalu 1 detik', () => {
  const after = { time: 3000, iface: 'eth0', inOctets: 1_250_000, outOctets: 0, inPackets: 900, outPackets: 0 };
  const rates = computeRates(BEFORE, after);
  assert.equal(rates.inMbps, 5);
  assert.equal(rates.inPps, 450);
});

test('counter yang kembali ke nol tidak menghasilkan angka negatif', () => {
  const before = { ...BEFORE, inOctets: 5000, inPackets: 50 };
  const after = { ...BEFORE, time: 2000, inOctets: 10, inPackets: 1 };
  const rates = computeRates(before, after);
  assert.equal(rates.inMbps, 0);
  assert.equal(rates.inPps, 0);
});

test('PPS dikosongkan saat interface berganti, karena counternya milik interface lain', () => {
  const after = { time: 2000, iface: 'ens3', inOctets: 0, outOctets: 0, inPackets: 9_999_999, outPackets: 1 };
  const rates = computeRates(BEFORE, after);
  assert.equal(rates.inPps, null);
  assert.equal(rates.outPps, null);
});

// Dua tes terakhir membaca /proc sungguhan, jadi hanya berjalan di Linux.
const onLinux = { skip: process.platform === 'linux' ? false : 'hanya di Linux' };

test('di Linux asli: traffic loopback tercatat sebagai Input DAN Output', onLinux, async () => {
  const size = 5_000_000;
  const before = readCounters();
  const server = net.createServer((socket) => socket.resume()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = net.connect(server.address().port, '127.0.0.1');
  client.end(Buffer.alloc(size));
  await once(client, 'close');
  server.close();

  const after = readCounters();
  assert.ok(after.inOctets - before.inOctets >= size, 'Input harus naik minimal 5 MB');
  assert.ok(after.outOctets - before.outOctets >= size, 'Output harus naik minimal 5 MB');
});

test('di Linux asli: INTERFACE yang salah ketik hanya mengosongkan PPS, Mbps tetap terbaca', onLinux, () => {
  const counters = readCounters('salahketik0');
  assert.equal(counters.iface, null);
  assert.ok(counters.inOctets > 0);
});
