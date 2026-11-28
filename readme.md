# Smart Desk Assistant

A real-time IoT desk monitoring system built with **ESP32**, **Node.js**, **Socket.IO**, and **React (Tailwind CSS)**. It tracks desk presence, distance, sitting time, and room climate (temperature & humidity), streaming live updates to a mobile-first web dashboard over your local network (LAN).

---

## Screenshots & Hardware Setup

| Mobile & Desktop Dashboard | ESP32 & Sensor Wiring |
| :---: | :---: |
| ![Dashboard Preview](images/dashboard_mobile.png) | ![Hardware Setup](images/setup.jpg) |

---

## System Architecture

```text
+-------------------+       HTTP POST /api/data        +-----------------------------------+
|                   |  (every 1s: distance, temp, hum) |                                   |
|      ESP32        | -------------------------------> |     Node.js + Express Backend     |
| (VL53L0X + DHT11) |                                  |  - Dynamic posture/presence logic |
+-------------------+                                  |  - JSON persistence (data.json)   |
                                                       |  - Swagger UI (/api-docs)         |
                                                       +-----------------+-----------------+
                                                                         |
                                                         Socket.IO (desk:update / cleared)
                                                                         |
                                                                         v
                                                       +-----------------------------------+
                                                       |   React + Vite + Tailwind CSS     |
                                                       |  - 1-page mobile-first dashboard  |
                                                       |  - Live status, SVG chart & logs  |
                                                       +-----------------------------------+
```

![Dashboard Preview](images/setup2.jpg)

---

## Key Features

* **Dynamic Presence & Posture Detection:** Automatically determines whether the user is at the desk (`< 60 cm`), sitting with good posture (`20–60 cm`), or leaning too close to the screen (`< 20 cm`).
* **Continuous Sitting Timer & Break Alerts:** Tracks consecutive sitting duration and triggers a visual break reminder after `45 minutes`.
* **Ambient Climate Monitoring:** Displays real-time temperature (`°C`) and relative humidity (`%`) with comfort status indicators.
* **Real-Time WebSockets (Socket.IO):** Instantly updates all connected phones and computers without page refreshes whenever new sensor data arrives or history is cleared.
* **Interactive SVG Trend Chart:** Visualizes the last 20 measurements with quick switching between Distance, Temperature, and Humidity.
* **Interactive API Documentation:** Built-in Swagger UI for testing endpoints directly from a browser.

---

## Project Structure

```text
ESP32PROJEKT/
├── backend/
│   ├── server.js          # Express API, Socket.IO server, and posture logic
│   ├── swagger.json       # OpenAPI / Swagger documentation schema
│   ├── data.json          # Local JSON storage (auto-generated, git-ignored)
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx        # Mobile-first React dashboard with Socket.IO client
│   │   ├── index.css      # Tailwind CSS v4 import
│   │   └── main.jsx
│   ├── vite.config.js     # Vite + Tailwind plugin configuration
│   └── package.json
├── esp32_script.ino       # Arduino sketch for ESP32, VL53L0X, and DHT11
├── .gitignore
└── README.md
```

---

## Hardware & Wiring

### Components
* **ESP32 Development Board** (Wi-Fi enabled)
* **VL53L0X** Time-of-Flight (ToF) Laser Distance Sensor
* **DHT11** Temperature & Humidity Sensor
* Breadboard and jumper wires

### Pinout Connections

| Sensor | Sensor Pin | ESP32 Pin | Notes |
| :--- | :--- | :--- | :--- |
| **VL53L0X** | `VIN` / `VCC` | `3V3` | 3.3V power |
| **VL53L0X** | `GND` | `GND` | Common ground |
| **VL53L0X** | `SDA` | `GPIO 21` | Default ESP32 I2C SDA |
| **VL53L0X** | `SCL` | `GPIO 22` | Default ESP32 I2C SCL |
| **DHT11** | `VCC` (`+`) | `3V3` | 3.3V power |
| **DHT11** | `GND` (`-`) | `GND` | Common ground |
| **DHT11** | `DATA` (`OUT`) | `GPIO 4` | Digital signal (use 10kΩ pull-up if bare sensor) |

---

## Getting Started

### Prerequisites
* **Node.js** (v18 or newer recommended)
* **Arduino IDE** (v2.x recommended)
* All devices (ESP32, host laptop, and mobile phone) connected to the **same local Wi-Fi network**.

---

### 1. Backend Setup (`backend/`)

1. Open a terminal in the `backend` folder and install dependencies:
   ```bash
   cd backend
   npm install
   ```
2. Start the server:
   ```bash
   node server.js
   ```
3. The server runs on `http://0.0.0.0:3000`.
   * **Swagger API Docs:** Open `http://localhost:3000/api-docs` in your browser to inspect or test endpoints.

> **Threshold Configuration:** You can adjust `PRESENCE_THRESHOLD_CM` (`60`), `TOO_CLOSE_THRESHOLD_CM` (`20`), and `BREAK_ALERT_MINUTES` (`45`) at the top of `backend/server.js`.

---

### 2. Frontend Setup (`frontend/`)

1. Open a second terminal in the `frontend` folder and install dependencies:
   ```bash
   cd frontend
   npm install
   ```
2. Start the Vite development server exposed to your local network:
   ```bash
   npm run dev -- --host
   ```
3. Open the dashboard:
   * **On your computer:** `http://localhost:5173`
   * **On your mobile phone:** `http://<YOUR_LAPTOP_IPV4>:5173` *(e.g., `http://192.168.50.180:5173`)*

> **Note:** The frontend automatically targets `http://<current-hostname>:3000` for API and Socket.IO connections, so it works seamlessly on both `localhost` and your LAN IP without manual edits.

---

### 3. ESP32 Firmware Setup (Arduino IDE)

1. **Install ESP32 Board Support:**
   * Open Arduino IDE and go to **File → Preferences**.
   * Add the Espressif board manager URL to *Additional Boards Manager URLs*:
     ```text
     https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
     ```
   * Open **Tools → Board → Boards Manager**, search for **esp32**, and install **esp32 by Espressif Systems**.

2. **Install Required Libraries:**
   * Open **Sketch → Include Library → Manage Libraries** (or the Library Manager sidebar) and install:
     * **Adafruit_VL53L0X** (by Adafruit)
     * **DHT sensor library** (by Adafruit)
     * **Adafruit Unified Sensor** (by Adafruit, dependency for DHT)

3. **Configure Network Settings in the Sketch:**
   * Open the ESP32 sketch in Arduino IDE and update the Wi-Fi credentials and your host computer's local IPv4 address (find it via `ipconfig` on Windows or `ifconfig` on macOS/Linux):
     ```cpp
     const char* ssid = "YOUR_WIFI_SSID";
     const char* password = "YOUR_WIFI_PASSWORD";
     const char* serverUrl = "http://<YOUR_LAPTOP_IPV4>:3000/api/data";
     ```

4. **Select Board & Upload:**
   * Select your board under **Tools → Board** (e.g., **ESP32 Dev Module**) and select the active USB port under **Tools → Port**.
   * Click **Upload** (`→`).
   * Open **Tools → Serial Monitor** at **`115200` baud** to verify sensor initialization, Wi-Fi connection, and `HTTP status koda: 200` responses.


---

## API & WebSocket Reference

### REST Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/data` | Receives `{"distance", "temperature", "humidity"}` from ESP32, computes status, saves to `data.json`, and broadcasts via Socket.IO. |
| `GET` | `/api/latest` | Returns the latest reading, calculated sitting duration (`sittingMinutes`), and alert flags. |
| `GET` | `/api/history?limit=20` | Returns the most recent `N` measurements for the trend chart and activity log. |
| `GET` | `/api/data` | Returns all stored records from `data.json`. |
| `DELETE` | `/api/data` | Clears all stored measurements and broadcasts `desk:cleared`. |

### Socket.IO Events
* `desk:update` — Emitted on every new measurement with `{ empty, latest, sittingMinutes, breakAlert, thresholds }`.
* `desk:cleared` — Emitted when stored data is wiped via `DELETE /api/data`.

## Sources
1. https://expressjs.com/ 
2. https://react.dev/learn/build-a-react-app-from-scratch
3. https://socket.io/docs/v4/
4. https://www.mouser.com/datasheet/2/758/DHT11-Technical-Data-Sheet-Translated-Version-1143054.pdf
5. https://www.electronicwings.com/esp32/vl53l0x-sensor-interfacing-with-esp32
6. https://www.youtube.com/watch?v=aH3sLEQI4_w&t=402s 