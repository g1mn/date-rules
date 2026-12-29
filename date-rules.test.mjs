import test from "node:test";
import assert from "node:assert/strict";
import { findDates, isDeadline, judge, judgeRow, partsOf, preparePage, unitsOf } from "./date-rules.js";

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
  assert.equal(status(table(...tracks), "2027-03-12", tracks[0]), "sources_disagree", "no heading, no tracks");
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
  assert.equal(check(both, "2027-05-14", "Decisions are sent on May 14, 2027.", "Decisions").status, "day", "an hour on another line is no conflict about the day");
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
  assert.equal(of(without(1), 0, "Paper"), "sources_disagree", "no decision between the two, so the later line may be the new date");
  assert.equal(of(without(2), 1, "Notification"), "sources_disagree", "nothing happens between the two notifications");
  for (const extra of ["Revised schedule below.", "The deadlines have been extended.", "The new submission dates are final."]) assert.equal(of([...steps, extra], 0, "Paper"), "sources_disagree", extra);
  assert.equal(of([...steps, "Authors may submit extended versions to a journal."], 0, "Paper"), "proven", "an extended paper is no extended deadline");
  const changed = steps.map((s) => s.replace("Revised Submission", "Revised submission deadline"));
  assert.equal(of(changed, 0, "Paper"), "sources_disagree", "a revised deadline is a changed deadline");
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
  assert.deepEqual(rows.map((v) => v.status), ["held", "other", "day"]);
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

test("sentences keep their month and time abbreviations", () => {
  assert.deepEqual(unitsOf("Due Dec. 3, 2027 at 5 p.m. PST. See below."), ["Due Dec. 3, 2027 at 5 p.m. PST.", "See below."]);
  assert.deepEqual(unitsOf("Key dates: abstracts 5 February 2027 (23:59 UK time); decisions by 19 February 2027; event 20-22 April 2027."),
    ["Key dates: abstracts 5 February 2027 (23:59 UK time);", "decisions by 19 February 2027;", "event 20-22 April 2027."]);
  assert.deepEqual(unitsOf("Papers are due March 5, 2027; late papers are not read."), ["Papers are due March 5, 2027; late papers are not read."]);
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
  assert.equal(held(list("Paper submission: March 5, 2027", "Full paper submission: April 9, 2027"), "2027-03-05", "Paper submission: March 5, 2027"), "sources_disagree");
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
  assert.equal(v(two("Industry Track", "New dates for posters (extended)")).reason, "sources_disagree");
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
  assert.equal(named(0, "Call for Satellite Centers Notification of decision"), "Call for Papers: Notification of decision");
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
  assert.equal(all(two)[0].label, "Harbor Papers: Long paper deadline");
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
  assert.ok(rowsAt(list.filter((l, i) => i !== 5), [0]).every((v) => !v.date), "one date without its year");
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
  for (const [one, two] of [["Paper dates at a glance", "Research papers"], ["Papers", "Information for student authors"], ["Second call for papers", "Call for workshop contributions"]]) {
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
  assert.deepEqual(rowsAt(spoken).map((v) => v.label), ["Proposals: Panel sessions", "Proposals: Final papers"]);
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
  both("# Dates\nSubmission deadline: 1 March 2027\nFull paper submission deadline: 15 March 2027");
  const tracks = ["Research Track", "Industry Track", "Demo Track"].map((t) => `## ${t}\nPaper submission deadline: 1 March 2027\nNotification of acceptance: 1 May 2027`).join("\n");
  for (const guide of ["How to submit", "Policies", "Good to know"]) assert.equal(conflicts(`# Calls\n${tracks}\n## ${guide}\nPapers must be submitted through the site by 15 March 2027.`).length, 4, guide);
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
  assert.equal(conflicts(`# Calls\n${tracks}\n## Proceedings\nPaper submission deadline: 15 March 2027`).length, 4);
  both("# Important dates\nSubmission deadline: 1 March 2027\n# Posters\nExtended abstracts due: 1 March 2027\n# Call for papers\nPaper submission deadline: 15 March 2027");
  for (const title of ["Papers", "Tracks and Topics", "Best Paper Award"]) assert.ok(conflicts(`# Calls\n${tracks}\n## ${title}\nPaper submission deadline: 15 March 2027`).includes("Paper submission deadline: 15 March 2027"), title);
  both("Important dates\nSubmission deadline: 1 March 2027\nPosters\nExtended abstracts due: 1 March 2027\nCall for papers\nPaper submission deadline: 15 March 2027");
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
  assert.deepEqual(onPage("# Important dates\nPosters\nPoster abstracts due: 1 March 2027\nPaper submission deadline: 15 March 2027\nEarly registration ends: 15 May 2027").map((v) => v.label), ["Posters: Poster abstracts due", "Paper submission deadline", "Early registration ends"]);
  assert.deepEqual(onPage("# Important dates\nDoctoral Consortium\nPaper submission deadline: 15 March 2027").map((v) => v.label), ["Doctoral Consortium: Paper submission deadline"]);
  assert.deepEqual(onPage("# Important dates\nWorkshops\nWorkshop proposals due: 1 February 2027\nPaper submission deadline: 15 April 2027").map((v) => v.label)[1], "Workshops: Paper submission deadline");
  assert.deepEqual(onPage("# Important dates\nDoctoral Consortium\nDoctoral applications due: 1 February 2027\nRegistration deadline: 15 April 2027").map((v) => v.label)[1], "Doctoral Consortium: Registration deadline");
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
  held("Call for submissions deadline | 1 February 2027", "Papers due | 6 April 2027");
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

test("a column of dates beside a column of names", () => {
  const p = (dates, names, end = "<h2>Venue</h2>") => shown(page(`<h2>Key dates</h2>${[...dates, ...names].map((x) => `<p>${x}</p>`).join("")}${end}`)).map((v) => [v.status, v.label]);
  const D = ["31 January 2027", "1 March 2027", "2 April 2027"], N = ["Extended abstract due", "Presenter registration deadline", "Presentation submission deadline"];
  assert.deepEqual(p(D, N), N.map((n) => ["day", n]));
  for (const [d, n, end] of [[D, N.slice(1)], [[...D].reverse(), N], [D, [...N, "Travel grant deadline"]], [D, N, "<p>The hall is open to all.</p>"]]) assert.ok(p(d, n, end).every(([s]) => s === "held"));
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
  held("an event's short name at the end of a section", "#Research track", "12 January 2027", "Paper submission", "7 June 2027", "Conference", "#Workshops", "Half-day and full-day proposals", "9 February 2027", "Submission deadline", "2 March 2027", "Decisions", "8 June 2027", "ICML");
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
