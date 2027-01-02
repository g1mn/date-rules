# date-rules

`date-rules.js` checks a deadline against the page it comes from and tells you if the page's own words prove it. You give it the text of the page, a date and the sentence it was read from. It answers `proven`, `day` (the day is proven, the page gives no hour with a time zone) or `held`, which means not confirmed, with the reason.

It is the check inside [Cite the Date](https://cite-the-date.pages.dev/), a site that shows the deadlines in a call for papers, each with the sentence that proves it.

[![On Cite the Date, a click on a deadline marks the sentence on the page that proves it](cite-the-date.webp)](https://cite-the-date.pages.dev/)

It is one JavaScript file with no dependencies. It runs in a browser and in Node, and it makes no network calls and asks no model. That makes it a good last step after a language model has read a page: the model proposes, the rules look again.

```js
import { judge, preparePage } from "./date-rules.js";

const page = preparePage({
  url: "https://conf.example/cfp",
  title: "Harbor Systems 2027",
  text: "Harbor Systems 2027\nFull papers are due on March 19, 2027, 23:59 AoE.",
  headings: [{ level: 1, text: "Harbor Systems 2027", line: 0 }],
});

const claim = { url: page.url, label: "Full paper", date: "2027-03-19", quote: "Full papers are due on March 19, 2027, 23:59 AoE." };
judge(claim, [page], Date.now());
// { status: "proven", date: "2027-03-19", weekday: "Friday", time: "23:59", zone: "AoE", start_utc: "2027-03-20T11:59:00Z", ... }

judge({ ...claim, date: "2027-03-12", quote: "Full papers are due on March 12, 2027." }, [page], Date.now());
// { status: "held", reason: "quote_not_on_page", message: "The quoted sentence is not on the page. The page says: ...", ... }
```

## What it does not confirm

- a sentence that is not on the page, or a date that is not in the sentence
- February 30, or a Monday that is a Friday
- a time zone that means two places, such as IST, or two zones that disagree
- a date an extension has replaced
- two dates for one deadline, on one page or on several
- a date that has passed

If a model has already copied the hour and the zone from the page, `momentOf({ year, month, day }, "17:00", "CET", Date.now())` gives the moment in UTC, or the reason there is none. Whether those words are on the page is for the caller to check.

`HELD_REASONS` lists every reason. `page.rows` holds every line of the page with a date, and `judgeRow()` gives the verdict on one of them.

## Run the tests

Node 22 or later, nothing to install:

```
node --test
```

## Limits

It reads dates written in English, in numbers or in Korean, and it does not turn HTML into text for you.

On Cite the Date an HTML reader also passes which lines share a table or a card (`tables`, `blocks` and the `end` of a heading). They are optional. Without them, some dates in tables and cards get no name or a different answer. The tests that need that reader are not in this repository.

## License

MIT
