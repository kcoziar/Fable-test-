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
      step('Get approved', 'Start now',
        ul(h('li', 'Join the ', link('https://affiliate-program.amazon.com/influencers', 'Amazon Influencer Program'), ' with a TikTok or YouTube account, or a business account on Instagram or Facebook. Amazon doesn’t say how many followers you need. If it turns you down, you can apply again later.'),
          'Read “What gets a video rejected” below. Then upload three videos of things you own: in the Amazon app, tap the person icon, your picture, “Shop my favorite products”, “Create Content” and “Video”. Checks take about two days.',
          h('li', 'Once three are published, ', link('https://www.amazon.com/ospublishing/onsite-associates/info', 'sign up for onsite commissions'), '. That’s Amazon’s pay for videos on its product pages. Its answer can take a few hours or several weeks. Creators report only three attempts, and one says every video you have online is checked. So keep just your best three up until you’re in.'),
          'You’ll get a second Store ID that starts with “onamz”. Choose it at the top right of Associates Central and enter your tax and payment details again, or that money isn’t paid.')),
      step('Film what you own', 'Your first three months',
        ul(h('li', 'Everything at home that Amazon sells counts. ', h('a', { href: '#picks' }, 'Your picks'), ' show which of those things still have a free spot.'),
          'Then borrow from family, friends and neighbors. Use a thing yourself before you film it, and don’t act as if it’s yours.',
          'Aim for five to ten videos a week. Your first ones teach you more than any guide.',
          'Don’t spend money on products yet. On the normal commission they rarely pay for themselves.')),
      step('Open up campaigns', 'As soon as you can',
        ul(h('li', 'Brands list their campaigns in Creator Connections. It’s in ', link('https://affiliate-program.amazon.com/', 'Associates Central'), ' under Promotions. At the top right, choose your normal Store ID, not the “onamz” one.'),
          'You get in after a quarter with $1 in shipped sales or 100 link clicks, and you need that every quarter to stay in. Quarters end on March 31, June 30, September 30 and December 31. Amazon doesn’t say whether sales from your videos on its product pages count, so share a few links as well.',
          'Share them only on your own accounts that are listed in Associates Central under Account Settings, and by message or email only with people who asked. Don’t pay to promote those posts: sales from paid posts don’t count. Never click or buy through your own links, and never ask friends or family to. Amazon can close your account for it.',
          'Put “#ad” or “(paid link)” right next to every link, and write “As an Amazon Associate I earn from qualifying purchases.” in the profile of the account you share it from.',
          'Since December 2026 creators who’ve already filmed for a brand seem to see its new campaigns first. So film several products from the same few brands. Type a brand under Your picks to see what else it has in the list.',
          'New creators find few open campaigns: a few dozen, by one estimate from December 2026. A campaign opens to everyone on day 8 and is nearly full by day 10. So look every day, and check the places left on the campaign itself, because Amazon’s filter shows full ones, too.',
          'The end of December is the worst time to look. Last winter about one in six campaigns disappeared then, and new ones came from around January 7.')),
      step('Use campaigns', 'Once you can accept them',
        ul('Start with products you’ve already filmed or already have. A campaign also pays on videos you have online, for every sale after you accept it, and it costs you nothing.',
          h('li', 'Before you buy anything, paste the campaign under ', h('a', { href: '#campaigns' }, 'Campaigns'), '. Order the product only if the answer is “Accept, then buy it”. That counts the bonus, the days and budget left, the free spots and what the product costs you.'),
          'Most campaigns have to run for several more months to earn back what you pay. A bigger bonus shortens that and makes more products worth buying. Each product shows both.',
          'Ask the brand for a free one before you order. Every product worth asking for comes with a message you can copy. You can’t leave a campaign once you’ve accepted it, but there’s no penalty if you never post a video.',
          'Check the product page again before you order. Other creators look for the same free spots.',
          'Sell products when you’re done. Don’t plan on sending them back: Amazon can keep up to half the price if one looks used.')),
      step('Keep adding videos', 'Every week',
        ul('A video earns less each month, so a library needs steady additions. The app assumes 13% less a month. Reports differ a lot.',
          h('li', 'Enter what each one earns under ', h('a', { href: '#videos' }, 'My videos'), '. Then film more of what works: comparisons, accessories and other models from the same brand.'))),
      step('Add other income', 'Later',
        ul('Creator Ads: a free option that shows your videos in ads and pays more, for example 4% on home products. Your video has to be upright, 10 to 30 seconds, with a clear voice and no music, prices or rival brands.',
          'Your own channels: links outside Amazon pay more on many products, such as 4.5% on kitchen products instead of 1.25%. Home, furniture, garden and pet products pay 3% either way.')))),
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
        ul('Prices, discounts, coupons or “today only”.', 'Showing only the box, photos or the maker’s own footage.', 'Health claims, “safe”, or words such as “dupe” and “fake”.', 'Links, phone numbers, addresses, shipping labels, license plates.', 'Asking people to follow, subscribe or comment, or sending them away from Amazon.', 'Asking for good reviews, or running down another brand.', 'Naming a product Amazon doesn’t sell, even to compare.', 'Amazon’s logo, or spelling mistakes in the title or on screen.', 'A child alone in the picture, or a video that talks to children. An adult has to be there, too.', 'Music you don’t have the rights to. Leave music out.', 'The same video uploaded twice.', 'Voices or people made with AI, unless the video itself says so. There’s also a box to tick when you upload.'),
        h('p', 'The full list is in ', link('https://www.amazon.com/b?ie=UTF8&node=21423477011', 'Amazon’s rules for videos'), '.'),
        h('p', 'You must have used the product yourself. Saying that you did when you didn’t can cost up to $53,088 for each violation.'),
        h('p', 'Near the start, say “I earn a commission if you buy this” and show it on screen. US law asks for that. If the brand gave or lent you the product or pays you a campaign bonus, say that as well, with its name, and show the word “Ad”. If it sold you one for much less, say “This is an ad for” and its name, but don’t mention the discount.')),
      more('What to film next', calendar()),
      more('Get products without paying full price',
        h('ul',
          li('Start with what you own,', 'wherever you bought it. Amazon allows videos about any product it sells. Go through every room and your old orders, and check that Amazon still sells the exact same model, size and color.'),
          li('Then borrow', 'from family, friends and neighbors, and film big things at their home. Use the product yourself first. Don’t act as if it’s yours or you’ve had it for years, and keep names and addresses out of the picture.'),
          li('Ask the brand before you buy.', 'You can message it in Creator Connections once you’ve accepted its campaign. Before that, try the contact form on its website. Start with brands you’ve already filmed, so you have a video to show. Once you’re approved, choose “Worth asking for” under Your picks (on a phone, tap “Filter and order” first). Each product there comes with a message you can copy.'),
          li('Don’t count on it.', 'Two experienced creators report 5 to 10 products for every 100 messages, so expect fewer at first. Ask only for things that already sell well. A free one that nobody buys still costs you time, and you may owe tax on its price.'),
          li('Never agree to write a customer review', 'for a free product or a refund. Amazon forbids it and can close your account. A video is fine if you clearly say in it which brand gave or lent you the product.'),
          li('If you have to buy, look for a used one.', 'It has to be the exact same model, size and color, or the video can be rejected. The “Sold items” filter on eBay shows what people really pay. Sell it again after filming, and count on about two thirds of what you paid. That’s our rough estimate. So a used one for $60 costs you about $20 in the end. To see whether that pays, paste the campaign under Campaigns, choose “Edit” and enter 20 under “Your cost”.'))),
      more('How you get paid',
        ul('Amazon pays when a shopper watched your video long enough, or clicked it, and then bought that exact product. How long is long enough isn’t published.',
          'Normal rates for videos on Amazon run from 0.5% to 4%. Home, furniture, garden and pet products pay 3%, tools 1.75%, kitchen, sports and car products 1.25%, most other things 1%.',
          'A campaign bonus comes on top. It counts for orders placed after you accept and shipped before the campaign ends, while there’s budget left, and when the shopper buys from the seller who runs it.',
          'If two campaigns cover the same product, accept both. The higher one pays, and the other takes over when its budget is used up.',
          'Amazon’s guide counts bonuses from videos on Amazon, and creators report them. But it also says you need a link. So buy more only after the report inside Creator Connections shows your first bonus. The tab of that name in your earnings report leaves those videos out.',
          'Returns are taken off again. Things bought in November and December 2026 can go back until January 31, 2027.',
          'Payment comes about 60 days after the end of the month, once at least $10 is due. Choose direct deposit: a check needs $100 and costs $15.')),
      more('Tax and records',
        ul('You’re self-employed. Set aside part of every payment for income tax and self-employment tax (15.3%).', 'If you expect to owe $1,000 or more, you pay in four parts: April 15, June 15, September 15 and January 15.', 'Products you buy only to film, and equipment, are normally costs you can deduct. If you also use them yourself, only part counts. Keep receipts, and write down what you resold and for how much.', 'Products you get for free count as income, at their normal price on the day they arrive. So does a discount you get in return for a video. Note both.', 'Ask a tax adviser in your first year. This is general information.')),
      more('Where the amounts come from',
        h('p', `For each product the app multiplies: buyers last month, adjusted for the season; the chance that your video gets a spot; the share of buyers who watch it; what’s left after returns; the price; and the commission. No video is credited with more than ${ASSUMPTIONS.maxUnits.likely} sales a month, because even creators with top products rarely see more.`),
        h('p', 'Amazon doesn’t publish the chance of a spot or the share of buyers who watch. Both are estimates. With them, a library filmed from the better half of this list earns about what one experienced creator has reported. You start at half of that, because beginners report much less per video. Once 20 of your videos have been live for two months and you’ve entered what they earned, your results start to count, and more with each new video. Until then, trust the order of the list more than the dollar amounts.'),
        h('p', `The app assumes that a video earns 13% less each month. That’s an estimate too: what we found ranges from 25% to 89% less after a year. A product counts as worth buying when it should pay for itself within ${ASSUMPTIONS.payback} months. Profits are counted over the first year, with a campaign bonus for ${ASSUMPTIONS.campaignMonths} months.`),
        ul(`Creator spots were counted on ${count(data.summary.pages)} product pages on ${shortDate(data.summary.date)}.`, 'Seasons come from US searches on Google Trends, 2022 to 2025.', `What you pay includes ${percent(ASSUMPTIONS.salesTax, 1)} sales tax, the US average. Until you change it, reselling is assumed to bring back ${percent(ASSUMPTIONS.resale)} of the price. That’s a guess: well-known brands often bring more, unknown ones less. Once you can join campaigns, you can enter your own figure under Your picks, next to your budget. Things few people buy used, such as mattresses and beard trimmers, count as worth nothing afterward.`, 'The list was filtered once, when it was made, to leave out products that buyers rate poorly. Amazon doesn’t allow its ratings to be shown elsewhere, so look at them on the product page.')),
      more('This app, Amazon and your data',
        ul('Your lists are private to you. Nothing you save here is sent to Amazon.',
          'The app never asks for your Amazon password and doesn’t connect to your Associates account.',
          'Live checks are off until you turn them on. They read public product pages through your own account at Firecrawl, a paid service. The program’s policies don’t allow automated collection, so your Associates account could be at risk. The first list was made the same way. You can also look at the pages yourself and type in the numbers.',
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
      s('https://www.amazon.com/b?ie=UTF8&node=21423477011', 'Rules for videos'),
      s('https://www.amazon.com/b?ie=UTF8&node=51812349011', 'Questions and answers for creators'),
      s('https://www.amazon.com/b?ie=UTF8&node=119652930011', 'Levels and what opens campaigns'),
      s('https://m.media-amazon.com/images/G/01/Associates/Marketing/Amazon_Creator_Connections_Getting_Started_Guide.pdf', 'Creator Connections for creators, with free samples'),
      s('https://advertising.amazon.com/help/GPARAL6JVGFEJKG2', 'Creator Connections for brands'),
      s('https://www.amazon.com/gp/help/customer/display.html?nodeId=GLHXEX85MENUE4XF', 'What’s forbidden in customer reviews'),
      s('https://www.amazon.com/gp/help/customer/display.html?nodeId=GKM69DUUYKQWKWX7', 'Returning things'),
      s('https://www.ftc.gov/business-guidance/resources/disclosures-101-social-media-influencers', 'FTC: saying that you’re paid'),
      s('https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking', 'FTC: free, borrowed and discounted products'),
      s('https://www.irs.gov/faqs/estimated-tax', 'IRS: paying tax during the year'),
      s('https://www.cpsc.gov/Recalls', 'Recalled products')),
    h('h3', 'Creators’ own numbers'),
    h('ul',
      s('https://aliencpa.com/case-studies/amazon-influencer-program-income-case', 'The full-time creator behind the $27,694 month'),
      s('https://www.youtube.com/watch?v=ArqVu4dDssg', 'Survey of 106 creators, June 2025'),
      s('https://www.modliflex.com/blog/amazon-influencer-program', 'A newcomer’s first three months in 2026'),
      s('https://carouselscout.com/blog/amazon-video-carousel-study', 'Study of free spots on 911 products'),
      s('https://oinkforinfluencers.com/amazon-influencer-data-study-what-actually-ranks/', 'Study of which videos get the first spots'),
      s('https://oinkforinfluencers.com/creator-connections-day-8-campaign-window/', 'When campaigns fill up'),
      s('https://oinkforinfluencers.com/creator-connections-tough-love-real-numbers/', 'How often brands send free products')),
  ];
}
