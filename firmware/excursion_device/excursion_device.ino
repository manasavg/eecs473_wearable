// Same sketch on the leader and the follower.
// The phone connects to one board. That board is the leader.
// Check-in comes from the phone. The follower answers on the board:
//   S1 (GPIO 9) sends OK
//   S2 (GPIO 8) sends NEEDS HELP
//
// Wio-SX1262 on this PCB: NSS 6, SCK 1, MOSI 0, MISO 5, RF switch 3.
// Reset, busy, and DIO1 are not wired to the ESP32, so the sketch
// polls the radio over SPI instead of those pins.

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <RadioLib.h>
#include <SPI.h>
#include <esp_mac.h>
#include <string.h>

#define LORA_NSS    6
#define LORA_SCK    1
#define LORA_MISO   5
#define LORA_MOSI   0
#define LORA_RF_SW  3

#define BTN_OK_PIN    9
#define BTN_HELP_PIN  8
#define BOARD_LED     21

#define SERVICE_UUID           "20b723dd-215e-4424-bd75-746a902408bb"
#define CHARACTERISTIC_UUID_RX "0be48bf3-86c4-4d13-8e2c-2ac0a569817c"
#define CHARACTERISTIC_UUID_TX "209989cd-1fc7-4eb1-979e-690ba55053da"

SX1262 radio = new Module(LORA_NSS, RADIOLIB_NC, RADIOLIB_NC, RADIOLIB_NC);

BLEServer *pServer = NULL;
BLECharacteristic *pTx = NULL;
bool deviceConnected = false;
bool oldDeviceConnected = false;
bool wantLeader = false;
bool isLeader = false;
bool radioReady = false;
bool checkPending = false;
bool advRestartPending = false;
unsigned long restartAdvAt = 0;
unsigned long lastAdvRefreshMs = 0;
unsigned long lastOkMs = 0;
unsigned long lastHelpMs = 0;
unsigned long ledOffAt = 0;
uint8_t nodeId = 1;
char bleName[20] = "Excursion_01";
char pending[16];
bool pendingReady = false;

void showLed(uint8_t r, uint8_t g, uint8_t b, unsigned long holdMs) {
  rgbLedWrite(BOARD_LED, r, g, b);
  ledOffAt = holdMs == 0 ? 0 : millis() + holdMs;
}

void queueRadio(const char *msg) {
  strncpy(pending, msg, sizeof(pending) - 1);
  pending[sizeof(pending) - 1] = 0;
  pendingReady = true;
}

void notifyPhone(const char *msg) {
  if (!deviceConnected || pTx == NULL || msg == NULL) return;
  pTx->setValue((uint8_t *)msg, strlen(msg));
  pTx->notify();
  Serial.print("PHONE ");
  Serial.println(msg);
}

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *server) {
    (void)server;
    deviceConnected = true;
    wantLeader = true;
    Serial.println("Phone connected. This board is the leader.");
  }
  void onDisconnect(BLEServer *server) {
    (void)server;
    deviceConnected = false;
    wantLeader = false;
    Serial.println("Phone disconnected. This board is a follower.");
  }
};

class WriteCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) {
    String value = characteristic->getValue();
    if (value.length() > 0 && (uint8_t)value[0] == 1) checkPending = true;
  }
};

void applyRole() {
  if (wantLeader == isLeader) return;
  isLeader = wantLeader;
  checkPending = false;
  pendingReady = false;
  if (radioReady) radio.startReceive();
  Serial.println(isLeader ? "ROLE LEADER" : "ROLE FOLLOWER");
}

bool sendPending() {
  if (!radioReady || !pendingReady) return false;
  pendingReady = false;
  Serial.print("TX ");
  Serial.println(pending);
  int16_t state = radio.startTransmit(pending);
  if (state != RADIOLIB_ERR_NONE) {
    Serial.print("TX start failed ");
    Serial.println(state);
    radio.startReceive();
    return false;
  }
  unsigned long start = millis();
  while ((long)(millis() - start) < 3000) {
    if (radio.getIrqStatus() & RADIOLIB_SX126X_IRQ_TX_DONE) break;
    delay(5);
  }
  radio.finishTransmit();
  radio.startReceive();
  Serial.println("TX done");
  return true;
}

void handleRadio(const String &raw) {
  String msg = raw;
  msg.trim();
  msg.toUpperCase();
  Serial.print("RX ");
  Serial.println(msg);
  if (isLeader && msg == "OK") {
    showLed(0, 80, 0, 1500);
    notifyPhone("OK");
    return;
  }
  if (isLeader && (msg == "NEEDS HELP" || msg == "HELP")) {
    showLed(80, 0, 0, 4000);
    notifyPhone("NEEDS HELP");
    return;
  }
  if (!isLeader && msg == "CHECK IN") {
    showLed(0, 0, 80, 1500);
    Serial.println("Check-in. S1 is OK. S2 is needs help.");
  }
}

void pollRadio() {
  if (!radioReady) return;
  if ((radio.getIrqStatus() & RADIOLIB_SX126X_IRQ_RX_DONE) == 0) return;
  String msg;
  int16_t state = radio.readData(msg);
  radio.startReceive();
  if (state == RADIOLIB_ERR_NONE && msg.length() > 0) handleRadio(msg);
}

void pollButtons() {
  if (isLeader) return;
  unsigned long now = millis();
  if (digitalRead(BTN_OK_PIN) == LOW && now - lastOkMs > 400) {
    lastOkMs = now;
    showLed(0, 80, 0, 800);
    queueRadio("OK");
  } else if (digitalRead(BTN_HELP_PIN) == LOW && now - lastHelpMs > 400) {
    lastHelpMs = now;
    showLed(80, 0, 0, 800);
    queueRadio("NEEDS HELP");
  }
}

void setup() {
  Serial.begin(115200);
  Serial.setTxTimeoutMs(0);
  unsigned long usbWait = millis();
  while (!Serial && millis() - usbWait < 2000) delay(10);
  Serial.println("BOOT");

  pinMode(BTN_OK_PIN, INPUT_PULLUP);
  pinMode(BTN_HELP_PIN, INPUT_PULLUP);
  showLed(0, 0, 0, 0);

  uint8_t mac[6] = {0, 0, 0, 0, 0, 0};
  esp_read_mac(mac, ESP_MAC_BT);
  nodeId = mac[5] == 0 ? 1 : mac[5];
  snprintf(bleName, sizeof(bleName), "Excursion_%02X", nodeId);
  Serial.print("NODE ");
  Serial.println(bleName);

  BLEDevice::init(bleName);
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new ServerCallbacks());
  BLEService *service = pServer->createService(SERVICE_UUID);
  pTx = service->createCharacteristic(CHARACTERISTIC_UUID_TX, BLECharacteristic::PROPERTY_NOTIFY);
  pTx->addDescriptor(new BLE2902());
  BLECharacteristic *rx = service->createCharacteristic(CHARACTERISTIC_UUID_RX, BLECharacteristic::PROPERTY_WRITE);
  rx->setCallbacks(new WriteCallbacks());
  service->start();

  BLEAdvertising *advertising = pServer->getAdvertising();
  BLEAdvertisementData advPacket;
  advPacket.setFlags(0x06);
  advPacket.setName(bleName);
  char marker[3] = {(char)0xFF, (char)0xFF, (char)nodeId};
  advPacket.setManufacturerData(String(marker, 3));
  BLEAdvertisementData scanPacket;
  scanPacket.setName(bleName);
  advertising->setScanResponse(true);
  advertising->setAdvertisementData(advPacket);
  advertising->setScanResponseData(scanPacket);
  advertising->start();
  lastAdvRefreshMs = millis();

  SPI.begin(LORA_SCK, LORA_MISO, LORA_MOSI, LORA_NSS);
  int16_t state = radio.begin(915.0, 125.0, 9, 5, 0x12, 14, 8, 1.8);
  if (state == RADIOLIB_ERR_NONE) {
    radio.setDio2AsRfSwitch(true);
    radio.setRfSwitchPins(LORA_RF_SW, RADIOLIB_NC);
    radio.startReceive();
    radioReady = true;
    Serial.println("SX1262 ready");
  } else {
    Serial.print("SX1262 failed ");
    Serial.println(state);
  }
  Serial.println("ROLE FOLLOWER");
}

void loop() {
  applyRole();
  if (ledOffAt != 0 && (long)(millis() - ledOffAt) >= 0) {
    rgbLedWrite(BOARD_LED, 0, 0, 0);
    ledOffAt = 0;
  }

  if (isLeader && checkPending) {
    checkPending = false;
    showLed(0, 0, 80, 400);
    queueRadio("CHECK IN");
  }
  pollButtons();
  sendPending();
  pollRadio();

  if (!deviceConnected && oldDeviceConnected && !advRestartPending) {
    advRestartPending = true;
    restartAdvAt = millis() + 500;
  }
  if (advRestartPending && (long)(millis() - restartAdvAt) >= 0) {
    pServer->startAdvertising();
    advRestartPending = false;
    oldDeviceConnected = false;
  }
  if (deviceConnected && !oldDeviceConnected) {
    advRestartPending = false;
    oldDeviceConnected = true;
  }
  if (!deviceConnected && millis() - lastAdvRefreshMs >= 8000) {
    lastAdvRefreshMs = millis();
    BLEAdvertising *adv = pServer->getAdvertising();
    adv->stop();
    adv->start();
  }
  yield();
}
