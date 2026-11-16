# Excursion

Leader phone app for three identical Heltec boards. LoRa check-in, distance and direction to each follower, and an out-of-range light plus phone notification.

All three boards run `firmware/excursion_device/excursion_device.ino`. Each one advertises as `Excursion_` plus the last byte of its Bluetooth MAC, for example `Excursion_A3`. The phone lists those names. The board you tap becomes the leader and is the only one that uses the app. The other two stay followers. Disconnect and tap a different board to swap the role.

The leader asks each follower by id (`PING 163`, `PING 163 FAR`, `PING 163 NEAR`) so the two followers do not transmit at the same time. A follower answers `POS 163 42.331427 -83.045754`. `FAR` turns that follower light on. `NEAR` turns it off. The OK button sends `OK 163`.

The custom board uses a SAM-M10Q and a Wio-SX1262. The GPS module TX goes to GPIO 41 and the module RX goes to GPIO 42, at 38400 baud. S1 is check-in (GPIO 9). S2 is OK (GPIO 8). The SK6812 data pin is GPIO 21. LoRa SPI is NSS GPIO 6, SCK GPIO 1, MOSI GPIO 0, MISO GPIO 5, and the RF switch is GPIO 3. Compile the sketch as ESP32-S3.

## Run

```bash
npm install
npm run dev
```

Open http://127.0.0.1:4317.

On the iPhone project: `git pull`, then `npm run cap:sync`, then Run in Xcode. That copies the already built app into the Xcode project. It does not compile, and it does not run `xcodebuild`. In the app, tap Find devices and choose the board that should be the leader.

## Flash

Flash `firmware/excursion_device/excursion_device.ino` onto all three boards. The old `leader_device` and `follower_device` sketches are retired and will not compile.

The serial monitor is 115200. At boot each board prints `NODE Excursion_XX` and its MAC so you can match the list in the app. GPS is 38400 on Serial2, not the USB monitor.

```bash
npm test
```
