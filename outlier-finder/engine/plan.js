// Month-by-month forecast of what a library of videos could earn, for three levels of results.
//
// A new video earns `onsite` dollars a month from Amazon, plus `campaigns` once you can join
// Creator Connections campaigns, and both fade by FADE a month. The levels are worked back from
// published incomes (docs/research.md):
//   typical  newcomers and part-time creators who shared their numbers in 2026
//   strong   the better part-timers, reached after about a year of practice
//   best     the best-documented full-time creator, who took about three years to get there
export const LEVELS = {
  typical: { label: 'Typical', onsite: 0.7, campaigns: 1.3, learn: 0 },
  strong: { label: 'Strong', onsite: 2, campaigns: 5, learn: 12 },
  best: { label: 'Best documented', onsite: 4, campaigns: 20, learn: 36 },
};

// Share of its income a video loses each month. Published libraries give 9-17%; one author says far less.
export const FADE = 0.13;
export const GOALS = [1000, 5000, 10000, 30000];

// Shopping by calendar month, January first, with the year averaging 1. From one creator's published
// year (November and December about 1.8 times July to October) and creators' reports on the slow months.
const MONTHS = [0.8, 0.65, 0.9, 0.9, 0.9, 1, 1.05, 0.9, 0.85, 0.95, 1.65, 1.6];

// Dollars a month a video uploaded in month `m` starts at. Everyone begins at the typical level.
function perVideo(level, m, kind) {
  const start = LEVELS.typical[kind]; const end = LEVELS[level][kind];
  return LEVELS[level].learn ? start + (end - start) * Math.min(1, m / LEVELS[level].learn) : end;
}

export function forecast({
  videosPerWeek = 10, minutesPerVideo = 60, boughtPerWeek = 0, costEach = 60,
  campaignsFrom = 4, months = 36, startMonth = 0,
} = {}, level = 'typical') {
  const uploads = (videosPerWeek * 52) / 12;
  const spend = (boughtPerWeek * 52 / 12) * costEach;
  let onsite = 0; let campaigns = 0; let live = 0; let total = 0;
  const rows = [];
  for (let m = 1; m <= months; m++) {
    const fresh = { onsite: uploads * perVideo(level, m, 'onsite'), campaigns: uploads * perVideo(level, m, 'campaigns') };
    onsite *= 1 - FADE; campaigns *= 1 - FADE;
    const season = MONTHS[(startMonth + m - 1) % 12];
    const open = m >= campaignsFrom ? 1 : 0;
    // Videos made during a month are live for about half of it.
    const a = (onsite + fresh.onsite / 2) * season;
    const b = (campaigns + fresh.campaigns / 2) * season * open;
    onsite += fresh.onsite;
    if (open) campaigns += fresh.campaigns; // videos made before you could join campaigns seldom get one later
    live += uploads; total += a + b - spend;
    rows.push({ month: m, calendar: (startMonth + m - 1) % 12, videos: Math.round(live), onsite: a, campaigns: b, income: a + b, spend, profit: a + b - spend, total });
  }
  return { rows, reached: reached(rows), hoursPerWeek: (videosPerWeek * minutesPerVideo) / 60, uploads, spend };
}

// First month in which the yearly average (or the average so far) passes each goal, so that one
// good December does not count as having arrived.
const average = (rows, i) => {
  const part = rows.slice(Math.max(0, i - 11), i + 1);
  return part.reduce((t, r) => t + r.profit, 0) / part.length;
};
function reached(rows) {
  return Object.fromEntries(GOALS.map((goal) => {
    const i = rows.findIndex((_, k) => k >= 2 && average(rows, k) >= goal);
    return [goal, i < 0 ? null : i + 1];
  }));
}

// Videos a week that pass `goal` within the forecast, by the same yearly average. Income grows in step with them.
export function paceToReach(goal, input, level) {
  const { spend } = forecast(input, level); const { rows } = forecast({ ...input, videosPerWeek: 1, boughtPerWeek: 0 }, level);
  return Math.ceil((goal + spend) / Math.max(...rows.map((_, i) => (i < 2 ? 0 : average(rows, i)))));
}

// What one video brings in over its life, and the videos a week that hold an income steady.
export const lifetime = (level) => (LEVELS[level].onsite + LEVELS[level].campaigns) / FADE;
export function pace(monthlyIncome, level) {
  const perMonth = monthlyIncome / lifetime(level);
  return { perMonth, perWeek: (perMonth * 12) / 52 };
}
