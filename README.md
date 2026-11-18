# Excursion

One leader, one follower. Both boards run `firmware/excursion_device/excursion_device.ino`. The phone connects to the leader. Check in from the phone. The follower presses S1 for OK or S2 for needs help, and the phone shows that.

S1 is GPIO 9. S2 is GPIO 8. The SK6812 is GPIO 21. LoRa is a Wio-SX1262: NSS 6, SCK 1, MOSI 0, MISO 5, RF switch 3. Flash the sketch as an ESP32-S3. The serial monitor is 115200. Each board prints `NODE Excursion_XX`.

## Run

```bash
npm install
npm run dev
```

Open http://127.0.0.1:4317.

On the iPhone project: `git pull`, then `npm run cap:sync`, then Run in Xcode. Tap Find devices and choose the leader.

```bash
npm test
```
