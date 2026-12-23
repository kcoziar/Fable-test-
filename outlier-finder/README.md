# Outlier finder

A private web app that finds Amazon products worth filming for the Amazon Influencer Program. It looks for the rare ones that sell well, pay enough and still have a free creator spot beside the product photos.

It's written for someone who is just starting. You don't need to know any of the terms, and the Guide screen explains each step.

## The screens

| Screen | What it does |
|---|---|
| Picks | Products in the best order for where you are now: not approved yet, approved, or able to join campaigns. Enter a budget and it chooses what to buy. A second list shows what’s only worth filming if the brand sends it to you for free |
| Find | Checks new products live, reads your Amazon order history to show what you already own, or takes numbers you type in |
| Campaigns | Paste Creator Connections campaigns and see which ones deserve a video, after the cost of the product. If you'd buy it used, enter what it costs you. There’s also a message that asks the brand for a free one |
| Videos | Follows each video from idea to earnings, reads Amazon's earnings report, and adjusts the estimates to your own results |
| Plan | Shows what your number of videos a week could bring in, month by month, at three levels |
| Guide | How the program works, what gets videos rejected, what to film when, tax basics and sources |

Every product opens a panel with its numbers, the room left for your video, warnings and a filming plan.

## What the first count found

On December 23, 2026, 1,718 product pages were checked for a free creator spot:

| Where the products came from | With a free spot |
|---|---|
| Best-seller lists | 9 of 528 (2%) |
| Searches for fast sellers that are less well known | 169 of 539 (31%) |
| Hot New Releases lists | 301 of 651 (46%) |

So the best sellers are the wrong place to look, and new releases the right one.

## How far to trust the numbers

- **The order is worth more than the dollars.** Nobody publishes what share of a product's buyers one video gets. That share is an estimate. With it, a library filmed from the better half of the list earns about what one well-documented creator reports.
- **Beginners count as half.** That’s a judgment: the few published beginner numbers come to between a fifth and three fifths of that creator’s income per video. Once 20 of your videos have been live for two months and you’ve entered what they earned, your results start to count, and more with each new video.
- **Amounts are averages.** Most videos earn less and a few earn far more.
- **Nothing here is a promise.** [docs/research.md](docs/research.md) has every source, what is measured, what is a guess and what nobody knows.

## Amazon's rules, and one risk that is yours to judge

- The app never signs in to Amazon, never clicks links and never asks for an Associates tag.
- It uses plain arithmetic. It sends no product or earnings data to an AI service, because Amazon forbids that.
- It shows no star ratings or reviews. `cli/build-data.mjs` uses ratings once, to leave poorly rated products out, and doesn’t keep them.
- **Live checks are automated, and the program's policies don't allow automated collection.** They're off until you turn them on. You can also look at pages yourself and type in the numbers.
- Keep the page private. Amazon has separate rules for sites that show its prices.

## The product list is not in this repository

This repository is public and product listings belong to Amazon, so the list stays with the private page. Git ignores `app/data/`. Without it the app shows an error, and the tests that need it are skipped.

To work on the app, copy the three files in `app/data/` from the private page.

## Files

| Folder | What's in it |
|---|---|
| `index.html`, `app/` | The page. One file per screen, no build step and no libraries |
| `engine/` | The rules, shared by the page and the command line: reading product pages and earnings reports, seasons, commission rates, scores, budgets, campaigns, the plan and the filming plans |
| `cli/` | Turns saved product pages into the list the app loads |
| `data/` | The searches used for the first list, and how demand moves through the year (worked out from Google Trends) |
| `docs/` | The evidence |
| `test/` | Tests for the rules, and browser tests for every screen |

The numbers behind every estimate are at the top of `engine/score.js` (`ASSUMPTIONS`) and `engine/plan.js` (`LEVELS`, `FADE`). Commission rates are in `engine/rates.js`. Change them there and everything follows.

## Commands

Node 22 or later. There is nothing to install.

```sh
node --test test/*.test.mjs      # all tests; the browser ones need Playwright
python3 -m http.server 8000      # then open http://localhost:8000
```

Outside claude.ai your lists are kept in the browser, and live checks are off.

To rebuild the list from saved pages:

```sh
node cli/ingest.mjs pages.jsonl checked.jsonl               # one product page a line -> what matters on it
node cli/build-data.mjs checked.jsonl cards.json 2026-12-23 # -> app/data/
```

`pages.jsonl` is a Firecrawl job export with the raw HTML of each page. The header of `cli/build-data.mjs` describes `cards.json`.
