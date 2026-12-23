// Seasonal demand. Each product type has a 12-month index where 1.0 is an average month,
// built from 2022-2025 US Google search interest (see data/seasons.json). Search interest
// is a stand-in for sales, good to within a couple of weeks.

const STOP = new Set(['the', 'and', 'for', 'with', 'of', 'a', 'in', 'to']);
const stem = (w) => w.replace(/(sh|ch|x|ss)es$/, '$1').replace(/ies$/, 'y').replace(/([^s])s$/, '$1');

export function titleWords(text) {
  return (text || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
    .filter((w) => w && !STOP.has(w)).map(stem);
}

// Brand names that read like a different product type.
const NOT_REALLY = { 'lawn mower': /groin|body hair|groom|shav/i, ladder: /shelf|bookshelf|bookcase|towel|dog|bunk/i, cooler: /wine|swamp|evaporative/i, drone: /headphone/i };

// Pick the product type whose words all appear in the title, preferring the one that appears
// earliest and is most specific. Falls back to the search that found the product, as long as
// that search has at least one word in common with the title.
export function matchType(title, types, fallback = null) {
  const words = titleWords(title).slice(0, 26);
  const at = new Map();
  words.forEach((w, i) => { if (!at.has(w)) at.set(w, i); });
  let best = null;
  for (const type of types) {
    const parts = titleWords(type);
    if (!parts.length || !parts.every((w) => at.has(w))) continue;
    if (NOT_REALLY[type]?.test(title)) continue;
    const spots = parts.map((w) => at.get(w));
    const spread = Math.max(...spots) - Math.min(...spots);
    if (spread > parts.length + 3) continue;
    const score = parts.length * 6 - Math.min(...spots) - spread + (type === fallback ? 8 : 0);
    if (!best || score > best.score) best = { type, score };
  }
  if (best) return best.type;
  return fallback && titleWords(fallback).some((w) => at.has(w)) ? fallback : null;
}

// Amazon as a whole sells about 20% more than usual in the weeks around Christmas.
// Search interest per product type does not capture that, so it is added separately.
const HOLIDAY_LIFT = 1.2;
const DAY = 86400000;

function lift(date) {
  const m = date.getUTCMonth(); const d = date.getUTCDate();
  return (m === 10 && d >= 15) || m === 11 ? HOLIDAY_LIFT : 0.97;
}

// How the 30 days before `date` compare with an average month for this product type.
// "Bought in past month" divided by this gives a normal month. Clamped so that an
// off-season product is never scaled up by more than about three times.
export function windowIndex(season, date) {
  const end = date.getTime();
  let sum = 0;
  for (let i = 1; i <= 30; i++) {
    const day = new Date(end - i * DAY);
    sum += (season ? season.months[day.getUTCMonth()] : 1) * lift(day);
  }
  return Math.min(4, Math.max(0.33, sum / 30));
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// The best three months in a row, and the month a video should be live by.
export function peak(season) {
  if (!season) return null;
  const m = season.months;
  let start = 0; let top = -1;
  for (let i = 0; i < 12; i++) {
    const sum = m[i] + m[(i + 1) % 12] + m[(i + 2) % 12];
    if (sum > top) { top = sum; start = i; }
  }
  const strength = top / 3;
  const name = (i) => MONTH_NAMES[((i % 12) + 12) % 12];
  return {
    strength: Math.round(strength * 100) / 100,
    seasonal: strength >= 1.35,
    start,
    label: `${name(start)}–${name(start + 2)}`,
    filmBy: name(start - 1),
  };
}

// Average index over the n months starting with the month of `date`.
export function ahead(season, date, n = 6) {
  if (!season) return 1;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += season.months[(date.getUTCMonth() + i) % 12];
  return sum / n;
}

// "Nov 08" -> the next time that day comes round, counting from `today`.
export function nextDate(label, today) {
  const m = /^([A-Z][a-z]{2}) (\d{1,2})$/.exec(label || '');
  if (!m) return null;
  const month = MONTH_NAMES.indexOf(m[1]);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const date = new Date(today.getFullYear(), month, Number(m[2]));
  if (date < start) date.setFullYear(date.getFullYear() + 1);
  return date;
}

// When to film: { state, date }. `on` = in season and still worth filming, `soon` = the date to film
// by is within 45 days, `later` = further off, `all` = sells evenly through the year.
export function timing(season, today) {
  if (!season?.window || !peak(season).seasonal) return { state: 'all', date: null };
  const { liveBy, until, filmBy } = season.window;
  const days = (d) => Math.round((d - today) / DAY);
  const end = nextDate(until, today);
  const started = nextDate(liveBy, today) > end; // the start is behind us, the end ahead
  if (started && days(end) >= 60) return { state: 'on', date: end };
  const film = nextDate(filmBy, today);
  return { state: days(film) <= 45 ? 'soon' : 'later', date: film };
}
