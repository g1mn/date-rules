import test from "node:test";
import assert from "node:assert/strict";
import { findDates, isDeadline, judge, judgeRow, momentOf, partsOf, preparePage, unitsOf, withoutInitials } from "./date-rules.js";

// Enough HTML for the made-up pages below: blocks become lines, cells are split by " | ", headings keep their line.
// Any reader will do, as long as it gives preparePage() a title, the text and the headings with their line numbers.
function readHtml(source) {
  const title = /<title>(.*?)<\/title>/.exec(source)?.[1] ?? "", headings = [], lines = [];
  const text = source.replace(/<head>.*?<\/head>|<del>.*?<\/del>/gs, "").replace(/<t[dh]\b[^>]*>/g, " | ").replace(/<h([1-6])[^>]*>/g, "\n\0$1")
    .replace(/<\/?(?:p|div|section|ul|ol|li|dl|dt|dd|table|tbody|thead|tr|br|h[1-6]|body|html|!doctype)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&");
  for (const raw of text.split("\n")) {
    const level = /^\0([1-6])/.exec(raw)?.[1], line = raw.replace(/^\0[1-6]/, "").replace(/\s+/g, " ").replace(/^[\s|]+|[\s|]+$/g, "");
    if (!line) continue;
    if (level) headings.push({ level: Number(level), text: line, line: lines.length });
    lines.push(line);
  }
  return { title, text: lines.join("\n"), headings };
}

const NOW = Date.parse("2026-12-23T00:00:00Z");
const html = (body, title = "Harbor Systems 2027") => `<!doctype html><html><head><title>${title}</title></head><body><h1>${title}</h1>${body}</body></html>`;
const pageAt = (url, source) => preparePage({ url, ...readHtml(source, url) });
const page = (body, title, url = "https://a.example/cfp") => pageAt(url, html(body, title));
const check = (p, date, quote, label = "Full paper", more = []) => judge({ url: p.url, label, date, quote }, [p, ...more], NOW);
const line = (s, date, label) => check(page(`<p>${s}</p>`), date, s, label);
const every = (p, date, quote, label = "deadline 4") => p.rows.filter((r) => p.units[r.i] === quote.trim()).map((r) => judgeRow(r, p, [p], NOW, { label }));
const shown = (p) => p.rows.map((r) => ({ unit: p.units[r.i], ...judgeRow(r, p, [p], NOW, { label: "", deadline: true }) }));

test("a sentence on the page proves its date, and AoE is UTC-12", () => {
  const v = line("Full papers are due March 19, 2027, 23:59 AoE.", "2027-03-19");
  assert.equal(v.status, "proven");
  assert.equal(v.start_utc, "2027-03-20T11:59:00Z");
  assert.equal(v.weekday, "Friday");
  assert.equal(v.event, "Harbor Systems 2027");
});

test("a quote that is not on the page proves nothing", () => {
  const p = page("<p>Full papers are due March 19, 2027, 23:59 AoE.</p>");
  assert.equal(check(p, "2027-03-20", "Full papers are due March 20, 2027, 23:59 AoE.").reason, "quote_not_on_page");
  assert.match(check(p, "2027-03-20", "Full papers are due March 20, 2027, 23:59 AoE.").message, /The page says: "Full papers are due March 19, 2027, 23:59 AoE\."$/);
  const two = page("<p>Papers are due March 19, 2027, 23:59 AoE.</p><p>Short papers are due April 2, 2027, 23:59 AoE.</p>");
  assert.doesNotMatch(check(two, "2027-03-20", "Papers are due March 20, 2027, 23:59 AoE.").message, /The page says/, "it never picks one of two");
  assert.equal(check(p, "2027-03-19", "full papers are due march 19, 2027, 23:59 aoe.").reason, "quote_not_on_page");
  assert.equal(check(p, "2027-03-20", "Full papers are due March 19, 2027, 23:59 AoE.").reason, "date_not_in_quote");
  assert.equal(check(p, "", "Full papers are due March 19, 2027, 23:59 AoE.").reason, "date_not_in_quote");
  assert.equal(check(p, "2027-03-19", "19").reason, "quote_too_short");
  assert.equal(check(p, "2027-03-19", "Full papers are due").status, "proven", "a short quote is judged on its whole sentence");
  assert.equal(judge({ url: "https://b.example/", label: "x", date: "2027-03-19", quote: "Full papers are due" }, [p], NOW).reason, "page_not_read");
});

test("held, one reason for each problem", () => {
  const cases = [
    ["Travel grants close February 30, 2027, 23:59 AoE.", "2027-02-30", "impossible_date"],
    ["Travel grants close February 30, 2027, 23:59 AoE.", "2027-02-28", "impossible_date"],
    ["Papers are due February 29, 2027, 23:59 AoE.", "2027-02-29", "impossible_date"],
    ["Papers are due 2027-13-01 23:59 UTC.", "2027-13-01", "impossible_date"],
    ["Papers are due March 19, 2027, 17:00 IST.", "2027-03-19", "unclear_zone"],
    ["Papers are due March 19, 2027, 17:00 PST (UTC+9).", "2027-03-19", "zones_disagree"],
    ["Papers were due March 19, 2026, 23:59 AoE.", "2026-03-19", "already_past"],
    ["Papers are due March 19, 2031, 23:59 AoE.", "2031-03-19", "too_far"],
    ["Papers are due March 19, 23:59 AoE.", "2027-03-19", "year_missing"],
    ["Papers are due 03/04/2027, 23:59 AoE.", "2027-03-04", "unclear_format"],
    ["Papers are due Monday, March 19, 2027, 23:59 AoE.", "2027-03-19", "weekday_mismatch"],
    ["Papers are due March 19, 2027 at midnight UTC.", "2027-03-19", "unclear_time"],
    ["Papers are due March 19, 2027, 25:00 UTC.", "2027-03-19", "impossible_time"],
    ["Papers are due March 19, 2027, 17:00 UTC or 18:00 UTC.", "2027-03-19", "several_times"],
    ["The talks run September 7-9, 2027 UTC.", "2027-09-07", "date_range"],
    ["Tue 27 - Fri 30 Apr 2027 | Author response", "2027-04-30", "date_range"],
    ["Abstracts are due March 5, 2027 and papers March 19, 2027, 23:59 AoE.", "2027-03-19", "several_dates"],
    ["Papers are due next Friday, 23:59 AoE.", "2027-01-01", "no_date_in_quote"],
  ];
  for (const [s, date, reason] of cases) assert.equal(line(s, date).reason, reason, s);
  assert.equal(line("Notification to authors: May 14, 2027, 23:59 AoE.", "2027-05-14", "Full paper submission").reason, "label_mismatch");
});

test("a day with no time zone is its own kind, and nothing is filled in", () => {
  const v = line("Papers are due March 19, 2027.", "2027-03-19");
  assert.equal(v.status, "day");
  assert.equal(v.date, "2027-03-19");
  for (const key of ["time", "zone", "start_utc"]) assert.ok(!(key in v), key);
  assert.equal(line("Papers are due March 19, 2027, 17:00.", "2027-03-19").time, "17:00", "the page's own hour is kept");
  assert.equal(line("Papers are due March 19, 2027.", "2027-03-20").reason, "date_not_in_quote");
  assert.equal(line("Papers were due March 19, 2026.", "2026-03-19").reason, "already_past");
  assert.equal(line("Papers are due Monday, March 19, 2027.", "2027-03-19").reason, "weekday_mismatch");
});

test("two tracks of one table are two deadlines, two dates for one track are a conflict", () => {
  const table = (...rows) => page(`<table>${rows.map((r) => `<tr>${r.split(" | ").map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table><p>All times are AoE.</p>`);
  const status = (p, date, quote) => { const v = judge({ url: p.url, label: quote.replace(/\d+ \w+ \d{4}/, ""), date, quote }, [p], NOW); return v.status === "held" ? v.reason : v.status; };
  const head = "When | Track | What", tracks = ["12 Mar 2027 | Research | Abstract submission", "19 Mar 2027 | Research | Paper submission", "15 Jan 2027 | Workshops and Tutorials | Proposals submission", "8 May 2027 | Workshops and Tutorials | Abstract submission", "14 May 2027 | Workshops and Tutorials | Paper submission"];
  const good = table(head, ...tracks);
  for (const [d, q] of [["2027-03-12", tracks[0]], ["2027-03-19", tracks[1]], ["2027-01-15", tracks[2]], ["2027-05-08", tracks[3]], ["2027-05-14", tracks[4]]]) assert.equal(status(good, d, q), "proven", q);
  const clash = table(head, ...tracks, "26 Mar 2027 | Research | Paper submission");
  assert.equal(status(clash, "2027-03-19", tracks[1]), "sources_disagree");
  for (const [a, b] of [["23:59 AoE", "17:00 UTC"], ["old", "new"], ["Original", "Updated"], ["Monday", "Friday"], ["AoE", "UTC"]]) {
    const rows = [`Paper submission | 19 Mar 2027 | ${a}`, `Paper submission | 26 Mar 2027 | ${b}`, `Abstract submission | 12 Mar 2027 | ${a}`, `Abstract submission | 13 Mar 2027 | ${b}`];
    for (const top of ["What | When | Note", "What | When | Status", "What | When | Day"]) assert.notEqual(status(table(top, ...rows), "2027-03-19", rows[0]), "proven", `${a} and ${b} are not tracks`);
  }
});

test("another track's page does not hold this track's date, and the same track's page does", () => {
  const rows = ["When | Track | What", "Fri 26 Feb 2027 | Research Papers | Paper Submission", "Wed 28 Apr 2027 | Registered Reports | Paper submission"];
  const dates = page(`<table>${rows.map((r) => `<tr>${r.split(" | ").map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table><p>All times are AoE.</p>`, "Harbor Systems 2027");
  const at = (path, title, body) => page(body, title, `https://a.example/${path}`);
  const reports = at("rr", "Harbor Systems 2027 - Registered Reports", "<p>Paper submission deadline: April 28, 2027, AoE.</p>");
  const papers = (day) => at("papers", "Harbor Systems 2027 - Research Papers", `<p>Paper submission deadline: ${day}, 2027, AoE.</p>`);
  const of = (p, date, quote, ...more) => { const v = check(p, date, quote, "Full paper", more); return v.reason || v.status; };
  assert.equal(of(dates, "2027-02-26", rows[1], reports), "proven");
  assert.equal(of(dates, "2027-04-28", rows[2], reports, papers("February 26")), "proven");
  assert.equal(of(papers("February 26"), "2027-02-26", "Paper submission deadline: February 26, 2027", dates, reports), "proven");
  assert.equal(of(dates, "2027-02-26", rows[1], papers("March 5"), reports), "sources_disagree", "the same track on two pages still holds");
  assert.equal(of(papers("March 5"), "2027-03-05", "Paper submission deadline: March 5, 2027", dates), "sources_disagree");
  assert.equal(of(dates, "2027-02-26", rows[1], at("cfp", "Harbor Systems 2027 - Call", "<p>Paper submission deadline: March 5, 2027, AoE.</p>")), "sources_disagree", "a page that names no track may mean any");
  assert.equal(of(papers("February 26"), "2027-02-26", "Paper submission deadline: February 26, 2027", reports), "sources_disagree", "no table lists the tracks, so nothing is assumed");
  const loose = at("rr", "Harbor Systems 2027 with registered reports", "<p>Paper submission deadline: April 28, 2027, AoE.</p>");
  assert.equal(of(dates, "2027-02-26", rows[1], loose), "sources_disagree", "a name inside a longer title is no track");
  const both = at("rr", "Harbor Systems 2027 - Registered Reports", "<p>Research Papers, paper submission deadline: March 5, 2027, AoE.</p>");
  assert.equal(of(dates, "2027-02-26", rows[1], both), "sources_disagree", "a line that names the other track is not about this page's own");
});

test("written forms and zones", () => {
  const cases = [
    ["Papers: 19 March 2027, 11:59 p.m. PST", "2027-03-19", "2027-03-20T07:59:00Z"],
    ["Papers due 2027-07-02 17:00 CEST", "2027-07-02", "2027-07-02T15:00:00Z"],
    ["Papers due 31/03/2027 23:59 UTC", "2027-03-31", "2027-03-31T23:59:00Z"],
    ["Papers due Jul. 2, 2027, 5 pm ET", "2027-07-02", "2027-07-02T21:00:00Z"],
    ["Papers due Jan. 29, 2027, 5 pm Eastern Time", "2027-01-29", "2027-01-29T22:00:00Z"],
    ["Papers due March 19, 2027, 24:00 UTC", "2027-03-19", "2027-03-20T00:00:00Z"],
    ["Papers due March 19, 2027, noon UTC+05:30", "2027-03-19", "2027-03-19T06:30:00Z"],
    ["Papers due March 19, 2027, 23:59 Anywhere on Earth (UTC-12)", "2027-03-19", "2027-03-20T11:59:00Z"],
    ["\ub17c\ubb38 \uc81c\ucd9c papers 2027\ub144 3\uc6d4 19\uc77c 18:00 KST", "2027-03-19", "2027-03-19T09:00:00Z"],
    ["The paper deadline was extended from March 5, 2027 to March 19, 2027, 23:59 AoE.", "2027-03-19", "2027-03-20T11:59:00Z"],
  ];
  for (const [s, date, start] of cases) { const v = line(s, date); assert.equal(v.start_utc, start, `${s} ${v.reason}`); }
  assert.equal(line("The paper deadline was extended from March 5, 2027 to March 19, 2027, 23:59 AoE.", "2027-03-05").reason, "date_not_in_quote");
  assert.equal(findDates("In 2027 may 3 authors attend March 2027 events").dates.length, 0);
});

test("a page-wide zone line counts, and end of day is marked as assumed", () => {
  const p = page("<p>Papers are due March 19, 2027.</p><p>All deadlines are 23:59 AoE.</p>");
  const v = check(p, "2027-03-19", "Papers are due March 19, 2027.");
  assert.equal(v.start_utc, "2027-03-20T11:59:00Z");
  assert.equal(v.zone_quote, "All deadlines are 23:59 AoE.");
  assert.equal(v.time_assumed, false);
  assert.equal(line("Papers are due March 19, 2027 (AoE).", "2027-03-19").time_assumed, true);
  const two = page("<p>Papers are due March 19, 2027.</p><p>All deadlines are 23:59 AoE.</p><p>Submission times are UTC.</p>");
  assert.equal(check(two, "2027-03-19", "Papers are due March 19, 2027.").reason, "zones_disagree");
});

test("a page's rule for deadlines gives no hour to a day that is not one", () => {
  const on = (note, s, date, label = s.replace(/\w+ \d+, 2027/, "")) => { const p = page(`<p>${s}</p><p>${note}</p>`); return check(p, date, s, label); };
  const DEADLINES = "All deadlines are 23:59 AoE.";
  for (const [s, date] of [["We send decisions to all authors on May 14, 2027.", "2027-05-14"], ["Acceptance notification: May 14, 2027", "2027-05-14"], ["Paper acceptances announced: May 14, 2027", "2027-05-14"], ["Submissions open January 5, 2027.", "2027-01-05"],
    ["Main conference: September 7, 2027", "2027-09-07"], ["Poster session: September 8, 2027", "2027-09-08"], ["Tutorials: September 6, 2027", "2027-09-06"], ["Registration desk: September 6, 2027", "2027-09-06"], ["Reviews released: May 1, 2027", "2027-05-01"]]) {
    const v = on(DEADLINES, s, date);
    assert.equal(v.status, "day", s);
    assert.match(v.message, /for its deadlines, not for this date/, s);
    for (const key of ["time", "zone", "start_utc", "zone_quote"]) assert.ok(!(key in v), `${s} ${key}`);
    assert.equal(on("All dates are 23:59 AoE.", s, date).status, "proven", `a rule for all dates covers it: ${s}`);
    const bare = on("All dates are AoE.", s, date);
    assert.equal(bare.status, "day", `no hour on the page: ${s}`);
    assert.match(bare.message, /no time for this day/);
  }
  for (const [s, date] of [["Papers are due March 19, 2027.", "2027-03-19"], ["Paper | March 19, 2027", "2027-03-19"], ["Camera-ready: June 11, 2027", "2027-06-11"], ["Poster submission: April 9, 2027", "2027-04-09"], ["Author registration closes June 18, 2027.", "2027-06-18"], ["Applications for travel grants close on April 30, 2027.", "2027-04-30"]]) {
    for (const note of [DEADLINES, "Unless noted, every deadline is at 23:59 Anywhere on Earth.", "All dates and times are 23:59 AoE."]) assert.equal(on(note, s, date).status, "proven", `${s} ${note}`);
  }
  for (const note of ["Submission deadlines are 23:59 AoE.", "All submission dates and times are 23:59 AoE."]) {
    assert.equal(on(note, "Papers are due March 19, 2027.", "2027-03-19").status, "proven", note);
    for (const s of ["Author registration closes June 18, 2027.", "Applications for travel grants close on June 18, 2027."]) assert.equal(on(note, s, "2027-06-18").status, "day", `${note} ${s}`);
  }
  const own = on(DEADLINES, "Decisions are sent on May 14, 2027 at 17:00 CEST.", "2027-05-14");
  assert.equal(own.start_utc, "2027-05-14T15:00:00Z", "the sentence's own hour stays");
  const both = page(`<p>Decisions are sent on May 14, 2027.</p><p>Notification: May 14, 2027, 17:00 UTC.</p><p>${DEADLINES}</p>`);
  assert.equal(check(both, "2027-05-14", "Decisions are sent on May 14, 2027.", "Decisions").time, "17:00", "the hour of the same thing on another line");
});

test("sources that disagree hold each other", () => {
  const same = page("<p>Paper submission: April 4, 2027, 23:59 UTC.</p><p>Paper submission: April 11, 2027, 23:59 UTC.</p>");
  for (const [d, q] of [["2027-04-04", "Paper submission: April 4, 2027"], ["2027-04-11", "Paper submission: April 11, 2027"]]) assert.equal(check(same, d, q).reason, "sources_disagree");
  const clock = page("<table><tr><td>Paper submission</td><td>April 9, 2027, 23:59 AoE</td></tr></table><p>Papers are due April 9, 2027 at 11:59 PM PST.</p>");
  assert.equal(check(clock, "2027-04-09", "Paper submission | April 9, 2027, 23:59 AoE").reason, "sources_disagree");
  const main = page("<p>Paper submission deadline: April 3, 2027, 23:59 UTC.</p>", "Dune Systems Conference 2027", "https://a.example/");
  const seoul = page("<p>Paper submission deadline: April 2, 2027, 18:00 KST.</p>", "Dune Systems Conference 2027, Seoul chapter", "https://b.example/");
  const other = page("<p>Paper submission deadline: April 1, 2027, 23:59 UTC.</p>", "Birch Workshop 2027", "https://c.example/");
  const v = check(main, "2027-04-03", "Paper submission deadline: April 3, 2027", "Paper", [seoul, other]);
  assert.equal(v.reason, "sources_disagree");
  assert.equal(v.other.url, "https://b.example/");
  assert.equal(check(main, "2027-04-03", "Paper submission deadline: April 3, 2027", "Paper", [other]).status, "proven", "another event does not count");
  const actually = page("<p>Paper submission deadline: April 15, 2027, 23:59 AoE.</p><p>The deadline is actually May 1, 2027.</p>");
  assert.equal(check(actually, "2027-04-15", "Paper submission deadline: April 15, 2027").reason, "sources_disagree");
  const last = page("<p>Paper submission deadline: April 15, 2027, 23:59 AoE.</p><p>Last year the paper deadline was April 10, 2026.</p>");
  assert.equal(check(last, "2027-04-15", "Paper submission deadline: April 15, 2027").status, "proven");
});

test("a revised paper after the decisions is a later step, a revised schedule is a conflict", () => {
  const steps = ["Paper Submissions: February 17, 2027", "Notification of acceptance: April 15, 2027", "Revised Submission: May 13, 2027", "Final Notification: June 17, 2027"];
  const days = ["2027-02-17", "2027-04-15", "2027-05-13", "2027-06-17"];
  const of = (lines, i, label) => { const p = page(`<p>Important Dates (AoE)</p>${lines.map((l) => `<p>${l}</p>`).join("")}`); const v = check(p, days[i], lines[i], label); return v.reason || v.status; };
  steps.forEach((s, i) => assert.equal(of(steps, i, i % 2 ? "Notification" : "Paper"), i % 2 ? "day" : "proven", s));
  const without = (i) => steps.map((s, j) => (j === i ? "The venue is Limassol." : s));
  assert.equal(of(without(2).map((s) => s.replace("Final ", "")), 1, "Notification"), "sources_disagree", "nothing happens between the two notifications");
  assert.equal(of(without(2), 1, "Notification"), "day", "a final notification is not the first one");
  assert.equal(of([...steps, "Authors may submit extended versions to a journal."], 0, "Paper"), "proven", "an extended paper is no extended deadline");
  const plain = steps.map((s) => s.replace("Revised Submission", "Paper submission"));
  assert.equal(of(plain, 0, "Paper"), "sources_disagree");
});

test("an extension replaces the older line on the same page", () => {
  const p = page("<table><tr><td>Paper submission</td><td>Jan 30, 2027</td></tr></table><p>Update: the paper submission deadline has been extended to February 7, 2027, 23:59 UTC.</p>");
  assert.equal(check(p, "2027-02-07", "extended to February 7, 2027").status, "proven");
  assert.equal(check(p, "2027-01-30", "Paper submission | Jan 30, 2027").reason, "replaced");
  const struck = page("<p>Papers are due <del>March 5, 2027</del> March 19, 2027, 23:59 AoE.</p>");
  assert.equal(check(struck, "2027-03-19", "Papers are due March 19, 2027").status, "proven");
  assert.deepEqual(shown(struck).map((v) => v.date), ["2027-03-19"], "the date the page struck out is no row");
});

test("no date of a page is missing from its list, however it is written", () => {
  const written = ["15 January 2027", "January 15, 2027", "15-Jan-2027", "15/Jan/2027", "Jan-15-2027", "Jan.15, 2027", "15th of January 2027", "January the 15th, 2027", "15. 01. 2027", "2027-01-15", "2027/1/15", "20270115", "15.1.27", "01/15/27", "15. Januar 2027", "15 janvier 2027", "15 de enero de 2027",
    "15 gennaio 2027", "15 de janeiro de 2027", "15 maart 2027".replace("maart", "januari"), "15January 2027", "15Jan2027", "2027\ub144 1\uc6d4 15\uc77c", "2027\u5e741\u670815\u65e5", "15 (Fri) January 2027", "15, January 2027", "January, 15 2027", "15|January|2027", "Janurary 15, 2027", "15\u2011Jan\u20112027", "15 January, 2027", "JAN 15 2027"];
  const places = [(d) => `<p>Paper deadline: ${d}</p>`, (d) => `<p>${d}</p><p>Paper deadline</p>`, (d) => `<table><tr><td>Paper deadline</td><td>${d}</td></tr></table>`, (d) => `<h2>${d}</h2><ul><li>Papers</li><li>Posters</li></ul>`, (d) => `<p>The hall opens ${d} and the chairs meet there.</p>`,
    (d) => `<div>${d.split(" ").map((x) => `<div>${x}</div>`).join("")}<p>Papers</p></div>`, (d) => `<div><p>Papers: 1 March 2027 (was ${d}, then 2 February 2027)</p></div>`, (d) => `<div hidden><p>Papers ${/^(?:15[- ])?Jan\b|^2027-/.test(d) ? d : "15 January 2027"}</p></div><p>Oslo</p>`];
  for (const d of written) for (const [n, at] of places.entries()) {
    const list = shown(page(at(d))), on = list.some((v) => (v.date ?? v.claimed ?? "").includes("2027-01-15") || findDates(v.quote).dates.some((x) => x.month === 1 && x.day === 15) || v.quote.includes(d) || v.claimed?.includes(d));
    assert.ok(on, `${d} in place ${n}: ${JSON.stringify(list.map((v) => [v.status, v.claimed, v.quote]))}`);
  }
  assert.deepEqual(shown(page("<p>Powered by v3.3.15 since 2026, 24/7, Decision 10, 26 may be sent, 978-1-4503-1, 10 marathons.</p>")), []);
  const [odd] = shown(page("<p>Abgabe der Papers bis 15. Januar 2027</p>"));
  assert.deepEqual([odd.status, odd.claimed, odd.label, odd.message], ["held", "2027-01-15", "Name not confirmed", "What this date is for is not confirmed. Read the sentence."]);
});

test("only a wording known to say that something is due makes a deadline, any other is held or a plain date", () => {
  const say = (l) => shown(page(`<h2>Important dates</h2><p>${l}</p>`))[0].status;
  for (const l of ["Paper submission: 2 March 2027", "2 March 2027 | Notification of acceptance", "Hotel rate until 2 March 2027", "Submissions close on 2 March 2027", "Authors must upload slides by 2 March 2027.", "Authors will be notified on 2 March 2027.", "Last day to cancel: 2 March 2027", "We will announce the results on 2 March 2027."]) assert.equal(say(l), "day", l);
  for (const l of ["Posters: 2 March 2027", "Slides | 2 March 2027", "Reviews returned: 2 March 2027", "Your paper goes to two reviewers on 2 March 2027.", "Membership in good standing: 2 March 2027", "Awards committee: 2 March 2027"]) assert.equal(say(l), "held", l);
  for (const l of ["Registration desk closes: 2 March 2027", "Paper presentations: 2 March 2027", "Registration and coffee: 2 March 2027", "Submission site opens: 2 March 2027", "Late registration (after 2 March 2027)", "Conference: 2 March 2027"]) assert.equal(say(l), "other", l);
});

test("a leaf of a calendar is one date, a period under its heading has the heading's name, and two joined days are two", () => {
  const leaf = shown(page("<h2>Important dates</h2><div><p>April</p><p>16</p><p>2027</p><p>Abstract submission deadline</p></div><div><p>1</p><p>May</p><p>2027</p><p>Early registration closes</p></div><div><p>June</p><p>1 - 5</p><p>2027</p><p>Congress</p></div>"));
  assert.deepEqual(leaf.map((v) => [v.date ?? v.claimed, v.status]), [["2027-04-16", "day"], ["2027-05-01", "day"], ["2027-06-01 to 2027-06-05", "held"]]);
  assert.match(leaf[0].label, /Abstract submission deadline/);
  const [span] = shown(page("<h6>Registration</h6><p>16th February 2027 - 5th July 2027</p>"));
  assert.deepEqual([span.label, span.status, span.reason, span.unnamed], ["Registration", "day", undefined, undefined]);
  assert.deepEqual(findDates("Posters 09 Nov-18 Jan 2027, papers until 15January 2027").dates.map((d) => [d.month, d.day, d.year]), [[11, 9, null], [1, 18, 2027], [1, 15, 2027]]);
});

test("a line with a month and no day, or a mark under each date, is no title of the next date", () => {
  const names = (html) => shown(page(html)).map((v) => v.label);
  assert.deepEqual(names("<h2>Dates</h2><p>Mid - June 2027: Workshop authors notified</p><p>19 June 2027: Deadline for authors to register</p><p>Review outcomes: end of July 2027</p><p>Final paper upload: 9 August 2027</p>"), ["Deadline for authors to register", "Final paper upload"]);
  assert.deepEqual(names("<h2>Dates</h2><p>Mark your calendar.</p><p>Paper submission deadline 1 February 2027</p><p>DEADLINE</p><p>Notification of acceptance 15 March 2027</p><p>REGISTRATION</p><p>Camera ready submission 31 March 2027</p><p>FINAL</p>"), ["Paper submission deadline", "Notification of acceptance", "Camera ready submission"]);
  assert.deepEqual(names("<h2>Dates</h2><p>Demo track</p><p>Submission deadline 1 February 2027</p><p>Poster track</p><p>Submission deadline 15 March 2027</p>"), ["Demo track: Submission deadline", "Poster track: Submission deadline"]);
});

test("a zone that is not known is named, and no zone of the page takes its place", () => {
  const [v] = shown(page("<h2>Grants</h2><p>Deadline for applications: 5pm AEDST, 14 April 2027</p><p>All deadlines are 23:59 AoE.</p>"));
  assert.deepEqual([v.status, v.time], ["day", "17:00"]);
  assert.match(v.message, /^"AEDST" is not a time zone that this check knows/);
});

test("a preliminary and a final version are two steps", () => {
  assert.deepEqual(shown(page("<h2>Dates</h2><p>Submission of preliminary programmes: 16 February 2027</p><p>Submission of final programmes: 14 April 2027</p>")).map((v) => v.status), ["day", "day"]);
});

test("a sentence on what will be shown or held on a day is no deadline, whatever it names besides", () => {
  const rows = shown(page("<h2>Information</h2><p>Details on registration, fees and hotel reservations will be available on this website by 20 February 2027.</p><p>We also invite proposals for workshops that will be held on the last day of the conference, 6 June 2027.</p><p>Posters must be available by 6 March 2027.</p>"));
  assert.deepEqual(rows.map((v) => v.status), ["other", "other", "day"]);
});

test("a period tells both of its days, and a weekday in brackets hides no year", () => {
  const [span, pair, day] = shown(page("<h2>Dates</h2><p>Schedule changes: March 22-27, 2027</p><p>Results are sent on August 9 or 10, 2027.</p><p>Abstract submission deadline: April 11 (Sun), 2027</p>"));
  assert.deepEqual([span, pair].map((v) => [v.status, v.reason, v.claimed]), [["held", "date_range", "2027-03-22 to 2027-03-27"], ["held", "date_range", "2027-08-09 to 2027-08-10"]]);
  assert.deepEqual([day.status, day.date], ["day", "2027-04-11"]);
  const names = shown(page("<h2>Registration</h2><div><p>Abstract submission closes</p><p>27 October 2026</p></div><div><p>Notification of authors</p><p>10 January 2027</p></div><div><p>Early bird registration</p><p>2 November 2026 - 12 March 2027</p></div>"));
  assert.match(names[2].label, /Early bird registration/);
});

test("short names in capitals are no time zones", () => {
  const says = (l) => shown(page(`<p>${l}</p><p>Paper submission: 2 March 2027</p>`))[0].message;
  for (const l of ["Special issue: UD-JST Issue", "Observatories such as Rubin, ELT, and EST are open to time-domain work.", "Your time zone is: Conference local time zone"]) assert.match(says(l), /^Neither the sentence nor the page/, l);
  for (const l of ["The office is open until 17:00 EST.", "The time zone of the event is CET."]) assert.match(says(l), /^The page names a time zone on another line/, l);
});

test("the last line of one entry is no name of the date that opens the next", () => {
  const [a, b] = shown(page("<h2>Dates</h2><div><p>15 January 2027</p><p>New papers</p><p>Poster abstracts</p></div><div><p>22 January 2027</p><img src=x></div><p>Oslo</p>"));
  assert.equal(b.status, "held"); assert.doesNotMatch(b.label, /Poster/); assert.equal(a.claimed ?? a.date, "2027-01-15");
});

test("a heading keeps the line it stands on", () => {
  const p = page("<p>Important Dates</p><h2>Important <b>Dates</b></h2><p>x</p><h2></h2><h3>Call</h3><p>y</p>");
  assert.deepEqual(p.headings.filter((h) => h.text).map((h) => [h.text, p.text.split("\n")[h.line]]), [["Harbor Systems 2027", "Harbor Systems 2027"], ["Important Dates", "Important Dates"], ["Call", "Call"]]);
  assert.equal(p.headings[1].line, 2, "not the menu entry of the same name");
  assert.ok(!p.text.includes("\ufdd0"));
});

test("a time zone under one call does not reach the dates of another", () => {
  const p = page("<h2>Call for Papers</h2><p>Mar 31, 2027: Deadline for Early Registration</p><h2>Call for Arts</h2><p>Important Dates (in Pacific Time):</p><p>Apr 5, 2027: Final Materials Deadline</p>");
  assert.equal(check(p, "2027-03-31", "Mar 31, 2027: Deadline for Early Registration", "Early registration").status, "day");
  assert.equal(check(p, "2027-04-05", "Apr 5, 2027: Final Materials Deadline", "Final materials").zone, "Pacific Time");
  const all = (head) => page(`<h2>Dates</h2><p>Papers are due March 19, 2027.</p><h2>${head}</h2><p>All deadlines are 23:59 AoE.</p>`);
  assert.equal(check(all("Submission"), "2027-03-19", "Papers are due March 19, 2027.").status, "proven");
  assert.equal(check(all("Call for Workshops"), "2027-03-19", "Papers are due March 19, 2027.").status, "day");
});

test("a zone in the brackets of a heading covers its list, and the remark about zones is true", () => {
  const p = page("<h2>Important Information (AoE)</h2><h3>Cycle 1</h3><p>Paper submissions due: March 19, 2027</p><h2>Travel</h2><p>Grant applications close April 2, 2027</p>");
  assert.equal(check(p, "2027-03-19", "Paper submissions due: March 19, 2027").status, "proven");
  assert.match(check(p, "2027-04-02", "Grant applications close April 2, 2027", "Travel grant").message, /names a time zone/);
  const one = page("<p>Abstracts are due March 5, 2027, 23:59 CET.</p><p>Papers are due March 19, 2027.</p>");
  assert.match(check(one, "2027-03-19", "Papers are due March 19, 2027.").message, /^The page names a time zone on another line/);
  assert.match(check(page("<p>Papers are due March 19, 2027.</p>"), "2027-03-19", "Papers are due March 19, 2027.").message, /^Neither/);
});

test("tracks, rounds and named lines are told apart, and one deadline given twice is not", () => {
  const held = (body, date, quote) => { const p = page(`<p>All dates are 23:59 AoE.</p>${body}`); return every(p, date, quote, "Submission")[0].reason; };
  const list = (...lines) => lines.map((l) => `<p>${l}</p>`).join("");
  assert.equal(held(list("Regular Paper Submission: March 5, 2027", "Work-in-Progress Paper Submission: April 9, 2027"), "2027-03-05", "Regular Paper Submission: March 5, 2027"), undefined);
  assert.equal(held(list("Paper submission: March 5, 2027", "Full paper submission: April 9, 2027"), "2027-03-05", "Paper submission: March 5, 2027"), undefined, "two names in one list are two deadlines");
  assert.equal(held("<h3>Cycle 1</h3><p>Submission deadline: March 5, 2027</p><h3>Cycle 2</h3><p>Submission deadline: April 9, 2027</p>", "2027-03-05", "Submission deadline: March 5, 2027"), undefined);
  assert.equal(held(list("Submission deadline: March 5, 2027", "Submission deadline: April 9, 2027"), "2027-03-05", "Submission deadline: March 5, 2027"), "sources_disagree");
});

test("a line repeated under two calls is two deadlines", () => {
  const p = page("<p>All dates are 23:59 AoE.</p><h2>Full Papers</h2><p>Camera-Ready Due: April 2, 2027</p><h2>Doctoral Consortium</h2><p>Camera-Ready Due: April 2, 2027</p>");
  const both = every(p, "2027-04-02", "Camera-Ready Due: April 2, 2027", "DC camera-ready");
  assert.deepEqual(both.map((v) => [v.status, v.label]), [["proven", "Full Papers: Camera-Ready Due"], ["proven", "Doctoral Consortium: Camera-Ready Due"]]);
  assert.notEqual(both[0].id, both[1].id);
  assert.equal(p.rows.length, 2);
  const once = page("<h2>Full Papers</h2><p>Camera-Ready Due: April 2, 2027</p><p>Camera-Ready Due: April 2, 2027</p>");
  assert.equal(every(once, "2027-04-02", "Camera-Ready Due: April 2, 2027", "Camera-ready").length, 1);
});

test("calls under headings of their own do not contradict each other, one call twice does", () => {
  const two = (a, b) => page(`<p>All dates are 23:59 AoE.</p><h2>${a}</h2><p>Submission Deadline: February 6, 2027</p><h2>${b}</h2><p>Submission Deadline: March 22, 2027</p>`);
  const v = (p) => every(p, "2027-02-06", "Submission Deadline: February 6, 2027", "Submission")[0];
  assert.equal(v(two("Doctoral Consortium", "Industry Track")).label, "Doctoral Consortium: Submission");
  assert.equal(v(two("Call for Papers", "Paper Submission")).reason, "sources_disagree");
  assert.equal(v(two("Venue", "Travel")).reason, "sources_disagree");
});

test("a date on a line of its own is named by the page, never by the model", () => {
  const cards = page("<h1>Important Dates</h1><h4>13 Jan 2027</h4><p>10:16 am</p><h2>Paper Acceptance Notification</h2><p>More info</p><h4>16 Apr 2027</h4><p>10:16 am</p><h2>Open Preview Starts</h2><p>More info</p>");
  assert.deepEqual(every(cards, "2027-04-16", "16 Apr 2027").map((v) => [v.status, v.label, v.named]), [["other", "Open Preview Starts", undefined]]);
  assert.equal(every(cards, "2027-01-13", "13 Jan 2027")[0].label, "Paper Acceptance Notification");
  assert.match(partsOf(cards)[0].text, /\[2\] Open Preview Starts: 16 Apr 2027/);
  const above = page("<p>Paper Deadline</p><p>March 5, 2027</p><p>Camera-ready</p><p>June 4, 2027</p><p>We meet in Oslo.</p>");
  assert.equal(every(above, "2027-06-04", "June 4, 2027 ")[0].label, "Camera-ready");
  const either = page("<p>Paper Deadline</p><p>March 5, 2027</p><p>Camera-ready</p><p>June 4, 2027</p><p>Registration opens</p>");
  assert.equal(every(either, "2027-06-04", "June 4, 2027")[0].reason, "date_alone");
  assert.equal(line("Due March 5, 2027.", "2027-03-05", "Paper").status, "day", "one word beside the date is a sentence of its own");
});

test("a second date alone below a deadline holds the first", () => {
  const p = page("<p>All dates are 23:59 AoE.</p><p>Submission Deadline: February 11, 2027</p><p>February 19, 2027</p><p>We meet in Oslo.</p>");
  assert.equal(every(p, "2027-02-11", "Submission Deadline: February 11, 2027", "Submission")[0].reason, "sources_disagree");
});

test("a posting day, a revised paper and a line that names its subject below are not contradictions", () => {
  const page = preparePage({ ok: true, url: "https://conf.example/dates", title: "Conf 2027", text: [
    "Conf 2027 key dates (AoE)", "January 6, 2027: Abstract Submission Deadline", "March 2, 2027: Abstracts Posted Online",
    "March 3, 2027: Abstract Submission Deadlines:", "High School Program", "February 1, 2027: Full Paper Submission Deadline", "April 12, 2027: Revised Paper Submission Deadline"].join("\n") });
  const now = Date.parse("2026-12-25T00:00:00Z");
  for (const row of page.rows) assert.notEqual(judgeRow(row, page, [page], now).reason, "sources_disagree", page.units[row.i]);
  const twice = preparePage({ ok: true, url: "https://conf.example/dates", title: "Conf 2027", text: "Conf 2027 key dates (AoE)\nFebruary 1, 2027: Paper Submission Deadline\nRevised paper submission deadline: February 9, 2027\nFebruary 5, 2027: Paper Submission Deadline" });
  assert.equal(judgeRow(twice.rows[0], twice, [twice], now).reason, "sources_disagree");
});

test("a name with another section's words gives way to the row's own section and line", () => {
  const page = preparePage({ ok: true, url: "https://conf.example/calls", title: "Conf 2027", links: [], headings: ["Call for Papers", "Call for Satellite Centers", "Awards"].map((text) => ({ level: 2, text })), text: [
    "Call for Papers", "March 1, 2027 (23:59 PST): Notification of decision", "Call for Satellite Centers", "April 1, 2027: Application deadline", "Awards", "May 3, 2027: Award applications close:", "Young Researcher Prize", "Best Thesis Prize"].join("\n") });
  const named = (n, label) => judgeRow(page.rows[n], page, [page], Date.parse("2026-12-25T00:00:00Z"), { label, deadline: true }).label;
  assert.equal(named(0, "Call for Satellite Centers Notification of decision"), "Notification of decision");
  assert.equal(named(0, "Paper notification of decision"), "Paper notification of decision");
  assert.equal(named(1, "Satellite Centers application deadline"), "Satellite Centers application deadline");
  assert.equal(named(2, "Award applications: Best Thesis Prize"), "Award applications: Best Thesis Prize", "the list under a line is part of it");
});

test("a date table with short years and named parts gives every part its own dates", () => {
  const parts = (lines) => preparePage({ ok: true, url: "https://conf.example/dates", title: "2027 Dates", links: [], headings: [{ level: 3, text: "Key Dates", line: 0 }], text: ["Key Dates", ...lines].join("\n") });
  const now = Date.parse("2026-12-25T00:00:00Z"), all = (p) => p.rows.map((row) => judgeRow(row, p, [p], now, { label: "", deadline: true }));
  const two = parts(["Harbor Papers", "Long paper deadline | Jan 21 '27 (Anywhere on Earth) | |", "Letters to authors, notification | May 04 \u201927 | |",
    "Workshops", "Dockside workshop proposals deadline | Jan 28 '27 (Anywhere on Earth) | |", "Proposal notification | Feb 25 '27 | |"]);
  assert.deepEqual(all(two).map((v) => v.status), ["proven", "day", "proven", "day"]);
  assert.equal(all(two)[0].start_utc, "2027-01-22T11:59:00Z");
  assert.equal(all(two)[0].label, "Long paper deadline");
  const again = parts(["Dates", "Submission Deadline | Jan 22 '27 | |", "New dates", "Submission Deadline | Jan 29 '27 | |"]);
  assert.equal(all(again)[0].reason, "sources_disagree", "an old and a new list of one deadline stay held");
});

const rowsAt = (text, headings = [], names = []) => {
  const p = preparePage({ ok: true, url: "https://conf.example/dates", title: "Conf 2027", links: [], headings, text: text.join("\n") });
  return p.rows.map((row, i) => judgeRow(row, p, [p], Date.parse("2026-12-26T00:00:00Z"), names[i] || { label: "", deadline: true }));
};

test("three tracks under one heading each keep their own dates, two lists of one deadline do not", () => {
  const tracks = ["All deadlines are 11:59 PM AoE.", "Research papers round 4", "January 19, 2027: Notification", "February 19, 2027: Revised paper submission", "March 12, 2027: Final notification", "Demonstration track", "Submission deadline: January 11, 2027", "March 8, 2027: Acceptance notifications",
    "Industrial track", "February 23, 2027: Revision submission", "March 4, 2027: Notification"];
  assert.deepEqual(rowsAt(tracks).filter((v) => v.status === "held"), []);
  const lists = ["All deadlines are 11:59 PM AoE.", "Dates", "January 11, 2027: Paper submission", "March 4, 2027: Notification", "New dates", "January 18, 2027: Paper submission", "March 9, 2027: Notification"];
  assert.ok(rowsAt(lists).every((v) => v.reason === "sources_disagree"));
  const told = ["October announcement", "January 11, 2027: Paper submission", "March 4, 2027: Notification", "December announcement", "January 18, 2027: Paper submission", "March 9, 2027: Notification", "Demonstrations", "April 2, 2027: Demo submission", "May 4, 2027: Demo notification"];
  assert.ok(rowsAt(told).slice(0, 4).every((v) => v.reason === "sources_disagree"));
});

test("a name the model took from the line above or below gives way to the row's own line", () => {
  const text = ["Nov (late/TBD): Notification of abstract acceptance", "Dec 29, 2026: Deadline for Presenters to Register", "Jan 14, 2027: Last day for Early Registration", "Jan 15, 2027: Regular Registration Opens (with fee increase)"];
  const got = rowsAt(text, [], [{ label: "Notification of abstract acceptance", deadline: false }, { label: "Deadline for Presenters to Register", deadline: false }, { label: "Last day for Early Registration", deadline: true }]);
  assert.deepEqual(got.map((v) => [v.label, v.status]), [["Deadline for Presenters to Register", "day"], ["Last day for Early Registration", "day"], ["Regular Registration Opens (with fee increase)", "other"]]);
  const kept = rowsAt(["Posters: March 1, 2027", "The programme is out in May.", "The venue is in Oslo.", "Poster submission guidelines"], [], [{ label: "Poster submission", deadline: true }]);
  assert.deepEqual([kept[0].label, kept[0].status], ["Poster submission", "held"], "the model's word alone makes no deadline");
});

test("one table of dates in parts keeps the dates of each part", () => {
  const row = (name, day) => `<tr><td>${name}</td><td>${day}</td></tr>`;
  const dates = (...parts) => shown(page(`<h2>Important Dates</h2><table>${parts.map(([part, ...rows]) => `<tr><td colspan="2">${part}</td></tr>${rows.map((r) => row(...r)).join("")}`).join("")}</table>`));
  const got = dates(["Paper Submissions", ["Submission Deadline", "Jan 22 '27"], ["Author Notification (Final Decisions)", "May 03 '27"]], ["Workshops", ["Workshop Application Deadline", "Jan 29 '27"], ["Workshop Application Notification", "Feb 26 '27"]], ["Reviewers", ["Reviews due", "Mar 12 '27"]]);
  assert.deepEqual(got.map((v) => v.status), ["day", "day", "day", "day", "day"]);
});

test("a resubmission, a revision and an update of the paper are steps of their own", () => {
  const free = (...text) => assert.deepEqual(rowsAt(["Important dates", ...text], [0]).filter((v) => v.status === "held"), [], text.join(" / "));
  free("Tue, 5 January 2027: Major Revision resubmission / Minor Revision decision", "Mon, 25 January 2027: Major Revision notification");
  free("Paper submission deadline 9 Feb 2027", "Paper update 16 Feb 2027");
  free("Notification: January 20, 2027", "Final decision (of major revision papers): March 18, 2027");
  assert.ok(rowsAt(["Important dates", "Paper resubmission: 9 Feb 2027", "Resubmission of papers: 16 Feb 2027"], [0]).every((v) => v.reason === "sources_disagree"));
});

test("a shortened word does not end a name, and the year of an event is no day", () => {
  const [v] = rowsAt(["Paper submission deadline (incl. supp. material) | February 26th, 2027 (23:59 AoE)"]);
  assert.deepEqual([v.label, v.date], ["Paper submission deadline (incl. supp. material)", "2027-02-26"]);
  assert.deepEqual(rowsAt(["Papers rejected from Harbor'26 may be submitted to Harbor'27 April."]), []);
});

test("in a list of news the day of the next item is no other day for this one", () => {
  const news = rowsAt(["News", "13 December 2026", "Industry forum submission deadline has been extended to 7 January 2027.", "7 December 2026", "Registration is now open."], [0]);
  assert.equal(news.find((v) => /forum/.test(v.label)).status, "day");
  assert.equal(rowsAt(["Key dates", "Submission: 11 January 2027", "19 January 2027"], [0])[0].reason, "sources_disagree");
});

test("a plain line that says Important Dates ends the section before it", () => {
  const names = (head) => shown(page(`<h3>${head}</h3><p>The authors remain anonymous.</p><div>Important Dates AoE (UTC-12h)</div><table>${[["Thu 4 Mar 2027", "Author notification"], ["Thu 15 Apr 2027", "Camera-ready deadline"]].map((r) => `<tr><td>${r.join("<br>")}</td></tr>`).join("")}</table>`)).map((v) => v.label);
  assert.deepEqual(names("For reviewers"), ["Author notification", "Camera-ready deadline"]);
  assert.deepEqual(names("Demonstration track"), ["Demonstration track: Author notification", "Demonstration track: Camera-ready deadline"]);
});

test("a sentence that gives all dates one year gives it to the dates that have none, and is shown", () => {
  const year = "All dates are in 2027.", rows = ["Research papers: Submission | Mar 26", "Research papers: Notification | May 28"];
  const got = rowsAt([year, ...rows]);
  assert.deepEqual(got.map((v) => [v.date, v.year_line]), [["2027-03-26", year], ["2027-05-28", year]]);
  assert.deepEqual(rowsAt([...rows, year]).map((v) => v.date), ["2027-03-26", "2027-05-28"], "under the list");
  for (const other of ["Call for papers published: December 1, 2026", "Not all dates are in 2027.", "All dates are subject to change in 2027."]) {
    const lines = other.startsWith("Call") ? [year, other, ...rows] : [other, ...rows];
    assert.ok(rowsAt(lines).filter((v) => /Mar|May/.test(v.quote)).every((v) => v.reason === "year_missing"), other);
  }
});

test("a year on the line below every date of a list is the year of that date", () => {
  const list = ["Important dates", "December 15", "2026", "Submissions open", "February 23", "2027", "Paper submission deadline", "April 22", "2027", "Notification of acceptance"];
  assert.deepEqual(rowsAt(list, [0]).map((v) => v.date ?? v.claimed), ["2026-12-15", "2027-02-23", "2027-04-22"]);
  assert.deepEqual(rowsAt(list.filter((l, i) => i !== 5), [0]).map((v) => v.reason ?? v.date ?? v.claimed), ["2026-12-15", "year_missing", "2027-04-22"], "one date without its year");
});

test("the day a regular fee begins or ends is not certain, unless the page lets the next fee follow it", () => {
  const regular = "Regular registration: February 1, 2027";
  assert.equal(rowsAt(["Key dates", "Early bird registration: November 3, 2026", regular], [0]).at(-1).reason, "not_sure");
  assert.equal(rowsAt(["Key dates", regular, "Late registration is open from February 2 to March 1, 2027."], [0])[0].status, "day");
  assert.equal(rowsAt(["Key dates", "Regular registration ends: February 1, 2027"], [0])[0].status, "day");
});

test("a year alone over a list is the year of its dates, and no further", () => {
  const got = rowsAt(["2026", "Dec 29: Presenters register", "2027", "Feb 14: Regular registration ends", "Hotels", "Mar 2: Room block closes"]);
  assert.deepEqual(got.map((v) => v.date || v.reason), ["2026-12-29", "2027-02-14", "year_missing"]);
  assert.equal(got[0].year_line, "2026");
  const none = (...text) => assert.ok(rowsAt(text).every((v) => v.reason === "year_missing"), text.join(" / "));
  none("Harbor Conference", "2027", "Paper submission: December 30", "Notification: February 10");
  none("Paper submission: November 15", "2027", "Notification: January 20", "2028", "Camera-ready: March 3", "2028");
  none("2026", "Dec 29: Presenters register", "Jan 14: Early registration ends", "2027", "Feb 14: Regular registration ends");
  assert.equal(rowsAt(["2025", "2026", "2027", "March 3: Papers are due"])[0].reason, "year_missing", "a menu of years");
});

test("a year before the month is read after 'by', not after a name", () => {
  assert.equal(line("Short papers are due by 2027, September 30th.", "2027-09-30").status, "day");
  assert.equal(rowsAt(["Papers for CVPR 2027, November 13 is the deadline"])[0].reason, "year_missing");
  assert.equal(rowsAt(["Papers are due by 2027, March 3-5"])[0].reason, "date_range");
});

test("what is due at the same time stands in the same row", () => {
  const [v] = rowsAt(["Papers are due by May 3, 2027. At the same time, registration is required."]);
  assert.match(v.also, /registration is required/);
  const both = rowsAt(["All deadlines are 23:59 AoE.", "Papers are due by January 21, 2027. On the same day, registration opens.", "Paper submission deadline: January 14, 2027"]);
  assert.ok(both.every((v) => v.reason === "sources_disagree"));
});

test("Central Time is a zone", () => { assert.equal(line("Hotel reservations close on February 16, 2027 at 5:00 PM Australian Central Time", "2027-02-16", "Hotel").status, "day"); assert.equal(line("Hotel reservations close on February 16, 2027 at 5:00 PM Central Time", "2027-02-16", "Hotel").start_utc, "2027-02-16T23:00:00Z"); });

test("a heading names the date below its one sentence", () => {
  const text = ["Paper Submission Deadline", "Final date for submitting full research papers to the conference.", "15 March 2027", "Notification of Acceptance", "Authors will receive reviewer comments and acceptance decisions.", "30 June 2027"];
  const got = rowsAt(text, [{ level: 3, text: text[0], line: 0 }, { level: 3, text: text[3], line: 3 }]);
  assert.deepEqual(got.map((v) => [v.status, v.label]), [["day", "Paper Submission Deadline"], ["day", "Notification of Acceptance"]]);
  const turned = ["All deadlines are 23:59 AoE.", "15 January 2027", "Abstract Submission", "Final date for submitting the abstract of your paper.", "15 March 2027", "Full Paper Submission", "Final date for submitting full research papers to the conference."];
  assert.deepEqual(rowsAt(turned, [2, 5].map((n) => ({ level: 3, text: turned[n], line: n }))).map((v) => [v.status, v.label]), [["proven", "Abstract Submission"], ["proven", "Full Paper Submission"]], "the date over its heading");
  const event = ["Call for Papers", "Third Workshop on Trustworthy Agents, held with the Harbor Conference in Lisbon", "June 15, 2027"];
  assert.equal(rowsAt(event, [{ level: 1, text: event[0], line: 0 }])[0].reason, "date_alone");
});

test("a sentence that repeats one deadline does not contradict another", () => {
  const got = rowsAt(["All dates are 23:59 CET.", "You have until January 14, 2027, to submit your full paper.", "Full Paper Submission Deadline | January 14, 2027", "Workshop Submission Deadline | January 29, 2027"]);
  assert.equal(got[2].status, "proven");
  const moved = rowsAt(["All dates are 23:59 CET.", "You have until January 14, 2027, to submit your full paper.", "Full Paper Submission Deadline | January 21, 2027"]);
  assert.equal(moved[1].reason, "sources_disagree");
  const chance = rowsAt(["All dates are 23:59 AoE.", "Regular papers must be submitted by January 14, 2027.", "Regular paper submission: January 21, 2027", "Work-in-progress paper submission: January 14, 2027"]);
  assert.equal(chance[1].reason, "sources_disagree", "another track has the same day by chance");
  const later = rowsAt(["All dates are 23:59 AoE.", "The paper submission deadline has been extended to January 29, 2027.", "Research paper submission: January 14, 2027", "Workshop paper submission: January 29, 2027"]);
  assert.equal(later[1].status, "held");
});

test("what a second reader broke stays held", () => {
  const AOE = "All deadlines are 23:59 AoE.", h3 = (text, ...names) => names.map((n) => ({ level: 3, text: n, line: text.indexOf(n) }));
  const reasons = (text, headings) => rowsAt(text, headings).map((v) => v.reason || v.status);
  const LONG = "Send the file through the submission site of the conference.";
  const under = ["15 January 2027 (closed)", "Abstract Submission", LONG, "15 March 2027", "Full Paper Submission", LONG, "14 June 2027", "Harbor Conference", LONG];
  const labels = (text, headings) => rowsAt(text, headings).map((v) => v.label), below = ["Full Paper Submission", "Name not confirmed"], unsure = ["Name not confirmed", "Name not confirmed"];
  assert.deepEqual(labels(under, h3(under, "Abstract Submission", "Full Paper Submission", "Harbor Conference")).slice(1), unsure, "no title over the list tells that the names stand below their dates");
  const short = under.map((l) => (l === LONG ? "Up to 300 words." : l));
  assert.deepEqual(labels(short, h3(short, "Abstract Submission", "Full Paper Submission", "Harbor Conference")).slice(1), unsure);
  const titled = ["Submission Deadlines", LONG, "15 January 2027", "Abstract Submission", LONG, "15 March 2027", "Full Paper Submission", LONG, "14 June 2027", "Harbor Conference", LONG];
  assert.deepEqual(labels(titled, [{ level: 2, text: titled[0], line: 0 }, ...h3(titled, "Abstract Submission", "Full Paper Submission", "Harbor Conference")]).map((l) => l.replace("Submission Deadlines: ", "")), ["Abstract Submission", ...below]);
  const first = ["Paper Submission", "23:59 AoE", "15 March 2027", "Notification of Acceptance", "By e-mail", "30 June 2027", "Venue", "Lisbon"];
  assert.deepEqual(rowsAt(first, h3(first, "Paper Submission", "Notification of Acceptance", "Venue")).map((v) => [v.status, v.label]), [["day", "Paper Submission"], ["day", "Notification of Acceptance"]], "the names stand over their dates");
  const words = [AOE, "Research Papers", "Paper submission: January 21, 2027", "Conference Workshops", "Paper submission: January 14, 2027", "How to submit", "The paper deadline of the conference is January 14, 2027."];
  assert.equal(rowsAt(words, [1, 3, 5].map((n) => ({ level: 2, text: words[n], line: n })))[0].reason, "sources_disagree", "a word that only a heading has");
  assert.deepEqual(rowsAt([AOE, "Full papers must be submitted by January 14, 2027, including references.", "Full paper submission: January 14, 2027", "Workshop paper submission: January 29, 2027"]).slice(1).map((v) => v.status), ["proven", "proven"]);
  assert.deepEqual(reasons(["2027", "Paper submission: October 1", "2028", "Paper submission deadline: October 3"]), ["year_missing", "year_missing"], "two editions");
  const all = rowsAt([AOE, "Regular paper submission: January 21, 2027", "Workshop paper submission: January 14, 2027", "The deadline for all papers, including workshop papers, is January 14, 2027."]);
  assert.equal(all[0].reason, "sources_disagree");
  for (const [one, two] of [["Paper dates at a glance", "Research papers"], ["Papers", "Information for student authors"]]) {
    const text = [AOE, one, "Paper submission: January 11, 2027", "Camera-ready: March 8, 2027", two, "Paper submission: January 18, 2027", "Travel support: March 15, 2027", "Demonstrations", "Proposal: February 1, 2027", "Video: March 20, 2027"];
    assert.deepEqual([0, 2].map((n) => rowsAt(text)[n].reason), ["sources_disagree", "sources_disagree"], two);
  }
  const told = ["October", "November", "December"].flatMap((m, n) => [`${m} announcement`, `Paper submission: January ${11 + n}, 2027`, `Camera-ready: March ${8 + n}, 2027`]);
  assert.ok(rowsAt(told).every((v) => v.reason === "sources_disagree"), "three announcements of one call");
});

test("in a list of dates on lines of their own, no date gets the name of the next or the one before", () => {
  const named = (md) => Object.fromEntries(onPage(md).map((v) => [v.claimed || v.date, v.unnamed ? null : v.label.split(": ").at(-1)]));
  // Dates first, headings as names, a line about each: the shape in which every name slid to the date below it.
  const after = "## Important dates\nPlan your work with the days below.\n12 January 2027\n### Abstracts are due\nRegular abstracts close.\nLate ones open in spring.\n19 January 2027\n### Low fee ends\nThe last day on which authors can register at the low rate.\n2 April 2027\n### Decisions sent\n9 April 2027\n### Late abstracts open\n20 April 2027\n### Late abstracts are due\n11 May 2027\n### Decisions on late abstracts";
  assert.deepEqual(named(after), { "2027-01-12": "Abstracts are due", "2027-01-19": "Low fee ends", "2027-04-02": "Decisions sent", "2027-04-09": "Late abstracts open", "2027-04-20": "Late abstracts are due", "2027-05-11": "Decisions on late abstracts" });
  const before = "## Important dates\nAbstracts are due\nThey are sent through the site by the author who will present them.\n12 January 2027\nDecisions sent\nAuthors hear by e-mail whether the work has been accepted.\n2 April 2027\nCamera-ready papers due\nIn the format of the publisher, with all fonts in the file.\n9 May 2027";
  assert.deepEqual(named(before), { "2027-01-12": "Abstracts are due", "2027-04-02": "Decisions sent", "2027-05-09": "Camera-ready papers due" });
  const mixed = "## Important dates\nAbstracts are due\n12 January 2027\nDecisions sent\n2 April 2027\n9 May 2027\nCamera-ready papers due\n1 June 2027\nEarly registration ends";
  for (const [day, name] of Object.entries({ "2027-01-12": "Abstracts are due", "2027-04-02": "Decisions sent", "2027-05-09": "Camera-ready papers due", "2027-06-01": "Early registration ends" })) assert.ok([null, name].includes(named(mixed)[day]), `${day}: ${named(mixed)[day]}`);
  // A first name that does not read like one: the list could run either way.
  assert.deepEqual(named("Sound pieces\n12 January 2027\nDecisions sent\n2 April 2027\nCamera-ready papers due\n9 May 2027\nThe harbour is open all year."), { "2027-01-12": null, "2027-04-02": null, "2027-05-09": null });
});

test("the words of the line name a date before the title of its section does", () => {
  const p = page("<h2>Important Dates</h2><p>Notification on Paper Revision: 31 January 2027</p><p>Camera Ready Paper Deadline: 15 March 2027</p><h2>Registration &amp; Publication</h2><p>At least one author must register by 31 March 2027.</p>");
  for (const said of ["Important Dates", "important dates:", "Registration & Publication", "deadline 4"]) {
    const [note, ready, reg] = p.rows.map((r) => judgeRow(r, p, [p], NOW, { label: said, deadline: true }).label);
    assert.match(note, /Notification on Paper Revision/, said); assert.match(ready, /Camera Ready Paper Deadline/, said); assert.match(reg, /At least one author must register/, said);
  }
  assert.equal(judgeRow(p.rows[1], p, [p], NOW, { label: "Camera-ready papers", deadline: true }).label, "Camera-ready papers");
});

test("where the page does not tell which way a list runs, no date gets the name of another", () => {
  for (const [what, md, may] of [
    ["an event day under the title of the page", "# Harbor Workshop 2027\n10 June 2027\n## Submission deadline\n12 January 2027\n## Topics", {"2027-06-10": [null], "2027-01-12": [null, "Submission deadline"]}],
    ["the same with a next section that reads like a name", "# Harbor Workshop 2027\n10 June 2027\n## Submission deadline\n12 January 2027\n## Notification\n9 February 2027\n## Registration", {"2027-06-10": [null], "2027-01-12": [null, "Submission deadline"], "2027-02-09": [null, "Notification"]}],
    ["an old day and a new one", "### Paper submission deadline\n12 January 2027\n26 January 2027\n### Notification of acceptance\n2 March 2027\n### Venue", {"2027-01-12": [null, "Paper submission deadline"], "2027-01-26": [null, "Paper submission deadline"], "2027-03-02": [null, "Notification of acceptance"]}],
    ["a name whose day is not set", "Paper submission deadline\n12 January 2027\nNotification of acceptance\nTBA\nCamera-ready papers due\n6 April 2027", {"2027-01-12": [null, "Paper submission deadline"], "2027-04-06": [null, "Camera-ready papers due"]}],
    ["a button between two dates", "Paper submission deadline\n12 January 2027\nSubmit now\nNotification of acceptance\n9 February 2027", {"2027-01-12": [null, "Paper submission deadline"], "2027-02-09": [null, "Notification of acceptance"]}],
    ["one date in each section", "## Paper submission\nNotification of acceptance\n2 March 2027\n## Registration\nEarly registration ends\n6 April 2027", {"2027-03-02": [null, "Notification of acceptance"], "2027-04-06": [null, "Early registration ends"]}],
    ["a place behind the hour", "## Important dates\n12 January 2027\nPaper submission deadline\n9 February 2027, 23:59 Hawaii\nNotification of acceptance", {"2027-01-12": [null, "Paper submission deadline"], "2027-02-09": [null, "Notification of acceptance"]}],
    ["a word behind the date", "12 January 2027\n### Paper submission deadline\n9 February 2027 (extended deadline)\n### Notification of acceptance\n2 March 2027\n### Camera-ready papers due", {"2027-01-12": [null, "Paper submission deadline"], "2027-02-09": [null, "Notification of acceptance"], "2027-03-02": [null, "Camera-ready papers due"]}],
    ["a first day that is not set", "TBA\n### Paper submission deadline\n9 February 2027\n### Notification of acceptance", {"2027-02-09": [null, "Notification of acceptance"]}],
    ["an event day before the next section", "Harbor Conference\n10 June 2027\nRegistration", {"2027-06-10": [null]}],
    ["a line over the list that names no date", "Submission is now open\n12 January 2027\nAbstracts due\n10 June 2027\nHarbor Conference", {"2027-01-12": [null, "Abstracts due"], "2027-06-10": [null, "Harbor Conference"]}],
    ["the head of a table", "Date\nDeadline\n12 January 2027\nPaper submission\n10 June 2027\nConference", {"2027-01-12": [null, "Paper submission"], "2027-06-10": [null, "Conference"]}],
    ["few lines that read like names", "Website online\n12 January 2027\nPaper deadline\n9 February 2027\nCommittee meets\n2 March 2027\nHarbor dinner\n6 April 2027", {"2027-01-12": [null, "Website online"], "2027-02-09": [null, "Paper deadline"], "2027-03-02": [null], "2027-04-06": [null]}],
    ["a last date without a name", "12 January 2027\n### Paper submission deadline\n10 June 2027\n### Registration", {"2027-01-12": [null, "Paper submission deadline"], "2027-06-10": [null]}],
    ["a month without a day", "## Important dates\n2 March 2027\nNotification of acceptance\nApril 2027\nCamera-ready papers due\n11 May 2027\nRegistration ends", {"2027-03-02": [null, "Notification of acceptance"], "2027-05-11": [null, "Registration ends"]}],
    ["a date with a name of its own under a name without a day", "Camera-ready papers due: TBA\n10 June 2027 Main conference", {"2027-06-10":[null,"Main conference","Camera-ready papers due: TBA: Main conference"]}],
    ["a date to be announced inside a list", "Paper submission deadline\n12 January 2027\nCamera-ready papers due\nTBA\nHarbor Conference\n10 June 2027", {"2027-01-12":[null,"Paper submission deadline"],"2027-06-10":[null,"Harbor Conference"]}],
    ["a month in the place of a date", "Important dates\n12 January 2027\nPaper submission deadline\nMar 2027\nCamera-ready papers due\n6 April 2027\nRegistration ends", {"2027-01-12":[null,"Paper submission deadline"],"2027-04-06":[null,"Registration ends"]}],
    ["the day of the event first", "## Important dates\n10 June 2027\nPaper submission deadline\n12 January 2027\nNotification of acceptance\n9 February 2027\nRegistration", {"2027-06-10":[null],"2027-01-12":[null,"Paper submission deadline"],"2027-02-09":[null,"Notification of acceptance"]}],
    ["dates and venue over a list", "## Dates and venue\n10 June 2027\nLisbon\n## Submission deadline\n12 January 2027\n## Notification\n9 February 2027", {"2027-06-10":[null],"2027-01-12":[null,"Submission deadline"],"2027-02-09":[null,"Notification"]}],
    ["a season under the title of a list", "## Important dates\nFall 2027\nPaper submission deadline\n12 January 2027\nNotification of acceptance\n9 February 2027\nRegistration", {"2027-01-12":[null,"Paper submission deadline"],"2027-02-09":[null,"Notification of acceptance"]}],
    ["a state over each name", "## Important dates\nClosed\nPaper submission deadline\n12 January 2027\nOpen\nNotification of acceptance\n9 February 2027\nRegistration", {"2027-01-12":[null,"Paper submission deadline"],"2027-02-09":[null,"Notification of acceptance"]}],
    ...["Last updated: 5 January 2027", "5 January 2027 - site online"].map((l) => [l, `## Important dates\n${l}\nPaper submission deadline\n12 January 2027\nNotification of acceptance\n9 February 2027\nRegistration`, {"2027-01-05":[null,"Last updated","site online"],"2027-01-12":[null,"Paper submission deadline"],"2027-02-09":[null,"Notification of acceptance"]}]),
    ["Decisions is no month", "## Important dates\nDecisions\n9 February 2027\nCamera-ready papers due\n2 March 2027\nRegistration", {"2027-02-09":[null,"Decisions"],"2027-03-02":[null,"Camera-ready papers due"]}],
    ["other words behind a date of a list", "## Important dates\n12 January 2027\n### Paper submission deadline\n9 February 2027 (online)\n### Notification of acceptance\n2 March 2027\n### Camera-ready papers due", {"2027-01-12":[null,"Paper submission deadline"],"2027-02-09":[null,"Notification of acceptance","Notification of acceptance: (online)"],"2027-03-02":[null,"Camera-ready papers due"]}],
    ["the days of the event over a list", "### Conference dates\n10 June 2027\n### Paper submission deadline\n12 January 2027\n### Venue", {"2027-06-10":[null,"Conference dates"],"2027-01-12":[null,"Paper submission deadline"]}],
    ["a button under the last date but one", "Poster submissions\n12 January 2027\nSubmit now\nMain conference in Lisbon\n10 June 2027", {"2027-01-12":[null,"Poster submissions"],"2027-06-10":[null]}],
    ["a list that turns", "### Paper submission deadline\n12 January 2027\nMore info\n9 February 2027\n### Notification of acceptance\n2 March 2027\n### Camera-ready papers due", {"2027-01-12": [null, "Paper submission deadline"], "2027-02-09": [null, "Notification of acceptance"], "2027-03-02": [null, "Camera-ready papers due"]}],
  ]) for (const v of onPage(md)) assert.ok(may[v.date || v.claimed].includes(v.unnamed || v.status === "held" ? null : v.label.split(": ").at(-1)), `${what}: ${v.date || v.claimed} is called ${v.label}`);
});

test("a heading and a plain name that compete for a lone date leave it without a name", () => {
  for (const html of [
    "<p>Paper submission deadline</p><p>12 January 2027</p><h3>Posters</h3><p>Proposals due</p><p>19 January 2027</p><h3>Registration</h3><p>Register.</p>",
    "<p>Paper submission deadline</p><p>12 January 2027</p><h3>Posters</h3><p>19 January 2027</p><h3>Proposals due</h3>",
    "<h2>Papers</h2><p>Paper submission deadline</p><p>12 January 2027</p><h2>Posters</h2><p>19 January 2027</p><h3>Proposals due</h3>",
  ]) {
    const p = page(html), got = p.rows.map((r) => judgeRow(r, p, [p], NOW, { label: "", deadline: true }));
    assert.deepEqual(got.map((v) => v.status), got.map(() => "held"), html);
  }
});

test("a line that says only after a date has no name", () => {
  const got = rowsAt(["Registration fees", "Early bird", "until 2027.04.15 | Regular", "after 2027.04.15"]);
  assert.deepEqual(got.map((v) => !!v.unnamed), [false, true]);
});

test("the model cannot give an unnamed date the name of a line beside it", () => {
  const p = preparePage({ ok: true, url: "https://a.example/", title: "Harbor 2027", headings: [], text: "Sound pieces\n12 January 2027\nDecisions sent\n2 April 2027\nCamera-ready papers due\n9 May 2027\nThe harbour is open all year." });
  for (const label of ["Decisions sent", "Camera-ready papers due", "Sound pieces", "deadline 2"]) assert.ok(p.rows.every((r) => judgeRow(r, p, [p], NOW, { label, deadline: true }).status === "held"), label);
});

test("no made-up list of lone dates gives a wrong name", () => {
  const names = ["Paper submission deadline", "Notification of acceptance", "Camera-ready papers due", "Early registration ends"], days = ["2027-01-12", "2027-02-09", "2027-03-02", "2027-04-06"], spoken = ["12 January 2027", "9 February 2027", "2 March 2027", "6 April 2027"];
  const about = ["Papers must be sent through the submission site by all of their authors.", "Authors will hear by e-mail whether the paper has been accepted.", "Final papers must be in the format that the publisher asks for.", "The last day on which authors can register at the lower rate."];
  let right = 0;
  for (const run of ["before", "after", "mixed"]) for (const head of ["", "### "]) for (const said of [false, true]) for (const top of ["", "## Important dates\n", "The days below are for the main conference and for its workshops.\n"]) for (const end of ["", "\n## Venue\nThe harbour", "\n### Registration\nPlease register."]) for (const n of [2, 3, 4]) {
    const md = top + names.slice(0, n).map((name, i) => { const block = [head + name, ...(said ? [about[i]] : [])]; return (run === "before" || (run === "mixed" && i < n / 2) ? [...block, spoken[i]] : [spoken[i], ...block]).join("\n"); }).join("\n") + end;
    for (const v of onPage(md)) { const i = days.indexOf(v.date); if (i < 0 || v.unnamed || v.status === "held") continue; right++; assert.ok(v.label.endsWith(names[i]), `${v.date} is called ${v.label} in\n${md}`); }
  }
  assert.ok(right > 400, `only ${right} dates were named`);
});

test("a name with TBA in brackets", () => {
  const spoken = ["Proposals", "Tutorial sessions: Closed", "Panel sessions: February 1, 2027", "Programme released mid-May 2027", "Final papers: June 1, 2027"];
  assert.deepEqual(rowsAt(spoken).map((v) => v.label), ["Panel sessions", "Final papers"]);
  const closed = ["Cycle 1 (closed)", "Submission deadline: January 5, 2027", "Cycle 2", "Submission deadline: March 5, 2027"];
  assert.deepEqual(rowsAt(closed).map((v) => [v.status, v.label]), [["day", "Cycle 1 (closed): Submission deadline"], ["day", "Cycle 2: Submission deadline"]]);
  const list = ["Research track", "Full paper: January 11, 2027", "Industry track (chair: TBA)", "Proposal: February 3, 2027", "Notification of acceptance (TBA)", "Camera-ready: April 3, 2027"];
  assert.deepEqual(rowsAt(list).map((v) => v.label), ["Research track: Full paper", "Industry track (chair: TBA): Proposal", "Industry track (chair: TBA): Camera-ready"]);
  const far = ["Industry paper submission: January 14, 2027", "Six pages.", "Two columns.", "One file.", "Workshop paper submission: February 3, 2027"];
  assert.equal(rowsAt(far, [], [undefined, { label: "Industry paper submission", deadline: true }])[1].label, "Workshop paper submission");
});

test("every due line under one date is quoted in the row of that date", () => {
  const text = `Dates
October 1, 2027
Abstract Submission Deadline
Deadline for exhibitor applications.
Deadline for all booth payments. No refunds after this date.
November 1, 2027
Hall plan available
December 18, 2027
Deadline for early registration. No registration refunds after this date.
Rooms for groups must be paid in full by December 18, 2027.
Badges can be printed at home.
Submit booth giveaways.
January 31, 2028
Panel proposals due
Welcome evening: 18:00
Submit your feedback form`;
  const p = preparePage({ ok: true, url: "https://block.example/", title: "Block 2028", text, headings: [{ level: 2, text: "Dates", line: 0 }] });
  const list = p.rows.map((r) => judgeRow(r, p, [p], Date.parse("2027-01-01T00:00:00Z"), { label: "", deadline: true }));
  const on = (d) => list.filter((v) => v.date === d).map((v) => [v.label, v.also]);
  assert.deepEqual(on("2027-10-01"), [["Abstract Submission Deadline", "Deadline for exhibitor applications. Deadline for all booth payments. No refunds after this date."]]);
  assert.deepEqual(on("2027-12-18"), [["Deadline for early registration.", "No registration refunds after this date. Submit booth giveaways."], ["Rooms for groups must be paid in full", undefined]]);
  assert.equal(new Set(list.map((v) => v.id)).size, list.length, "each has an id of its own");
  assert.equal(partsOf(p).flatMap((x) => x.rows).length, 5, "the model is asked about the dated lines only");
});

const onPage = (text) => {
  const headings = [], lines = text.trim().split("\n").map((l, line) => { const m = /^(#+) (.*)$/.exec(l); if (m) headings.push({ level: m[1].length, text: m[2], line }); return m ? m[2] : l; });
  const p = preparePage({ ok: true, url: "https://calls.example/", title: "Calls 2027", text: lines.join("\n"), headings });
  return p.rows.map((r) => judgeRow(r, p, [p], Date.parse("2027-01-01T00:00:00Z"), { label: "", deadline: true }));
};
const conflicts = (text) => onPage(text).filter((v) => v.reason === "sources_disagree").map((v) => v.quote);

test("dates of different calls or different steps do not dispute each other", () => {
  const calls = (mark) => ["Research Papers", "Doctoral Consortium", "Discovery Contest", "Hackathon"].map((name, n) => `${mark}${name}\nSubmission deadline: ${n + 1} March 2027\nNotification: ${n + 1} May 2027`).join("\n");
  assert.deepEqual(conflicts(`# Important dates\n${calls("## ")}`), [], "calls under headings");
  assert.deepEqual(conflicts(`# Important dates\n${calls("")}`), [], "calls under plain lines");
  assert.deepEqual(conflicts("# Abstracts\n## Late-breaking abstracts\nAbstract submission deadline: 15 March 2027\n## Important dates\nAbstract submission deadline: 1 March 2027"), [], "a late call");
  assert.deepEqual(conflicts("# Dates\nAbstract submission: 1 March 2027\nSubmission deadline: 1 March 2027\nFull paper submission deadline: 15 March 2027"), [], "a bare deadline on the abstract's day");
  assert.deepEqual(conflicts("# Dates\nAbstract submission deadline: 1 March 2027\nDeadline to confirm your participation or withdraw the abstract: 15 March 2027"), [], "another step");
  assert.deepEqual(conflicts("# Dates\nAbstract submission deadline: 1 March 2027\nDeadline to tell the abstract team about a new presenter: 15 March 2027"), [], "the abstract team");
});

test("real contradictions are still held", () => {
  const both = (text) => assert.equal(conflicts(text).length, 2, text);
  both("# Abstracts\n## Regular abstracts\nAbstract submission deadline: 15 March 2027\n## Late-breaking abstracts\nThe regular abstract submission deadline is 1 March 2027.");
  both("# Late-breaking abstracts\n## Important dates\nAbstract submission deadline: 15 March 2027\n## How to submit\nSubmit your abstract by 1 March 2027.");
  const tracks = ["Research Track", "Industry Track", "Demo Track"].map((t) => `## ${t}\nPaper submission deadline: 1 March 2027\nNotification of acceptance: 1 May 2027`).join("\n");
  for (const guide of ["How to submit", "Policies", "Good to know"]) assert.equal(conflicts(`# Calls\n${tracks}\n## ${guide}\nPapers must be submitted through the site by 15 March 2027.`).length, 2, guide);
  both("# Dates\nAbstract submission deadline: 15 March 2027\n# Rules\nAbstracts can be submitted, edited or withdrawn until 1 March 2027.");
  both("# Dates\nRegistration deadline: 1 May 2027\n# Fees\nPlease register to confirm your participation by 15 April 2027.");
  both("# Dates\nSubmission deadline: 1 March 2027\nEarly registration deadline: 1 March 2027\n# Call\nPaper submission deadline: 15 March 2027");
  both("# Dates\nDemo submission deadline: 15 March 2027\n# Demos\nEmail your two-page submission to the demo chairs by 1 March 2027.");
  both("# Late-Breaking Reports\n## Important Dates\nPaper submission deadline: 1 March 2027\n## LBR Submission Instructions\nPapers must be submitted by 15 March 2027.");
  both("# Important Dates\nEarly registration deadline: 1 May 2027\n# Late-Breaking Abstracts\nEarly registration deadline: 15 April 2027");
  both("# Important Dates\nPoster submission deadline: 1 March 2027\n# Posters and Late-Breaking Results\nPoster submission deadline: 15 March 2027");
  both("# Dates\nPaper submission deadline: 15 March 2027\n# Rules\nSubmissions reporting new results must be sent through the site by 1 March 2027.");
  // The date over the two lines stays the day of the abstracts, the poster day that it speaks against is held.
  assert.deepEqual(conflicts("# Dates\n1 March 2027\nAbstract submission deadline\nPoster submission deadline\n1 May 2027\nNotification of acceptance\n# Posters\nPoster submission deadline: 15 March 2027"), ["Poster submission deadline: 15 March 2027"]);
  assert.equal(conflicts(`# Calls\n${tracks}\n## Proceedings\nPaper submission deadline: 15 March 2027`).length, 2);
  both("# Important dates\nSubmission deadline: 1 March 2027\n# Posters\nExtended abstracts due: 1 March 2027\n# Call for papers\nPaper submission deadline: 15 March 2027");
  for (const title of ["Papers", "Tracks and Topics"]) assert.ok(conflicts(`# Calls\n${tracks}\n## ${title}\nPaper submission deadline: 15 March 2027`).includes("Paper submission deadline: 15 March 2027"), title);
  both("# Dates\nPoster submission deadline: 1 March 2027\n# Posters (Late-Breaking Results)\nPosters must be submitted by 15 March 2027.");
  both("# Dates\nPaper deadline: 15 March 2027\n# Changes\nYou can change or withdraw your paper until the deadline on 1 March 2027.");
  both("# Dates\nAbstract submission deadline: 15 March 2027\n# Rules\nAbstracts with new results can be sent until 1 March 2027.");
  both("# Submission\nFull papers are due 1 March 2027.\n# Registration\nAuthors register by 1 May 2027.\n# Instructions\nUpload your paper by 15 March 2027.");
});

test("a line that is due on another day is not named by the date over it", () => {
  for (const line of ["Registration deadline to be announced", "Early registration deadline (TBA)", "Supplementary material due one week later", "Reviews due within four weeks", "Submission deadline extended by one week!", "Workshop paper submission: March 2027", "Supplementary material deadline: 3/8", "Submissions that exceed the limit are rejected.", "Poster track submissions", "Early registration deadline: June", "Tutorial proposals due a week later", "Registration deadline: see the registration page", "Workshop paper deadlines vary by workshop", "Registration required for at least one author", "No deadline extensions", "Workshop deadlines", "Early registration deadline (June)", "Submit your camera-ready paper in June", "See the workshop pages for their submission deadline", "No abstract submission required."])
    assert.deepEqual(onPage(`# Dates\n1 March 2027\nPaper submission deadline\n${line}\n1 May 2027\nNotification of acceptance`).map((v) => v.label), ["Paper submission deadline", "Notification of acceptance"], line);
  assert.deepEqual(onPage("# Dates\nPaper submission deadline\n1 March 2027\n23:59 AoE | Upload site\nEarly registration deadline\n1 June 2027\n23:59 AoE | Register here").filter((v) => v.status !== "held"), [], "the time under a date is not its name");
});

test("a day on which something happens gets no deadline time", () => {
  const [v] = onPage("# Dates\nAll deadlines are 23:59 AoE.\nResults for submitted papers will be announced on 1 May 2027.");
  assert.deepEqual([v.status, v.time], ["day", undefined]);
  assert.ok(onPage("# Workshop proposals\nAll deadlines are 23:59 AoE.\nWorkshops: 8 June 2027\nDoctoral Consortium Day: 9 June 2027").every((v) => v.status !== "proven"));
  assert.equal(onPage("# Submissions\nAll deadlines are 23:59 AoE.\nTutorials: 9 June 2027")[0].status, "other");
});

test("a title names its own lines only", () => {
  assert.deepEqual(onPage("# Important dates\nPosters\nPoster abstracts due: 1 March 2027\nPaper submission deadline: 15 March 2027\nEarly registration ends: 15 May 2027").map((v) => v.label), ["Poster abstracts due", "Paper submission deadline", "Early registration ends"]);
  assert.deepEqual(onPage("# Important dates\nDoctoral Consortium\nPaper submission deadline: 15 March 2027").map((v) => v.label), ["Doctoral Consortium: Paper submission deadline"]);
  assert.deepEqual(onPage("# Important dates\nWorkshops\nWorkshop proposals due: 1 February 2027\nPaper submission deadline: 15 April 2027").map((v) => v.label)[1], "Paper submission deadline");
  assert.deepEqual(onPage("# Important dates\nDoctoral Consortium\nDoctoral applications due: 1 February 2027\nRegistration deadline: 15 April 2027").map((v) => v.label)[1], "Registration deadline");
  assert.ok(isDeadline({ label: "Proposal deadlines: Workshops", quote: "Workshops: 8 February 2027" }), "a title that says they are due counts");
});

test("a line without a space does not hold up the page", () => {
  for (const line of ["会".repeat(8000) + "。", `12 January 2027 ${"会".repeat(8000)}。`, `12 January 2027 ${"a".repeat(8000)}-`]) {
    const t = performance.now(); preparePage({ ok: true, url: "https://a.example/", title: "X", headings: [], text: `Paper deadline\n${line}\n9 February 2027` });
    assert.ok(performance.now() - t < 1500, line.slice(0, 30));
  }
});

test("a day on which something only opens or starts is never a proven deadline, whatever the model says", () => {
  const say = (l) => shown(page(`<h2>Important dates</h2><p>${l}</p>`))[0].status;
  for (const l of ["Rebuttal starts: 2 March 2027", "Submissions open: 2 March 2027", "Submissions open: Tuesday, 2 March 2027", "Registration opens on 2 March 2027."]) assert.equal(say(l), "other", l);
  for (const l of ["Submissions open until 2 March 2027", "Open call deadline: 2 March 2027"]) assert.notEqual(say(l), "other", l);
});

test("the short name of an institute is no time zone", () => {
  const why = (l) => shown(page(`<p>${l}</p><p>Paper submission deadline: 2 March 2027</p>`))[0].message;
  assert.match(why("The host is the Centro de Estudos de Teatro (CET)."), /Neither the sentence nor the page/);
  assert.match(why("Talks begin at 9:00 CET."), /names a time zone on another line/);
});

test("a remark on the time zone says only what the page says", () => {
  const p = shown(page("<h2>Important dates</h2><h3>Full papers</h3><p>Paper submission: 2 March 2027</p><h3>Abstracts track</h3><p>Abstract submission: 9 March 2027</p><p>Note: All dates refer to AoE time.</p>"));
  assert.equal(p[0].message, 'The page names a time zone on another line: "Note: All dates refer to AoE time."');
  assert.equal(p[1].zone, "AoE");
});

test("the steps of one list do not contradict each other", () => {
  const list = (...ls) => shown(page(`<h2>Important dates</h2><table>${ls.map((l) => `<tr>${l.split(" | ").map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`)).map((v) => v.reason ?? "");
  const free = (...ls) => assert.deepEqual(list(...ls), ls.map(() => ""), ls[0]), held = (...ls) => assert.ok(list(...ls).includes("sources_disagree"), ls.join(" / "));
  free("5 February 2027 | 11:59pm AoE | Decision Stage 1 (Reject or Rebuttal)", "26 February 2027 | 11:59pm AoE | Decision Stage 2 (Reject or Charter)", "16 April 2027 | 11:59pm AoE | Final paper submission deadline", "30 April 2027 | 11:59pm AoE | Paper acceptance notification", "14 May 2027 | 11:59pm AoE | Camera-ready paper submission");
  free("Call for submissions deadline | 1 February 2027", "Notification of acceptance | 6 March 2027", "Draft papers due | 6 April 2027");
  free("Artifact registration (tool papers) | 8 March 2027", "Artifact registration (non-tool papers) | 26 April 2027");
  free("Paper submission deadline | 12 January 2027 | Next", "Work-in-progress paper submission | 16 February 2027");
  free("First review notification | 21 January 2027", "Second review notification | 19 February 2027");
  free("Notification of abstract acceptance / rejection | 30 January 2027", "Paper submission deadline | 10 February 2027", "Notification of acceptance / rejection (extended abstract, paper) | 20 February 2027");
  held("Paper submission | 1 February 2027", "Notification | 6 March 2027", "Paper submission deadline | 6 April 2027");
  held("Paper submission (old) | 1 February 2027", "Paper submission (new) | 6 April 2027");
  free("Call for submissions deadline | 1 February 2027", "Papers due | 6 April 2027");
  held("Paper submission | 1 February 2027 | old", "Full paper submission | 8 February 2027 | new");
});

test("one moment written in two zones", () => {
  const at = (t) => shown(page(`<p>Submission deadline: 3 March 2027 at ${t}</p>`))[0];
  assert.deepEqual([at("5:00 PM EST (22:00 UTC)").start_utc, at("5:00 PM EST (22:00 UTC)").time], ["2027-03-03T22:00:00Z", "17:00"]);
  assert.equal(at("5:00 PM EST (21:00 UTC)").reason, "zones_disagree");
});

test("the day a page was changed and the day a call went out are no deadlines", () => {
  const of = (l) => shown(page(`<p>${l}</p><p>Full papers due: 20 January 2027, 23:59 AoE</p>`)).at(-1).status;
  for (const l of ["Current page: Call for Papers Updated 9 December 2026", "Call for Abstracts and Submissions Announced 1 December 2026"]) assert.equal(of(l), "proven", l);
  assert.equal(of("Paper submission deadline updated: 9 January 2027"), "held");
});

test("a line under a date that is a heading is the name of that date", () => {
  const list = (first, ...rest) => shown(page(`<h1>Meeting</h1><h2>Key steps</h2>${first}${rest.map(([d, n]) => `<h4>${d}</h4><p>${n}</p>`).join("")}<h2>More to come</h2><p>Hotels follow.</p>`)).map((v) => v.reason ?? `${v.date} ${v.label}`);
  assert.deepEqual(list("<h4>Now open</h4><p>Proposals</p>", ["18 May 2027", "Early abstract decision deadline"], ["Early June 2027", "Hotel booking opens"], ["5 August 2027", "Abstract deadline"]), ["2027-05-18 Early abstract decision deadline", "2027-08-05 Abstract deadline"]);
  assert.ok(!list("<p>Proposal deadline</p>", ["18 May 2027", "Abstract decisions"], ["5 August 2027", "Abstract deadline"]).some((v) => /05-18 Abstract dec|08-05 Abstract dead/.test(v)), "a name over the first date");
});

test("an extended abstract is a thing to send, not a new schedule, and a selection notice is an answer", () => {
  const p = page("<p>All deadlines are 23:59 AoE.</p><ul><li>Abstract submission deadline: 5 February 2027</li><li>Selection notice: 12 March 2027</li><li>Full paper or extended abstract deadline: 4 May 2027</li></ul>");
  assert.deepEqual(shown(p).map((v) => [v.date, v.status]), [["2027-02-05", "proven"], ["2027-03-12", "day"], ["2027-05-04", "proven"]]);
});

test("a heading under each date names that date only, and lines of one heading are not under it", () => {
  const cards = [["1 March 2027", "Draft papers due"], ["15 April 2027", "Final papers due"], ["15 May 2027", "Author registration deadline"]].map(([d, n]) => `<div class="card"><div>${d}</div><h2>${n}</h2></div>`).join("");
  assert.deepEqual(shown(page(`<h1>Meeting</h1><h2>Important dates</h2><div>${cards}</div>`)).map((v) => v.label), ["Draft papers due", "Final papers due", "Author registration deadline"]);
  const line = "Video submission deadline: 17 November 2027";
  assert.ok(shown(page(`<h1>Meeting</h1><h3>Paper submission deadline: 2 November 2027<br>${line}</h3><p>More.</p><h2>Reminders</h2><p>${line}</p>`)).every((v) => !/Paper.*Video/.test(v.label)));
});

test("a paper due in final form is a later step than the submission", () => {
  assert.deepEqual(shown(page("<h2>Dates</h2><p>Submissions close: 1 February 2027</p><p>Accepted submissions due in final form: 7 May 2027</p>")).map((v) => v.status), ["day", "day"]);
});

test("an hour zone alone between the title of a list and its first date hides no name", () => {
  assert.deepEqual(shown(page("<h2>Papers</h2><p>Important dates</p><p>AoE</p><p>January 11, 2027.</p><p>Abstract registration</p><p>January 18, 2027.</p><p>Paper submission (firm)</p><p>March 30, 2027.</p><p>Notification of acceptance</p><p>TBA Camera-ready papers</p><p>Calls</p>")).map((v) => v.label), ["Abstract registration", "Paper submission (firm)", "Notification of acceptance"]);
});

test("a day from which a link works, and a condition, are no rival of a deadline", () => {
  const p = page("<h2>Abstracts</h2><p>Abstracts should be sent by the link which will be available from Thursday 1 October 2026.</p><p>The abstract submission deadline is Thursday 14 January 2027.</p><h2>Full papers</h2><p>If your abstract is accepted, you will have to submit a full paper and one of the authors will have to register by Thursday 15 April 2027.</p><p>Conference registration closes: 17 June 2027</p>");
  assert.deepEqual(shown(p).filter((v) => /2027/.test(v.date ?? v.claimed)).map((v) => v.status), ["day", "day", "day"]);
});

test("a sentence that points back is named with the sentence before it", () => {
  assert.equal(shown(page("<h2>Information</h2><p>You can upload an abstract of 300 words. The deadline for this is 31 May 2027.</p>"))[0].label, "You can upload an abstract of 300 words: The deadline for this");
});

test("the events of a list do not contradict each other, two schedules of one event do", () => {
  const list = (h, days, a, b) => `<h2>${h}</h2><h3>${days}</h3><p>Paper submission: ${a}</p><p>Notification: ${b}</p>`;
  const [a, b] = [["12 January 2027", "2 March 2027"], ["9 February 2027", "6 April 2027"]];
  const two = shown(page(list("Harbor Systems 2027", "June 7-10, 2027 | Orlando", ...a) + list("Bridge Design 2027", "August 8-11, 2027 | Reston", ...b) + list("Tunnel Days 2028", "May 2-4, 2028 | Mobile", "3 May 2027", "7 June 2027"), "Events")).filter((v) => /^(?:Paper|Notif)/.test(v.unit));
  assert.deepEqual(two.map((v) => [v.status, v.label]), [["day", "Harbor Systems 2027: Paper submission"], ["day", "Harbor Systems 2027: Notification"], ["day", "Bridge Design 2027: Paper submission"], ["day", "Bridge Design 2027: Notification"], ["day", "Tunnel Days 2028: Paper submission"], ["day", "Tunnel Days 2028: Notification"]]);
  const moved = shown(page(list("Important dates", "June 7-10, 2027 | Orlando", ...a) + list("Important dates (updated)", "June 14-17, 2027 | Orlando", ...b))).filter((v) => /^Paper/.test(v.unit));
  assert.deepEqual(moved.map((v) => v.reason), ["sources_disagree", "sources_disagree"]);
});

test("the day a call was sent, and a rule for one group, contradict no deadline", () => {
  const at = (p, s) => shown(p).find((v) => v.unit.includes(s)).status;
  assert.equal(at(page("<h2>News</h2><p>December 21, 2026: Second call for papers sent.</p><h2>Regular papers</h2><p>Paper submission deadline: January 23, 2027</p>"), "January 23"), "day");
});

test("names over their dates, section by section", () => {
  const p = page("<h2>Important dates</h2><h3>Full papers</h3><p>Paper submission</p><p>1 February 2027</p><p>Notification of acceptance</p><p>22 April 2027</p><h3>Workshops</h3><p>Submission</p><p>9 February 2027</p><p>Notification of acceptance</p><p>16 March 2027</p><h2>Venue</h2>");
  assert.deepEqual(shown(p).map((v) => [v.unit, v.label]), [["1 February 2027", "Full papers: Paper submission"], ["22 April 2027", "Full papers: Notification of acceptance"], ["9 February 2027", "Workshops: Submission"], ["16 March 2027", "Workshops: Notification of acceptance"]]);
  const after = page("<h2>Important dates</h2><h3>Full papers</h3><p>Short papers are welcome here</p><p>1 February 2027</p><p>Submission deadline</p><p>22 April 2027</p><p>Reviews to authors</p><h3>Workshops</h3><p>Posters are welcome here</p><p>9 February 2027</p><p>Submission deadline</p><p>16 March 2027</p><p>Reviews to authors</p>");
  assert.ok(shown(after).every((v) => v.status === "held"), "names under their dates are not read as names over the next");
});

test("what the four rules above must not do", () => {
  const list = (...ls) => shown(page(`<h2>Important dates</h2>${ls.map((l) => (l.startsWith("#") ? `<h3>${l.slice(1)}</h3>` : `<p>${l}</p>`)).join("")}<h2>Venue</h2>`));
  const held = (name, ...ls) => assert.ok(list(...ls).every((v) => v.status === "held"), name);
  for (const l of ["Paper submission (still open): 15 January 2027", "Early registration: 1 April 2027 \u2013 now open!", "Submissions open: 1 February \u2013 1 March 2027"]) assert.notEqual(list(l)[0].status, "other", l);
  const cell = shown(page("<table><tr><td>Full paper submission</td><td>12 February 2027 23:59 AoE</td><td>Open</td></tr></table>"))[0];
  assert.equal(cell.status, "proven", "a cell that says the call is open");
  const zone = list("All deadlines are 23:59 AoE unless otherwise noted.", "Paper Submission: Tuesday, March 2, 2027, 17:00 (PST)")[0];
  assert.deepEqual([zone.status, zone.start_utc], ["proven", "2027-03-03T01:00:00Z"], "the first letters of a weekday are no institute");
  held("a note at the end of the names", "1 February 2027", "8 February 2027", "1 March 2027", "2 April 2027", "Paper submission", "Notification of acceptance", "Camera-ready papers due", "All deadlines are 23:59 AoE");
  held("a title over the names", "Milestone", "Abstract submission", "Full paper submission", "Notification", "1 February 2027", "8 February 2027", "1 March 2027", "2 April 2027");
  held("links beside the days of the event", "7 June 2027", "8 June 2027", "9 June 2027", "Call for papers", "Registration", "Submission guidelines");
  held("the title Submission over names that come after", "Submission", "12 January 2027", "Abstracts", "9 February 2027", "Full papers", "7 June 2027", "Conference");
  held("a line about a section", "#Research track", "23 February 2027", "Conference", "#Workshops", "Half-day and full-day proposals", "2 March 2027", "(Tuesday)", "Submission deadline", "#Industry", "4 May 2027", "Conference");
  const text = shown(page("<table><tr><td>Full paper submission. Registration of one author is required.</td><td>1 March 2027</td></tr></table>"))[0];
  assert.doesNotMatch(text.label, /^Registration/, "the second sentence of a cell");
  const news = shown(page("<h2>News</h2><p>Call for papers released - submissions due 1 March 2027</p><h2>Important dates</h2><p>Paper submission deadline: 15 March 2027</p>"));
  assert.ok(news.every((v) => v.reason === "sources_disagree"), "a call that is out and says its day");
  const phase = shown(page("<h2>Submission phase</h2><p>4\u201331 January 2027</p><p>Paper submission deadline: 31 January 2027</p><h2>Conference</h2><p>7\u201310 June 2027, Orlando</p><p>Submit your paper by 15 February 2027.</p>")).filter((v) => /ubmi/.test(v.unit));
  assert.ok(phase.every((v) => v.reason === "sources_disagree"), "a phase is no event");
  for (const [name, item] of [["cell", "<table><tr><td>Full paper submission</td><td>12 February 2027</td><td>Submission open</td></tr></table>"], ["mark", "<ul><li>Paper submission <b>15 January 2027</b> <span>Open</span></li></ul>"], ["a mark in the plural", "<table><tr><td>Full papers</td><td>12 February 2027 23:59 AoE</td><td>Submissions open</td></tr></table>"], ["a mark after a dash", "<p>Full papers: 12 February 2027 \u2013 submissions open</p>"]]) assert.notEqual(shown(page(`<h2>Important dates</h2>${item}`))[0].status, "other", name);
  held("an event's short name at the end of a section", "#Workshops", "Half-day and full-day proposals", "9 February 2027", "Submission deadline", "2 March 2027", "Decisions", "8 June 2027", "ICML");
  held("an old day and a new day in one row", "1 February 2027", "8 February 2027", "1 March 2027", "2 April 2027", "Paper submission deadline", "Notification of acceptance", "Camera-ready papers due", "Early registration ends");
  held("a second row of days", "Paper submission deadline", "Notification of acceptance", "Camera-ready papers due", "1 February 2027", "1 March 2027", "2 April 2027", "#New dates", "8 February 2027", "8 March 2027", "9 April 2027");
  const out = shown(page("<h2>News</h2><p>The call for papers is out and closes on 1 March 2027.</p><h2>Important dates</h2><p>Paper submission deadline: 15 March 2027</p>"));
  assert.ok(out.every((v) => v.reason === "sources_disagree"), "a call that is out and closes");
  const moved = shown(page("<h2>Harbor Systems 2027 Orlando</h2><h3>June 7-10, 2027 | Orlando</h3><p>Paper submission: 12 January 2027</p><h2>HS 2027 virtual</h2><h3>August 8-11, 2027</h3><p>Paper submission: 9 February 2027</p>")).filter((v) => /^Paper/.test(v.unit));
  assert.equal(moved.length, 2);
  assert.equal(shown(page("<table><tr><td>1.</td><td>Poster submission</td><td>8 March 2027</td></tr></table>"))[0].label, "Poster submission");
  held("a title over the names, and the days of the event last", "Paper submissions", "Abstract deadline", "Full paper deadline", "Notification of acceptance", "12 January 2027", "9 February 2027", "2 March 2027", "7\u201310 June 2027");
  held("days extended by two weeks", "1 February 2027", "15 February 2027", "15 March 2027", "15 April 2027", "Paper submission deadline", "Notification of acceptance", "Camera-ready papers due", "Early registration ends");
  held("three days in a row", "Monday, 7 June 2027", "Tuesday, 8 June 2027", "Wednesday, 9 June 2027", "Paper submission", "Poster submission", "Camera-ready submission");
  assert.equal(list("Paper submission: 1 March 2027", "Supplementary files for papers: 8 March 2027", "The site for papers and files closes on 8 March 2027.")[0].reason, "sources_disagree");
});

test("a list whose lines end in a full stop is still a list", () => {
  const list = (...l) => shown(page(`<h2>Important dates for workshops</h2><ul>${l.map((x) => `<li>${x}</li>`).join("")}</ul>`));
  const four = (last) => list("Workshop application deadline: Friday, January 29, 2027 AOE.", "Workshop notification: Friday, February 26, 2027.", "Suggested submission date for workshop papers: Friday, April 30, 2027 AOE.", last);
  assert.deepEqual(four("Universal notification deadline for all submissions to individual workshops: Tuesday, June 1, 2027.").map((v) => v.status), ["proven", "day", "proven", "day"]);
  assert.equal(four("Workshop notification: Friday, March 5, 2027.")[1].reason, "sources_disagree");
});

test("a day on which something is only shown is never a proven deadline", () => {
  const say = (l) => shown(page(`<h2>Key Dates</h2><p>${l}</p>`))[0].status;
  for (const l of ["Reviews released to authors: 26 January 2027", "6 January 2027 | Preliminary conference program is published online", "Disclosure of the data set: 9 January 2027"]) assert.ok(["other", "held"].includes(say(l)), l);
  for (const l of ["Results released: 26 January 2027", "Posters must be posted by 6 March 2027", "Full papers (published in Springer LNCS): 12 February 2027", "Paper submission: 26 January 2027"]) assert.notEqual(say(l), "other", l);
});

test("a line that asks for nothing is no deadline, and the remark says only that", () => {
  const last = (...l) => shown(page(l.map((x) => x[0] === "#" ? `<h2>${x.slice(1)}</h2>` : `<p>${x}</p>`).join(""))).at(-1);
  const plain = last("#Key Dates", "Notification of acceptance: 23 January 2027", "Conference: 12 February 2027");
  assert.deepEqual([plain.status, plain.message], ["other", "This line does not say that something is due on this day."]);
  for (const l of ["Online planner available: 4 February 2027", "Welcome reception & preconference workshops | 14 July 2027", "Annual conference ends: 30 April 2027", "Closing ceremony | 10 September 2027", "End of the symposium: 2 April 2027", "Standard registration (after 15 March 2027)", "Publication of the invitation and opening of registration: 26 April 2027", "Opening call for full papers: 25 February 2027", "The three awards will be conferred on 27 July 2027 at the opening session.", "The award winners have been invited, with free registration, for 28 July 2027.", "until the congress opens: 23 August 2027", "Website is live: 3 March 2027", "Join us in Hamburg on 20 August 2027.", "Expiration date: 30 November 2028",
    "The proceedings will be published online on 17 September 2027.", "Late abstracts posted to the online planner: 2 April 2027", "Abstract texts embargoed until 2 April 2027", "Start of paper submission: 2 March 2027", "Registrations starting on 1 May 2027", "Onsite registration opens at the hall: 2 April 2027", "The poster session and reception will be held on Friday, 9 April 2027.",
    "Call for session proposals announced: 2 March 2027", "Registrations starting on 1 May 2027 at 12:00. Notify me when it opens", "Housing reservations open for nonmembers: 2 March 2027", "First call for papers | 14 March 2027", "The research should not have been presented or published before 15 October 2027.", "Call for Papers Updated 9 March 2027"]) assert.equal(last("#Important dates", l).status, "other", l);
  for (const l of ["Conference registration closes: 15 May 2027", "Early registration ends: 15 May 2027", "Presenter acceptance notifications announced: 4 February 2027", "Outcome available online: 21 March 2027", "Slides due: 1 May 2027", "Hotel block closes: 1 May 2027", "Submission of posters to be published in the book: deadline 2 April 2027", "Please register by Friday, 30 April 2027", "Reviews and first decisions released to authors: 22 March 2027", "Last day to reserve a room, if still available: 9 April 2027"]) assert.notEqual(last("#Important dates", l).status, "other", l);
  assert.deepEqual(shown(page("<h2>Important dates</h2><p>Abstract submission open: 5 January 2027</p><p>Abstract submission deadline: 5 February 2027</p>")).map((v) => v.status), ["other", "day"]);
  assert.equal(last("#Important dates", "Come to Lisbon from 9 to 11 September 2027 to present your paper.").reason, "date_range");
  assert.notEqual(last("#Important dates", "논문 제출 마감 2027년 3월 2일").status, "other", "words we do not read");
});

test("a sentence on papers already accepted by a day asks nothing of the authors", () => {
  const one = (t) => shown(page(`<h2>Overview</h2><p>${t}</p>`))[0];
  assert.equal(one("All papers accepted for Volume 20 by July 1, 2027 will form the programme of the meeting.").status, "other");
  assert.equal(one("Presenters of papers accepted for a talk must register by July 1, 2027.").status, "day");
  assert.equal(one("Late abstracts will be accepted until July 1, 2027.").status, "day");
});

test("a day that comes back every month is shown and proves no date", () => {
  const list = shown(page("<h2>Important dates</h2><table><tr><th>Track</th><th>Submission deadline</th><th>Notification</th></tr><tr><td>Research</td><td>1<sup>st</sup> of every month<br>until March 2027</td><td>15th of the next month</td></tr></table>"));
  assert.deepEqual(list.map((v) => [v.status, v.claimed]), [["held", "1st of every month"], ["held", "15th of the next month"]]);
  assert.match(list[0].message, /a rule for this day, not one date/);
  assert.deepEqual(shown(page("<p>Our journal appears every month. The first of the two rounds is over.</p>")), []);
});

test("cycles named by a month, and decisions on papers accepted with conditions, are steps of their own", () => {
  const cycle = (m, a, b) => `<h3>${m} Cycle</h3><ul><li>Full paper submission: ${a}</li><li>Notification: ${b}</li></ul>`;
  assert.deepEqual(shown(page(`<h2>Dates</h2>${cycle("April", "15 April 2027", "27 July 2027")}${cycle("September", "9 September 2027", "21 December 2027")}`)).map((v) => v.status), ["day", "day", "day", "day"]);
  assert.deepEqual(shown(page("<h2>Dates</h2><p>Notification of decisions: 5 May 2027</p><p>Final decisions on conditionally accepted papers: 20 May 2027</p>")).map((v) => v.status), ["day", "day"]);
  assert.deepEqual(shown(page("<h2>Dates</h2><p>April deadline</p><p>Paper submission: 15 April 2027</p><h2>News</h2><p>Paper submission: 9 May 2027</p>")).map((v) => v.reason), ["sources_disagree", "sources_disagree"], "a month alone names no round");
});

test("the day a tutorial is presented is no other day for its proposal", () => {
  assert.deepEqual(shown(page("<h2>Tutorials</h2><p>We call for the submission of proposals for tutorials to be presented on Tuesday June 29, 2027.</p><h2>Submission Deadline</h2><p>All tutorial proposals must be received by February 14, 2027.</p>")).map((v) => v.status), ["other", "day"]);
});

test("under the title Deadlines a line without such a word is due too, an opening or the event is not", () => {
  const under = (h) => shown(page(`<h1>Harbor Society</h1><p>Welcome</p><h4>${h}</h4>${["January 5, 2027: Survey of programme directors", "February 8, 2027: Theme issue on the role of rivers", "February 9, 2027: Call for new faculty", "March 1, 2027: Registration opens", "March 2, 2027: Reviews released", "June 7, 2027: Annual conference"].map((t) => `<p>${t}</p>`).join("")}`)).map((v) => v.status);
  assert.deepEqual(under("Deadlines"), ["day", "day", "day", "other", "other", "other"]);
  assert.deepEqual(under("Events").slice(0, 2), ["other", "other"]);
});

test("words that say until when, and until when a thing opens", () => {
  const one = (t, head = "News") => { const v = shown(page(`<h2>${head}</h2><p>${t}</p>`))[0]; return v.status; };
  assert.equal(one("Valid until March 15, 2027", "Early bird registration fees"), "day");
  assert.equal(one("Valid until March 15, 2027", "Parking"), "other");
  assert.equal(one("You have until 11 February 2027 to benefit from it!"), "day");
  assert.equal(one("Early-bird rates are available until 29 January 2027, with an extension for presenters."), "day");
  assert.equal(one("February 1, 2027 | CFP Closes"), "day");
  assert.equal(one("February 1, 2027 | CFP Opens"), "other");
  assert.equal(one("The poster submission system will open on or before February 1, 2027."), "other");
  assert.equal(one("Official acceptance and rejection notifications will be issued on 28 January 2027."), "day");
  assert.equal(one("Please submit your proposal by email to the office by 11.59pm GMT on Friday 15 January 2027."), "proven");
});

test("a second list of steps under a title of its own is another call, whether the title is a heading or a line", () => {
  const steps = (a, b, c, first = "Paper Submission") => `<p>${first}: ${a}</p><p>Authors Notification: ${b}</p><p>Camera Ready and Registration: ${c}</p>`;
  const list = shown(page(`<h2>IMPORTANT DATES</h2><h3>Regular Papers</h3>${steps("January 4, 2027", "February 15, 2027", "March 1, 2027")}</div><h2>FURTHER DATES</h2><p><b>Abstracts</b></p>${steps("February 16, 2027", "March 2, 2027", "March 10, 2027", "Abstract Submission")}`));
  assert.deepEqual(list.map((v) => v.status), Array(6).fill("day"));
  assert.equal(list[4].label, "Abstracts: Authors Notification");
  // The same call told twice still disagrees.
  assert.ok(shown(page(`<h2>Important Dates</h2>${steps("January 4, 2027", "February 15, 2027", "March 1, 2027")}<h2>Timeline</h2>${steps("January 9, 2027", "February 19, 2027", "March 8, 2027")}`)).every((v) => v.reason === "sources_disagree"));
});

test("steps with a word of their own are no other day for each other", () => {
  const all = (...l) => shown(page(`<h2>Dates</h2>${l.map((t) => `<p>${t}</p>`).join("")}`)).map((v) => v.status);
  assert.deepEqual(all("Abstract submission deadline: 5 January 2027", "Submission of revised abstracts: 30 January 2027"), ["day", "day"]);
  assert.deepEqual(all("Intention to submit regular papers: 5 January 2027", "Regular papers submission: 30 January 2027"), ["day", "day"]);
  assert.deepEqual(all("The deadline for submission of individual abstracts is 16 January 2027.", "Upon acceptance of abstracts, full papers must be submitted by 30 April 2027."), ["day", "day"]);
  assert.deepEqual(all("A link to the submission site will be available on the home page on 6 January 2027.", "All papers must be submitted by 13 February 2027."), ["other", "day"]);
  assert.deepEqual(all("April 30, 2027: Delivery of final versions of full papers for the proceedings.", "May 2, 2027: Delivery of final versions of multimedia files for the website."), ["day", "day"]);
});

test("the year that the title of the list gives", () => {
  const list = (h, extra = "") => shown(page(`<h1>Harbor 2027</h1><p>Welcome</p><h2>${h}</h2><p>January 31: Deadline for submissions</p><p>March 29: Notifications to authors</p>${extra}<h2>Venue</h2><p>July 9: Deadline for hotels</p>`));
  assert.deepEqual(list("Important Dates in 2027").map((v) => [v.status, v.date ?? v.reason]), [["day", "2027-01-31"], ["day", "2027-03-29"], ["held", "year_missing"]]);
  assert.equal(list("Important Dates in 2027")[0].year_line, "2027");
  assert.ok(list("Important Dates of Harbor 2027").every((v) => v.reason === "year_missing"), "the year of the event");
  assert.equal(list("Important Dates in 2027", "<p>November 3, 2026: Abstract deadline</p>")[0].reason, "year_missing");
});

test("the hour and the zone beside it, however they are written", () => {
  const one = (t) => { const v = shown(page(`<h2>Dates</h2><p>${t}</p>`))[0]; return [v.status, v.time, v.zone, v.label]; };
  assert.deepEqual(one("Submission deadline: February 9, 2027, at 11:59 pm eastern"), ["proven", "23:59", "Eastern Time", "Submission deadline"]);
  assert.deepEqual(one("Submission deadline: January 10, 2027 at 11:59 PM MT"), ["proven", "23:59", "Mountain Time", "Submission deadline"]);
  assert.deepEqual(one("Submission deadline: January 20, 2027 (23:59, Paris)"), ["proven", "23:59", "Paris", "Submission deadline"]);
  assert.deepEqual(one("Submission deadline of the MT workshop: January 10, 2027").slice(0, 3), ["day", undefined, undefined]);
  assert.deepEqual(one("Submission deadline: December 14 , 2027").slice(0, 1), ["day"]);
});

test("a lone day stands with the name that is a heading, and not under the heading before", () => {
  const list = shown(page(`<h4>Main themes</h4><p>Rivers and harbours</p>${[["February 15, 2027", "Deadline for abstract submission"], ["February 28, 2027", "Notification of abstract acceptance"], ["May 31, 2027", "Final deadline for paper submission"]].map(([d, n]) => `<div>${d}</div><h4>${n}</h4><div>${d}</div>`).join("")}`));
  assert.deepEqual(list.map((v) => [v.status, v.label]), [["day", "Deadline for abstract submission"], ["day", "Notification of abstract acceptance"], ["day", "Final deadline for paper submission"]]);
  assert.deepEqual(shown(page("<h2>Dates</h2><p>Notification to authors: February 2027 (GMT+02)</p><p>Early bird fee deadline: 10 March 2027 (GMT+02)</p>"))[0].label, "Early bird fee deadline");
});

test("a day alone below a deadline that is earlier than it did not move it", () => {
  const two = (d) => shown(page(`<h1>Harbor 2027</h1><p>Deadline is 30 January 2027</p><p>${d}</p><p>The congress takes place in Seoul.</p>`))[0].status;
  assert.deepEqual([two("28 December 2026"), two("10 February 2027")], ["day", "held"]);
});

test("the year on the line below every lone day, also where each name is a heading", () => {
  const card = (d, y, n) => `<div>${d}</div><div>${y}</div><h3>${n}</h3>`;
  const cards = [["10Nov", "2026", "Call for submissions"], ["31Jan", "2027", "Submission deadline for papers"], ["30Apr", "2027", "Early bird registration deadline"]];
  assert.deepEqual(shown(page(`<h2>Key Dates</h2>${cards.map((c) => card(...c)).join("")}`)).map((v) => [v.status, v.date ?? v.claimed]), [["other", "2026-11-10"], ["day", "2027-01-31"], ["day", "2027-04-30"]]);
  assert.equal(shown(page(`<h2>Key Dates</h2>${card(...cards[1])}<div>4 May</div><h3>Final registration deadline</h3>`))[1].reason, "year_missing");
});

test("a name that ends in a colon stands over its day, whatever the other days of the list do", () => {
  const list = shown(page("<h2>IMPORTANT DATES</h2><p>June 6 - 9, 2027,</p><p>Bled, Slovenia</p><p>The system opens in January 2027</p><p>Paper submission due:</p><p>February 22, 2027</p><p>Notification of acceptance:</p><p>April 12, 2027</p><p>Final papers due:</p><p>May 2, 2027</p><p>Contact us</p>"));
  assert.deepEqual(list.slice(1).map((v) => [v.status, v.label]), [["day", "Paper submission due:"], ["day", "Notification of acceptance:"], ["day", "Final papers due:"]]);
});

test("the outcome of the selection is an answer, no other day for the abstract", () => {
  assert.deepEqual(shown(page("<h2>Dates</h2><p>Deadline for abstract submission: 1 February 2027</p><p>Outcome abstract selection: 21 March 2027</p>")).map((v) => v.status), ["day", "day"]);
});

test("tracks under titles that say the step: submission, notification, camera ready", () => {
  const part = (title, ...rows) => `<tr><td colspan="2">${title}</td></tr>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}`;
  const table = `<h2>Important dates</h2><table>${part("Research Papers", ["Paper Submission", "23 February 2027"], ["Rebuttal (start)", "13 April 2027"], ["Rebuttal (end)", "20 April 2027"])}${part("Submission Dates", ["Industry Papers", "23 March 2027"], ["Grand Challenge paper", "18 April 2027"])}${part("Notification Dates", ["Industry Papers", "21 April 2027"], ["Grand Challenge", "11 May 2027"])}${part("Camera Ready", ["Industry Papers", "14 May 2027"], ["Grand Challenge", "25 May 2027"])}</table>`;
  assert.deepEqual(shown(page(table)).map((v) => v.status), ["day", "other", "day", "day", "day", "day", "day", "day", "day"]);
});

test("the list of the workshops is no other answer to that of the papers", () => {
  const list = (n, d) => `<ul><li>Submission Deadline: ${d}</li><li>Author Notification: ${n}</li></ul>`;
  const both = (second) => shown(page(`<h1>Call for Papers</h1><h2>Deadlines</h2>${list("May 13, 2027", "Mar 11, 2027")}<h2>${second}</h2><p>Dates for the authors:</p>${list("May 30, 2027", "May 16, 2027")}`)).map((v) => v.status);
  assert.deepEqual(both("Call for Workshops"), ["day", "day", "day", "day"]);
});

test("a news card names no day by the sentence of its headline", () => {
  assert.equal(shown(page(`<h2>News</h2><ul><li><p>17 February 2027</p><p>The submission period for videos has been updated.</p><p>Read more about it here.</p></li></ul>`))[0].reason, "date_alone");
});

test("open from early January to a day, refunds up to a day", () => {
  assert.deepEqual(shown(page("<p>Abstract submission is open from early January to 15 February 2027, 24:00 CET.</p><p>Refunds of registration fees are available up to 11 January 2027.</p><p>The exhibition is open from early June to 15 July 2027.</p>")).map((v) => v.status), ["proven", "day", "other"]);
});

test("the year of a line in its first cell, MM/YYYY", () => {
  const list = shown(page("<table><tr><td>01/2027</td><td>Early bird registration ends on 15 January at 23:59 UTC</td></tr><tr><td>02/2027</td><td>Abstracts close on 15 January at 23:59 UTC</td></tr></table>"));
  assert.deepEqual(list.map((v) => [v.status, v.date ?? v.reason]), [["proven", "2027-01-15"], ["held", "year_missing"]]);
});

test("proposals for sessions are due, a discount expires, deadlines to keep in mind", () => {
  const list = (h, ...rows) => shown(page(`<h2>${h}</h2><ul>${rows.map((r) => `<li>${r}</li>`).join("")}</ul>`)).map((v) => v.status);
  assert.deepEqual(list("Dates", "Proposals for Focused Sessions: Mar 31, 2027", "Hotel discount expires: Feb 17, 2027", "Parallel sessions: Jun 2, 2027"), ["day", "day", "other"]);
  assert.deepEqual(list("Deadlines to keep in mind", "RIVER 2027: 15 January 2027"), ["day"]);
});

test("5pm CT is Central Time", () => {
  const v = shown(page("<p>Submissions will close on February 3, 2027 5pm CT.</p>"))[0];
  assert.deepEqual([v.status, v.zone, v.start_utc], ["proven", "Central Time", "2027-02-03T23:00:00Z"]);
});

test("two lists whose lines say no more than 'site opens', 'site closes', under a title each", () => {
  const list = (h, a, b) => `<p>${h}</p><ul><li>Submission site opens: ${a}</li><li>Submission site closes: ${b}</li></ul>`;
  assert.deepEqual(shown(page(`<h3>Timeline and key deadlines</h3>${list("Regular Abstract Submission", "Monday, January 4, 2027", "Friday, February 5, 2027 at 11:59 PM EST")}${list("Late-Breaking Abstract Submission", "Monday, March 1, 2027", "Thursday, April 1, 2027, at 11:59 PM EDT")}`)).map((v) => v.status), ["other", "proven", "other", "proven"]);
});

test("rates that apply begin, reduced prices end; encore abstracts are a call of their own", () => {
  assert.deepEqual(shown(page("<table><tr><td>Advance Registration Rates Apply</td><td>May 4, 2027</td></tr><tr><td>Reduced prices until January 31, 2027</td></tr><tr><td>Hotel Room Rate Expiration</td><td>May 17, 2027</td></tr><tr><td>Abstract submission deadline</td><td>March 8, 2027</td></tr><tr><td>Encore Abstract submission deadline</td><td>May 10, 2027</td></tr></table>")).map((v) => v.status), ["other", "day", "day", "day", "day"]);
});

test("before and until in front of the day, what is due behind it", () => {
  assert.deepEqual(shown(page("<ul><li>Before 30 April 2027 – Express your interest by contacting the office</li><li>15 Aug 2027 – full bidding documents must be sent to the board</li><li>Until 10 June 2027 – the posters will be on display</li></ul>")).map((v) => v.status), ["day", "day", "held"]);
});

test("under 'Submission Key Dates' a row without the word is due as well, and has its name", () => {
  const list = (h, ...rows) => shown(page(`<h2>${h}</h2>${rows.map((r) => `<p>${r}</p>`).join("")}`)).map((v) => [v.status, v.label]);
  const rows = ["Paper submission", "17 January 2027", "Short Pitch Reel", "22 January 2027", "Notification", "30 January 2027"];
  assert.deepEqual(list("Submission Key Dates and Links", ...rows), [["day", "Paper submission"], ["day", "Submission Key Dates and Links: Short Pitch Reel"], ["day", "Notification"]]);
  assert.deepEqual(list("Key Dates", ...rows)[1], ["other", "Short Pitch Reel"]);
});

test("names with leader dots over their days", () => {
  assert.deepEqual(shown(page("<h3>Dates</h3><p>Abstract submission site opens ....................</p><p>Monday, January 4, 2027</p><p>Abstract submission site closes ..............</p><p>Friday, March 5, 2027</p><p>Last day to withdraw an abstract ............</p><p>Friday, March 12, 2027</p>")).map((v) => [v.status, v.label]), [["other", "Abstract submission site opens"], ["day", "Abstract submission site closes"], ["day", "Last day to withdraw an abstract"]]);
});

const seen = (body, f = (v) => v.reason ?? `${v.status} ${v.date ?? findDates(v.unit).dates[0].text} ${v.label}`) => shown(page(body)).map(f);
const listOf = (h, ...rows) => `<h2>${h}</h2><ul>${rows.map((r) => `<li>${r}</li>`).join("")}</ul>`;

test("a weekday before the date makes no sentence of a line", () => {
  assert.deepEqual(seen(listOf("Important Dates", "Wednesday, April 21, 2027 \u2013 Abstract deadline", "Friday, May 21, 2027 \u2013 Notification")), ["day 2027-04-21 Abstract deadline", "day 2027-05-21 Notification"]);
});

test("two UTC offsets in one note prove no zone", () => {
  assert.equal(seen("<p>All deadlines are 23:59 (UTC-12), which is UTC+2 for us.</p><p>Papers are due March 15, 2027.</p>", (v) => v.status).at(-1), "day");
});

test("more things to send, and what is only there to see", () => {
  const rows = ["Copyright forms", "Letters of intent", "Expressions of interest", "Supplementary material", "Upload of presentations", "Notification of whether the proposal is funded", "Closing date", "Announcement of successful talks", "Review results available", "List of accepted papers available", "Posted on"];
  assert.deepEqual(seen(listOf("Important Dates", ...rows.map((r) => `${r}: 15 March 2027`)), (v) => v.status), ["day", "day", "day", "day", "day", "day", "day", "day", "day", "other", "other"]);
});

test("journal papers already published can be due, workshops alone are the event", () => {
  assert.deepEqual(seen(listOf("Important Dates", "Published Journal Papers Due: 6 January 2027", "Workshops: 8 February 2027", "Proposals for workshops: 8 January 2027"), (v) => v.status), ["day", "other", "day"]);
});

test("an offer that must be notified to the office is no notification to the authors", () => {
  assert.deepEqual(seen("<p>Acceptance of this offer must be notified to the Office by no later than 28 January 2027.</p><h2>Important Dates</h2><ul><li>Notification sent to authors: 14 January 2027</li></ul>", (v) => v.status), ["day", "day"]);
});

test("the leaf of a calendar over two or three lines", () => {
  const leaf = (...d) => (n) => `<div>${d.map((x) => `<div>${x}</div>`).join("")}<h4>${n}</h4></div>`;
  assert.deepEqual(seen(`<h2>Key Dates</h2>${leaf("15", "Jan 2027")("Abstract deadline")}${leaf("20", "Feb 2027")("Notification")}`), ["day 2027-01-15 Abstract deadline", "day 2027-02-20 Notification"]);
  assert.deepEqual(seen(`<h2>Key Dates</h2>${leaf("Jan", "15", "2027")("Abstract deadline")}${leaf("Feb", "20", "2027")("Notification")}`), ["day 2027-01-15 Abstract deadline", "day 2027-02-20 Notification"]);
});

test("the last unknown name of a list, and a sentence over its first date", () => {
  const rows = ["Paper submission", "17 January 2027", "Notification", "30 January 2027", "Summer Gathering", "1 July 2027"].map((x) => `<p>${x}</p>`).join("");
  assert.deepEqual(seen(`<h2>Key Dates</h2>${rows}<h2>Venue</h2>`), ["day 2027-01-17 Paper submission", "day 2027-01-30 Notification", "other 1 July 2027 Summer Gathering"]);
  assert.deepEqual(seen(`<h2>Key Dates</h2><p>Please note the dates below and plan well.</p><p>17 January 2027</p><p>Paper submission</p><p>30 January 2027</p><p>Notification</p><h2>Venue</h2>`), ["day 2027-01-17 Paper submission", "day 2027-01-30 Notification"]);
});

test("the same title under each call: the call names the dates", () => {
  const call = (h, a, b) => `<h2>${h}</h2><h3>Important Dates</h3><ul><li>Submission: ${a}</li><li>Notification: ${b}</li></ul>`;
  assert.deepEqual(seen(`${call("Full Papers", "1 March 2027", "1 April 2027")}${call("Posters", "3 May 2027", "1 June 2027")}`), ["day 2027-03-01 Full Papers: Submission", "day 2027-04-01 Full Papers: Notification", "day 2027-05-03 Posters: Submission", "day 2027-06-01 Posters: Notification"]);
});

test("a title that names a step makes the calls under it due, but not the event", () => {
  const list = (h, d) => `<h3>${h}</h3><ul>${["Oral Presentations", "Workshops"].map((n, i) => `<li>${n}: ${1 + i} ${d} 2027</li>`).join("")}</ul>`;
  assert.deepEqual(seen(`${list("Submission Deadline", "March")}${list("Notification of Acceptance", "April")}${list("Camera Ready", "May")}${list("Programme", "July")}`, (v) => v.status), ["day", "day", "day", "day", "day", "day", "other", "other"]);
});

test("words in brackets about the date are no name, and '(AoE time)' is a zone", () => {
  for (const d of ["15 March 2027 (AoE, firm)", "15 March 2027 (AoE time)"]) assert.deepEqual(seen(`<h2>Important Dates</h2><p>Paper submission</p><p>${d}</p><p>Notification</p><p>15 May 2027</p>`)[0], "proven 2027-03-15 Paper submission", d);
  assert.equal(seen("<h2>Important Dates</h2><p>Paper submission</p><p>15 March 2027 (No extension)</p><p>Notification</p><p>15 May 2027</p>")[0], "day 2027-03-15 Paper submission");
});

test("a colon tells which side the name is on", () => {
  const p = (...l) => seen(`<h2>Important Dates</h2>${l.map((x) => `<p>${x}</p>`).join("")}`);
  assert.deepEqual(p("Paper submission deadline:", "Acceptance notification:", "10 April 2027", "Poster deadline:", "20 April 2027", "Poster notification:", "7 May 2027"), ["day 2027-04-10 Acceptance notification:", "day 2027-04-20 Poster deadline:", "day 2027-05-07 Poster notification:"]);
  assert.deepEqual(p("29 March 2027:", "Paper submission", "4 June 2027:", "Poster submission"), ["day 2027-03-29 Paper submission", "day 2027-06-04 Poster submission"]);
});

test("a line and the answer to it do not disagree", () => {
  assert.deepEqual(seen(listOf("Important Dates", "Special Session proposals: 1 March 2027", "Special Session proposals acceptance notification: 4 March 2027"), (v) => v.status), ["day", "day"]);
  assert.deepEqual(seen(listOf("Important Dates", "Papers: 1 March 2027", "Paper Presentation Videos: 4 September 2027"), (v) => v.status), ["day", "day"]);
});

test("a title over the heads of the columns, and a mark over each name", () => {
  const p = (...l) => seen(`<h2>Dates</h2>${l.map((x) => `<p>${x}</p>`).join("")}`);
  assert.deepEqual(p("Journal Track Submission", "Event", "Date", "Papers due", "1 March 2027", "Notification", "1 May 2027", "Conference Track Submission", "Event", "Date", "Papers due", "9 March 2027", "Notification", "9 May 2027"), ["day 2027-03-01 Journal Track Submission: Papers due", "day 2027-05-01 Journal Track Submission: Notification", "day 2027-03-09 Conference Track Submission: Papers due", "day 2027-05-09 Conference Track Submission: Notification"]);
  assert.deepEqual(p("JOURNAL TRACK", "Submission", "1 March 2027", "JOURNAL TRACK", "Notification", "1 May 2027", "TUTORIALS", "Submission", "9 March 2027", "TUTORIALS", "Notification", "9 May 2027"), ["day 2027-03-01 JOURNAL TRACK: Submission", "day 2027-05-01 JOURNAL TRACK: Notification", "day 2027-03-09 TUTORIALS: Submission", "day 2027-05-09 TUTORIALS: Notification"]);
});

test("lines that are no titles of what follows", () => {
  for (const l of ["Format: up to five pages", "Please check the site of the workshop for details", "Submission site: https://a.example/", "See the accepted tutorials.)"]) assert.deepEqual(seen(`<h2>Papers</h2><p>${l}</p><ul><li>Submission due: 5 March 2027</li></ul>`), ["day 2027-03-05 Papers: Submission due"], l);
  assert.ok(seen("<h2>Registration</h2><p>Author registration deadline 1 March 2027</p><p>For the papers of the main track</p><p>Author registration deadline 29 March 2027</p><p>For the papers of the workshops</p><p>Early bird registration deadline 30 March 2027</p>", (v) => v.label).every((l) => !/For the papers/.test(l)));
});

test("in news the day in front is that of the posting, and a deadline that no longer applies is none", () => {
  assert.deepEqual(seen(listOf("News", "16 January 2027: Workshop submission closed", "[16/01/2027] Grand Challenge deadline extended", "15 January 2027: Abstract submission deadline"), (v) => v.status), ["other", "other", "day"]);
  assert.deepEqual(seen(listOf("News", "[2027-02-05] Extended deadlines", "[29 May 2027] For questions about the registration fee, please write to us"), (v) => v.status), ["other", "other"]);
  assert.equal(seen("<h2>Papers</h2><p>Submission Guidelines - Updated on May 17, 2027</p>", (v) => v.status)[0], "other");
  assert.equal(seen("<p>The camera-ready deadline of 13 October 2027 no longer applies.</p>", (v) => v.status)[0], "other");
});

test("what is over below what is to come: a revision between two answers makes two of them", () => {
  const days = [["Fri 22 Jan 2027", "Revision submission (Round 1)"], ["Fri 12 Feb 2027", "Author Notification (Round 1)"], ["Fri 5 Mar 2027", "Camera Ready (Round 1)"], ["Fri 18 Dec 2026", "Author Notification (Round 1)"], ["Wed 14 Oct 2026", "Submission (Round 1)"]];
  assert.ok(seen(`<h3>Important Dates</h3>${days.map(([d, n]) => `<p>${d}</p><p>${n}</p>`).join("")}`, (v) => v.reason ?? v.status).every((s) => s === "day" || s === "already_past"));
});

test("position papers, journal papers, a revision, words in brackets are things of their own", () => {
  for (const [a, b] of [["Paper submission", "Position paper submission"], ["Paper Submission Due (Regular)", "SPS Journal Paper Submission Due"], ["Paper Submission Due (Regular)", "Paper Revision Due (Regular)"], ["Initial Submissions (L-CSS + CDC)", "Initial Submissions (CDC only)"]]) assert.deepEqual(seen(listOf("Important Dates", `${a}: 1 March 2027`, `${b}: 15 March 2027`), (v) => v.status), ["day", "day"], b);
});

test("rounds named by a month, and what stands under both", () => {
  const list = (t, a, b) => `<p>${t}</p><ul><li>Paper Submission: ${a} 2027</li><li>Notification: ${b} 2027</li></ul>`;
  assert.deepEqual(seen(`<h2>Important Dates</h2>${list("December submission:", "4 March", "31 March")}<p>For papers to be revised:</p><ul><li>Final decision notification: 21 June 2027</li></ul>${list("June submission:", "4 July", "10 September")}<p>For papers to be revised:</p><ul><li>Final decision notification: 14 December 2027</li></ul>`, (v) => v.status), Array(6).fill("day"));
});

test("a schedule under news is no news, 'accepted until' makes the list due, the tutorials of the event are none", () => {
  assert.deepEqual(seen(`<h2>News</h2><h3>Important Dates</h3><ul><li>16 April 2027: Workshop and symposium notification of acceptance</li></ul>`, (v) => v.status), ["day"]);
  assert.deepEqual(seen(listOf("Late registrations are accepted until:", "Non-Speakers: 14 October 2027"), (v) => v.status), ["day"]);
  assert.deepEqual(seen(listOf("Current deadlines", "RIVER 2027 Tutorials, Doctoral Consortium: 21 March 2027", "Paper Submission for Special Sessions and Workshops: 2 March 2027", "Reviews to authors: 9 March 2027"), (v) => v.status), ["other", "day", "other"]);
});

test("an odd quote in a tag and a comma in a selector lose no text", () => {
  assert.deepEqual(seen('<p><a href="https://harbor.example/?conf=river"">Submit</a></p><div style="clear:both"></div><h2>Dates</h2><ul><li>Papers due: 5 March 2027</li></ul><div style="x"></div>'), ["day 2027-03-05 Papers due"]);
  assert.deepEqual(seen("<style>.txt table:is(.listing,.table,.ruled):not(:has(.h)) thead { display:none }</style><h2>Dates</h2><figure class=\"table\"><ul><li>Papers due: 5 March 2027</li></ul></figure>"), ["day 2027-03-05 Papers due"]);
});

test("a remark in a table cell is no title, papers of 8 and of 2 pages are two", () => {
  const rows = [["1 February 2027", "8-page submission deadline<br><em>At this stage you have to provide the title</em>"], ["4 March 2027", "Travel award deadline"], ["1 April 2027", "2-page submission deadline"]];
  assert.deepEqual(seen(`<h2>Dates</h2><table><tr><td>Date</td><td>Deadline</td></tr>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join("")}</table>`), ["day 2027-02-01 8-page submission deadline", "day 2027-03-04 Travel award deadline", "day 2027-04-01 2-page submission deadline"]);
});

test("notes after a date, a closing day, 'by' in front, a deadline in brackets", () => {
  assert.deepEqual(seen("<h2>Important Dates</h2><p>Paper Submission for River:</p><p>11 April 2027 (extended and firm)</p><p>Paper Submission for Others:</p><p>22 March 2027 (extended and firm)</p>", (v) => v.status), ["day", "day"]);
  assert.deepEqual(seen("<h2>Registration</h2><p>Early</p><p>(closes on 22 Jan 2027)</p><p>Standard</p><p>(closes on 15 Feb 2027)</p>", (v) => v.status), ["day", "day"]);
  assert.deepEqual(seen("<h2>News</h2><p>Propose a workshop or a tutorial for RIVER (deadline 2 February 2027).</p><h2>Procedures</h2><p>By 21 May 2027, accepted workshops must provide a short web description.</p><p>Notifications will be provided by email on or before 14 February 2027.</p>", (v) => v.status), ["day", "day", "day"]);
  assert.deepEqual(seen("<h2>Overview</h2><p>Starts 14 Jun 2027</p><p>Ends 17 Jun 2027</p>", (v) => v.status), ["other", "other"]);
});

test("a list of names over their days before a longer line, 'until' in front of its day", () => {
  assert.deepEqual(seen("<h2>Dates</h2><p>Submission</p><p>21 January 2027</p><p>Notification</p><p>11 March 2027</p><p>Workshop</p><p>16-17 June 2027 (welcome reception 15 June)</p>").slice(0, 2), ["day 2027-01-21 Submission", "day 2027-03-11 Notification"]);
  assert.deepEqual(seen("<p>Early Bird Registration Deadline until</p><p>1 April 2027</p><p>Late Registration Deadline until</p><p>22 April 2027</p><p>Registration Category</p><p>Rate</p>"), ["day 2027-04-01 Early Bird Registration Deadline until", "day 2027-04-22 Late Registration Deadline until"]);
});

test("two cycles of which each date was extended, artifacts beside other calls", () => {
  const list = (h, ...r) => `<h3>${h}</h3><ul>${r.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  assert.deepEqual(seen(`<h2>Dates</h2>${list("First Cycle Deadlines", "Paper Submission: 31 January 2027 (Extended)")}${list("Second Cycle Deadlines", "Paper Submission: 6 March 2027 (Extended)")}`, (v) => v.status), ["day", "day"]);
  assert.deepEqual(seen(`<h2>Dates</h2>${list("Datasets", "Submission: 11 January 2027", "Notification: 1 February 2027")}${list("Demos", "Submission: 11 January 2027", "Notification: 1 February 2027")}${list("Artifacts", "Submission - Research Track: 1 February 2027")}`, (v) => v.status), Array(5).fill("day"));
});

test("answers that nothing asked for before them stop nothing", () => {
  assert.ok(seen(`<h2>Dates</h2><ul><li>Notification of acceptance: 5 March 2027</li><li>Paper submission: 9 March 2027</li><li>Notification of acceptance: 5 May 2027</li></ul>`).length === 3);
});

test("the second round of one track beside the workshops, sessions and demos", () => {
  const list = (h, ...r) => `<h3>${h}</h3><ul>${r.map((x) => `<li>${x}</li>`).join("")}</ul>`, two = (h) => list(h, "Paper Submission: 11 January 2027", "Paper Notification: 1 February 2027");
  assert.deepEqual(seen(`<h2>Dates</h2>${list("Research Track - First Round", "Submission: 1 January 2027", "Notification: 8 January 2027")}${list("Research Track - Second Round", "Notification: 22 January 2027")}${two("Workshop Proposals")}${two("Special Session Proposals")}${two("Demos")}`, (v) => v.status), Array(9).fill("day"));
});

test("papers for the workshops, reviews due, a final version after feedback are no second date of the papers", () => {
  for (const rows of [["Paper Submission Deadline: 26 January 2027", "Paper Submission for Special Sessions and Workshops: 31 January 2027"], ["Session Paper Submission Deadline: 20 June 2027", "Session Paper Reviewing Deadline: 20 July 2027"], ["Submission deadline: 10 January 2027", "Feedback to authors: 30 January 2027", "Final case submission: 26 February 2027"]]) assert.ok(seen(listOf("Dates", ...rows), (v) => v.status).every((s) => s !== "held"), rows[0]);
});

test("the day from which a fee applies is no deadline, a release with the answers is one, '8th June 10.00' is June 8", () => {
  assert.deepEqual(seen("<h2>Dates</h2><h3>18 April 2027</h3><p>Late Registration applies from</p><h3>22 January 2027</h3><p>Programme release</p><p>The programme will be published and the authors will be notified at the same time.</p>", (v) => v.status), ["other", "day"]);
  assert.deepEqual(seen("<table><tr><td>17 April 2027</td><td>Early bird registration deadline</td></tr><tr><td>18 April 2027</td><td>Late Registration applies from</td></tr></table>", (v) => v.status), ["day", "other"]);
  assert.deepEqual(seen("<h2>Tours</h2><p>Date and Time: 8th June 10.00-13.00</p>", (v) => v.claimed), ["8th June"]);
});

test("results released to authors are an answer, which has no last hour", () => {
  const [v] = shown(page("<p>All deadlines are 23:59 AoE.</p><h2>Dates</h2><ul><li>1st round review results released to authors: 27 August 2027</li></ul>")); assert.deepEqual([v.status, v.time ?? ""], ["day", ""]);
});

test("names and sentences by which nothing is due, and three by which something is", () => {
  const list = (...rows) => seen(listOf("Important dates", ...rows), (v) => v.status);
  assert.deepEqual(list("Draft Paper Reviews Completed: 8 November 2027", "Papers assigned to reviewers: 9 November 2027", "Camera-ready instructions sent: 30 November 2027", "Late registration fee applies: 2 December 2027", "Proposal review: 3 December 2027"), Array(5).fill("other"));
  assert.deepEqual(list("Commitment after meta-reviews: 23 December 2027", "Working groups submit draft for external review: 24 December 2027"), ["day", "day"]);
  assert.deepEqual(seen("<h2>Dates</h2><p>All deadlines were moved on 10 January 2027.</p><p>Authors who submitted before 19 January 2027 need not resubmit.</p><p>The invoice must be paid within 30 days, at the latest by 3 May 2027.</p>", (v) => v.status), ["other", "other", "day"]);
  assert.deepEqual(seen("<h2>Registration fees</h2><p>Early: until 2 April 2027</p><p>Regular: from 3 April 2027</p>", (v) => v.status), ["day", "other"]);
});

test("two notifications under two titles keep the titles in their names", () => {
  assert.deepEqual(seen("<h2>Dates and Deadlines</h2><h3>Paper Submissions</h3><table><tr><td>Author Notification (Final Decisions)</td><td>May 03 '27</td></tr></table><h3>Workshops</h3><table><tr><td>Workshop Application Notification</td><td>Feb 26 '27</td></tr></table>", (v) => v.label), ["Author Notification (Final Decisions)", "Workshop Application Notification"]);
});

test("versions of a paper, and sentences that repeat their own title, are different days", () => {
  assert.deepEqual(seen(listOf("Important dates", "Deadline for initial paper submission: February 8, 2027", "Deadline for improved paper version: May 10, 2027", "Deadline for proceedings version of paper: September 30, 2027"), (v) => v.status), ["day", "day", "day"]);
  assert.deepEqual(seen("<h2>Important dates</h2><div><b>June 21, 2027</b><p>End of shepherding</p><p>Deadline for conference version of paper</p></div>", (v) => `${v.status} ${v.label}`), ["day Deadline for conference version of paper"]);
  const part = (title, ...lines) => `<h3>${title}</h3>${lines.map((l) => `<p>${l}</p>`).join("")}`;
  assert.deepEqual(seen(part("Plenary Talks", "Titles and Abstracts for Plenary Talks are due on March 1, 2027") + part("Contributed Minisymposia", "Titles and Abstracts of Talks in Contributed Minisymposia are due on April 12, 2027", "Notification of Contributed Minisymposium Acceptance by March 15, 2027") + part("Funding", "Notification of travel funding decisions by April 12, 2027"), (v) => v.status), ["day", "day", "day", "day"]);
  assert.deepEqual(seen("<h2>Hotel</h2><p>The release date for these rooms is May 14th, 2027</p><h2>Registration</h2><p>Early (before 30 April 2027): 300 EUR</p>", (v) => v.status), ["day", "day"]);
});

test("what a day after \"by\" or \"until\" asks of the reader, and what it only tells", () => {
  const due = (line) => seen(`<h2>Info</h2><p>${line}</p>`, (v) => v.status === "day")[0];
  for (const line of ["Abstracts (max. 300 words) are to be sent by 2 March 2027.", "You will hear from us by 16 April 2027.", "Successful candidates will be contacted by 18 April 2027.", "Please let us know by 2 June 2027 if you plan to attend.", "RSVP by 3 June 2027.", "Notifications of acceptance are expected by January 31, 2027.", "Accepted proposals will be announced (for each submitter) by January 31, 2027.", "Presenter confirmation: 15 March 2027", "Participants need to sign up before 6 June 2027.",
    "If a substitution is needed, contact help@example.org by February 25, 2027, to have the author changed.", "Hybrid session request (for organizers): 15 April 2027", "Nominations for the Young Researcher Award: 31 January 2027"]) assert.equal(due(line), true, line);
  for (const line of ["Accepted abstracts are embargoed until the close of the congress on April 18, 2027.", "Papers published before 1 January 2027 are not eligible.", "All deadlines will be confirmed by 15 January 2027.", "Videos will be available until 30 September 2027.", "Posters must be removed by 5pm on 7 June 2027.",
    "Refunds will be paid by 30 June 2027.", "We expect 500 submissions by 1 February 2027.", "Membership is valid until 31 December 2027.", "The proceedings volume is due out on 1 October 2027.", "Papers appear online by 15 May 2027.", "Submissions so far: 120 (as of 4 January 2027).", "Work completed before 1 January 2027 is eligible.", "Monday 7 June 2027: Paper sessions and closing", "12 March 2027 Webinar: How to write a good abstract", "Students must be enrolled on 1 March 2027."]) assert.equal(due(line), false, line);
});

test("a day over two lines that say what is due names both", () => {
  assert.deepEqual(seen("<h2>Important dates</h2><p>March 10, 2027: Draft slides due</p><p>Wednesday, March 17, 2027</p><p>Final slides due—any edits after this point must be made on site.</p><p>Final posters due—no edits possible after this date.</p>", (v) => `${v.status} ${v.date} ${v.label.includes("slides")} ${v.label.includes("posters")}`), ["day 2027-03-10 true false", "day 2027-03-17 true true"]);
});

test("two workshops, issues or news posts have a deadline each", () => {
  const all = (html) => seen(html, (v) => v.status);
  for (const [a, b] of [["Workshop on Graph Learning", "Workshop on Robot Safety"], ["Autumn issue", "Winter issue"], ["Symposium in Rome", "Symposium in Oslo"], ["Call for Research Papers", "Call for Journal-First Submissions"]]) assert.deepEqual(all(`<h2>${a}</h2><p>Submission deadline: 1 March 2027</p><h2>${b}</h2><p>Submission deadline: 8 March 2027</p>`), ["day", "day"], a);
  assert.deepEqual(seen("<h2>News</h2><p>22.12.2026</p><p>PUBLISHED: Science Video Competition</p><p>Submission deadline: 30.04.2027</p><p>09.11.2026</p><p>PUBLISHED: Robot Design Challenge</p><p>Submission deadline: 28.02.2027</p>", (v) => v.status === "day" && /Video|Robot/.exec(v.label)[0]).filter(Boolean), ["Video", "Robot"]);
  assert.deepEqual(all("<h2>Autumn issue</h2><p>Submission deadline: 1 March 2027</p><h2>Important dates</h2><p>Submission deadline: 8 March 2027</p>"), ["held", "held"]);
});

test("the end of the regular fee, a request to tell, and a countdown over the dates", () => {
  assert.deepEqual(seen("<h2>Important dates</h2><p>Registration opens: 1 February 2027</p><p>Early bird registration: 30 April 2027</p><p>Regular registration: 31 May 2027</p>", (v) => v.status), ["other", "day", "day"]);
  assert.deepEqual(seen("<h2>Important dates</h2><h4>Early registration</h4><p>7 March 2027</p><h4>Late registration</h4><p>25 March 2027</p>", (v) => v.status), ["day", "day"]);
  assert.deepEqual(seen("<h2>Important dates</h2><p>Early bird registration opens: 1 February 2027</p><p>Standard registration: 1 July 2027</p>", (v) => v.status), ["other", "held"]);
  assert.deepEqual(seen("<h2>Abstracts</h2><p>Abstract submission deadline: 16 March 2027</p><h2>Cancelling</h2><p>If no one can present the paper, please inform us by 10 May 2027.</p>", (v) => v.status), ["day", "day"]);
  assert.deepEqual(seen("<p>120 days to the</p><p>opening day</p><p>1 Feb 2027 Abstract submission opens</p><p>15 May 2027 Abstract submission closes</p>", (v) => v.label), ["Abstract submission opens", "Abstract submission closes"]);
});

test("a line with a month and no day, or a zone alone, is no title of the next line", () => {
  assert.deepEqual(seen("<h2>Key Dates</h2><p>Jan 2027 - Early-bird registration</p><p>15 Apr 2027 - Abstract deadline</p><p>31 May 2027 - Author notification</p>", (v) => v.label), ["Abstract deadline", "Author notification"]);
  assert.deepEqual(seen("<h2>Key Dates</h2><p>Deadline abstract submission: 31st of January 2027, 23:59 hrs. GMT +1</p><p>Confirmation of acceptance: 15th of March 2027</p>", (v) => v.label)[1], "Confirmation of acceptance");
});

test("an item of a list is not the title of the lines after it", () => {
  assert.deepEqual(rowsAt(["Important Dates", "Paper submission: July 10, 2027", "Notification of acceptance: Within four weeks of submission", "Registration deadline: July 31, 2027"]).map((v) => v.label), ["Paper submission", "Registration deadline"]);
  assert.deepEqual(rowsAt(["Conference Fees", "Early bird: registration and payment by June 15, 2027.", "Main author: 350 EUR", "Online participant: 200 EUR", "Regular: registration and payment by July 31, 2027."]).map((v) => v.label).filter((l) => /EUR/.test(l)), []);
  assert.deepEqual(rowsAt(["Fees", "Members and guests", "Early", "(closes on 22 January 2027)"]).map((v) => v.label), ["Early: (closes on )"]);
  assert.deepEqual(rowsAt(["Call for papers", "Registrations Open Now", "Abstract submission deadline: July 31, 2027"]).map((v) => v.label), ["Abstract submission deadline"]);
});

test("symposium proposals and abstracts are answered on days of their own", () => {
  assert.deepEqual(seen("<h2>Call for Symposia</h2><p>Authors will be informed of the committee's decisions by 4 February 2027.</p><h2>Call for Abstracts</h2><p>Successful contributors will be notified by 18 March 2027.</p>", (v) => v.reason ?? v.status), ["day", "day"]);
});

test("a plain submission line belongs to the abstracts due that day, not to the later paper", () => {
  const list = "<h2>Key dates</h2><ul><li>15 March 2027: Abstract submission deadline</li><li>15 December 2027: Article submission deadline for the journal issue</li></ul>";
  assert.deepEqual(seen(`${list}<h2>How to submit</h2><p>Submissions should be made by 15 March 2027.</p>`, (v) => v.status), ["day", "day", "day"]);
});

test("two notifications in two copies of one list", () => {
  const steps = [["Notification of abstract acceptance", "January 15, 2027"], ["Full-paper submission deadline", "March 1, 2027"], ["Notification of full-paper acceptance", "April 15, 2027"]];
  assert.deepEqual([...new Set(seen(`<h2>Important dates</h2><ul>${steps.map(([s, d]) => `<li>${s}: ${d}</li>`).join("")}</ul><h2>Deadlines</h2>${steps.map(([s, d]) => `<p>${s}:</p><p>${d}.</p>`).join("")}`, (v) => v.status))], ["day"]);
});

test("a contribution to the proceedings and the last changes to an abstract are due", () => {
  assert.deepEqual(rowsAt(["Important Dates", "Contribution to proceedings: August 1, 2027", "Last changes to abstracts for publication: May 3, 2027"]).map((v) => v.status), ["day", "day"]);
});

test("a price is no title, a counter that is open for some hours is no deadline", () => {
  assert.deepEqual(rowsAt(["Registration Categories:", "$395.00 early registration before April 15, 2027", "$475.00 standard registration", "$250.00 student early registration before April 15, 2027"]).map((v) => v.label), ["$395.00 early registration (before this day)", "$250.00 student early registration (before this day)"]);
  assert.deepEqual(rowsAt(["Important dates", "Conference fee payment: May 5, 2027", "May 24, 2027 - late afternoon registration only (18:00 - 21:00)"]).map((v) => v.status), ["day", "other"]);
});

test("the fee of a paper and the paper itself have days of their own", () => {
  const list = "<h2>Key dates</h2><ul><li>Assessed paper submission deadline: 11 April 2027</li><li>Unassessed paper submission deadline: 25 April 2027</li></ul><h2>Authors</h2>";
  assert.deepEqual(seen(`${list}<p>The additional fee for an extra paper must be paid before 11 April 2027.</p>`, (v) => v.status), ["day", "day", "day"]);
  assert.ok(seen(`${list}<p>Unassessed papers must be submitted before 11 April 2027.</p>`, (v) => v.reason).includes("sources_disagree"));
});

test("a reception with hours and a registration that opens that day are not due, a revision is a step of its own", () => {
  assert.deepEqual(rowsAt(["Preliminary schedule", "Wednesday, May 26, 2027:", "Registration and Welcoming Reception: 8:00 \u2013 10:00 PM"]).map((v) => v.status), ["other"]);
  assert.deepEqual(rowsAt(["Key Dates", "Registration opens: 5 June 2027", "Workshop registration: 5 June 2027", "Early registration closes: 1 August 2027"]).map((v) => v.reason ?? v.status), ["other", "not_sure", "day"]);
  assert.deepEqual(rowsAt(["Key Dates", "Manuscript submission: by Mar. 14, 2027", "Revision of manuscripts: by Mar. 31, 2027"]).map((v) => v.status), ["day", "day"]);
});

test("the name under a date, the month a call opens in and a fee are no titles of the next date; revisions are due", () => {
  const names = (...lines) => rowsAt(["Key Dates", ...lines]).map((v) => `${v.status} ${v.label}`);
  assert.deepEqual(names("Date October 5, 2026", "Online registration, payment and first announcement", "Deadline March 15, 2027", "Important: the last day of abstract submission", "Date May 3, 2027", "Online registration, payment and notification of abstract acceptance").slice(1).filter((n) => /last day/.test(n)), []);
  assert.deepEqual(names("Call for Abstracts September 2026", "Submission deadline: February 12, 2027"), ["day Submission deadline"]);
  assert.deepEqual(names("Registration fee THB 1,500 for the two-day programme", "Applications open until 31 May 2027"), ["day Applications open until"]);
  assert.deepEqual(names("Revisions: March 20, 2027"), ["day Revisions"]);
});

test("the original and the final abstract, earlybird and last registration, new and final submissions are steps of their own", () => {
  const states = (...lines) => rowsAt(["Key Dates", ...lines]).map((v) => `${v.status} ${v.reason ?? ""} ${v.label}`);
  const days = (...lines) => assert.deepEqual(states(...lines).filter((s) => !s.startsWith("day ")), []);
  days("Original abstract deadline: December 31, 2026", "Final abstract deadline: January 31, 2027");
  days("Abstract acceptance notice: January 15, 2027", "Full paper acceptance notice: March 1, 2027");
  days("16 April 2027 – Earlybird registration discount ends", "31 May 2027 – Registration closes");
  days("Final date for new submissions March 31, 2027", "Final submission deadline April 4, 2027");
  assert.ok(states("Abstract submission deadline: March 1, 2027", "Abstract submission deadline: March 8, 2027").every((s) => s.startsWith("held sources_disagree")));
  assert.deepEqual(states("Abstract submission deadline:", "Early bird closes: January 25, 2027", "Regular registration closes: March 27, 2027"), ["day  Early bird closes", "day  Regular registration closes"]);
});
test("two names are two deadlines, one name on two days is a conflict", () => {
  const n = (...lines) => conflicts(`# Important dates\n${lines.join("\n")}`).length;
  assert.equal(n("Paper submission: 1 March 2027", "Supplementary files: 8 March 2027", "Rebuttal upload: 2 April 2027"), 0);
  assert.equal(n("Video submission deadline: 1 March 2027", "Paper submission: 2 March 2027", "Video submission deadline: 8 March 2027"), 2);
  assert.equal(n("Full paper submission deadline: 1 March 2027", "# How to submit", "Full papers must be submitted by 8 March 2027."), 2, "a sentence about the same thing");
  assert.equal(n("Full paper submission deadline: 1 March 2027", "# Awards", "Workshop papers must be submitted by 8 March 2027."), 0, "a sentence about another thing");
});
test("the outside reader's findings: a table headed by a track, a last day that must not read as an opening, a sentence that points back", () => {
  const of = (html) => { const p = preparePage({ ok: true, url: "https://a.example/", ...readHtml(html, "https://a.example/") }); return p.rows.map((r) => judgeRow(r, p, [p], Date.parse("2026-12-25T00:00:00Z"), { label: "", deadline: true }).label); };
  const table = (head, ...rows) => `<table><tr><th>${head}</th><th>Dates</th></tr>${rows.map((r) => `<tr><td>${r}</td></tr>`).join("")}</table>`;
  assert.deepEqual(of(`<h2>Key dates</h2>${table("Harbor 2027 Conference", "Full paper submission</td><td>18 April 2027")}${table("Doctoral Symposium", "Application submission deadline</td><td>17 April 2027")}`)[1], "Doctoral Symposium: Application submission deadline");
  assert.deepEqual(of("<p>Applications for the workshop are open until 31 May 2027.</p>"), ["Applications for the workshop are open until"]);
  assert.deepEqual(of("<h2>Cancellation policy</h2><p>If you cannot attend, please tell the office by 31 May 2027.</p>"), ["Cancellation policy: If you cannot attend, please tell the office"]);
});
test("a deadline that only the page's title gives is on the screen", () => {
  const p = preparePage({ ok: true, url: "https://a.example/", ...readHtml("<title>Harbor abstracts: Deadline 30 March 2027 | Harbor</title><p>Send your abstract to the committee.</p>", "https://a.example/") });
  assert.equal(p.rows.length, 1);
  assert.equal(judgeRow(p.rows[0], p, [p], Date.parse("2026-12-25T00:00:00Z"), { label: "", deadline: true }).date, "2027-03-30");
});
test("a sentence that points back takes the sentence before it, not the title", () => {
  const p = preparePage({ ok: true, url: "https://a.example/", ...readHtml("<title>Harbor 2027</title><h2>Join us for the Harbor Annual Conference</h2><p>The hotel rate is $249 and rooms can be booked online. This rate is available through January 12, 2027.</p><h2>Dates</h2><p>January 11, 2027 AoE | Paper submission</p><p>Submission of final papers for publication: April 30, 2027</p><p>Paper submission: January 11, 2027</p>", "https://a.example/") });
  const all = p.rows.map((r) => judgeRow(r, p, [p], Date.parse("2026-12-25T00:00:00Z"), { label: "", deadline: true }));
  assert.match(all[0].label, /^The hotel rate is \$249 and rooms can be booked online: This rate is available through/);
  assert.deepEqual(all.slice(1).map((v) => v.status), ["proven", "day", "proven"], "a zone given once for a deadline holds for its other line; final papers for publication are due");
});
test("a period of two weeks and more ends on its last day; a review period, a congress and a short period do not", () => {
  const v = shown(page("<h2>Dates</h2><p>Early registration: 1 April - 30 May 2027</p><p>Late registration: 31 May - 20 June 2027</p><p>Posters may be submitted from 1 February to 16 April 2027.</p><p>Paper submission is open from Monday, 7 December 2026 to Friday, 29 January 2027.</p><p>Review period: 1 February - 1 March 2027</p><p>Summer school: 5 July - 9 July 2027</p><p>50% refund of the fee: 1 - 31 May 2027</p>"));
  assert.deepEqual(v.map((x) => x.date ?? x.reason), ["2027-05-30", "2027-06-20", "2027-04-16", "2027-01-29", "date_range", "several_dates", "2027-05-31"]);
  assert.match(v[3].label, /open until$/);
  assert.equal(v[4].claimed, "2027-02-01 to 2027-03-01");
});

test("the page may end with a line in bold", () => {
  assert.equal(shown(page("<p>Papers are due April 14, 2027.</p><p><b>Harbor Society</b></p>")).length, 1);
});
test("what the development pages p905 to p908 taught", () => {
  const day = (h, ...rows) => seen(listOf(h, ...rows));
  assert.deepEqual(day("Key Dates", "2 April 2027: Deadline for submission of applications for Startups"), ["day 2027-04-02 Deadline for submission of applications for Startups"]);
  assert.deepEqual(seen("<h2>Dates</h2><table><tr><th>Details</th><th>Dates</th><th>Details</th><th>Dates</th></tr><tr><td>Paper submission deadline</td><td>30 March 2027</td><td>Acceptance notification</td><td>30 April 2027</td></tr></table>"), ["day 2027-03-30 Paper submission deadline", "day 2027-04-30 Acceptance notification"]);
  assert.deepEqual(seen("<h2>Late-breaking abstracts</h2><p>This period is for research whose results were not available at the time of the original submission deadline (Tuesday, 12 January 2027).</p>"), ["day 2027-01-12 original submission deadline"]);
  assert.deepEqual(day("Review", "Authors with no decision by 16 August 2027 should contact the office."), ["other 16 August 2027 Authors with no decision by should contact the office"]);
  assert.deepEqual(seen("<p>The Call for Abstracts opens on 14 October 2026 and closes on 25 January 2027.</p>"), ["day 2027-01-25 The Call for Abstracts closes"]);
  assert.deepEqual(day("Dates", "Paper reviews completed. This is not a notification deadline: 1 June 2027").map((s) => s.split(" ")[0]), ["other"]);
  assert.deepEqual(seen("<h2>Dates</h2><p>02Apr</p><p>2027</p><p>Tracks submission deadline</p><p>30Apr</p><p>2027</p><p>Early bird registration deadline</p>"), ["day 2027-04-02 Tracks submission deadline", "day 2027-04-30 Early bird registration deadline"]);
  assert.deepEqual(seen("<h2>Deadlines</h2><p>14 April 2027:</p><p>Presenters notify their intent to present</p><p>(Workshops and Symposia)</p><p>7 May 2027:</p><p>Scholarship applications due</p>")[0], "day 2027-04-14 Presenters notify their intent to present (Workshops and Symposia)");
});

test("what the development pages p917 to p920 taught", () => {
  assert.deepEqual(seen("<p>Step 4</p><p>Complete payment on or before</p><p>31 Mar 2027</p>"), ["day 2027-03-31 Complete payment on or before"]);
  assert.deepEqual(seen("<h4>SUBMISSION DEADLINE</h4><p>8 February 2027 | 8 p.m. ET, USA</p><h4>AUTHOR NOTIFICATIONS</h4><p>19 March 2027</p><h4>MANUSCRIPT DEADLINE</h4><p>13 April 2027 | 8 p.m. ET, USA</p>"),
    ["proven 2027-02-08 SUBMISSION DEADLINE", "day 2027-03-19 AUTHOR NOTIFICATIONS", "proven 2027-04-13 MANUSCRIPT DEADLINE"]);
  assert.deepEqual(seen("<p>Until 15 May 2027 – shortlisted bidders will be notified</p>"), ["day 2027-05-15 shortlisted bidders will be notified"]);
  assert.match(seen("<p>You must be a member (membership valid through May 16, 2027) and logged in.</p>")[0], /^other May 16/);
  assert.match(seen("<p>Session proposals will be listed on the website by February 9, 2027.</p>")[0], /^not_sure/);
  const acceptance = "<p>All times are East Africa Time (UTC+3).</p><h2>Dates</h2><p>Author acceptance deadline: 5pm Wednesday 10 March 2027</p><h2>Offers</h2><p>Offers have to be answered by Wednesday 10 March 2027.</p>";
  assert.deepEqual(seen(acceptance, (v) => `${v.status} ${v.time ?? ""}`), ["proven 17:00", "day "]);
});

test("what an outside reader found on 147 known pages", () => {
  const all = (body) => seen(body, (v) => [v.status, v.date ?? v.claimed, v.time, v.zone, v.label].filter(Boolean).join(" "));
  assert.deepEqual(all("<p>Deadline for receipt of abstracts is 23.59 CET on February 11, 2027</p>"), ["proven 2027-02-11 23:59 CET Deadline for receipt of abstracts"]);
  // The page's own hour for the zone that the line names.
  assert.equal(shown(page("<p>All deadlines are 23:59 AoE.</p><p>Demo submission deadline: 15th January 2027 AoE</p>"))[0].time_assumed, false);
  assert.deepEqual(all("<p>All deadlines close at 23:59 (Paris time) on the indicated dates.</p><p>Paper submission deadline: March 1, 2027</p><p>Acceptance notification: March 15, 2027</p>"),
    ["proven 2027-03-01 23:59 Paris time Paper submission deadline", "day 2027-03-15 Acceptance notification"]);
  // The zone in one deadline's name is not the zone of the next one.
  assert.deepEqual(all("<p>Abstract submission deadline (edits close midnight CET)</p><p>31 January 2027</p><p>Deadline for presenting authors to register</p><p>22 February 2027</p>").at(-1), "day 2027-02-22 Deadline for presenting authors to register");
  assert.deepEqual(all("<p>Early registration deadline: before March 15, 2027</p>"), ["day 2027-03-15 Early registration deadline (before this day)"]);
  assert.deepEqual(all("<p>Early Bird</p><p>Before June 18, 2027</p><p>Register Now</p>"), ["day 2027-06-18 Early Bird (before this day)"]);
  assert.deepEqual(all("<h3>Paper submission and registration</h3><p>February 1st - July 27th, 2027</p><p>April 16th, 2027: Paper submission deadline</p><p>May 15th, 2027: Notification</p><p>June 15th, 2027: Registration ends</p>")[0].slice(0, 4), "held");
  assert.deepEqual(all("<p>March 2, 2027: Abstract Submission Deadlines:</p><p>Student Poster Competition</p><p>Program for High School Students</p><p>March 5, 2027: Membership application deadline</p>")[0], "day 2027-03-02 Abstract Submission Deadlines: Student Poster Competition; Program for High School Students");
  assert.deepEqual(all("<p>Submission deadline: February 1, 2027</br>Decisions: March 31, 2027</br></p>"), ["day 2027-02-01 Submission deadline", "day 2027-03-31 Decisions"]);
  assert.deepEqual(all("<h2>Submit a contribution</h2><p>Full papers (once accepted) are limited to 4 pages. Deadline: March 1, 2027</p>"), ["day 2027-03-01 Full papers are limited to 4 pages: Deadline"]);
});

test("what the development pages p921 and p922 taught", () => {
  // Dates that the page breaks over two lines.
  assert.deepEqual(seen("<h2>Dates</h2><p>January 2 –</p><p>February 28, 2027</p><p>Abstract submission</p><p>March 1 -</p><p>May 31, 2027</p><p>Early-bird registration</p>"), ["day 2027-02-28 Abstract submission", "day 2027-05-31 Early-bird registration"]);
  assert.deepEqual(seen("<h2>Dates</h2><h3>2026</h3><p>1<br>Dec</p><p>Registration opens</p><h3>2027</h3><p>16<br>Apr</p><p>Abstract submission deadline</p>").at(-1), "day 2027-04-16 Abstract submission deadline");
  // "2" is the number of a step.
  assert.deepEqual(seen("<p>2</p><h3>January 2027</h3><p>Peer review</p>"), []);
  assert.deepEqual(seen("<table><tr><th>Milestone</th><th>Date</th><th>What is due</th></tr><tr><td>Full Paper Submission</td><td>March 1, 2027</td><td>Full-length papers of more than 4500 words, formatted to the template.</td></tr></table>"), ["day 2027-03-01 Full Paper Submission"]);
  assert.match(seen("<p>\u{1f4e2} All registered papers will be published in a journal \u{1f514} Research paper submission date extended to 24th June 2027</p>")[0], /^day 2027-06-24 (?!.*journal)/);
  assert.deepEqual(seen("<p>Registration opens in March 2027, with early registration until 25 March 2027.</p>"), ["day 2027-03-25 Registration opens in March 2027, with early registration until"]);
  assert.deepEqual(seen("<ul><li>3 Apr 2027 DEADLINEEarly-bird rate ends</li></ul><ul><li>10 Apr 2027 DEADLINEEarly-bird rate ends</li></ul>"), ["sources_disagree", "sources_disagree"]);
  assert.equal(shown(page("<p>Early registration ends on 2nd June 2027 at 11pm Irish Standard Time</p>"))[0].zone, "Irish time");
});

test("what the development pages p923 to p925 taught", () => {
  // A blog builder writes "--postAuthorNameDisplay: none" beside the look of the whole post.
  assert.match(readHtml(`<style>.post{--postAuthorNameDisplay: none;color:#111}</style><div class="post"><p>Papers are due on 29 January 2027.</p></div>${"<p>More of the page.</p>".repeat(40)}`, "https://x.org/").text, /29 January 2027/);
  const parts = "<p><b>Panels</b></p><p>Three speakers.</p><p><b>Workshops</b></p><p>Half a day.</p>";
  assert.deepEqual(seen(`${parts}<p>The deadline for submissions is March 1, 2027.</p>`), ["day 2027-03-01 The deadline for submissions"]);
  assert.deepEqual(seen("<p>Final Call For Proposals: January 11, 2027</p>"), ["day 2027-01-11 Final Call For Proposals"]);
  assert.deepEqual(seen("<p>Extended Abstract Submission Deadline: 5 January 2027 Endoscopy Video submissions Submit Here</p>"), ["day 2027-01-05 Extended Abstract Submission Deadline"]);
  assert.deepEqual(seen("<h2>Submission</h2><p>Write to us.</p><p>Tutorial proposal deadline</p><p>March 14, 2027</p><p>Important Dates Submission</p><p>Mexico City, October 25-29, 2027.</p>")[0], "day 2027-03-14 Tutorial proposal deadline");
  assert.equal(shown(page("<p>All papers must be in the portal by 12 January 2027 at 11:59 PM (in your local time zone).</p>"))[0].message, "Neither the sentence nor the page names a time zone.");
});

test("a day on another page is a contradiction only when both lines are about the same thing", () => {
  const E = "Harbor 2027", at = (path, body) => page(`<h1>${E}</h1>${body}<p>All times are AoE.</p>`, E, `https://a.example/${path}`);
  const rows = (p, ...more) => p.rows.map((r) => { const v = judgeRow(r, p, [p, ...more], NOW, { label: "", deadline: true }); return v.reason ?? v.status; });
  const home = at("", "<h2>Posters</h2><p>Jan. 21, 2027 Submission Due</p><p>Feb. 18, 2027 Notification</p>");
  assert.deepEqual(rows(home, at("shirts", "<p>The deadline for T-shirt design submissions is January 15, 2027.</p>"), at("pods", "<p>January 14, 2027: Pod decisions are shared with proposers</p>")), ["proven", "day"]);
  assert.deepEqual(rows(home, at("posters", "<h2>Posters</h2><p>Submission Due: Jan. 28, 2027</p>")), ["sources_disagree", "day"], "the same call on two pages still holds");
  const plain = at("cfp", "<p>Paper submission deadline: 14 January 2027</p>");
  assert.deepEqual(rows(plain, at("dates", "<h2>Important dates</h2><p>Paper submission deadline: 21 January 2027</p>")), ["sources_disagree"]);
  assert.deepEqual(rows(plain, at("journal", "<p>The deadline for transfer of journal papers is 31 January 2027.</p>")), ["proven"]);
  // The second half of a sentence has its subject in the first.
  assert.deepEqual(shown(page("<p>The lottery is open on 12 January 2027 via the portal and will close on 1 February 2027 AoE.</p>")).map((v) => [v.status, v.label]).at(-1), ["proven", "The lottery will close"]);
});

test("an hour written with a dot or an h is read and leaves the name, other numbers are no hours", () => {
  const got = (s) => { const [v] = shown(page(`<p>${s}</p>`)); return [v.time ?? null, v.time_assumed ?? null, v.label]; };
  for (const [s, time, label] of [
    ["Abstract submissions will close at 11.59pm AEDT on Sunday 17 January 2027.", "23:59", "Abstract submissions will close"],
    ["Papers are due 17 January 2027, 5.00 pm UTC", "17:00", "Papers are due"], ["Papers are due 17 January 2027, 23.59 AoE", "23:59", "Papers are due"],
    ["Papers are due 17 January 2027, 12.30 CET", "12:30", "Papers are due"], ["Papers are due 17 January 2027, 17h00 CET", "17:00", "Papers are due"], ["Papers are due 17 January 2027, 14:30h CET", "14:30", "Papers are due"],
  ]) assert.deepEqual(got(s), [time, false, label], s);
  assert.deepEqual(got("Papers are due by 23.59 on 17 January 2027."), ["23:59", null, "Papers are due"]);
  // The hour is assumed here, so none of these numbers was read as one.
  for (const s of ["Papers of 1.5 pages are due 17 January 2027, AoE.", "Template v2.10: papers are due 17 January 2027, AoE.", "Papers (up to 4.30 pages) are due 17 January 2027 AoE", "Early registration (EUR 12.50) closes 17 January 2027 AoE", "Papers are due within 24h of 17 January 2027 AoE"]) assert.deepEqual(got(s).slice(0, 2), ["23:59", true], s);
  const [day] = shown(page("<p>Papers are due 12.01.2027 AoE</p>")); assert.deepEqual([day.reason, day.time], ["unclear_format", undefined], "a date in dots is no hour");
});

test("a day on which a period begins stays no deadline under every name for it", () => {
  const p = page("<h2>Second deadline</h2><ul><li>Rebuttal text due: February 16, 2027</li><li>Beginning of the interactive period for papers assigned an interactive rebuttal: February 17, 2027</li></ul><p>All deadlines are 23:59:59 AoE (UTC-12).</p>");
  for (const label of ["", "Rebuttal period begins", "Interactive rebuttal", "Rebuttal"]) assert.equal(judgeRow(p.rows[1], p, [p], NOW, { label, deadline: true }).status, "other", label);
});

test("one name and one day twice: the words under the row tell them apart", () => {
  const at = (path, title, body) => page(`${body}<p>All times are AoE.</p>`, title, `https://a.example/${path}`), above = (p, ...more) => p.rows.map((r) => judgeRow(r, p, [p, ...more], NOW, { label: "", deadline: true })).map((v) => [v.label, v.above ?? []]);
  const call = at("call", "Harbor 2027 Call for Papers", "<h2>Important dates</h2><p>Abstract deadline: 18 January 2027</p>"), dates = at("dates", "2027 Dates and Deadlines", "<h2>Dates and deadlines</h2><p>Abstract deadline: 18 January 2027</p>");
  assert.deepEqual(above(call, dates), [["Abstract deadline", ["Important dates"]]]);
  assert.deepEqual(above(dates, call), [["Abstract deadline", ["Dates and deadlines"]]]);
  assert.deepEqual(above(call), [["Abstract deadline", []]], "alone it needs no more words");
  assert.deepEqual(above(call, at("b", "Harbor 2027 Workshops", "<p>Abstract deadline: 18 January 2027</p>")), [["Abstract deadline", ["Important dates"]]]);
});

test("each call of a list of calls has its own deadline, and an instruction with a day is due", () => {
  const got = shown(page("<h2>Call for Papers | Borders</h2><p>Submission deadline: 31 May 2027</p><h2>Call for Papers | The Feminist Classroom</h2><p>Submission deadline: 1 June 2027</p>"));
  assert.deepEqual(got.map((v) => v.status), ["day", "day"]);
  assert.deepEqual(shown(page("<h2>Dates</h2><ul><li>Tell the workshop chairs about large sessions: 1 April 2027</li><li>Meet the chairs: 2 April 2027</li></ul>")).map((v) => v.status), ["day", "other"]);
});

test("one name over two lines, a month in short in another language, and the last day of a time that is open", () => {
  const rows = [["30 April 2027", "Deadline for", "Symposium Submission"], ["20 June 2027", "Notification of", "Symposium Acceptance"], ["30 June 2027", "Deadline for", "Abstracts Submission"], ["31 August 2027", "Notification of", "Abstracts Acceptance"]];
  assert.deepEqual(shown(page(`<h2>Important Dates</h2><ol>${rows.map(([d, a, b]) => `<li><span>${d}</span> <span>${a}<br>${b}</span></li>`).join("")}</ol>`)).map((v) => v.label), rows.map(([, a, b]) => `${a} ${b}`));
  assert.deepEqual(shown(page("<table><tr><td>18 July, 2027</td><td>Final version</td></tr><tr><td>04 Set., 2027</td><td>Early-Bird Registration Deadline</td></tr></table>")).map((v) => v.claimed ?? v.date), ["2027-07-18", "2027-09-04"]);
  assert.deepEqual(seen("<p>Late-breaking abstracts will be open for submission January 13 \u2013 January 27, 2027</p>"), ["day 2027-01-27 Late-breaking abstracts will be open for submission until"]);
});

test("a misspelt month, a count of days, a programme handed out, and zones in full or out of season", () => {
  assert.equal(shown(page("<p>Deadline for the abstract proposal is the 29th of Jaunuary 2027.</p>"))[0].claimed, "2027-01-29");
  for (const s of ["We received 12 papers 2027 was a good year", "Room 15 Paris 2027"]) assert.equal(shown(page(`<p>${s}</p>`)).length, 0, s);
  assert.deepEqual(seen("<h3>Occupational Injury Data</h3><p>4th of February 2027</p><p>Online webinar</p><p>45 days to register</p><h3>Goldilocks at Work</h3><p>2nd of March 2027</p><p>Online webinar</p><p>73 days to register</p>").filter((x) => /^(?:day|proven)|register/.test(x)), []);
  assert.deepEqual(seen("<p>Paper submission deadline 28 February 2027 61 days left</p>"), ["day 2027-02-28 Paper submission deadline"]);
  assert.match(seen("<p>Preliminary program will be distributed to all members via e-mail by May 15, 2027</p>")[0], /^other/);
  const zone = (s) => { const [v] = shown(page(`<p>${s}</p>`)); return [v.status, v.time, v.zone, v.label]; };
  assert.deepEqual(zone("Submission site closes: February 12, 2027, at 11:59pm Eastern Standard Time"), ["proven", "23:59", "EST", "Submission site closes"]);
  assert.deepEqual(zone("Papers are due July 12, 2027 at 5 pm Central Standard Time"), ["proven", "17:00", "UTC-6", "Papers are due"]);
  const over = (day) => shown(page(`<ul><li>${day}: Abstract submissions close</li></ul><h2>Session times</h2><p>All times are in Eastern Daylight Time (EDT).</p>`))[0].status;
  assert.deepEqual([over("January 29, 2027"), over("July 29, 2027")], ["day", "proven"], "no summer time in January");
  assert.match(seen("<ul><li>18 December 2027: Report on due diligence</li></ul>")[0], /^other/);
});

test("a year in two digits, and a line that says what else is due on that day", () => {
  assert.deepEqual(seen("<p>The Early Bird fee is open to presenters through the presenter registration deadline of 8/15/27.</p>").map((x) => x.slice(0, 14)), ["day 2027-08-15"]);
  assert.equal(shown(page("<p>Papers are due 3/4/27.</p>"))[0].reason, "unclear_format");
  for (const s of ["Release 2/11/27.4 of the template", "Papers 12/3/2/27"]) assert.equal(shown(page(`<p>${s}</p>`)).filter((v) => v.status !== "held").length, 0, s);
  const [v] = shown(page("<p>Presenter registration deadline: April 15, 2027</p><p>This is also the early-bird registration deadline.</p>"));
  assert.equal(v.also, "This is also the early-bird registration deadline.");
  assert.doesNotMatch(seen("<h2>SUBMISSION DEADLINE and Revisions</h2><p>You must register by April 15, 2027, and attend the meeting in person.</p>")[0], /SUBMISSION/);
});

test("a payment due at signing is not due on the last day of the sale, and a business decision tells no author anything", () => {
  assert.doesNotMatch(seen("<table><tr><td>February 1 - March 15, 2027</td><td>Full payment due at signing</td></tr></table>")[0], /^(?:day|proven)/);
  assert.match(seen("<table><tr><td>January 31, 2027</td><td>Full payment due</td></tr></table>")[0], /^day/);
  assert.match(seen("<ul><li>21 January 2027: Integrating the Work Environment in Everyday Business Decisions</li><li>1 February 2027: Decisions to authors</li></ul>").join(" / "), /^other.* \/ day/);
});

test("the hours of the sessions are not the hours of the deadlines, and a price that begins is no deadline", () => {
  const dates = "<h2>Important Dates</h2><ul><li>Mar 11 2027 | Advanced Registration Pricing (Begins)</li><li>Mar 24 2027 | Speaker Cancellation Deadline</li></ul>";
  const zone = (note) => shown(page(`${note}${dates}`)).slice(-2).map((v) => [v.status, v.zone]);
  const sessions = (note) => `<h2>Schedule</h2><p>${note}</p><h3>Sunday, August 8</h3><p>8:00 am \u2013 12:00 pm | Technical Workshops</p><p>1:00 pm \u2013 5:00 pm | Technical Workshops</p>`;
  assert.deepEqual(zone(sessions("All times are in Eastern Daylight Time (EDT).")), [["other", undefined], ["day", undefined]]);
  assert.deepEqual(zone(sessions("All deadlines are in Eastern Daylight Time (EDT)."))[1], ["proven", "EDT"]);
  assert.deepEqual(zone("<p>You can change your ticket at any time before the end of May (31st, 23:59 CET).</p>")[1], ["day", undefined]);
});

test("a badge, a button and what stands after a dot are no part of the name", () => {
  assert.deepEqual(seen("<ul><li>31 January 2027 Abstract submission deadline <span>Next</span></li><li>Paper Submission Deadline (Next) April 30, 2027</li><li>5 March 2027 Early Bird registration closes</li></ul>"), ["day 2027-01-31 Abstract submission deadline", "day 2027-04-30 Paper Submission Deadline", "day 2027-03-05 Early Bird registration closes"]);
  assert.deepEqual(seen("<p>Paper & tutorial submission deadline: 12 February 2027 \u00b7 Co-located with KMO 2027</p>"), ["day 2027-02-12 Paper & tutorial submission deadline"]);
});

test("what stands beside a day is not its name: a month of another item, a reader's degree, a review, a programme", () => {
  assert.deepEqual(seen("<p>Abstract deadline: January 2027 \u00b7 early-bird rates until 20 March 2027.</p>"), ["day 2027-03-20 early-bird rates"]);
  assert.match(seen("<p>There are two research prizes for undergraduates (those who have not completed a first (Bachelor) degree, before 31 March 2027).</p>")[0], /^other/);
  assert.match(seen("<p>Authors who have submitted an abstract must register before 31 March 2027.</p>")[0], /^day/);
  assert.match(seen("<h2>Key Dates</h2><table><tr><td>Peer Review Ends</td><td>January 7, 2027</td></tr><tr><td>Acceptance Notices</td><td>February 9, 2027</td></tr></table>")[0], /^other/);
  assert.match(seen("<p>The session-level programme is published after the review decisions on 1 March 2027.</p>")[0], /^other/);
});

test("one sentence under two hotels is two deadlines, and the hours of the schedule are not theirs", () => {
  const hotel = (n) => `<h3>${n}</h3><h4>Book Your Room Here</h4><p>Rate cutoff date: January 25, 2027</p>`;
  assert.deepEqual(seen(`<h1>Convention</h1><h4>Friday, Feb. 12, 2027</h4><p>All times are shown in EST (Schedule is subject to change.)</p><p>Throughout the Day</p><p>Preconference</p><p>5:15 PM \u2013 6:00 PM</p><p>Reception</p><h2>Hotel Block</h2>${hotel("1. Harbor Hotel")}${hotel("2. Hill Hotel")}`).slice(-2), ["day 2027-01-25 1. Harbor Hotel: Rate cutoff date", "day 2027-01-25 2. Hill Hotel: Rate cutoff date"]);
});

test("two rounds of a call are two lists, and a university is no time zone", () => {
  const list = (n, a, b) => `<p>(Round ${n})</p><ul><li>Author notification: ${a}</li><li>Camera-ready submission: ${b}</li></ul>`;
  assert.deepEqual(seen(`<h2>Important Dates</h2>${list(2, "February 15, 2027", "February 28, 2027")}${list(1, "January 15, 2027", "January 24, 2027")}`), ["day 2027-02-15 (Round 2): Author notification", "day 2027-02-28 (Round 2): Camera-ready submission", "day 2027-01-15 (Round 1): Author notification", "day 2027-01-24 (Round 1): Camera-ready submission"]);
  assert.equal(shown(page("<p>Adnan Ibra, UTC Compi\u00e8gne, France</p><p>Deadline for full paper submission: 31 July 2027</p>"))[0].message, "Neither the sentence nor the page names a time zone.");
  assert.equal(shown(page("<p>All times are UTC Time.</p><p>Deadline for full paper submission: 31 July 2027</p>"))[0].zone, "UTC");
});

test("a day on which the organisers act, or something opens, is no deadline, and a posting day is no second date", () => {
  const plain = (x) => assert.match(seen(`<p>${x}</p>`)[0], /^other/, x);
  plain("Contributions from presenters who have not registered by this date will be removed from the program by 1st of April 2027.");
  plain("Early registration is expected to open after acceptance notification on 30 April 2027.");
  assert.deepEqual(seen("<h2>News</h2><p>Oct. 26, 2026 Visa letters</p><p>Oct. 26, 2026 Early Bird Registration Ends January 20, 2027</p><p>Sept. 2, 2026 Call for Papers</p>").filter((x) => /2027/.test(x)), ["day 2027-01-20 Early Bird Registration Ends"]);
  const hours = shown(page("<p>Early-bird rates end Sunday, 31 January 2027.</p><p>Phones are answered between 8:00 am and 5:00 pm U.S. Central Time.</p>"))[0];
  assert.equal(hours.status, "day");
});

test("what the organisers do or who may take part is no deadline, what the reader must do by a day is one", () => {
  const all = (state, lines) => lines.forEach((x) => assert.match(seen(`<p>${x}</p>`)[0], new RegExp(`^${state}`), x));
  all("other", ["News: deadline extension announced on 4 March 2027", "News, 4 March 2027: 312 abstracts received", "Closing session 4 March 2027, Room A2", "Chairs assign papers to reviewers: 4 March 2027", "Candidates for the thesis prize must have received their PhD before 4 March 2027.",
    "The programme committee expects to complete its evaluation of the submitted papers by 4 March 2027.", "Posters will remain on display in the atrium until 4 March 2027.", "The secretariat is on holiday until 4 March 2027.", "The keynote \"Why Every Deadline Slips\" is scheduled for 4 March 2027."]);
  all("day", ["Deposit payable by 4 March 2027", "Biographies wanted by 4 March 2027", "Slides can still be changed in the system up to and including 4 March 2027.", "Please return the questionnaire to the office by 4 March 2027.", "Presenters who have not confirmed their slot by 4 March 2027 will lose it.",
    "We cannot refund cancellations received after 4 March 2027.", "You will find out on 4 March 2027 whether your paper has been accepted.", "Authors will hear from the committee by 4 March 2027."]);
});

test("a call kept as plain text is read line by line, a button beside a day is no name", () => {
  assert.deepEqual(seen("<pre>IMPORTANT DATES\n  Abstract registration   Mon 8 March 2027\n  Paper submission        Mon 15 March 2027\n</pre>"), ["day 2027-03-08 Abstract registration", "day 2027-03-15 Paper submission"]);
  const card = (d, name) => `<div><span>${d}</span> <a href="/i.ics">Add to calendar</a><div>${name}</div></div>`;
  assert.deepEqual(seen(`<h2>Mark your calendar</h2>${card("Fri, Feb 12, 2027", "Symposium proposals due")}${card("Fri, Mar 12, 2027", "Poster submissions due")}${card("Wed, Apr 28, 2027", "Decisions emailed")}`), ["day 2027-02-12 Symposium proposals due", "day 2027-03-12 Poster submissions due", "day 2027-04-28 Decisions emailed"]);
  assert.deepEqual(seen("<h2>What happens when</h2><h3>February 2027</h3><p>February 24: Contributed papers due</p><h3>April 2027</h3><p>April 7: Authors receive decisions</p>"), ["day 2027-02-24 Contributed papers due", "day 2027-04-07 Authors receive decisions"]);
});

test("a starred note speaks for the starred days, and a city's local time is its own", () => {
  const list = shown(page("<h3>Deadlines</h3><ul><li>Full papers: March 26, 2027 *</li><li>Camera-ready files: June 11, 2027</li></ul><p>* Submission closes at 23:59 AoE on this day.</p>"));
  assert.deepEqual(list.map((v) => [v.date, v.status]), [["2027-03-26", "proven"], ["2027-06-11", "day"]]);
  const one = (x) => { const [v] = shown(page(`<p>Paper submission deadline: ${x}</p>`)); return [v.status, v.start_utc ?? v.message]; };
  assert.deepEqual(one("7 May 2027, 17:00 local time in Lisbon"), ["proven", "2027-05-07T16:00:00Z"]);
  assert.deepEqual(one("28 February 2027, 6:00 pm IST (India)"), ["proven", "2027-02-28T12:30:00Z"]);
  assert.deepEqual(one("30 June 2027, 17:00 Montreal time"), ["day", '"Montreal time" is not a time zone that this check knows.']);
  assert.deepEqual(seen("<p>Paper submission deadline: February 22, 2027</p><div>The submission site will be offline for maintenance on February 3, 2027.</div>")[0], "day 2027-02-22 Paper submission deadline");
});

test("a weekday in brackets stands inside a range", () => {
  assert.deepEqual(seen("<p>Abstract submission: March 1 (Mon) ~ April 5 (Mon), 2027</p>"), ["day 2027-04-05 Abstract submission"]);
  assert.deepEqual(seen("<p>Conference: November 2 (Tue) ~ 5 (Fri), 2027</p>"), ["date_range"]);
});

test("a page of a submission system: the state of a row is no name, its Deadline column says it is due, news is no deadline", () => {
  const row = (...c) => `<tr>${c.map((x) => `<td>${x}</td>`).join("")}</tr>`;
  assert.deepEqual(seen(`<h2>Submission windows</h2><table><tr><th>Activity</th><th>Track</th><th>Deadline</th><th>Time zone</th><th>Status</th></tr>${row("Create submission", "Agronomy", "3/15/2027 11:59:59 PM", "UTC-12", "Open")}${row("Author feedback", "All", "5/17/2027 11:59:59 PM", "UTC-12", "Not yet open")}</table>`).map((x) => x.replace("Submission windows: ", "")), ["proven 2027-03-15 Create submission | Agronomy", "proven 2027-05-17 Author feedback | All"]);
  assert.match(seen("<p>Decision date fixed 13 January 2027</p>")[0], /^other/);
  assert.deepEqual(seen("<h3>Registration</h3><p><span>Opened</span> <span>1 Feb 2027</span> <span>Reduced fee until</span> <span>30 Apr 2027</span> <span>Closing</span> <span>31 May 2027</span></p>").slice(1), ["day 2027-04-30 Registration: Reduced fee", "day 2027-05-31 Registration: Closing"]);
});

test("a day that stands under the name of its month is not left out", () => {
  const rows = shown(page("<h2>Our year 2027</h2><h3>February</h3><ul><li>Fri 19 Abstracts for talks</li></ul><h3>March</h3><ul><li>Fri 26 Answers go out to all authors</li></ul>"));
  assert.deepEqual(rows.map((v) => [v.status, v.claimed]), [["held", "February 19"], ["held", "March 26"]]);
});

test("a price up to a day, and an answer by a day, are dates to keep", () => {
  for (const x of ["Early: SEK 3,900 up to 30 June 2027", "Advance: ends 23 April 2027", "Three days with meals cost \u20ac260 if you pay before the end of 14 May 2027.", "Bus seats must be booked | 9 April 2027", "Letters to authors: 31 March 2027", "Prices go up after 2 July 2027."]) assert.match(seen(`<p>${x}</p>`)[0], /^day/, x);
});

test("a step number, a lead word and an empty bracket are no name, and a day with spaced dots is read day first", () => {
  assert.deepEqual(seen("<h2>Key dates</h2><p>12. 4. 2027: Abstract submission</p><p>1. 9. 2027: Registration deadline</p>"), ["day 2027-04-12 Abstract submission", "day 2027-09-01 Registration deadline"]);
  const step = (d, n, x) => `<div><span>${d}</span> <span>Step ${n}</span><h4>${x}</h4></div>`;
  assert.deepEqual(seen(`<h2>Important Deadlines</h2>${step("14 Feb 2027", "01", "Paper Submission")}${step("14 Mar 2027", "02", "Notification of Acceptance")}${step("31 Mar 2027", "03", "Final Submission of Paper")}`), ["day 2027-02-14 Paper Submission", "day 2027-03-14 Notification of Acceptance", "day 2027-03-31 Final Submission of Paper"]);
  assert.deepEqual(seen("<p>Target: February 14, 2027 \u2014 Paper Submission</p>"), ["day 2027-02-14 Paper Submission"]);
  assert.match(seen("<table><tr><td>EARLY BIRD INCL.</td><td>REGISTRATION AFTER 3RD MARCH 2027</td></tr></table>")[0], /^other/);
  assert.match(seen("<p>Thu May 20, 2027 2027 Applied Finance Conference</p>")[0], /^other/);
});

test("a list keeps its year, a special issue has its own day, and a licence form is something to send", () => {
  assert.deepEqual(seen("<p>Submission Deadline: 15 May 2027</p><p>Other Important Dates:</p><p>7 June: Authors notified of submission decisions.</p><p>30 June: Deadline for presenters to confirm their participation.</p><p>The conference is on 2 September 2027.</p>").slice(0, 3).map((s) => s.slice(0, 14)), ["day 2027-05-15", "day 2027-06-07", "day 2027-06-30"]);
  assert.deepEqual(seen("<p>Special Issue on Light. Guest Editors: A. Harbor</p><p>Submission Deadline: Sunday, 30 May 2027</p><h2>Important Dates</h2><p>Submission Deadline: January 05, 2027</p>").map((s) => s.slice(0, 14)), ["day 2027-05-30", "day 2027-01-05"]);
});

test("what the earlier practice pages lost on the way is back", () => {
  assert.deepEqual(seen("<table><tr><td>March 18, 2027</td><td>Recommended: Upload your paper to the online programme by March 18 to give discussants time.</td></tr><tr><td>April 1, 2027</td><td>Deadline for registration</td></tr></table>").map((s) => s.slice(0, 14)), ["day 2027-03-18", "day 2027-04-01"]);
  assert.match(seen("<p>February 15, 2027 \u2013 Proposal Decisions Announced</p>")[0], /^day/);
  assert.match(seen("<p>January 21, 2027: Notifications sent, registrations open</p>")[0], /^day/);
  assert.match(seen("<p>Links may be private, and they must remain accessible until April 23, 2027.</p>")[0], /^(?:other|not_sure)/);
  assert.match(seen("<p>The participation fee for early birds (register before 15 February 2027) is 195 euros, including lunch and proceedings.</p>")[0], /^(?:day|not_sure)/);
});

test("a table without closing tags keeps its rows, and a menu is no title", () => {
  assert.deepEqual(seen("<table><thead><tr><th>Date<th>Milestone<tbody><tr><td>February 1st, 2027<td>Deadline for submissions<tr><td>February 19th, 2027<td>Notification of acceptance</table>"), ["day 2027-02-01 Deadline for submissions", "day 2027-02-19 Notification of acceptance"]);
  assert.deepEqual(seen("<p><b>Menu</b></p><p>Home</p><p>Abstracts due 30 April 2027</p><h2>Harbor</h2><p>Abstracts due 30 April 2027</p>")[0], "day 2027-04-30 Abstracts due");
});

test("an hour cut in two, an age limit, a fee head and a submission period", () => {
  assert.match(seen("<p>Panel proposals are due <span>May 7, 2027 at 1</span><span>7:00 UTC</span></p>", (v) => v.time)[0], /^17:00/);
  assert.match(seen("<h2>Best Paper Award</h2><p>Age should not exceed 30 years by 30th June 2027.</p>")[0], /^other/);
  assert.match(seen("<p>The abstract submission period runs until 31 January 2027.</p>")[0], /^day/);
  assert.match(seen("<h2>Registration fees</h2><p>Early bird</p><p>until 2027.04.15 | Regular</p><p>after 2027.04.15</p>")[0], /^day 2027-04-15 (?!.*Regular)/);
});

test("a list that runs up to the event has the year of the event, and only then", () => {
  const list = (head, days, event) => seen(`<h2>${head}</h2>${days.map((d) => `<p>${d}</p>`).join("")}<h2>Venue</h2><p>${event}</p>`).slice(0, days.length).map((s) => s.slice(0, 14));
  const days = ["March 2: Abstract deadline", "May 7: Notification of acceptance", "June 12: Registration deadline"];
  assert.deepEqual(list("2027 Important Dates and Deadlines", days, "The meeting is on July 5-8, 2027."), ["day 2027-03-02", "day 2027-05-07", "day 2027-06-12"]);
  assert.ok(list("2027 Important Dates", ["October 5: Abstract deadline", "November 7: Notification of acceptance", "December 12: Registration deadline"], "The meeting is on July 5-8, 2027.").every((s) => !/^day 2027/.test(s)), "days after the event are of the year before");
  assert.ok(list("2027 Important Dates", days, "The meeting is in July.").every((s) => !/^day/.test(s)), "no day of the event");
  assert.deepEqual(list("Main dates", [...days, "July 5-8: Conference"], "Conference: July 5-8, 2027").slice(0, 3), ["day 2027-03-02", "day 2027-05-07", "day 2027-06-12"]);
});

test("sparse pages: a weekday with a dot, a last call, an election, a second list of dates", () => {
  assert.match(seen("<p>Postponement of the Abstract Submission Deadline: January 6 (Wed.), 2027 (23:59, JST)</p>")[0], /^proven 2027-01-06/);
  assert.match(seen("<h2>submit your paper</h2><p>Last CFP \u2013 until 11 January 2027</p>")[0], /^day 2027-01-11/);
  assert.match(seen("<p>April 28, 2027 | Board of Directors Election Results Announced</p>")[0], /^other/);
  assert.match(seen("<p>Submission to the Doctoral Workshop: Friday 15 January, 2027</p>")[0], /^day/);
  assert.match(seen("<p>Submissions for the festival will be accepted from 1 February 2027.</p>")[0], /^other/);
  assert.deepEqual(seen("<p>5-1-16 Hongo, Bunkyo-ku, Tokyo 113-0033, Japan</p><p>Harbor Srl | Privacy Policy | v. 2.1.18</p>"), []);
  const two = seen("<h1>Call For Papers</h1><h3>Important dates</h3><p>Paper submission: June 8, 2027</p><h3>Poster and Demo Sessions</h3><h4>Demo Session</h4><p>Show your work.</p><h3>Important dates</h3><p><strong>Submission due</strong></p><p>July 15, 2027</p>");
  assert.deepEqual(two, ["day 2027-06-08 Paper submission", "day 2027-07-15 Poster and Demo Sessions: Submission due"]);
  assert.match(seen(`<style>.template { visibility: hidden }</style><div class="template">${"<p>We look forward to receiving your work and to welcoming you to the harbor city.</p>".repeat(12)}<p>Abstract submission deadline: 30 March 2027</p></div>`)[0], /^day 2027-03-30/);
});

test("short labels: what is due, what only happens, and what stands over a list", () => {
  const is = (label, tail = "") => seen(`<h2>Important Dates</h2><p>${label}: March 5, 2027${tail}</p>`)[0].split(" ")[0];
  for (const label of ["Slides to be uploaded", "Booth fee payable", "RSVP for the dinner", "Signed forms returned", "Reviewer verdicts"]) assert.equal(is(label), "day", label);
  for (const label of ["Workshop: due process in river courts", "Panel: deadlines and mental health in science", "Deadline misses in harbor scheduling (Session 5)", "Best poster prizes presented at closing dinner", "DOIs minted for accepted abstracts", "Papers appear in digital library", "Registration system migrated to new provider", "Selection panel shortlisting (internal)", "Closing &amp; Awards"]) assert.notEqual(is(label), "day", label);
  assert.notEqual(is("Final call for papers"), "day");
  const people = seen("<h2>Main Programme</h2><p><b>Readers: Ada Harbor, Ben Pier, Cleo Quay</b></p><ul><li>Submission: 22 January 2027</li><li>Notification: 5 March 2027</li></ul>");
  assert.ok(people.every((s) => /^day/.test(s) && !/Readers/.test(s)), people.join("\n"));
  assert.ok(!/Contact/.test(seen("<p><b>Contact</b></p><p>Building 12</p><p>You can submit an abstract for reviewing until 26 Feb 2027, 23:59.</p>")[0]));
  assert.match(seen("<p>Every accepted paper needs one author registration at the full rate. If it is not completed by April 12, 2027, the paper is withdrawn.</p>")[0], /^day 2027-04-12 Every accepted paper needs one author registration/);
  assert.match(seen("<h3>Latest news</h3><p><b>More time to register</b></p><p>May 24, 2027</p><p>The end of the early registration was too soon for many of you.</p>")[0], /^other/);
});

test("the name of the first day is no title of the next, a place is no name of an event, years before a day are no deadline", () => {
  const pair = (name, day) => `<div><p>${name}:</p><p>${day}, 2027</p></div>`, card = (name, days, place) => `<div><h4>${name}</h4><div><p>${days}</p><p>${place}</p></div></div>`;
  assert.deepEqual(seen(`<h2>Key days</h2><div><p>Deadline for submission of papers:</p><p>January 4, 2027</p>${pair("Notification of acceptance", "February 26")}${pair("Final papers due", "April 9")}${pair("Copyright forms due", "April 16")}</div>`), ["day 2027-01-04 Deadline for submission of papers:", "day 2027-02-26 Notification of acceptance:", "day 2027-04-09 Final papers due:", "day 2027-04-16 Copyright forms due:"]);
  const events = seen(`<h2>Our events</h2>${card("Harbour Design (HARB)", "21st Sep - 22nd Sep 2027", "Porto Vero, Italy")}${card("Pier Heritage (PIER)", "26th Oct - 28th Oct 2027", "Quay City, Greece")}`, (v) => v.label);
  assert.ok(events.length === 2 && !/Italy|Greece/.test(events.join()), events.join("\n"));
  assert.match(seen("<p>Applicants must have completed their degree no more than six years prior to October 3, 2027.</p>")[0], /^other/);
});

test("a day, an hour and a zone make one moment, or a reason why not", () => {
  const day = { year: 2027, month: 3, day: 19 };
  assert.equal(Date.parse(momentOf(day, "17:00", "CET", NOW).start), Date.parse("2027-03-19T16:00:00Z"));
  assert.equal(Date.parse(momentOf(day, "", "AoE", NOW).start), Date.parse("2027-03-20T11:59:00Z"));
  assert.equal(Date.parse(momentOf(day, "end-of-day", "AoE", NOW).start), Date.parse("2027-03-20T11:59:00Z"));
  assert.equal(momentOf(day, "close of business", "CET", NOW).reason, "impossible_time");
  assert.equal(momentOf(day, "17:00", "IST", NOW).reason, "unclear_zone");
  assert.equal(momentOf(day, "25:99", "UTC", NOW).reason, "impossible_time");
  assert.equal(momentOf({ year: 2026, month: 3, day: 19 }, "17:00", "UTC", NOW).reason, "already_past");
});

test("the initials of a name are no time zone", () => {
  assert.doesNotMatch(withoutInitials("Funded by the Japan Science and Technology (JST)"), /JST/);
  assert.match(withoutInitials("Until 17:00 Japan Standard Time (JST)"), /JST/);
});
