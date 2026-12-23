// Asking a brand for a free product. Each brand decides for itself. In Creator Connections you can message it once
// you've accepted its campaign. Before you can join campaigns there's the contact form on its website.

import { h, field, money, copyButton } from './ui.js';
import * as store from './store.js';
import { askMessage, plainLink } from '../engine/message.js';
import { scoreCampaign } from '../engine/campaigns.js';

const HINT = 'It’s added to the message and saved for the next one. Your Store ID is left out, because Amazon doesn’t allow affiliate links in messages nobody asked for.';

// The campaign you've marked as accepted for it, while it still pays
function acceptedFor(s) {
  const saved = store.get('campaigns', s.asin); const c = saved?.accepted && scoreCampaign({ asin: s.asin, ...saved }, s);
  return c?.earn && c.verdict !== 'skip' ? c : null;
}

// `campaign`: the one you've accepted for it, as scoreCampaign() returns it
export function askBrand(s, campaign = acceptedFor(s)) {
  const accepted = Boolean(campaign); // otherwise the message would claim something untrue
  const text = h('blockquote');
  const link = h('input', { type: 'url', id: 'my-video', inputmode: 'url', placeholder: 'https://www.amazon.com/vdp/…', value: store.prefs().myVideo || '',
    oninput: () => write(), onchange: () => store.setPrefs({ myVideo: plainLink(link.value) }) });
  const box = field('Link to one of your videos', link, HINT);
  function write() {
    const video = plainLink(link.value);
    text.textContent = askMessage(s, { video, accepted });
    box.querySelector('small').textContent = link.value.trim() && !video ? 'This link is short or not complete. Open the video and copy the full address from your browser.' : HINT;
  }
  write();
  return [
    h('p', `If it costs you nothing, a video of it should bring in about ${money(campaign?.earn.likely ?? s.ifFree)} in its first year${campaign ? '' : ` with a 10% campaign, and about ${money(s.gain.base + s.cost)} without one`}.`),
    h('p', 'Most brands say no or don’t answer. Two experienced creators get 5 to 10 products for every 100 messages, so expect fewer at first. Keep filming other things while you wait.'),
    h('p', campaign ? 'Tap the message icon at the top right of Creator Connections, next to “Help”. Then tap the pencil, choose the brand and send it this:'
      : store.prefs().stage === 'campaigns' ? 'If the brand has a campaign for it, accept that first. You can’t leave it again, but there’s no penalty if you never post a video. Then tap the message icon at the top right of Creator Connections, next to “Help”, tap the pencil and choose the brand. If there’s no campaign, use the contact form on the brand’s website. Send this:'
        : 'You can ask before you’re able to join campaigns. Amazon lets creators write to makers directly, so send this through the contact form on the brand’s website:'),
    text,
    box,
    copyButton(() => text.textContent, 'Copy message'),
    h('details', h('summary', 'If the brand says yes'), h('ul',
      h('li', 'Give it only your name and address. If Amazon shows a notice when you send them, tap “Continue” and then “Send” again. Never pay anything, and never share phone, card or bank numbers.'),
      h('li', 'If it lends you one, agree in writing how long you can keep it and who pays for sending it back and for any damage.'),
      h('li', 'Promise an honest video, not praise, and never a customer review. Amazon can close your account for reviews in return for products.'),
      campaign ? h('li', 'Under Campaigns, choose “Edit” for it and tick “I have this product”. Then the app no longer tells you to ask or buy.') : null,
      h('li', 'Film it soon, while there are free spots. If you’ve accepted its campaign, use that exact item in every video for it.'),
      h('li', 'Near the start of the video, say which brand gave or lent it to you and that you earn a commission. Show the word “Ad”.'),
      h('li', 'If you can keep it, note its price on Amazon on the day it arrives. That amount counts as income, and the tax on it can be about a quarter of the price. If that’s too much for you, ask to borrow it instead.'))),
  ];
}
