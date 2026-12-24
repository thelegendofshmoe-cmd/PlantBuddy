// Jewish holidays, worked out on the phone from the Hebrew calendar (no date table to update).
// Pure functions, tested in Node by tools/test-decor.mjs.
// Days follow the regular calendar: a holiday's "eve" is the day before its first day, when it
// starts at sundown, so the decor unlocks and the note shows from that morning.

const DAY = 86400000;
let FMT = null;
function fmt() {
  if (!FMT) FMT = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' });
  return FMT;
}
// The Hebrew date for a calendar day: {d, m, y}. m is the month name ICU uses
// (Tishri, Heshvan, Kislev, Tevet, Shevat, Adar I, Adar II, Adar, Nisan, Iyar, Sivan, Tamuz, Av, Elul).
const memo = new Map();
export function hebrewDate(date) {
  const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const key = noon.getTime();
  if (memo.has(key)) return memo.get(key);
  const o = {};
  for (const p of fmt().formatToParts(noon)) {
    if (p.type === 'day') o.d = +p.value;
    else if (p.type === 'month') o.m = p.value;
    else if (p.type === 'year' || p.type === 'relatedYear') o.y = +String(p.value).replace(/\D/g, '');
  }
  if (memo.size > 4000) memo.clear();
  memo.set(key, o);
  return o;
}

// months: a holiday starts on day `d` of any of these months (Purim is in Adar II in a leap year).
export const HOLIDAYS = [
  { key: 'rosh_hashanah', name: 'Rosh Hashanah', months: ['Tishri'], d: 1, days: 2,
    greet: 'Shanah tovah!', home: 'Apples and honey are ready for the mushroom home. Maybe some for the real table too?' },
  { key: 'yom_kippur', name: 'Yom Kippur', months: ['Tishri'], d: 10, days: 1,
    greet: 'Wishing you an easy fast.', home: 'White flowers and a candle are waiting in your decor.' },
  { key: 'sukkot', name: 'Sukkot', months: ['Tishri'], d: 15, days: 7,
    greet: 'Chag sameach!', home: 'A fruit garland, lulav and etrog are ready to hang. A little garland at home would look lovely too.' },
  { key: 'hanukkah', name: 'Hanukkah', months: ['Kislev'], d: 25, days: 8,
    greet: 'Happy Hanukkah!', home: 'Your menorah is in your decor, and it lights a new candle each night. Time to light the real one too.' },
  { key: 'tu_bishvat', name: 'Tu BiShvat', months: ['Shevat'], d: 15, days: 1,
    greet: 'Happy Tu BiShvat!', home: 'An almond sapling and dried fruit are ready. A good day for a new plant at home.' },
  { key: 'purim', name: 'Purim', months: ['Adar', 'Adar II'], d: 14, days: 1,
    greet: 'Purim sameach!', home: 'A mask, a grogger and hamantaschen are in your decor. Costume time?' },
  { key: 'passover', name: 'Passover', months: ['Nisan'], d: 15, days: 8,
    greet: 'Chag Pesach sameach!', home: 'A seder plate, matzah and Elijah\'s cup are ready for the mushroom home and your own table.' },
  { key: 'shavuot', name: 'Shavuot', months: ['Sivan'], d: 6, days: 2,
    greet: 'Chag Shavuot sameach!', home: 'Flowers and greenery are in your decor. Fresh flowers at home are a sweet way to mark it.' },
];
export const HOLIDAY_BY_KEY = Object.fromEntries(HOLIDAYS.map(h => [h.key, h]));

const startsOn = (h, hd) => hd.d === h.d && h.months.includes(hd.m);
const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n, 12);

// The holiday for this calendar day, or null.
// {key, name, holiday, eve: true on the day before (it starts at sundown), day: 1.. during it, first: Date of day 1, year: Hebrew year}
export function holidayOn(date) {
  for (const h of HOLIDAYS) {
    for (let i = 0; i < h.days; i++) {
      const d0 = addDays(date, -i), hd = hebrewDate(d0);
      if (startsOn(h, hd)) return { key: h.key, name: h.name, holiday: h, eve: false, day: i + 1, first: d0, year: hd.y };
    }
    const tm = hebrewDate(addDays(date, 1));
    if (startsOn(h, tm)) return { key: h.key, name: h.name, holiday: h, eve: true, day: 0, first: addDays(date, 1), year: tm.y };
  }
  return null;
}

// The next time each holiday starts (its first day), looking up to ~13 months ahead.
export function nextStart(key, from) {
  const h = HOLIDAY_BY_KEY[key]; if (!h) return null;
  for (let i = 0; i < 400; i++) { const d = addDays(from, i); if (startsOn(h, hebrewDate(d))) return d; }
  return null;
}

// Hanukkah candles burning right now (0 outside Hanukkah). Night 1 is the evening before the first day.
// "Evening" starts at 17:00, close to sunset in winter.
export function hanukkahCandles(now, eveningHour = 17) {
  const date = new Date(now), h = holidayOn(date);
  const evening = date.getHours() >= eveningHour;
  if (!h || h.key !== 'hanukkah') return 0;
  const n = h.eve ? (evening ? 1 : 0) : h.day + (evening ? 1 : 0);
  return n >= 1 && n <= 8 ? n : 0;   // the evening of day 8 is after Hanukkah
}

export function isChristmasSeason(d) { return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() === 1); }

// Which unlock keys are active today (the holiday from its eve through its last day, plus December for Christmas).
export function activeUnlocks(date) {
  const out = [], h = holidayOn(date);
  if (h) out.push(h.key);
  if (isChristmasSeason(date)) out.push('christmas');
  return out;
}

export function unlockLabel(key, from = new Date()) {
  if (key === 'christmas') return 'Unlocks in December';
  if (key === 'gift') return 'A surprise for later';
  const h = HOLIDAY_BY_KEY[key]; if (!h) return 'Locked';
  const d = nextStart(key, from);
  // next year's date gets its year, so a holiday that just ended doesn't read as coming up
  const far = d && d - from > 300 * 86400000;
  return d ? `Unlocks for ${h.name} (${d.toLocaleDateString(undefined, far ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' })})` : `Unlocks for ${h.name}`;
}
