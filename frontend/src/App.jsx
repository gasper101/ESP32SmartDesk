import { useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';

const API_BASE = `http://${window.location.hostname}:3000`;
const LIVE_TIMEOUT_MS = 15000;

function formatTime(isoString) {
  if (!isoString) return '--:--:--';
  return new Date(isoString).toLocaleTimeString('sl-SI', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getClimateLabel(type, value) {
  if (value === null || value === undefined) return 'Ni podatka';
  if (type === 'temperature') {
    if (value < 19) return 'Hladno';
    if (value > 25) return 'Toplo';
    return 'Optimalno';
  }
  if (type === 'humidity') {
    if (value < 35) return 'Suh zrak';
    if (value > 60) return 'Vlažno';
    return 'Optimalno';
  }
  return '';
}

function TrendChart({ data, metric }) {
  if (!data || data.length < 2) {
    return (
      <div className="py-6 text-center text-sm text-slate-500">
        Čakam na vsaj 2 meritvi za prikaz grafa...
      </div>
    );
  }

  const config = {
    distance: { label: 'Razdalja', unit: 'cm', color: '#2563eb' },
    temperature: { label: 'Temperatura', unit: '°C', color: '#ea580c' },
    humidity: { label: 'Vlaga', unit: '%', color: '#0891b2' },
  }[metric];

  const values = data.map((d) => Number(d[metric]));
  let minVal = Math.min(...values);
  let maxVal = Math.max(...values);

  if (metric === 'distance') {
    minVal = Math.min(minVal, 20);
    maxVal = Math.max(maxVal, 70);
  } else if (minVal === maxVal) {
    minVal -= 1;
    maxVal += 1;
  } else {
    const pad = (maxVal - minVal) * 0.15;
    minVal -= pad;
    maxVal += pad;
  }

  const width = 320;
  const height = 130;
  const padX = 12;
  const padY = 14;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;

  const getY = (val) =>
    padY + chartH - ((val - minVal) / (maxVal - minVal)) * chartH;

  const points = data.map((d, index) => {
    const x = padX + (index / (data.length - 1)) * chartW;
    const y = getY(Number(d[metric]));
    return { x, y };
  });

  const polylinePoints = points
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs text-slate-500">
        <span>
          Min: {Math.min(...values).toFixed(1)} {config.unit}
        </span>
        <span>
          Max: {Math.max(...values).toFixed(1)} {config.unit}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full rounded-xl border border-slate-100 bg-slate-50"
        role="img"
        aria-label={`Graf za ${config.label}`}
      >
        {metric === 'distance' && (
          <>
            <line
              x1={padX}
              x2={width - padX}
              y1={getY(60)}
              y2={getY(60)}
              stroke="#94a3b8"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
            <text
              x={width - padX - 2}
              y={getY(60) - 3}
              textAnchor="end"
              fontSize="9"
              fill="#64748b"
            >
              60 cm (miza)
            </text>
            <line
              x1={padX}
              x2={width - padX}
              y1={getY(30)}
              y2={getY(30)}
              stroke="#ef4444"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
            <text
              x={width - padX - 2}
              y={getY(30) - 3}
              textAnchor="end"
              fontSize="9"
              fill="#ef4444"
            >
              30 cm (preblizu)
            </text>
          </>
        )}

        <polyline
          fill="none"
          stroke={config.color}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />

        {points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={i === points.length - 1 ? 4 : 2.2}
            fill={config.color}
          />
        ))}
      </svg>
    </div>
  );
}

const HERO_STYLES = {
  neutral: {
    card: 'border-l-slate-400 bg-white',
    badge: 'bg-slate-200 text-slate-700',
  },
  away: {
    card: 'border-l-slate-500 bg-white',
    badge: 'bg-slate-200 text-slate-700',
  },
  ok: {
    card: 'border-l-emerald-600 bg-white',
    badge: 'bg-emerald-100 text-emerald-800',
  },
  danger: {
    card: 'border-l-red-600 bg-red-50/70',
    badge: 'bg-red-100 text-red-700',
  },
};

export default function App() {
  const [latestState, setLatestState] = useState(null);
  const [history, setHistory] = useState([]);
  const [selectedMetric, setSelectedMetric] = useState('distance');
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [clearing, setClearing] = useState(false);

  const fetchLatest = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/latest`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setLatestState(data);
      setNow(Date.now());
      setError('');
    } catch {
      setError(`Ni povezave s strežnikom (${API_BASE})`);
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/history?limit=20`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setHistory(data);
    } catch {
      // Napako povezave že prikaže fetchLatest
    }
  }, []);

  useEffect(() => {
    fetchLatest();
    fetchHistory();

    const socket = io(API_BASE);

    socket.on('connect', () => {
      setError('');
    });

    socket.on('connect_error', () => {
      setError(`Ni povezave s strežnikom (${API_BASE})`);
    });

    socket.on('desk:update', (data) => {
      setLatestState(data);
      if (data?.latest) {
        setHistory((prev) => [...prev, data.latest].slice(-20));
      }
      setNow(Date.now());
      setError('');
    });

    socket.on('desk:cleared', () => {
      setLatestState((prev) => ({
        empty: true,
        latest: null,
        sittingMinutes: 0,
        breakAlert: false,
        thresholds: prev?.thresholds,
      }));
      setHistory([]);
    });

    const liveCheckTimer = setInterval(() => {
      setNow(Date.now());
    }, 3000);

    return () => {
      socket.disconnect();
      clearInterval(liveCheckTimer);
    };
  }, [fetchLatest, fetchHistory]);

  const handleClearData = async () => {
    if (!window.confirm('Ali res želiš izbrisati vse shranjene meritve?')) {
      return;
    }

    setClearing(true);
    try {
      const res = await fetch(`${API_BASE}/api/data`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await Promise.all([fetchLatest(), fetchHistory()]);
    } catch {
      setError('Napaka pri čiščenju podatkov.');
    } finally {
      setClearing(false);
    }
  };

  const latest = latestState?.latest ?? null;
  const sittingMinutes = latestState?.sittingMinutes ?? 0;
  const breakAlert = latestState?.breakAlert ?? false;

  const isLive =
    latest && now - new Date(latest.timestamp).getTime() < LIVE_TIMEOUT_MS;

  let deskStatus = {
    variant: 'neutral',
    badge: 'Ni podatkov',
    subtitle: 'Čakam na prvi paket iz ESP32...',
  };

  if (latest) {
    if (!latest.presence) {
      deskStatus = {
        variant: 'away',
        badge: 'Miza je prosta',
        subtitle: `Razdalja ≥ 60 cm (${latest.distance.toFixed(1)} cm)`,
      };
    } else if (latest.tooClose) {
      deskStatus = {
        variant: 'danger',
        badge: 'Preblizu zaslona!',
        subtitle: `Odmakni se — trenutna razdalja je ${latest.distance.toFixed(1)} cm (< 30 cm)`,
      };
    } else {
      deskStatus = {
        variant: 'ok',
        badge: 'Za mizo – Optimalna drža',
        subtitle: `Razdalja od zaslona: ${latest.distance.toFixed(1)} cm (30–60 cm)`,
      };
    }
  }

  const heroStyle = HERO_STYLES[deskStatus.variant];
  const recentFive = [...history].slice(-5).reverse();

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 antialiased">
      <div className="mx-auto w-full max-w-4xl px-3.5 py-4 pb-10 sm:px-6 sm:py-7">
        {/* Header */}
        <header className="mb-4 flex flex-col gap-2.5 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Smart Desk Assistant
            </h1>
            <p className="text-sm text-slate-500">
              Pregled delovne mize v živo
            </p>
          </div>

          <div
            className={`inline-flex items-center gap-2 self-start rounded-full px-3 py-1.5 text-xs font-semibold sm:self-auto ${
              isLive
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-current" />
            <span>
              {isLive
                ? `V živo ${formatTime(latest?.timestamp)}`
                : 'ESP32 ni aktiven'}
            </span>
          </div>
        </header>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-100 px-3.5 py-2.5 text-sm font-medium text-red-800">
            {error}
          </div>
        )}

        <main className="grid grid-cols-1 gap-3.5 md:grid-cols-12 md:gap-4">
          {/* 1. Hero kartica: Prisotnost + Razdalja + Sedenje */}
          <section
            className={`rounded-2xl border border-slate-200 border-l-4 p-4 shadow-xs md:col-span-7 ${heroStyle.card}`}
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Stanje za mizo
              </span>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${heroStyle.badge}`}
              >
                {deskStatus.badge}
              </span>
            </div>

            <p className="mb-3.5 text-sm text-slate-700">
              {deskStatus.subtitle}
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-0.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <span className="text-xs text-slate-500">Razdalja</span>
                <strong className="text-xl font-bold text-slate-900">
                  {latest ? `${latest.distance.toFixed(1)} cm` : '--'}
                </strong>
              </div>

              <div className="flex flex-col gap-0.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <span className="text-xs text-slate-500">
                  Neprekinjeno sedenje
                </span>
                <strong className="text-xl font-bold text-slate-900">
                  {sittingMinutes} min
                </strong>
              </div>
            </div>

            {breakAlert && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-100 px-3 py-2.5 text-sm font-semibold text-amber-900">
                Čas za kratek odmor! Za mizo sediš že {sittingMinutes} min.
              </div>
            )}
          </section>

          {/* 2. Klima (2 stolpca tudi na telefonu) */}
          <section className="grid grid-cols-2 gap-3 md:col-span-5">
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <span className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Temperatura
              </span>
              <strong className="my-2 text-2xl font-bold text-slate-900 sm:text-3xl">
                {latest ? `${latest.temperature.toFixed(1)} °C` : '--'}
              </strong>
              <span className="text-xs font-medium text-slate-600">
                {getClimateLabel('temperature', latest?.temperature)}
              </span>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <span className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Vlaga
              </span>
              <strong className="my-2 text-2xl font-bold text-slate-900 sm:text-3xl">
                {latest ? `${latest.humidity.toFixed(1)} %` : '--'}
              </strong>
              <span className="text-xs font-medium text-slate-600">
                {getClimateLabel('humidity', latest?.humidity)}
              </span>
            </div>
          </section>

          {/* 3. Trend zadnjih 20 meritev */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:col-span-12">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Trend zadnjih {history.length} meritev
              </span>

              <div className="inline-flex gap-0.5 rounded-xl bg-slate-100 p-1">
                {[
                  { key: 'distance', label: 'Razdalja' },
                  { key: 'temperature', label: 'Temp' },
                  { key: 'humidity', label: 'Vlaga' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setSelectedMetric(tab.key)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      selectedMetric === tab.key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <TrendChart data={history} metric={selectedMetric} />
          </section>

          {/* 4. Zadnjih 5 meritev */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:col-span-12">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Zadnjih 5 meritev
              </span>

              <button
                type="button"
                onClick={handleClearData}
                disabled={clearing || history.length === 0}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {clearing ? 'Čistim...' : 'Počisti podatke'}
              </button>
            </div>

            {recentFive.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                V bazi še ni shranjenih meritev.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {recentFive.map((item, idx) => {
                  const rowState = !item.presence
                    ? {
                        text: 'Prosto',
                        cls: 'bg-slate-200 text-slate-700',
                      }
                    : item.tooClose
                      ? {
                          text: 'Preblizu',
                          cls: 'bg-red-100 text-red-700',
                        }
                      : {
                          text: 'Za mizo',
                          cls: 'bg-emerald-100 text-emerald-800',
                        };

                  return (
                    <li
                      key={`${item.timestamp}-${idx}`}
                      className="flex flex-col gap-1.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center justify-between gap-2.5 sm:justify-start">
                        <span className="text-xs font-semibold text-slate-700">
                          {formatTime(item.timestamp)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${rowState.cls}`}
                        >
                          {rowState.text}
                        </span>
                      </div>

                      <div className="flex justify-between text-sm font-medium text-slate-900 sm:gap-5">
                        <span>{Number(item.distance).toFixed(1)} cm</span>
                        <span>{Number(item.temperature).toFixed(1)} °C</span>
                        <span>{Number(item.humidity).toFixed(1)} %</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}