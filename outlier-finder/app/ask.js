// Asking a brand for a free product. Creator Connections lets you message a brand once you've accepted
// its campaign, and brands decide for themselves whether they send anything.

import { h, field, money, copyButton } from './ui.js';
import * as store from './store.js';
import { nameFor } from '../engine/brief.js';

export const askMessage = (s, video = store.prefs().myVideo) => [
  `Hi! I’ve accepted your campaign for the ${nameFor(s)} (${s.asin}).`,
  'I film short, honest videos for Amazon product pages, and this page still has room for one.',
  'Would you send me a sample? I’ll use it and show how it works.',
  video ? `\nHere’s one of my videos: ${video}` : null,
  '\nThank you!',
].filter(Boolean).join(' ').replace(/ \n/g, '\n');

// `campaign`: the one you've accepted for it, as scoreCampaign() returns it
export function askBrand(s, campaign) {
  const text = h('blockquote', askMessage(s));
  const link = h('input', { type: 'url', id: 'my-video', inputmode: 'url', placeholder: 'https://www.amazon.com/vdp/…', value: store.prefs().myVideo || '',
    oninput: () => { text.textContent = askMessage(s, link.value.trim()); },
    onchange: () => store.setPrefs({ myVideo: link.value.trim() || null }) });
  return [
    h('p', `If it costs you nothing, a video of it should bring in about ${money(campaign?.earn.likely ?? s.ifFree)} in its first year${campaign ? '' : ' with a 10% campaign'}.`),
    h('p', campaign ? 'Tap the message icon at the top right of Creator Connections, next to “Help”, and send the brand this:'
      : 'Accept the brand’s campaign first. Then you can send it a message: tap the icon at the top right of Creator Connections, next to “Help”.'),
    text,
    field('Link to one of your videos', link, 'It’s added to the message, and saved for the next one.'),
    copyButton(() => text.textContent, 'Copy message'),
    h('p.small', 'Not every brand answers. If you take a sample, use it in every video for that campaign, and say in the video that you got it for free.'),
  ];
}
