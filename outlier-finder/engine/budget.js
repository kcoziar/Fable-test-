// "I have $500 to spend: which products?" Picks the set that should leave the most after a year
// within the budget. You pay the full price and the sales tax up front, even if you resell the product later.

import { ASSUMPTIONS } from './score.js';

const paid = (s) => s.price * (1 + ASSUMPTIONS.salesTax);

export function spend(budget, products, { withCampaign = true, most = 25 } = {}) {
  const limit = Math.floor(Math.min(budget, 20000));
  const pay = withCampaign ? 'campaign' : 'base';
  const items = products.map((s) => ({ s, price: Math.ceil(paid(s)), earn: s.gain[pay] + s.cost, net: s.gain[pay] }))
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
    price: sum((i) => paid(i.s)),
    resale: sum((i) => paid(i.s) - i.s.cost),
    earn: sum((i) => i.earn),
    net: sum((i) => i.net),
  };
}
