// "I have $500 to spend: which products?" Picks the set that should earn the most over the forecast
// period within the budget. You pay the full price up front, even if you sell the product on later.

import { ASSUMPTIONS } from './score.js';

// What one bought product should bring in over the forecast, after what filming it costs you.
export function gain(s, withCampaign) {
  const monthly = (withCampaign ? s.campaign : s.base).likely;
  return { earn: monthly * ASSUMPTIONS.months, net: monthly * ASSUMPTIONS.months - s.cost };
}

export function spend(budget, products, { withCampaign = true, most = 25 } = {}) {
  const limit = Math.floor(Math.min(budget, 20000));
  const items = products.map((s) => ({ s, price: Math.ceil(s.price), ...gain(s, withCampaign) }))
    .filter((i) => i.net > 0 && i.price <= limit)
    .sort((a, b) => b.net - a.net).slice(0, 150);
  // best[d] = the most gained for at most d dollars, and take[i][d] = was item i in that set
  const best = new Float64Array(limit + 1);
  const take = items.map(() => new Uint8Array(limit + 1));
  items.forEach((item, i) => {
    for (let d = limit; d >= item.price; d--) {
      const value = best[d - item.price] + item.net;
      if (value > best[d]) { best[d] = value; take[i][d] = 1; }
    }
  });
  let chosen = [];
  for (let i = items.length - 1, d = limit; i >= 0; i--) if (take[i][d]) { chosen.push(items[i]); d -= items[i].price; }
  chosen = chosen.sort((a, b) => b.net - a.net).slice(0, most);
  const sum = (f) => chosen.reduce((t, i) => t + f(i), 0);
  return {
    list: chosen.map((i) => i.s),
    price: sum((i) => i.s.price),
    resale: sum((i) => i.s.price - i.s.cost),
    earn: sum((i) => i.earn),
    net: sum((i) => i.net),
    months: ASSUMPTIONS.months,
  };
}
