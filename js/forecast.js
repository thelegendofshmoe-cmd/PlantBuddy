// Real weather for the window (1.5), from Open-Meteo (free, no account or key). Only used once a town is
// picked in Menu > Weather in the window; the town's position is all that is sent.
const RAIN = { 51: 0.4, 53: 0.6, 55: 0.8, 56: 0.5, 57: 0.8, 61: 0.5, 63: 0.8, 65: 1, 66: 0.6, 67: 1, 80: 0.5, 81: 0.8, 82: 1, 95: 0.9, 96: 1, 99: 1 };
const SNOW = { 71: 0.4, 73: 0.7, 75: 1, 77: 0.4, 85: 0.6, 86: 1 };
export function readCode(code) { return { rain: RAIN[code] || 0, snow: SNOW[code] || 0 }; }
export async function currentWeather(lat, lon) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${(+lat).toFixed(2)}&longitude=${(+lon).toFixed(2)}&current=weather_code,wind_speed_10m,wind_gusts_10m&wind_speed_unit=ms`;
  const r = await fetch(u); if (!r.ok) throw new Error('weather ' + r.status);
  const j = await r.json(), cur = j.current || {};
  return { ...readCode(cur.weather_code), wind: +cur.wind_speed_10m || 0, gusts: +cur.wind_gusts_10m || 0, code: cur.weather_code, at: Date.now() };
}
export async function findTown(name) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=${encodeURIComponent(name)}`);
  if (!r.ok) throw new Error('search ' + r.status);
  return ((await r.json()).results || []).map(p => ({ name: [p.name, p.admin1, p.country_code].filter(Boolean).join(', '), lat: +p.latitude.toFixed(2), lon: +p.longitude.toFixed(2) }));
}
// What the window shows: real weather when a town is set, December snow otherwise, and rain for 10 minutes after a watering.
export function windowWeather({ real = null, scene, december, calm }) {
  const raining = real && real.rain > 0;
  return {
    rain: Math.max(scene === 'rain' ? 0.8 : 0, raining ? real.rain : 0),
    snow: real && real.snow > 0 ? real.snow : december && !raining && scene !== 'rain' ? 0.8 : 0,
    wind: real ? real.wind : 1.5,
    calm,
  };
}
