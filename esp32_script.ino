#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <DHT.h>
#include "Adafruit_VL53L0X.h"

const char* ssid = "house-WIFI";
const char* password = "password";
const char* serverUrl = "http://192.168.50.180:3000/api/data";

#define DHTPIN 4
#define DHTTYPE DHT11

DHT dht(DHTPIN, DHTTYPE);
Adafruit_VL53L0X lox = Adafruit_VL53L0X();

unsigned long lastDhtReadMs = 0;
const unsigned long DHT_INTERVAL_MS = 2000; // DHT11 updates slowly; poll every 2s

unsigned long lastSendMs = 0;
const unsigned long SEND_INTERVAL_MS = 1000;
const float OUT_OF_RANGE_FALLBACK_CM = 200.0;

float cachedTempC = NAN;
float cachedHumidity = NAN;

void readDhtIfDue() {
  unsigned long now = millis();
  if (lastDhtReadMs == 0 || (now - lastDhtReadMs) >= DHT_INTERVAL_MS) {
    lastDhtReadMs = now;
    float h = dht.readHumidity();
    float t = dht.readTemperature();

    if (isnan(h) || isnan(t)) {
      cachedTempC = NAN;
      cachedHumidity = NAN;
      Serial.println("DHT11 read error (check wiring/pull-up)");
    } else {
      cachedTempC = t;
      cachedHumidity = h;
    }
  }
}

void sendData(float distanceCm, float temperature, float humidity) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi ni povezan, pošiljanje preskočeno.");
    return;
  }

  if (isnan(temperature) || isnan(humidity)) {
    Serial.println("DHT11 podatki niso veljavni (NaN), pošiljanje preskočeno.");
    return;
  }

  char payload[128];
  snprintf(
    payload,
    sizeof(payload),
    "{\"distance\": %.1f, \"temperature\": %.1f, \"humidity\": %.1f}",
    distanceCm,
    temperature,
    humidity
  );

  int attempt = 0;
  const int maxAttempts = 5;
  bool sent = false;

  while (attempt < maxAttempts && !sent) {
    attempt++;
    Serial.print("Poskus pošiljanja ");
    Serial.print(attempt);
    Serial.print("/");
    Serial.println(maxAttempts);

    WiFiClient client;
    HTTPClient http;
    http.begin(client, serverUrl);
    http.addHeader("Content-Type", "application/json");

    int httpResponseCode = http.POST(payload);

    if (httpResponseCode > 0) {
      Serial.print("HTTP status koda: ");
      Serial.println(httpResponseCode);
      String response = http.getString();
      Serial.println("Odgovor strežnika: " + response);
      sent = true;
    } else {
      Serial.print("Napaka pri POST zahtevku: ");
      Serial.println(http.errorToString(httpResponseCode));
    }

    http.end();

    if (!sent && attempt < maxAttempts) {
      delay(2000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  while (!Serial) {
    delay(10);
  }

  // Initialize ESP32 default I2C bus (SDA = 21, SCL = 22)
  Wire.begin(21, 22);

  dht.begin();

  Serial.println("Initializing VL53L0X...");
  if (!lox.begin()) {
    Serial.println("Failed to boot VL53L0X. Check SDA (21), SCL (22), 3V3, and GND.");
    while (true) {
      delay(100);
    }
  }

  Serial.println("Sensors ready.");

  Serial.println();
  Serial.print("Povezujem na ");
  Serial.println(ssid);

  WiFi.begin(ssid, password);
  WiFi.setSleep(false);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println();
  Serial.println("WiFi povezan.");
  Serial.print("IP naslov ESP32: ");
  Serial.println(WiFi.localIP());

  delay(2000);
}

void loop() {
  readDhtIfDue();

  VL53L0X_RangingMeasurementData_t measure;
  lox.rangingTest(&measure, false); // Pass true for verbose debug output

  float distanceCm = OUT_OF_RANGE_FALLBACK_CM;

  Serial.print("Distance: ");
  if (measure.RangeStatus != 4) { // Status 4 means phase failures / out-of-range invalid reading
    distanceCm = measure.RangeMilliMeter / 10.0;
    Serial.print(measure.RangeMilliMeter);
    Serial.print(" mm (");
    Serial.print(distanceCm, 1);
    Serial.print(" cm)");
  } else {
    Serial.print("Out of range (fallback ");
    Serial.print(distanceCm, 1);
    Serial.print(" cm)");
  }

  Serial.print(" | Temp: ");
  if (!isnan(cachedTempC)) {
    Serial.print(cachedTempC, 1);
    Serial.print(" C");
  } else {
    Serial.print("N/A");
  }

  Serial.print(" | Humidity: ");
  if (!isnan(cachedHumidity)) {
    Serial.print(cachedHumidity, 1);
    Serial.print(" %");
  } else {
    Serial.print("N/A");
  }

  Serial.println();

  unsigned long now = millis();
  if (lastSendMs == 0 || (now - lastSendMs) >= SEND_INTERVAL_MS) {
    sendData(distanceCm, cachedTempC, cachedHumidity);
    lastSendMs = millis();
  }

  delay(250);
}