// How the program works, step by step, and where the numbers come from.

import { h, fill, link, shortDate, percent, count, plural } from './ui.js';
import * as data from './data.js';
import { timing } from '../engine/season.js';
import { ASSUMPTIONS } from '../engine/score.js';

export const snapshot = () => ({});
export const update = () => {};

const li = (title, ...text) => h('li', h('b', title), ' ', ...text);
const ul = (...items) => h('ul', items.map((x) => (x instanceof Node ? x : h('li', x))));
const more = (title, ...body) => h('details', h('summary', h('h2', title)), h('div.prose', body));

export function mount(el) {
  fill(el,
    h('section.band', h('div.lead', h('h1', 'Your path, step by step'), h('p', 'Each step opens the next one, so take them in order.'))),
    h('section.wrap', h('ol.steps',
      step('Get approved', 'This week',
        ul(h('li', 'Join the ', link('https://affiliate-program.amazon.com/influencers', 'Amazon Influencer Program'), ' with an Instagram, TikTok, YouTube or Facebook account. Amazon doesn’t say how many followers you need.'),
          'Upload your three best videos about things you own. In the Amazon app, tap the person icon, then your picture, “Shop my favorite products”, “Create Content” and “Video”. Amazon checks each one, usually within two business days.',
          h('li', 'Once three are published, ', link('https://www.amazon.com/ospublishing/onsite-associates/info', 'sign up for onsite commissions'), '. That’s Amazon’s pay for videos on its product pages. Amazon looks at your videos again before it says yes. Creators report only three attempts, and one says every video you have online is checked. So keep just your best three up until you’re in.'),
          'You’ll get a separate account whose ID starts with “onamz”. Enter your tax and payment details there too, or that money isn’t paid.')),
      step('Film what you own', 'Your first three months',
        ul(h('li', 'Everything at home that Amazon sells counts. ', h('a', { href: '#picks' }, 'Your picks'), ' show which of those things still have a free spot.'),
          'Aim for five to ten videos a week. Your first ones teach you more than any guide.',
          'Don’t spend money on products yet. On the normal commission they rarely pay for themselves.')),
      step('Open up campaigns', 'As soon as you can',
        ul('Brands list their campaigns in Creator Connections. It’s in Associates Central under Promotions. Sign in with your normal account there, not the “onamz” one.',
          'You get in with $1 in shipped sales or 100 link clicks in a quarter. Quarters end on March 31, June 30, September 30 and December 31. Amazon doesn’t say whether sales from your videos on its product pages count, so share a few links as well.',
          'Share them where you already have an audience, and only send them by message or email to people who asked. Don’t pay to promote those posts: sales from paid posts don’t count. Never click or buy through your own links, and never ask friends or family to. Amazon can close your account for it.',
          'Put “#ad” or “(paid link)” right next to every link, and write “As an Amazon Associate I earn from qualifying purchases.” in the profile of the account you share it from.',
          'Since December 2026 brands seem to favor creators who have already filmed for them. So film several products from the same few brands.',
          'Creators report that new campaigns open to everyone on day 8 and are nearly full by day 10. So look every day, and check the places left on the campaign itself: Amazon’s filter for open campaigns is said to show full ones too.',
          'Expect few new campaigns at the end of December. Last winter about one in six disappeared, and new ones came from around January 7.')),
      step('Use campaigns', 'Once you can accept them',
        ul('Start with products you’ve already filmed or already have. A campaign also pays on videos you have online, for every sale after you accept it, and it costs you nothing.',
          h('li', 'Before you buy anything, paste the campaign under ', h('a', { href: '#campaigns' }, 'Campaigns'), '. Order the product only if the answer is “Accept, then buy it”. That counts the bonus, the days and budget left, the free spots and what the product costs you.'),
          'Most campaigns have to run for several more months to earn back what you pay. A bigger bonus shortens that and makes more products worth buying. Each product shows both.',
          'Check the product page again before you order. Other creators look for the same free spots.',
          'Resell products when you’re done. Sending them back again and again can get your Amazon account into trouble.')),
      step('Keep adding videos', 'Every week',
        ul('A video earns less each month, so a library needs steady additions. The app assumes 13% less a month. Reports differ a lot.',
          h('li', 'Enter what each one earns under ', h('a', { href: '#videos' }, 'My videos'), '. Then film more of what works: comparisons, accessories and other models from the same brand.'))),
      step('Add other income', 'Later',
        ul('Creator Ads: a free option that shows your videos in ads and pays more, for example 4% on home products. Your video has to be upright, 10 to 30 seconds, with a clear voice and no music, prices or rival brands.',
          'Your own channels: links outside Amazon pay higher rates, such as 4.5% for kitchen products where a video on Amazon pays 1.25%.')))),
    h('section.wrap.topics',
      more('Film a video that gets a spot',
        h('ul',
          li('Show the product working in the first two seconds.', 'No greeting, no logo, no box.'),
          li('Answer the main question buyers have.', 'Each product in this app comes with that question and a list of things to show.'),
          li('Compare it with something.', 'In one tool company’s study comparison videos beat the others two times out of three. The sample was small.'),
          li('Hold the phone sideways.', 'In the same study sideways videos took the first spot a little more often.'),
          li('Take the time you need, but at least 30 seconds.', 'Length on its own makes little difference now. Keeping people watching does.'),
          li('Say the product’s name several times.', 'The first-place videos in that study did. Make sure the video still makes sense without sound.'),
          li('Write a title of 45 to 60 characters,', 'ideally the question a buyer would ask.'),
          li('Tag the exact size and color you show.', 'Since April 2026 a sale of any other version pays nothing.')),
        h('p', 'A new video usually needs two to three weeks before it settles into a spot, and many never get one. In one early test, that was about 40% of roughly 1,000 videos.')),
      more('What gets a video rejected',
        ul('Prices, discounts, coupons or “today only”.', 'Showing only the box, photos or the maker’s own footage.', 'Health claims, “safe”, or words such as “dupe” and “fake”.', 'Links, phone numbers or addresses. Cover the shipping label, too.', 'Sending people away from Amazon, such as “follow me on Instagram”.', 'Asking for good reviews, or running down another brand.', 'A child alone in the picture, or a video that talks to children. An adult has to be there, too.', 'Music you don’t have the rights to. Leave music out.', 'The same video uploaded twice.', 'Voices or people made with AI, unless the video itself says so. There’s also a box to tick when you upload.'),
        h('p', 'You must have used the product yourself. Saying that you did when you didn’t can cost up to $53,088 for each violation.'),
        h('p', 'Near the start, say “I earn a commission if you buy this” and show it on screen. US law asks for that. If the brand sent you the product or pays you a campaign bonus, say that as well and show the word “Ad”.')),
      more('What to film next', calendar()),
      more('How you get paid',
        ul('Amazon pays when a shopper watched your video long enough, or clicked it, and then bought that exact product. How long is long enough isn’t published.',
          'Normal rates for videos on Amazon run from 0.5% to 4%. Home, furniture, garden and pet products pay 3%, tools 1.75%, kitchen, sports and car products 1.25%, most other things 1%.',
          'A campaign bonus comes on top. It counts for orders placed after you accept and shipped before the campaign ends, while there’s budget left, and when the shopper buys from the seller who runs it.',
          'If two campaigns cover the same product, accept both. The higher one pays, and the other takes over when its budget is used up.',
          'Amazon’s guide for creators counts sales from your videos on Amazon too, and creators report such bonuses. But Amazon’s page for brands mentions only link clicks. So wait until Creator Connections shows your first bonus before you buy more products for campaigns.',
          'Returns are taken off again. Things bought in November and December 2026 can go back until January 31, 2027.',
          'Payment comes about 60 days after the end of the month.')),
      more('Tax and records',
        ul('You’re self-employed. Set aside part of every payment for income tax and self-employment tax (15.3%).', 'If you expect to owe $1,000 or more, you pay in four parts: April 15, June 15, September 15 and January 15.', 'Products you buy to film, and equipment, are normally costs you can deduct. Keep receipts, and write down what you resold and for how much.', 'Products you get for free count as income at their normal price.', 'Ask a tax adviser in your first year. This is general information.')),
      more('Where the amounts come from',
        h('p', `For each product the app multiplies: buyers last month, adjusted for the season; the chance that your video gets a spot; the share of buyers who watch it; what’s left after returns; the price; and the commission. No video is credited with more than ${ASSUMPTIONS.maxUnits.likely} sales a month, because even creators with top products rarely see more.`),
        h('p', 'Amazon doesn’t publish the chance of a spot or the share of buyers who watch. Both are estimates. With them, a library filmed from the better half of this list earns about what one experienced creator has reported. You start at half of that, because beginners report much less per video. Once 20 videos of your own have been live for two months, your results take over. Until then, trust the order of the list more than the dollar amounts.'),
        h('p', `The app assumes that a video earns 13% less each month. That’s an estimate too: what we found ranges from 25% to 89% less after a year. A product counts as worth buying when it should pay for itself within ${ASSUMPTIONS.payback} months. Profits are counted over the first year, with a campaign bonus for ${ASSUMPTIONS.campaignMonths} months.`),
        ul(`Creator spots were counted on ${count(data.summary.pages)} product pages on ${shortDate(data.summary.date)}.`, 'Seasons come from US searches on Google Trends, 2022 to 2025.', `What you pay includes ${percent(ASSUMPTIONS.salesTax, 1)} sales tax, the US average. Reselling is assumed to bring back ${percent(ASSUMPTIONS.resale)} of the price. That’s a guess and may be too high, so change it under Your picks once you know yours. Things few people buy used, such as mattresses and beard trimmers, count as worth nothing afterward.`, 'The list was filtered once, when it was made, to leave out products that buyers rate poorly. Amazon doesn’t allow its ratings to be shown elsewhere, so look at them on the product page.')),
      more('This app, Amazon and your data',
        ul('Your lists are private to you. Nothing you save here is sent to Amazon.',
          'The app never asks for your Amazon password and doesn’t connect to your Associates account.',
          'Live checks are off until you turn them on. They read public product pages through your own Firecrawl account, and the program’s policies don’t allow automated collection. The first list was made the same way. If you’d rather not take that risk, look at the pages yourself and type in the numbers.',
          'Don’t upload Amazon reports to an AI service. Amazon forbids it. Files you open here are read on your own device.',
          'Keep this page to yourself. Sharing Amazon prices and sales figures publicly has rules of its own.')),
      more('Sources', sources())));
}

const step = (title, time, body) => h('li', h('h2', title), h('small', time), body);

function calendar() {
  const now = new Date();
  const same = new Set(); // some types are two names for one thing and share a curve
  const all = Object.entries(data.seasons).filter(([, s]) => { const k = s.months.join(); if (same.has(k)) return false; same.add(k); return true; })
    .map(([type, s]) => ({ type: type.replace(/^3d /, '3D ').replace(/^led /, 'LED '), ...timing(s, now) }));
  const inSeason = all.filter((x) => x.state === 'on').sort((a, b) => b.date - a.date);
  const next = all.filter((x) => (x.state === 'soon' || x.state === 'later') && (x.date - now) / 86400000 <= 100).sort((a, b) => a.date - b.date);
  const by = new Map(); for (const x of next) { const k = +x.date; by.set(k, [...(by.get(k) || []), x.type]); }
  return [
    h('p', 'A video needs time to settle in, so film before the season starts. These are the last sensible days to film for the coming peaks.'),
    h('div.scroll', h('table.dates', h('thead', h('tr', h('th', 'Film by'), h('th', 'Products'))), h('tbody', [...by].map(([d, types]) => h('tr', h('td', shortDate(new Date(d))), h('td', types.join(', '))))))),
    inSeason.length ? h('p', h('b', 'In season now, and still worth filming: '), inSeason.map((x) => `${x.type} (until ${shortDate(x.date)})`).join(', '), '.') : null,
    h('p', `The other ${plural(all.filter((x) => x.state === 'all').length, 'product type')} the app knows sell all year, with smaller ups and downs.`),
  ];
}

function sources() {
  const s = (url, text) => h('li', link(url, text));
  return [
    h('p', 'Rules and rates were read in December 2026. Amazon changes them often, so check its own pages before you rely on one.'),
    h('h3', 'Amazon and US authorities'),
    h('ul',
      s('https://affiliate-program.amazon.com/help/operating/policies', 'Associates Program policies'),
      s('https://affiliate-program.amazon.com/help/node/topic/G4ARBJC7Z2NK48CA', 'Commission rates for videos on Amazon'),
      s('https://www.amazon.com/b?ie=UTF8&node=21423476011', 'Uploading videos and signing up for onsite commissions'),
      s('https://www.amazon.com/b?ie=UTF8&node=51812349011', 'Questions and answers for creators'),
      s('https://www.amazon.com/b?ie=UTF8&node=119652930011', 'Levels and what opens campaigns'),
      s('https://advertising.amazon.com/help/GPARAL6JVGFEJKG2', 'Creator Connections for brands'),
      s('https://www.ftc.gov/business-guidance/resources/disclosures-101-social-media-influencers', 'FTC: saying that you’re paid'),
      s('https://www.irs.gov/faqs/estimated-tax', 'IRS: paying tax during the year'),
      s('https://www.cpsc.gov/Recalls', 'Recalled products')),
    h('h3', 'Creators’ own numbers'),
    h('ul',
      s('https://aliencpa.com/case-studies/amazon-influencer-program-income-case', 'The full-time creator behind the $27,694 month'),
      s('https://www.youtube.com/watch?v=ArqVu4dDssg', 'Survey of 106 creators, June 2025'),
      s('https://www.modliflex.com/blog/amazon-influencer-program', 'A newcomer’s first three months in 2026'),
      s('https://carouselscout.com/blog/amazon-video-carousel-study', 'Study of free spots on 911 products'),
      s('https://oinkforinfluencers.com/amazon-influencer-data-study-what-actually-ranks/', 'Study of which videos get the first spots'),
      s('https://oinkforinfluencers.com/creator-connections-day-8-campaign-window/', 'When campaigns fill up')),
  ];
}
