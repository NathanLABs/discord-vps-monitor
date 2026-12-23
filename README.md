# VPS Monitor Bot

**English** | [Bahasa Indonesia](README.id.md)

A Discord bot that watches your Ubuntu VPS and reports to you by DM:

- **Automatic status**: CPU, RAM, disk, and uptime in one message that is updated every 30 minutes.
- **Traffic button**: a live IPv4 traffic chart that runs for 5 minutes and refreshes every 5 seconds.
- **DDoS indicator**: a DM warning when incoming traffic stays very high for 10 seconds.

The bot only reads data. It cannot run terminal commands and does not open any ports.

The bot's Discord messages, log lines, and `.env` setting names are in Indonesian. This guide explains the ones you need.

**Contents**

1. [Installation](#1-installation)
2. [Choosing the DDoS limits](#2-choosing-the-ddos-limits)
3. [What the numbers mean](#3-what-the-numbers-mean)
4. [Testing](#4-testing)
5. [Common errors](#5-common-errors)
6. [Everyday commands](#6-everyday-commands)
7. [Security](#7-security)

---

## 1. Installation

You need an Ubuntu VPS, Node.js 22 or newer, and a Discord account. Follow the steps in order.

### Step 1: Create the bot on Discord

1. Open <https://discord.com/developers/applications>, click **New Application**, enter a name, then click **Create**.
2. Open the **Bot** page, click **Reset Token**, and copy the token. It is shown only once, so keep it somewhere safe.
   Leave everything under *Privileged Gateway Intents* turned off.
3. Open the **OAuth2** page, find the **OAuth2 URL Generator**, and tick **bot** only. No *Bot Permissions* are needed.
4. Copy the link at the bottom, open it in your browser, and pick your server.
   No server yet? Create a private one with the **+** button in Discord.

> **Why does the bot need a server?** Discord only lets a bot send DMs to people who share a server with it.

You also need your own user ID:

1. In Discord, open **User Settings > Advanced** and turn on **Developer Mode**.
2. Right-click your profile picture and choose **Copy User ID**. It is a 17-20 digit number.

### Step 2: Install Node.js and PM2 on the VPS

Log in to your VPS. If `node -v` already shows `v22` or higher, do not reinstall Node.js and run only the last line. That way, other apps on the VPS that use Node.js are not affected.

```bash
sudo apt update
sudo apt install -y curl nano
curl -fsSL https://deb.nodesource.com/setup_24.x -o nodesource_setup.sh
sudo -E bash nodesource_setup.sh
sudo apt install -y nodejs
sudo npm install -g pm2
```

Check the result. It must be `v22` or higher:

```bash
node -v
```

### Step 3: Create a separate user for the bot

```bash
sudo useradd --create-home --shell /bin/bash botvps
```

The `botvps` user has no password and no `sudo` rights. If the bot ever has a security hole, the damage cannot spread to the whole VPS.

### Step 4: Copy the files to the VPS

**On your PC**, open a terminal in the folder that contains the `bot-vps` folder. If you downloaded this project as a ZIP, rename the extracted folder to `bot-vps` first. Replace `root` and `VPS_IP` with your own values:

```powershell
scp -r bot-vps root@VPS_IP:
```

The colon at the end is required. If your SSH port is not 22, use `scp -P PORT_NUMBER -r bot-vps root@VPS_IP:`.

**On the VPS**, move the files to the `botvps` user:

```bash
sudo cp -r ~/bot-vps /home/botvps/
sudo chown -R botvps:botvps /home/botvps/bot-vps
```

### Step 5: Install and fill in `.env`

Switch to the `botvps` user. Run this line **on its own**, then wait until the prompt changes to `botvps@...`:

```bash
sudo -iu botvps
```

Then run the rest:

```bash
cd bot-vps
npm ci
cp .env.example .env
chmod 600 .env
nano .env
```

Fill in `TOKEN` and `OWNER_ID` without spaces, and leave the rest for now. Save with `Ctrl+O`, `Enter`, then exit with `Ctrl+X`.

| Setting | Meaning | Default |
|---|---|---|
| `TOKEN` | Bot token | required |
| `OWNER_ID` | Your Discord user ID | required |
| `WASPADA_MBPS`, `WASPADA_PPS` | Warning limits (yellow) | 50 and 10000 |
| `MERAH_MBPS`, `MERAH_PPS` | Red limits (possible DDoS) | 100 and 20000 |
| `STATUS_MENIT` | Minutes between status updates, up to 1440 | 30 |
| `INTERFACE` | Main network interface, only needed if the bot picks the wrong one | automatic |

### Step 6: Try it

```bash
npm start
```

If it works, you see something like this, and a **Status VPS** message arrives in your DMs:

```
2026-12-23 19:44:08 [INFO] Batas waspada: 50 Mbps atau 10000 PPS. Batas merah: 100 Mbps atau 20000 PPS.
2026-12-23 19:44:08 [INFO] Interface utama: eth0
2026-12-23 19:44:08 [INFO] Bot tersambung ke Discord.
2026-12-23 19:44:10 [INFO] Pesan status diperbarui.
```

The lines show the limits in use, the main network interface, the connection to Discord, and the first status update.

Press `Ctrl+C` to stop the bot before you continue. Otherwise two copies will run at the same time.

### Step 7: Start it automatically with PM2

Still as `botvps`:

```bash
pm2 start ecosystem.config.cjs
pm2 save
exit
```

After `exit` you are back to your first user. Register PM2 so it starts when the VPS starts:

```bash
sudo pm2 startup systemd -u botvps --hp /home/botvps
```

To check it, restart the VPS with `sudo reboot`. Within 1-2 minutes, the "Update terakhir" (last update) time in your DM changes.

> **Tip:** pin the status message in your DM so the Traffic button is easy to find.

---

## 2. Choosing the DDoS limits

The default limits (50/100 Mbps and 10,000/20,000 PPS) are only a starting point. The right values depend on the normal traffic of your VPS.

**1. Measure while the VPS is busy.** Longer is better, for example 60 minutes. Log in with `sudo -iu botvps` first, then run this and keep the terminal open:

```bash
cd bot-vps
npm run ukur -- 60
```

**2. Open `.env` with `nano .env` and replace the 4 limits with the suggested values.** The formula:

| Limit | Formula | Example: normal peak of 30 Mbps and 4,000 PPS |
|---|---|---|
| Warning (`WASPADA`) | 2 x normal peak, at least 50 Mbps and 10,000 PPS | 60 Mbps and 10,000 PPS |
| Red (`MERAH`) | 2 x warning limit | 120 Mbps and 20,000 PPS |

"Normal peak" is the highest 10-second average, because the warning also needs 10 seconds.

**3. Compare it with the port speed of your VPS** (see your provider's panel). `MERAH_MBPS` should be at most about 80% of the port speed. If it is higher, the red limit can never be reached, because the network is full before that. Example for a 100 Mbps port: `MERAH_MBPS=80` and `WASPADA_MBPS=40`.

**4. Apply the change:** `pm2 restart bot-vps`

Write whole numbers without dots or commas: `50000`, not `50.000`.

**Why both Mbps and PPS?** Some attacks fill the network with large amounts of data (Mbps goes up). Others send millions of tiny packets (PPS goes up while Mbps stays low). That is why the status changes when **either** limit is passed.

**Limits of this bot**

- Red means *possible* DDoS. Many visitors, backups, and large downloads can trigger it too.
- The bot only warns you. It does not stop an attack. Contact your VPS provider for protection.
- During a large attack, the VPS network can be completely blocked and the DM arrives late. The bot keeps trying every 30 seconds. For an important VPS, also use a monitor that runs outside the VPS.

---

## 3. What the numbers mean

| Number | Source | What is counted |
|---|---|---|
| Input and Output (Mbps) | `InOctets` and `OutOctets` in the `IpExt` section of `/proc/net/netstat` | **IPv4** only, on **all** interfaces |
| Packets in and out (PPS) | `/proc/net/dev` | **IPv4 and IPv6**, on the main interface only |

**Loopback traffic is included in Mbps.** Loopback (`127.0.0.1`) is traffic between programs inside the VPS, for example from Nginx to an app, or from an app to a database. It is counted as Input and Output at the same time: sending 50 MB through `127.0.0.1` adds 50 MB to both, even though nothing leaves the VPS. PPS is not affected.

**Docker and VPNs also affect Mbps.** Data that a container sends to the internet is forwarded by the VPS, so it is also counted as Input. On a VPS with Docker or a VPN, Input can look high even when little traffic comes in from the internet.

Neither of these makes your DDoS limits wrong as long as you use the results of `npm run ukur`, because it reads the same numbers.

**Also normal**

- The Output line rises by about 0.2 Mbps every 5 seconds. That is the bot uploading the chart image.
- IPv6 traffic does not appear in Mbps, but it does appear in PPS.

---

## 4. Testing

All tests below are safe and do not attack anyone. Log in with `sudo -iu botvps` first, then go to the bot folder with `cd bot-vps`.

### Automated tests

```bash
npm test
```

The correct result is `fail 0`. These tests do not use your token and send nothing to Discord.

### Feature 1: Automatic status

| What to test | How | Expected result |
|---|---|---|
| Same message is used after a restart | `pm2 restart bot-vps` | "Update terakhir" changes and no new message appears |
| Regular updates | Set `STATUS_MENIT=1` in `.env`, restart, wait 2 minutes | The message changes every minute. Set it back to 30 afterwards |
| Deleted message | `nano data/state.json`, change the last 3 digits of `statusMessageId`, save, restart | The bot sends a new status message |

The last test works this way because you cannot delete a bot's messages in a DM. A wrong ID has the same effect as a message that is gone.

### Feature 2: Traffic button

1. Press **Traffic**. The chart appears and changes every 5 seconds.
2. Create some traffic with a normal download. The file is thrown away and does not fill the disk (it uses about 100 MB of bandwidth):

   ```bash
   curl -4 -o /dev/null --limit-rate 1M https://sin-speed.hetzner.com/100MB.bin
   ```

   The Input line rises to about 8-10 Mbps. `-4` forces IPv4, because the chart only counts IPv4.
3. Press **Traffic** again. The old message is marked "Dihentikan" (stopped) and only the new one keeps moving.
4. Wait 5 minutes. The message is marked "Selesai" (finished).

### Feature 3: DDoS indicator

You do not need an attack for this. **Lower the limits for a moment** instead:

1. In `.env`, set `WASPADA_MBPS=2` and `MERAH_MBPS=4`, then run `pm2 restart bot-vps`.
2. Press **Traffic**, then run the `curl` command above. The status changes to 🔴 Kemungkinan DDoS (possible DDoS).
3. After about 10 seconds, the warning DM arrives.
4. Stop `curl` with `Ctrl+C` and run it again. No second DM arrives, because there is a 10-minute pause between warnings.
5. **Put the old limits back**, then run `pm2 restart bot-vps`.

To test PPS, repeat this with `WASPADA_PPS=20` and `MERAH_PPS=50`. The next DM only arrives after the 10-minute pause, but the status color changes right away.

### Security

| What to test | How | Expected result |
|---|---|---|
| Only the owner can use the button | Change 1 digit of `OWNER_ID`, restart, press the button on the old message | "Tombol ini hanya untuk pemilik bot." (only the bot owner can use this button). Change it back afterwards |
| The bot refuses to run as root | `exit`, then `sudo node /home/botvps/bot-vps/src/index.js` | "Bot tidak boleh dijalankan sebagai root" (the bot must not run as root) |
| Clean logs | `pm2 logs bot-vps --lines 100` | No token, and IP addresses appear as `[IP]` |

---

## 5. Common errors

Always start by reading the log with `pm2 logs bot-vps`.

### During installation

| Message or symptom | Solution |
|---|---|
| `node: command not found` or `pm2: command not found` | Repeat step 2. |
| `sudo: command not found` | You are already logged in as root. Leave out `sudo`, and use `su - botvps` instead of `sudo -iu botvps`. |
| `EBADENGINE` or `Not compatible with your version of node/npm` | Node.js is too old. Repeat step 2. |
| `Cannot find package 'discord.js'` | You have not run `npm ci` in the `bot-vps` folder. |
| `Cannot find native binding` | The `node_modules` folder was copied from another computer. Run `rm -rf node_modules && npm ci` on the VPS. |
| `EACCES: permission denied` | Some files belong to root. Run `sudo chown -R botvps:botvps /home/botvps/bot-vps`. |

### When the bot starts

| Message or symptom | Solution |
|---|---|
| `File .env belum ada` (missing) or `File .env perlu diperbaiki` (needs fixing) | Fix the items listed in the log. |
| `TOKEN ditolak Discord` (token rejected) | Create a new token with **Bot > Reset Token**, update `.env`, then run `pm2 restart bot-vps`. |
| `Cannot send messages to this user` (code 50007) or `no mutual guilds` (code 50278) | Make sure the bot is in a server that you are in. Then right-click the server icon, choose **Privacy Settings**, and turn on **Direct Messages**. |
| `Invalid Recipient(s)` (code 50033) | `OWNER_ID` is wrong. Copy it again with **Copy User ID**. |
| `Belum bisa tersambung ke Discord` (cannot connect yet) | The VPS has an internet or DNS problem. The bot tries again every 10 seconds. Check with `curl -I https://discord.com`. |
| Status `stopped` in `pm2 ls` | A setting in `.env` is wrong, so the bot stopped on purpose. Read the log, fix it, then run `pm2 restart bot-vps`. |

### While using it

| Symptom | Solution |
|---|---|
| "This interaction failed" when you press the button | The bot is not running. Check `pm2 ls`, then run `pm2 restart bot-vps`. |
| Traffic messages appear twice | Two copies are running. Close any open `npm start`, and make sure the same token is not used on another VPS. |
| The bot does not come back after a VPS restart | Repeat step 7. `pm2 save` is the part people often miss. |
| PPS shows "tidak tersedia" (not available) | Find the interface name with `ip route show default`, set `INTERFACE=` in `.env`, then restart. |
| Always yellow or red during normal use | The limits are too low, or the VPS uses Docker, a VPN, or a lot of loopback traffic. Measure again ([section 2](#2-choosing-the-ddos-limits)). |
| The chart shows red but no DM arrives | Red has not lasted 10 seconds in a row, or the 10-minute pause is not over. |

---

## 6. Everyday commands

Log in with `sudo -iu botvps` first.

| Task | Command |
|---|---|
| See if the bot is running | `pm2 ls` |
| Read the log | `pm2 logs bot-vps` (exit with `Ctrl+C`) |
| Apply changes in `.env` | `pm2 restart bot-vps` |
| Stop the bot | `pm2 stop bot-vps` |

**Updating the bot:** repeat step 4, log in with `sudo -iu botvps`, then:

```bash
cd bot-vps
npm ci
pm2 restart bot-vps
```

The `.env` file and the `data` folder on the VPS are not overwritten.

**More than one VPS?** Create one bot per VPS. They cannot share a token.

---

## 7. Security

- Never share the contents of `.env`. If your token leaks, click **Reset Token** in the Developer Portal right away.
- Only the `OWNER_ID` account can use the button.
- The token and IP addresses are hidden in all logs. Discord messages do not contain the VPS IP or hostname either.
- The bot refuses to run as root.
- Optional, to stop other people from inviting your bot: in the Developer Portal, open **Installation**, set **Install Link** to **None**, save, then turn off **Public Bot** on the **Bot** page.

---

## Project files

| File | Purpose |
|---|---|
| `src/index.js` | Entry point, connects all the parts |
| `src/network.js` | Reads traffic every second |
| `src/ddos.js` | Decides between normal, warning, and red |
| `src/alert.js` | Sends the warning DM |
| `src/traffic.js` | Traffic button and the 5-minute session |
| `src/chart.js` | Draws the chart |
| `src/status.js` | Sends and edits the status message |
| `src/system.js` | Reads CPU, RAM, disk (the `/` partition), and uptime |
| `src/messages.js` | All text shown in Discord |
| `src/config.js` | Reads and checks `.env` |
| `src/state.js` | Stores the message ID in `data/state.json` |
| `src/logger.js` | Writes logs and hides the token and IPs |
| `src/discord-errors.js` | Meaning of Discord error codes |
| `src/format.js` | Indonesian number formatting |
| `scripts/ukur.js` | Measures normal traffic |
| `test/` | Automated tests |
| `ecosystem.config.cjs` | PM2 settings |
