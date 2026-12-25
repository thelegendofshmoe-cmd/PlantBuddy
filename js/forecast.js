// Real weather for the window (1.5), from Open-Meteo (free, no account or key). Only used once a town is
// picked in Menu > Weather in the window; the town's position is all that is sent.
const RAIN = { 51: 0.4, 53: 0.6, 55: 0.8, 56: 0.5, 57: 0.8, 61: 0.5, 63: 0.8, 65: 1, 66: 0.6, 67: 1, 80: 0.5, 81: 0.8, 82: 1, 95: 0.9, 96: 1, 99: 1 };
const SNOW = { 71: 0.4, 73: 0.7, 75: 1, 77: 0.4, 85: 0.6, 86: 1 };
export function readCode(code) {
  return { rain: RAIN[code] || 0, snow: SNOW[code] || 0, fog: code === 45 || code === 48 ? 0.8 : 0, thunder: code >= 95,
    hail: code === 96 || code === 99 ? 0.7 : 0, sleet: [56, 57, 66, 67].includes(code) };
}
export async function currentWeather(lat, lon) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${(+lat).toFixed(2)}&longitude=${(+lon).toFixed(2)}&current=weather_code,wind_speed_10m,wind_gusts_10m,cloud_cover,is_day&daily=sunrise,sunset&forecast_days=1&timezone=auto&wind_speed_unit=ms`;
  const r = await fetch(u); if (!r.ok) throw new Error('weather ' + r.status);
  const j = await r.json(), cur = j.current || {};
  const hr = v => { const m = /T(\d\d):(\d\d)/.exec(v || ''); return m ? +m[1] + m[2] / 60 : null; };
  const d = j.daily || {};
  return { ...readCode(cur.weather_code), wind: +cur.wind_speed_10m || 0, gusts: +cur.wind_gusts_10m || 0, code: cur.weather_code,
    cloud: +cur.cloud_cover || 0, day: cur.is_day !== 0, sunrise: hr((d.sunrise || [])[0]), sunset: hr((d.sunset || [])[0]), at: Date.now() };
}
export async function findTown(name) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=${encodeURIComponent(name)}`);
  if (!r.ok) throw new Error('search ' + r.status);
  return ((await r.json()).results || []).map(p => ({ name: [p.name, p.admin1, p.country_code].filter(Boolean).join(', '), lat: +p.latitude.toFixed(2), lon: +p.longitude.toFixed(2) }));
}
// What the window shows. With a town set: its real weather. Without one: a few clouds and sun rays by day, a
// sunrise and sunset glow, December snow, rain for 10 minutes after a watering and a rainbow just after.
// hour: local time as a number (7.5 = 7:30). rainEnded: ms since rain last stopped (real or watering).
export function windowWeather({ real = null, scene, december, calm, hour = 12, rainEnded = Infinity }) {
  const raining = !!(real && real.rain > 0), daySky = scene === 'day' || scene === 'evening' || scene === 'rain';
  const isDay = real ? real.day !== false : hour >= 7 && hour < 18;
  const rise = real && real.sunrise != null ? real.sunrise : 7, set = real && real.sunset != null ? real.sunset : 17.6;
  const glow = !daySky || raining || scene === 'rain' ? null : Math.abs(hour - (rise + 0.6)) < 0.9 ? 'dawn' : Math.abs(hour - (set - 0.3)) < 1 ? 'dusk' : null;
  const cloudy = real ? Math.min(1, (real.cloud || 0) / 100 + (raining || real.thunder ? 0.4 : 0)) : scene === 'rain' ? 0.8 : 0.3;
  const snow = real ? Math.max(real.snow || 0, real.sleet ? 0.35 : 0) : 0;
  return {
    rain: Math.max(scene === 'rain' ? 0.8 : 0, raining ? real.rain : 0, real && real.sleet ? 0.5 : 0),
    snow: snow > 0 ? snow : december && !raining && scene !== 'rain' ? 0.8 : 0,
    hail: real ? real.hail || 0 : 0,
    thunder: !!(real && real.thunder),
    fog: real ? real.fog || 0 : 0,
    clouds: daySky ? cloudy : 0,
    sun: daySky && isDay && scene !== 'rain' && !raining && (!real || (real.cloud || 0) < 60) ? (real ? 1 - (real.cloud || 0) / 100 : 0.7) : 0,
    rainbow: daySky && isDay && !raining && scene !== 'rain' && rainEnded < 20 * 60000 ? 1 - rainEnded / (20 * 60000) : 0,
    glow,
    hour,
    wind: real ? real.wind : 1.5,
    calm,
  };
}
