// The message that asks a brand for a free product. It offers an honest video, never a review: Amazon forbids
// reviews in return for products.

import { nameFor } from './brief.js';

// `accepted`: it goes out in Creator Connections, to a brand whose campaign you've accepted
export function askMessage(s, { video, accepted } = {}) {
  const product = `${nameFor(s)} (${s.asin})`;
  return [
    accepted ? `Hi, I’ve accepted your campaign for the ${product}. I make short videos that Amazon can show on its product pages, and I’d like to show yours in everyday use.`
      : `Hi, I make short videos that Amazon can show on its product pages. I’d like to show your ${product} in everyday use.`,
    'Could you send me one for free, or lend me one? I’d say in the video that it came from you, give my honest opinion and let you know when it’s online.',
    video ? `Here’s one of my videos: ${video}` : null,
    'If that’s not possible, no problem. Thanks for reading.',
  ].filter(Boolean).join('\n\n');
}

// Amazon allows affiliate links in a message only when someone asked for one. So everything that marks the link as
// yours is taken out. A short link can't be cleaned, because it hides where it leads: null.
const SHORT = /^(www\.)?(a\.co|amzn\.(to|com)|amzlink\.to|bit\.ly|tinyurl\.com|geni\.us|urlgeni\.us)$/i;
const YOURS = /^(tag|ascsubtag|linkcode|linkid|camp|creative|creativeasin|ref_?)$/i;
export function plainLink(text) {
  const typed = String(text || '').trim();
  let url;
  try { url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`); } catch { return null; }
  if (!url.hostname.includes('.') || SHORT.test(url.hostname)) return null;
  for (const key of [...url.searchParams.keys()]) if (YOURS.test(key)) url.searchParams.delete(key);
  url.pathname = url.pathname.replace(/\/ref=[^/]*$/, '');
  return url.href;
}
