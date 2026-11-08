// Weather from Open-Meteo (free, no API key) and simple disease-risk rules.

const cache = new Map();
const CACHE_MS = 30 * 60 * 1000;

async function fetchJson(url, ms = 6000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`Weather service returned ${res.status}`);
  return res.json();
}

// "Enugu, Nigeria" -> { latitude, longitude } or null.
async function geocode(place) {
  const parts = String(place || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const url =
    "https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name=" +
    encodeURIComponent(parts[0]);
  try {
    const data = await fetchJson(url);
    const results = data.results || [];
    if (!results.length) return null;
    const hints = parts.slice(1).map((p) => p.toLowerCase());
    const match = hints.length
      ? results.find((r) =>
          [r.country, r.admin1, r.admin2, r.country_code]
            .filter(Boolean)
            .some((v) => hints.some((h) => v.toLowerCase().includes(h)))
        )
      : null;
    const r = match || results[0];
    return { latitude: r.latitude, longitude: r.longitude };
  } catch {
    return null;
  }
}

// Hourly data -> one summary per day.
function summarizeDays(hourly) {
  const byDay = new Map();
  const times = (hourly && hourly.time) || [];
  times.forEach((t, i) => {
    const date = t.slice(0, 10);
    if (!byDay.has(date)) byDay.set(date, { temps: [], hum: [], rain: 0 });
    const d = byDay.get(date);
    const temp = hourly.temperature_2m[i];
    const hum = hourly.relative_humidity_2m[i];
    const rain = hourly.precipitation[i];
    if (Number.isFinite(temp)) d.temps.push(temp);
    if (Number.isFinite(hum)) d.hum.push(hum);
    if (Number.isFinite(rain)) d.rain += rain;
  });
  const days = [];
  for (const [date, d] of byDay) {
    if (!d.temps.length || !d.hum.length) continue;
    days.push({
      date,
      tmax: Math.round(Math.max(...d.temps)),
      tmin: Math.round(Math.min(...d.temps)),
      rain: Math.round(d.rain * 10) / 10,
      humidity: Math.round(d.hum.reduce((s, x) => s + x, 0) / d.hum.length),
    });
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

// Last 3 days and next 5 days for a point.
async function getForecast(lat, lon) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;

  const url =
    "https://api.open-meteo.com/v1/forecast?hourly=temperature_2m,relative_humidity_2m,precipitation" +
    `&past_days=3&forecast_days=5&timezone=auto&latitude=${lat}&longitude=${lon}`;
  const json = await fetchJson(url);
  const days = summarizeDays(json.hourly);
  const today = new Date(Date.now() + (json.utc_offset_seconds || 0) * 1000).toISOString().slice(0, 10);
  const data = {
    past: days.filter((d) => d.date < today),
    upcoming: days.filter((d) => d.date >= today),
  };
  cache.set(key, { at: Date.now(), data });
  return data;
}

const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sum = (a) => a.reduce((s, x) => s + x, 0);

// Rule-based alerts. level: "high" | "watch" | "ok"
function assessRisks(upcoming, past = []) {
  if (!upcoming || !upcoming.length) return [];
  const alerts = [];

  const wetDays = upcoming.filter((d) => d.humidity >= 85 || d.rain >= 2).length;
  const meanTemp = avg(upcoming.map((d) => (d.tmax + d.tmin) / 2));
  const fungalTemp = meanTemp >= 15 && meanTemp <= 32;
  if (fungalTemp && wetDays >= 4) {
    alerts.push({
      level: "high",
      title: "High risk of fungal diseases",
      advice:
        "Warm, humid and wet days favour leaf spots, blights, rusts and mildew. Check leaves every day, remove badly infected leaves, avoid working in the field when plants are wet, and give plants space for air to move.",
    });
  } else if (fungalTemp && wetDays >= 2) {
    alerts.push({
      level: "watch",
      title: "Fungal diseases could spread",
      advice:
        "Some humid or rainy days are coming. Inspect leaves for spots or mould, and avoid watering in the evening.",
    });
  }

  const wettest = upcoming.reduce((m, d) => (d.rain > m.rain ? d : m), upcoming[0]);
  if (wettest.rain >= 30) {
    alerts.push({
      level: wettest.rain >= 50 ? "high" : "watch",
      title: `Heavy rain expected on ${wettest.date}`,
      advice:
        "Clear drainage channels before the rain, hold off fertiliser and spraying until it passes, and watch low spots for waterlogging, which leads to root rot.",
    });
  }

  const hotDays = upcoming.filter((d) => d.tmax >= 35).length;
  const rainAll = sum(upcoming.map((d) => d.rain)) + sum(past.map((d) => d.rain));
  if (hotDays >= 2) {
    alerts.push({
      level: "watch",
      title: "Very hot days ahead",
      advice:
        "Heat stress and pests such as mites and aphids increase. Water early in the morning, mulch the soil to keep it cool, and check the underside of leaves.",
    });
  } else if (rainAll < 3) {
    alerts.push({
      level: "watch",
      title: "Dry spell",
      advice:
        "Very little rain in the last 3 days and the next 5. Plan irrigation, mulch to keep moisture in, and watch for wilting and dry leaf edges.",
    });
  }

  if (!alerts.length) {
    alerts.push({
      level: "ok",
      title: "No major weather risks",
      advice: "Conditions look fine for the next few days. Keep checking your leaves regularly.",
    });
  }
  return alerts;
}

// One sentence of recent conditions to give the diagnosis model more context.
function weatherNote(forecast) {
  const days = forecast && forecast.past && forecast.past.length ? forecast.past : [];
  if (!days.length) return "";
  const hum = Math.round(avg(days.map((d) => d.humidity)));
  const rain = Math.round(sum(days.map((d) => d.rain)));
  const hot = Math.round(avg(days.map((d) => d.tmax)));
  return `Recent local weather (last ${days.length} days): average humidity ${hum}%, total rain ${rain} mm, daytime highs around ${hot}°C.`;
}

module.exports = { geocode, getForecast, assessRisks, summarizeDays, weatherNote };
