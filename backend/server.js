const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./swagger.json');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*'
  }
});
const PORT = 3000;
const HOST = '0.0.0.0';
const DATA_FILE = path.join(__dirname, 'data.json');

const PRESENCE_THRESHOLD_CM = 60;
const TOO_CLOSE_THRESHOLD_CM = 30;
const BREAK_ALERT_MINUTES = 45;
const MAX_SESSION_GAP_MS = 2 * 60 * 1000;

app.use(cors());
app.use(express.json());
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

//nov data.json
function ensureDataFile() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
}

function readData() {
  ensureDataFile();
  const raw = fs.readFileSync(DATA_FILE, 'utf-8');
  return JSON.parse(raw);
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

function evaluateStatus(distance) {
  const numericDistance = Number(distance);
  return {
    presence: numericDistance < PRESENCE_THRESHOLD_CM,
    tooClose: numericDistance < TOO_CLOSE_THRESHOLD_CM
  };
}

function calculateSittingMinutes(records) {
  if (!records.length) return 0;

  const latest = records[records.length - 1];
  const latestStatus = evaluateStatus(latest.distance);
  if (!latestStatus.presence) return 0;

  const endTime = new Date(latest.timestamp).getTime();
  let startTime = endTime;

  for (let i = records.length - 2; i >= 0; i--) {
    const status = evaluateStatus(records[i].distance);
    if (!status.presence) break;

    const currTime = new Date(records[i].timestamp).getTime();
    const nextTime = new Date(records[i + 1].timestamp).getTime();
    if (nextTime - currTime > MAX_SESSION_GAP_MS) break;

    startTime = currTime;
  }

  return Math.max(0, Math.floor((endTime - startTime) / 60000));
}

//sprejem JSON paketa z ESP32
app.post('/api/data', (req, res) => {
  const { distance, temperature, humidity } = req.body;

  if (distance === undefined || temperature === undefined || humidity === undefined) {
    return res.status(400).json({
      error: 'Manjkajo polja. Zahtevano: distance, temperature, humidity'
    });
  }

  const numericDistance = Number(distance);
  const { presence, tooClose } = evaluateStatus(numericDistance);

  const newEntry = {
    distance: numericDistance,
    temperature: Number(temperature),
    humidity: Number(humidity),
    presence,
    tooClose,
    timestamp: new Date().toISOString()
  };

  try {
    const records = readData();
    records.push(newEntry);
    writeData(records);

    const sittingMinutes = calculateSittingMinutes(records);
    const breakAlert = presence && sittingMinutes >= BREAK_ALERT_MINUTES;

    console.log('Prejet paket:', newEntry);
    io.emit('desk:update', {
      empty: false,
      latest: newEntry,
      sittingMinutes,
      breakAlert,
      thresholds: {
        presenceCm: PRESENCE_THRESHOLD_CM,
        tooCloseCm: TOO_CLOSE_THRESHOLD_CM,
        breakMinutes: BREAK_ALERT_MINUTES
      }
    });
    res.status(200).json({
      status: 'ok',
      saved: newEntry,
      sittingMinutes,
      breakAlert
    });
  } catch (err) {
    console.error('Napaka pri zapisu v data.json:', err);
    res.status(500).json({ error: 'Napaka na strežniku pri shranjevanju podatkov' });
  }
});

//zadnja meritev
app.get('/api/latest', (req, res) => {
  try {
    const records = readData();
    if (records.length === 0) {
      return res.status(200).json({
        empty: true,
        latest: null,
        sittingMinutes: 0,
        breakAlert: false,
        thresholds: {
          presenceCm: PRESENCE_THRESHOLD_CM,
          tooCloseCm: TOO_CLOSE_THRESHOLD_CM,
          breakMinutes: BREAK_ALERT_MINUTES
        }
      });
    }

    const rawLatest = records[records.length - 1];
    const { presence, tooClose } = evaluateStatus(rawLatest.distance);
    const latest = { ...rawLatest, presence, tooClose };
    const sittingMinutes = calculateSittingMinutes(records);
    const breakAlert = presence && sittingMinutes >= BREAK_ALERT_MINUTES;

    res.status(200).json({
      empty: false,
      latest,
      sittingMinutes,
      breakAlert,
      thresholds: {
        presenceCm: PRESENCE_THRESHOLD_CM,
        tooCloseCm: TOO_CLOSE_THRESHOLD_CM,
        breakMinutes: BREAK_ALERT_MINUTES
      }
    });
  } catch (err) {
    console.error('Napaka pri branju zadnje meritve:', err);
    res.status(500).json({ error: 'Napaka na strežniku pri branju podatkov' });
  }
});

//zadnjih N meritev
app.get('/api/history', (req, res) => {
  try {
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 20));
    const records = readData();
    const recent = records.slice(-limit).map((item) => {
      const { presence, tooClose } = evaluateStatus(item.distance);
      return { ...item, presence, tooClose };
    });
    res.status(200).json(recent);
  } catch (err) {
    console.error('Napaka pri branju zgodovine:', err);
    res.status(500).json({ error: 'Napaka na strežniku pri branju zgodovine' });
  }
});

//vsi
app.get('/api/data', (req, res) => {
  try {
    const records = readData();
    res.status(200).json(records);
  } catch (err) {
    console.error('Napaka pri branju data.json:', err);
    res.status(500).json({ error: 'Napaka na strežniku pri branju podatkov' });
  }
});

//delete vseh
app.delete('/api/data', (req, res) => {
  try {
    writeData([]);
    io.emit('desk:cleared');
    res.status(200).json({ status: 'ok', message: 'Podatki so počiščeni.' });
  } catch (err) {
    console.error('Napaka pri čiščenju data.json:', err);
    res.status(500).json({ error: 'Napaka na strežniku pri čiščenju podatkov' });
  }
});

ensureDataFile();

server.listen(PORT, HOST, () => {
  console.log(`Strežnik teče na http://${HOST}:${PORT}`);
});