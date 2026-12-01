# Excursion

Excursion is an iPhone app for a group using stock Meshtastic. It pairs with one radio over Bluetooth and sends a direct check-in with a Meshtastic alert bell to each selected follower. The app shows radio delivery and follower replies separately.

## Radio setup

1. On the leader's phone, open Excursion and choose **Find radio**. Select the leader radio and leave its role set to **Leader**.
2. Open **Set up this radio**, give the radio a long and short name, choose your radio region and preset, and tap **Apply group setup**. Excursion creates the private key on this phone and reuses it for every radio. The radio may restart. Reconnect and verify the setup status.
3. Disconnect, connect each follower radio to the same phone, choose **Follower**, name it, and apply the saved group settings. Then reconnect the leader radio for the outing. Changing the channel, region or preset requires reapplying the profile to every radio.
4. A follower using a separate iPhone can connect to their already-configured radio in Excursion, select **Follower**, and enter the leader's radio ID or pick the sender of the latest check-in. They can send **I’m OK** or **I need help** from Excursion.

Excursion uses Long Turbo for the US region. Reapply the group setup to each US radio previously configured with Long Fast. The radio preset controls LoRa's range and speed tradeoff. The separate distance limit sets the GPS alert threshold. Excursion applies an automatic frequency slot and a two-minute position broadcast interval, with precise GPS sharing on the private primary channel only. GPS distance monitoring requires current position reports from both radios.


- Use stock Meshtastic on a supported radio model. The custom wearable PCB has its own LoRa, GPS, LED, haptic, and button wiring and requires a matching board target. A generic ESP32-S3 image does not configure those peripherals.
- Apply group setup to every radio to enable GPS, switch fixed position off, and enable precise position sharing only on the private primary channel. Excursion shows these settings as read back from the connected radio.
- On supported radios, use Meshtastic External Notification to trigger configured outputs on messages with a bell. For an emergency, send `NEED HELP` with the bell to the leader. Send `OK` without the bell for an ordinary reply. Followers can use Excursion or a supported canned-message input. The stock single-button Scan and Select input broadcasts its selected message on the primary channel. Excursion recognizes those broadcasts from selected followers as well as direct replies.
- Stock mode does not give the custom PCB dedicated S1/S2 responses or the requested red and blue vibration patterns. Distance alerts are generated on the leader's phone.

## GPS and compass

After applying group setup to each wearable, take the radios outdoors with a clear view of the sky. **GPS and distance** shows the leader fix. Each selected follower shows its own last fix, distance, and true bearing. Tap **Enable iPhone compass** and allow location while using the app. The arrow updates as you turn the iPhone. Phone location is used locally to calculate true north. Distance and bearing use the radio positions.

Radio setup requests a GPS sample every 30 seconds, a two-minute broadcast interval and smart updates after movement of 20 meters. Firmware can delay or suppress position broadcasts, especially when stationary. A fix older than three minutes stays visible as last known and is excluded from the live arrow and distance alerts. Use **Request GPS fix** to ask a follower for a report. A follower can reply once it has a fix and its position reply throttle allows it.

## Run

Run `npm run cap:sync`, open `ios/App/App.xcodeproj` in Xcode, and run the **App** scheme on **My Mac** for local verification or on an iPhone for field testing. Tap **Find radio**, connect the leader radio, and add each follower under **Add discovered radios**. Use **Enable phone alerts** and keep Excursion open and connected during the outing. The distance limit measures straight-line separation from the leader's radio. Positions older than three minutes display as unavailable. An out-of-bounds alert repeats only after the follower returns within the limit and goes out again.

`npm test` runs the protocol and app tests. `npm run lint` checks the source.
