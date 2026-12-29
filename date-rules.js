// The rules that decide whether a date is proven. The model only proposes a date and a
// quote; everything here is read again from the page text. No network, no DOM, no clock.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAY = "(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*", TH = "(?:st|nd|rd|th)?";
const DAY = `(\\d{1,2})${TH}(?!\\d)`;
const DASH = "\\s*[-\\u2010-\\u2015]\\s*";
// A trailing "-9", "to 9" or, before a year, "or 9".
const TO_DAY = `(?:(${DASH}|\\s+to\\s+|\\s+(?:and|or|&)\\s+(?=\\d{1,2}${TH},?\\s*\\d{4}))(\\d{1,2})${TH}(?!\\d|:\\d))?`;
// "Jan 22 '27" is how the date tables of ICML and CVPR write a year.
const YEAR = `(?:(?:\\s*\\(${WEEKDAY}\\))?[-/,.]?\\s*(\\d{4}|['\u2019]\\d{2})(?!\\d))?`;
const FORMS = [
  // "is due by 2027, May 31st". After a name ("CVPR 2027, November 13") the year is that of the event.
  { re: new RegExp(`(?<=(?:^|[:(]|\\b(?:is|are|by|until|till))\\s*)(\\d{4}),?\\s+(${MONTH})\\.?\\s+${DAY}${TO_DAY}(?!,?\\s*\\d{4}|\\s+(?:is|are|was|will)\\b)`, "gi"), read: (m) => [m[1], monthOf(m[2]), m[3], m[5], m[2]] },
  // A trailing "7-9" or "7 to 9" makes it a range, which is not one deadline.
  { re: new RegExp(`\\b(${MONTH})(?:(?:\\.|(?<!\\d\\s?${MONTH})-)\\s*|\\s+)${DAY}${TO_DAY}${YEAR}`, "gi"), read: (m) => [m[5], monthOf(m[1]), m[2], m[4], m[1]] },
  { re: new RegExp(`(?:\\b(\\d{1,2})${TH}(?:${DASH}|\\s+(?:to|and|or|&)\\s+)(?:${WEEKDAY}\\.?,?\\s+)?)?(?<!['\u2019])\\b${DAY}(?:[-/.]?\\s*|\\s+of\\s+)(${MONTH})\\b\\.?${YEAR}`, "gi"), read: (m) => [m[4], monthOf(m[3]), m[2], m[1], m[3]] },
  { re: /\b(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)/g, read: (m) => [m[1], m[3], m[4]] },
  { re: /(\d{4})\s*\ub144\s*(\d{1,2})\s*\uc6d4\s*(\d{1,2})\s*\uc77c/g, read: (m) => [m[1], m[2], m[3]] },
  { re: /\b(\d{1,2})([/.])(\d{1,2})\2(\d{4})(?!\d)/g, read: (m) => (Number(m[1]) > 12 ? [m[4], m[3], m[1]] : Number(m[3]) > 12 ? [m[4], m[1], m[3]] : [m[4], m[1], m[3], false, null, true]) },
];
// A date in any other shape: another language, eight digits, "15 (Fri) January", a day, a month and a year on lines of their
// own. It is not read for certain, it only may not go missing: rowsOf gives each a row that says so.
const LONG_MONTHS = new Map(["en", "de", "fr", "es", "it", "pt", "nl", "sv", "pl"].flatMap((l) => [...Array(12).keys()].map((n) => [new Intl.DateTimeFormat(l, { day: "numeric", month: "long", timeZone: "UTC" }).formatToParts(Date.UTC(2027, n, 15)).find((p) => p.type === "month").value.toLowerCase(), n + 1])));
const GAP = "[\\s.,/|'\u2019\u2010-\u2015-]{0,3}", BESIDE = `(?:\\(?${WEEKDAY}\\)?${GAP})?`, ANY_MONTH = `(?<m>${[...LONG_MONTHS.keys()].join("|")}|(?:${MONTHS.join("|")})\\p{L}{0,7})(?!\\p{L})`;
const ANY_DAY = "(?<!['\u2019])(?<d>\\d{1,2})(?:st|nd|rd|th|er|[\u00ba\u00aa\u00b0])?(?!\\d)", ANY_YEAR = "(?<y>(?:19|20)\\d\\d|(?<=[-/'\u2019])\\d\\d)?(?!\\d)";
const ODD = [`(?<![\\d.:])${ANY_DAY}${GAP}${BESIDE}(?:(?:of|de|del|di)\\s)?${ANY_MONTH}${GAP}(?:(?:de|del)\\s)?${ANY_YEAR}`, `(?<!\\p{L})${ANY_MONTH}${GAP}(?:the\\s)?${ANY_DAY}${GAP}${BESIDE}${ANY_YEAR}`, "(?<![\\d./-]|v)(?<a>\\d{1,2}|\\d{4})\\s?([./-])\\s?(?<b>\\d{1,2})\\s?\\2\\s?(?<c>\\d{4}|\\d\\d?)(?![\\d./-])",
  "(?<![\\d.])(?<y>20\\d\\d)(?<m>0[1-9]|1[0-2])(?<d>[0-2]\\d|3[01])(?!\\d)", "(?:(?<y>\\d{4})\\s*[\u5e74\ub144]\\s*)?(?<m>\\d{1,2})\\s*[\u6708\uc6d4]\\s*(?<d>\\d{1,2})\\s*[\u65e5\uc77c]"].map((r) => new RegExp(r, "giu"));
const oddDate = ({ y, m, d, a, b, c }, all) => {
  if (a) { if (a.length !== 4 && c.length === 1) return null; [y, m, d] = a.length === 4 ? [a, b, c] : a > 12 ? [c, b, a] : [c, a, b]; }
  const month = LONG_MONTHS.get(m.toLowerCase()) ?? (Number(m) || monthOf(m)), year = y && Number(y.length === 2 ? `20${y}` : y), sure = !a || a.length === 4 || a > 12 || b > 12;
  // Without a year only a month with a capital counts: "Decision 10" and "26 may be sent" are no dates.
  if (month > 12 || !realDay({ year, month, day: Number(d) }) || (year ? year < 1990 || year > 2050 : !new RegExp(`^${MONTH}$|^\\d`, "i").test(m) || m[0] !== m[0].toUpperCase())) return null;
  return year && sure ? isoDate({ year, month, day: Number(d) }) : squash(all);
};
const monthOf = (word) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
const pad = (n) => String(n).padStart(2, "0");
const isoDate = (d) => `${d.year}-${pad(d.month)}-${pad(d.day)}`;
const dayOf = (d) => Date.UTC(d.year, d.month - 1, d.day);
const realDay = (d) => { const real = new Date(dayOf({ ...d, year: d.year ?? 2000 })); return d.day > 0 && real.getUTCMonth() === d.month - 1 && real.getUTCDate() === d.day; };
const same = (a, b) => a.month === b.month && a.day === b.day && (a.year === b.year || !a.year || !b.year);

// The rules ask for the dates of the same few hundred lines again and again.
const seenLines = new Map();
export function findDates(text) {
  const seen = seenLines.get(text);
  if (seen) return { dates: seen.dates.map((d) => ({ ...d })), rest: seen.rest };
  if (seenLines.size > 5000) seenLines.clear();
  let rest = text;
  const found = [];
  for (const { re, read } of FORMS) {
    rest = rest.replace(re, (...args) => {
      const all = args[0], index = args.find((v, i) => i > 0 && typeof v === "number");
      const [year, month, day, range, word, unclear] = read(args);
      // "may 3 authors" is a verb, "May 3" a month.
      if (word && word[0] !== word[0].toUpperCase()) return all;
      const d = { year: year ? Number(year.replace(/^\D/, "20")) : null, month: Number(month), day: Number(day), text: all, index, range: !!range, other: Number(range), unclear: !!unclear };
      d.valid = realDay(d);
      found.push(d);
      return " ".repeat(all.length);
    });
  }
  found.sort((a, b) => a.index - b.index);
  seenLines.set(text, { dates: found.map((d) => ({ ...d })), rest });
  return { dates: found, rest };
}

function findTimes(rest) {
  const out = [];
  for (const m of rest.matchAll(/\b(\d{1,2})(?:[:.](\d{2})(?::\d{2})?)?\s*([ap])\.?m\b\.?|\b(\d{1,2}):(\d{2})(?::\d{2})?(?!\d)/gi)) {
    let h = Number(m[1] ?? m[4]);
    const min = Number(m[2] ?? m[5] ?? 0), half = m[3]?.toLowerCase();
    const valid = min < 60 && (half && !(h > 12 && half === "p") ? h >= 1 && h <= 12 : h < 24 || (h === 24 && min === 0));
    if (half && h <= 12) h = (h % 12) + (half === "p" ? 12 : 0); // "23:59 pm" is 23:59
    out.push({ h, min, valid });
  }
  if (/\bnoon\b/i.test(rest)) out.push({ h: 12, min: 0, valid: true });
  if (/\bend of (?:the )?day\b/i.test(rest)) out.push({ h: 23, min: 59, valid: true });
  return out.filter((t, i) => out.findIndex((u) => u.h === t.h && u.min === t.min) === i);
}

// Standard and daylight names are fixed offsets (PST is UTC-8 even in July). PT, ET and the
// long names follow the clocks of a place, so they are resolved for the day in question.
const ZONES = { AoE: -720, AOE: -720, UTC: 0, GMT: 0, KST: 540, JST: 540, HKT: 480, SGT: 480, AEST: 600, AEDT: 660, PST: -480, PDT: -420, MDT: -360, CDT: -300,
  EST: -300, EDT: -240, CET: 60, CEST: 120, EET: 120, EEST: 180, WET: 0, WEST: 60, PT: "America/Los_Angeles", ET: "America/New_York" };
const LONG_ZONES = [[/anywhere on earth/i, "AoE", -720], [/\bUK time\b/i, "UK time", "Europe/London"], [/\bpacific time\b/i, "Pacific Time", "America/Los_Angeles"], [/\beastern time\b/i, "Eastern Time", "America/New_York"],
  [/(?<!\b(?:australian?|adelaide|darwin|indonesian?|WITA)\b.*)\bcentral time\b(?!.*\b(?:australian?|adelaide|darwin|indonesian?|WITA)\b)/i, "Central Time", "America/Chicago"], [/\bmountain time\b/i, "Mountain Time", "America/Denver"],
  [/\bcentral european time\b/i, "Central European Time", "Europe/Paris"], [/\bkorea(?:n)? (?:standard )?time\b/i, "KST", 540], [/\bjapan (?:standard )?time\b/i, "JST", 540]];
// "Paris time": the city names of the time zone database.
const CITIES = new Map((Intl.supportedValuesOf?.("timeZone") || []).filter((z) => /^(?:Africa|America|Asia|Atlantic|Australia|Europe|Pacific)\//.test(z)).map((z) => [z.split("/").at(-1).replaceAll("_", " "), z]));
const CITY_TIME = /\b(\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?) [Tt]ime\b/gu;
// Each of these names more than one zone (IST: India, Israel, Ireland).
const TWO_ZONES = new Set(["IST", "CST", "BST", "AST", "MST"]);

function findZones(rest) {
  const zones = [];
  // "Centro de Estudos de Teatro (CET)" is the short name of an institute, not a time zone.
  rest = rest.replace(/\(([A-Z]{2,4})\)/g, (all, short, at) => {
    // Only the words that run up to the bracket: "Tuesday, March 2, 2027, 17:00 (PST)" has none.
    const over = rest.slice(Math.max(0, at - 120), at).split(/[^\p{L}\s'-]/u).at(-1), long = over.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w));
    return !/\b(?:time\w*|standard|daylight|summer|earth|central|eastern|western|pacific|mountain|\w+day)\b/i.test(over) && long.length >= short.length && long.map((w) => w[0]).join("").endsWith(short) ? " ".repeat(all.length) : all;
  });
  let left = rest.replace(/\b(?:UTC|GMT)\s*([+\-\u2212\u2013])\s*(\d{1,2})(?::?(\d{2}))?/gi, (all, sign, h, m) => {
    const offset = (sign === "+" ? 1 : -1) * (Number(h) * 60 + Number(m || 0));
    zones.push({ name: `UTC${sign === "+" ? "+" : "-"}${Number(h)}${m ? `:${m}` : ""}`, zone: offset });
    return " ";
  });
  for (const [re, name, zone] of LONG_ZONES) left = left.replace(new RegExp(re.source, "gi"), () => { zones.unshift({ name, zone }); return " "; });
  left = left.replace(CITY_TIME, (all, city) => { if (!CITIES.has(city)) return all; zones.unshift({ name: all, zone: CITIES.get(city) }); return " "; });
  let unclear = null;
  for (const [word] of left.matchAll(/(?<!\p{L}-)\b[A-Za-z]{2,4}\b/gu)) {
    if (Object.hasOwn(ZONES, word)) zones.unshift({ name: word === "AOE" ? "AoE" : word, zone: ZONES[word] });
    else if (TWO_ZONES.has(word)) unclear = word;
  }
  // "5pm AEDST" names a zone, only not one of ours.
  const odd = unclear || zones.length ? null : left.match(/(?:\d\s?[ap]\.?m\b\.?|\d[:.]\d\d|\bmidnight|\bnoon)\s*\(?([A-Z]{1,3}[SD]{1,2}T)\b/i)?.[1];
  // Times are read from what is left, or "UTC+05:30" would count as half past five.
  return { zones, unclear: zones.length ? null : unclear, odd: odd === odd?.toUpperCase() ? odd : null, times: findTimes(left) };
}

function offsetMinutes(zone, year, month, day) {
  if (typeof zone === "number") return zone;
  const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(new Date(Date.UTC(year, month - 1, day, 20)))
    .find((p) => p.type === "timeZoneName").value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  return m ? (m[1] === "+" ? 1 : -1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

const datesIn = (text) => findDates(text).dates.length;

// One unit is a sentence, or one line such as a table row. Units are exact pieces of the page
// text, so the page can find and highlight them.
const NOT_AN_END = /(?:\b(?:approx|incl|suppl?|ca|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|no|vs|dr|prof|st|e\.g|i\.e|a\.m|p\.m)|\b[A-Z])\.$/i;
// "abstracts by 5 February 2027; decisions by 19 February 2027" is two statements, each with its own date.
function clauses(unit) {
  const parts = unit.match(/\S[^;]*(?:;|$)/g) || [];
  return parts.length > 1 && parts.every((p) => datesIn(p)) ? parts : [unit];
}
export function unitsOf(text) {
  const units = [];
  for (const line of text.split("\n")) {
    let start = 0;
    for (const m of line.matchAll(/[.!?]["')\]\u201d\u2019]?\s+/g)) {
      const end = m.index + m[0].trimEnd().length;
      // "Submission Deadline - EXTENDED! | November 9" is one row of two cells. A row number or a sentence beside the name is not.
      const next = m.index + m[0].length;
      if (!start && line.startsWith("| ", next) && /\p{L}{3}/u.test(line.slice(0, end)) && !line.slice(0, end).includes(" | ") && !line.slice(next + 2).includes(" | ") && findDates(line.slice(next + 2)).dates[0]?.index < 12) continue;
      if (NOT_AN_END.test(line.slice(Math.max(start, m.index - 8), m.index + 1))) continue;
      units.push(...clauses(line.slice(start, end)));
      start = m.index + m[0].length;
    }
    if (start < line.length) units.push(...clauses(line.slice(start)));
  }
  return units;
}

const KINDS = [
  ["notification", /\bnotif|\bdecisions?\b|\b(?:accept\w+|selection|review)\s+(?:notices?|letters?|e-?mails?|results?|outcomes?|announcements?)\b|^(?!.*\b(?:submit(?!ter)\w*|submissions|must|due|send|with|until)\b).*\b(?:outcomes?|results?)\b[^.]{0,40}\b(?:communicated|sent|available|announced)\b/i], ["camera_ready", /\bcamera[- ]?ready\b|\bfinal (?:full )?(?:versions?|papers?|manuscripts?|form)\b/i], ["abstract", /\babstracts?\b/i],
  ["grant", /\bgrants?\b|\bscholarships?\b/i], ["demo", /\bdemos?\b|\bdemonstrations?\b/i], ["poster", /\bposters?\b/i], ["tutorial", /\btutorials?\b/i],
  ["workshop", /\bworkshop proposals?\b/i], ["registration", /(?<!\bhave )\bregist(?:er|ered(?!\s+reports?\b)|ration)\b|\benrol(?:l?ment)\b/i], ["rebuttal", /\brebuttals?\b|\bauthor responses?\b/i],
  ["paper", /\bpapers?\b|\bmanuscripts?\b|\bsubmissions?\b|\bsubmit\b/i],
];
export const kindsOf = (s) => KINDS.filter(([, re]) => re.test(s)).map(([kind]) => kind);
export const kindOf = (s) => KINDS.find(([, re]) => re.test(s))?.[0] ?? null;
const ROUND = /\b(?:round|cycle|phase|stage|track)\s+(\d{1,2}|[ivx]+|one|two|three|[a-d])\b|\b(first|second|third|fall|spring|summer|winter)[- ](?:round|cycle|phase|stage|(?:submission )?deadline)\b/i;
const qualifiers = (s) => {
  const set = new Set((s.toLowerCase().match(/\b(?:short|long|industry|student|early|late|on-?site|artifact|supplementary|podium|oral|posters?|advance|standard|withdrawal|cancellation|refunds?|draft|preliminary|pdw|pre-?registration|(?:paper|manuscript|abstract|submission) updates?|resubmi\w+|(?:major|minor) revisions?)\b/g) || []).map((w) => w.replace(/(?<=^resubmi).+|s$/, "")));
  const round = s.match(ROUND);
  if (round) set.add((round[1] || round[2]).toLowerCase());
  const order = s.match(/\b(first|second|third)\s+(?:(?!author)\w+\s+)?(?:notifications?|decisions?|submissions?|reviews?)\b/i);
  if (order) set.add(order[1].toLowerCase());
  if (/\bproposals?\b/i.test(s)) set.add("proposal");
  if (/\borgani[sz]ers? (?:(?:will be|are) )?(?:notif|informed)/i.test(s)) set.add("organizer"); // of a workshop, not the authors of its papers
  // The author who has to register for a paper to be kept, and registration for everyone.
  if (/\bregist/i.test(s) && /\b(?:authors?|presenters?|speakers?)\b/i.test(s)) set.add("author");
  // "Confirm that you take part, or withdraw the abstract" is another step than sending it in.
  if (/\bwithdraw/i.test(s) && !/\b(?:submi|upload|edit|chang|creat|updat|modif|revis)/i.test(s)) set.add("withdrawal");
  if (!/\bregist/i.test(s) && /\bconfirm\w*\s+(?:\w+\s+){0,3}(?:participation|attendance|presentation)\b/i.test(s)) set.add("confirmation");
  if (/\baccepted (?:posters?|papers?|abstracts?|manuscripts?)\b/i.test(s) && kindOf(s) !== "notification") set.add("accepted");
  if (/\brevised (?:full )?(?:papers?|manuscripts?|versions?)\b/i.test(s)) set.add("revised"); // "revised deadline" is the same step on a new day
  return [...set].sort().join(" ");
};
const EXTENDED = /\b(?:extended(?! (?:abstracts?|papers?|versions?|summar\w+)\b)|postponed|new deadline)\b/i;
const CORRECTION = /\b(?:actually|correction|corrected|no longer)\b/i;
const OPENS = /\b(?:re-?)?open(?:s|ing)?\b/i;
// "Rubin, ELT, and EST" are telescopes: three capitals are a zone beside an hour or a word on dates.
const ON_TIME = /\d[:.]\d\d|\d\s?[ap]\.?m\b|\b(?:dates?|deadlines?|due|times|midnight|noon|AoE|UTC|GMT|earth)\b/i;
const NOTE = /\b(?:deadlines?|dates?|times?|due|submissions?)\b/i;

// "Every deadline is at 23:59 AoE" says nothing about the day decisions go out, and "submission
// deadlines are AoE" nothing about registration. Only a line about all dates or times covers those.
function noteCovers(note, said) {
  if (/\b(?:dates|times)\b|\b(?:each|every|any) (?:date|time)\b/i.test(note.replace(/\b(?:deadline|submission|due) (?:dates?|times?)(?: and (?:dates?|times?))?/gi, " "))) return true;
  if (!isDeadline(said)) return false;
  return !/\bsubmissions?\b/i.test(note) || !["registration", "grant", "rebuttal"].includes(kindOf(`${said.label} ${said.quote}`));
}

// "Important Dates (in Pacific Time)" under one call says nothing about the other calls on the page. A note
// about all or every date reaches the whole page, unless it stands under the heading of one track.
const EVERY = /\b(?:all|every|each|any|unless|otherwise)\b/i;
const ONE_TRACK = /\b(?:workshops?|tutorials?|demos?|demonstrations?|posters?|doctoral|industry|industrial|students?|competitions?|challenges?|tracks?|satellites?|panels?|special sessions?|arts?|exhibit\w*)\b/i;
function noteReaches(note, at, page) {
  const over = page.under[note.at] || [], own = over.at(-1);
  if (!own || (page.under[at] || []).includes(own) || /\bon this page\b/i.test(note.unit)) return true;
  return EVERY.test(note.unit) && !over.some((h) => ONE_TRACK.test(h.text));
}

// What one unit says: its single current date, and the time and zone that go with it.
function readUnit(unit, page, label = "", at = page.units.indexOf(unit)) {
  const { dates, rest } = findDates(unit);
  for (const d of dates) if (d.unclear && page.dayFirst !== null) { d.unclear = false; if (page.dayFirst) [d.month, d.day] = [d.day, d.month]; }
  const over = page.years.get(at);
  if (over) for (const d of dates) if (!d.year) { d.year = over; d.valid = realDay(d); }
  let current = dates.filter((d, i) => dates.findIndex((e) => same(e, d)) === i);
  // "extended from March 1 to March 15": the first date is the one that no longer holds.
  if (current.length === 2 && EXTENDED.test(unit) && /\bfrom\b[^\d]{0,20}$/i.test(unit.slice(0, dates[0].index))
    && /^\s*(?:,\s*\d{4}\s*)?to\b/i.test(unit.slice(dates[0].index + dates[0].text.length))) current = [current[1]];
  const written = current.length === 1 ? dates.filter((d) => same(d, current[0])) : [];
  const date = written.find((d) => d.year) || written[0] || null;
  const out = { dates: current, date, ...findZones(rest), zoneQuote: null, weekday: null };
  out.midnight = /\bmidnight\b/i.test(rest);
  if (date) out.weekday = unit.slice(0, date.index).match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s*(?:the\s+)?$/i)?.[1].toLowerCase() ?? null;
  const said = { label, quote: unit }, below = page.units[at + 1];
  // "12 January 2027" / "(17:00 ET)": the hour of a date that stands alone, on the line under it.
  if (date && !out.zones.length && !out.unclear && !out.times.length && below && isLone(unit) && isFiller(below) && !datesIn(below)) {
    const hour = findZones(below);
    if (hour.zones.length && hour.times.length) Object.assign(out, hour, { zoneQuote: below });
  }
  out.deadline = isDeadline(said);
  if (!out.zones.length && !out.unclear && !out.odd && page.notes.length) {
    const notes = page.notes.filter((n) => noteReaches(n, at, page) && noteCovers(n.unit, said));
    if (notes.length) {
      out.zones = notes.flatMap((n) => n.zones);
      out.zoneQuote = notes[0].unit;
      if (!out.times.length && !out.midnight) out.times = notes[0].times;
    // "All dates refer to AoE" under another heading may well mean this date, so the remark only says what the page says.
    } else [out.elsewhere, out.zoneLine] = !out.deadline && page.notes.some((n) => noteReaches(n, at, page) && /\b(?:deadlines?|due|submissions?)\b/i.test(n.unit)) ? ["zone_for_others"] : ["zone_elsewhere", page.notes[0].unit];
  }
  if (!out.zones.length && !out.elsewhere && page.zoned) [out.elsewhere, out.zoneLine] = ["zone_elsewhere", page.zoned];
  return out;
}

const HELD = {
  page_not_read: () => "This page has not been read yet, so nothing on it can be checked.",
  quote_not_on_page: (x) => `The quoted sentence is not on the page.${x.instead ? ` The page says: "${x.instead}"` : ""}`,
  quote_too_short: () => "The quote is too short to prove anything. Quote the words around the date.",
  no_date_in_quote: () => "The quoted sentence has no calendar date in it.",
  several_dates: (x) => `The sentence has ${x.dates.length} different dates, so it does not prove one of them.`,
  date_range: (x) => `"${x.date.text}" is a range of days, not one deadline.`,
  impossible_date: (x) => `"${x.date.text}" does not exist on the calendar.`,
  unclear_format: (x) => `"${x.date.text}" can be read as day/month or month/day.`,
  year_missing: (x) => `"${x.date.text}" has no year.`,
  date_not_in_quote: (x) => `The sentence says ${x.date.text}, not ${x.claimed || "the date given"}.`,
  date_alone: (x) => `The page puts this date on a line of its own, and it is not clear what the date is for.${x.between ? ` Around it the page says: ${x.between}` : ""}`,
  not_sure: () => "This line does not say for certain that something is due on this day.",
  no_name: () => "What this date is for is not confirmed. Read the sentence.",
  label_mismatch: () => "The sentence is about a different deadline than the label says.",
  weekday_mismatch: (x) => `${x.date.text} is a ${x.actual}, but the page gives another weekday.`,
  unclear_zone: (x) => `"${x.unclear}" names more than one time zone.`,
  no_time_zone: (x) => x.odd ? `"${x.odd}" is not a time zone that this check knows.` : "Neither the sentence nor the page names a time zone.",
  zone_for_others: () => "The page names a time zone for its deadlines, not for this date.",
  // A line with a date of its own is not quoted: its date would stand in the remark on this one.
  zone_elsewhere: (x) => `The page names a time zone on another line${x.zoneLine && !datesIn(x.zoneLine) ? `: "${x.zoneLine.slice(0, 160)}"` : ", not for this date."}`,
  no_hour: () => "The page gives no time for this day.",
  zones_disagree: () => "More than one time zone is given for this deadline.",
  unclear_time: () => "\"Midnight\" can mean the start or the end of that day.",
  impossible_time: () => "The time given does not exist.",
  several_times: () => "The sentence has more than one time in it.",
  already_past: (x) => `This deadline passed on ${x.start.slice(0, 10)} (UTC).`,
  too_far: () => "The date is more than three years away.",
  replaced: (x) => `The page has a newer date: "${x.other.quote}"`,
  sources_disagree: (x) => `Another ${x.other.url === x.url ? "line on this page" : "page"} says ${x.other.date}: "${x.other.quote}"`,
};
export const HELD_REASONS = Object.keys(HELD);

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Everything but the comparison with other sentences. Returns {reason} or {start, ...}.
function settle(x, now) {
  if (!x.dates.length) return { reason: "no_date_in_quote" };
  if (x.dates.length > 1) return { reason: "several_dates" };
  const d = x.date;
  if (d.range) return { reason: "date_range" };
  if (!d.valid) return { reason: "impossible_date" };
  if (d.unclear) return { reason: "unclear_format" };
  if (!d.year) return { reason: "year_missing" };
  const actual = WEEKDAYS[new Date(dayOf(d)).getUTCDay()];
  if (x.weekday && !actual.toLowerCase().startsWith(x.weekday)) return { reason: "weekday_mismatch", actual };
  if (x.unclear) return { reason: "unclear_zone" };
  if (!x.zones.length) return { reason: (!x.odd && x.elsewhere) || "no_time_zone" };
  const offsets = new Set(x.zones.map((z) => offsetMinutes(z.zone, d.year, d.month, d.day)));
  // "5:00 PM EST (22:00 UTC)": one moment in two zones.
  if (offsets.size === 2 && x.times.length === 2 && !x.midnight && x.times.every((t) => t.valid)) {
    const [p, q] = offsets, [t, u] = x.times.map((t) => t.h * 60 + t.min), own = [[p, q], [q, p]].find(([a, b]) => t - a === u - b)?.[0];
    if (own !== undefined) return settle({ ...x, times: [x.times[0]], zones: x.zones.filter((z) => offsetMinutes(z.zone, d.year, d.month, d.day) === own) }, now);
  }
  if (offsets.size > 1) return { reason: "zones_disagree" };
  if (x.midnight) return { reason: "unclear_time" };
  if (x.times.some((t) => !t.valid)) return { reason: "impossible_time" };
  if (x.times.length > 1) return { reason: "several_times" };
  // "Due that day" means until its end. Decisions or an opening on a day have no such hour.
  if (!x.times.length && !x.deadline) return { reason: "no_hour" };
  const t = x.times[0] || { h: 23, min: 59 };
  const at = Date.UTC(d.year, d.month - 1, d.day, t.h, t.min) - [...offsets][0] * 60_000;
  const start = new Date(at).toISOString().replace(".000Z", "Z");
  const more = { start, at, actual, time: `${pad(t.h)}:${pad(t.min)}`, timeAssumed: !x.times.length, zone: x.zones[0].name };
  if (at <= now) return { ...more, reason: "already_past" };
  if (at > now + 3 * 366 * 86_400_000) return { ...more, reason: "too_far" };
  return more;
}

// "Call for Papers: Harbor Systems 2027 (HS 2027)" and "Harbor Systems 2027 - Registration" are one event.
const GENERIC = /^(?:the|welcome to|sample page|call for (?:papers|participation|abstracts|proposals)|cfp|important dates|key dates|dates|deadlines|submissions?|registration(?: and travel)?|travel|home)(?=[\s:|,\-\u2013\u2014]|$)[\s:|,\-\u2013\u2014]*/i;
function eventOf(page) {
  for (const source of [page.headings?.find((h) => h.level === 1)?.text, page.title]) {
    let name = (source || "").trim();
    for (let next; (next = name.replace(GENERIC, "")) !== name;) name = next;
    const m = /^(.*?\b20\d\d)\b/.exec(name);
    if (m && m[1].replace(/\W|\d/g, "").length >= 2) return m[1].trim();
  }
  return null;
}
const flat = (s) => s.toLowerCase().replace(/\s+/g, " ");
export const sameEvent = (a, b) => a === b || (!!a.event && !!b.event && (flat(`${b.title} ${b.names}`).includes(flat(a.event)) || flat(`${a.title} ${a.names}`).includes(flat(b.event))));

const LEAF = new RegExp(`^(?:${MONTH} \\d{1,2}(?: ?[-\u2013] ?\\d{1,2})?|\\d{1,2} ${MONTH}) 20\\d\\d$`, "i");
export function preparePage(raw) {
  const names = (raw.headings || []).filter((h) => h.level === 1).map((h) => h.text).join(" ");
  const lines = raw.text.split("\n"), units = [], under = [], from = [], heads = new Map(), rest = [...(raw.headings || [])];
  let path = [], ends = [];
  // "April" / "16" / "2027": the leaf of a calendar, a date in three lines.
  lines.forEach((_, n) => { const leaf = lines.slice(n, n + 3); if (leaf.length === 3 && leaf.every(Boolean) && LEAF.test(leaf.join(" "))) lines.splice(n, 3, leaf.join(" "), "", ""); });
  const inTable = tableDates(raw.tables), split = new Set(inTable.flatMap(({ from: a, to: b }) => [...Array(b - a + 1).keys()].map((k) => a + k)));
  lines.forEach((line, n) => {
    // The title of a card ends with the card (page-text.js), and what stood over the card goes on.
    for (const [h, before] of [...ends].reverse()) if (n > h.end) path = path.flatMap((p) => (p === h ? before : [p]));
    const next = rest.findIndex((h) => (h.line === undefined ? h.text === line : h.line === n));
    if (next >= 0) { const h = rest.splice(0, next + 1).at(-1); if (h.end !== undefined) ends.push([h, path.filter((p) => p.level >= h.level)]); path = [...path.filter((p) => p.level < h.level), h]; }
    for (const u of split.has(n) ? line.split(/\s*\|\s*/).filter(Boolean) : unitsOf(line)) { if (next >= 0) heads.set(units.length, path.at(-1).level); units.push(u); under.push(path); from.push(n); }
  });
  // Page-wide lines such as "All deadlines are 23:59 AoE", which name no date of their own.
  const notes = units.map((unit, at) => ({ unit, at })).filter(({ unit, at }) => ((NOTE.test(unit) && ON_TIME.test(unit)) || (heads.has(at) && /\([^)]*\)$/.test(unit))) && !datesIn(unit)).map((n) => ({ ...n, ...findZones(n.unit) })).filter((n) => n.zones.length);
  // "01/08/2027" can be read two ways, unless the page's other dates of that form tell which one it uses.
  const ways = new Set([...raw.text.matchAll(/\b(\d{1,2})([/.])(\d{1,2})\2\d{4}(?!\d)/g)].flatMap((m) => (m[1] > 12 && m[3] <= 12 ? [true] : m[3] > 12 && m[1] <= 12 ? [false] : [])));
  const zoned = units.find((u) => { const { zones, unclear } = findZones(u); return ((zones.length || unclear) && ON_TIME.test(u)) || /^(?!.*\byour time).*\btime ?zone\b/i.test(u); });
  const places = new Map();
  units.forEach((u, i) => { if (places.has(u)) places.get(u).push(i); else places.set(u, [i]); });
  const [lone, weak] = loneDates(units, heads), titles = new Map(), said = new Map();
  for (const [i, { name, title, list, over }] of boxedDates(units, from, heads, raw.blocks, lone)) if (over) titles.set(i, over); else if (!name) lone.set(i, null); else { lone.set(i, name[0]); said.set(i, name.map((j) => units[j]).join(list ? "; " : ": ")); titles.set(i, title); }
  for (const { from: a, to: b, days } of inTable) {
    let i = from.findIndex((n) => n >= a);
    for (const { text, name } of days) { while (i < units.length && from[i] <= b && units[i] !== text) i++; if (from[i] <= b) { lone.set(i, -1); said.set(i, name); titles.set(i++, null); } }
  }
  const page = { ...raw, names, event: eventOf(raw), units, under, from, notes, dayFirst: ways.size === 1 ? [...ways][0] : null, lone, weak, titles, said, events: eventsOf(units, under), groups: groupsOf(units, under, lone), years: yearsOf(units, heads), places, zoned };
  // called: what a reader said each row is for, by its number.
  return Object.assign(page, { rows: rowsOf(page), called: new Map() });
}

// A date on a line of its own takes its name from the line before or after it: "Paper Deadline" / "5 March 2027". In a
// list both are names, so its two ends, or the page's other lists, tell which way it runs. When nothing tells, the date
// has no name (null) and is held.
const FILLER = /\b(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\b|\b(?:at|by|on|the|until|before|noon|midnight|end of (?:the )?day|anywhere on earth|(?:pacific|eastern|central|mountain|central european|local) time)\b|\b[ap]\.?m\b/gi;
const ZONE_WORD = new RegExp(`\\b(?:${[...Object.keys(ZONES), ...TWO_ZONES].join("|")})\\b`, "g");
// "15 January 2027 (extended)": a word about the date, not its name.
const STATE = /[([]\s*(?:closed|extended|new|updated|passed|over|final|firm|hard|strict|tentative|TBC)(?: deadline)?\s*!*[)\]]|\bEXTENDED(?: to)?\b/gi;
// "9 February 2027, 23:59 Hawaii": a place right behind the last hour of a day says where that hour is.
const DAY_END = /\b(?:23:59(?::59)?|24:00|11:59(?::59)?\s*[Pp]\.?[Mm]\b\.?)\s*\(?(?:\p{Lu}\p{L}{2,20} ?){1,2}\)?\s*$/u;
const isLone = (u) => { const { dates, rest } = findDates(u); return dates.length === 1 && !/\p{L}{2,}/u.test(rest.replace(STATE, " ").replace(DAY_END, " ").replace(FILLER, " ").replace(ZONE_WORD, " ")); };
// "Submission is now open", "Deadline": a line over a list that names no date of it.
const SAYS = /\b(?:is|are|was|were|has|have) (?:now |already |been )*(?:open|opened|closed|available|live|online)\b/i;
const BARE = /^\W*(?:deadlines?|event|milestone|activity|submissions?|registration|call for \w+)\W*$/i;
// "Conference dates" over a day can be the name of that day.
const EVENT_DATES = /\b(?:conference|event|meeting|congress|symposium|workshop|school|exhibition)s? dates?\b|\bvenue\b|\blocation\b|\bplace\b/i;
const BUTTON = /^\W*(?:(?:submit|register|apply|upload|book)(?: (?:now|here|online|today|papers?|your \w+|an? \w+|(?:via|through|at|on) .{1,40}))?|(?:submission|registration|upload) (?:site|link|page|form|portal|system)|(?:learn|read|find out|see|view) more|more (?:info\w*|details)|details|click here|add to calendar)\W*$/i;
const isName = (u) => u.length <= 120 && !BUTTON.test(u) && !undated(u) && !(/[.!?]$/.test(u) && u.split(" ").length > 4) && !datesIn(u) && (kindOf(u) !== null || DUE.test(u) || HAPPENS.test(u) || /\b(?:deadlines?|starts?|begins?|opens?|ends?)\b/i.test(u));
const isFiller = (u) => !/\p{L}{2,}/u.test(u.replace(CITY_TIME, " ").replace(FILLER, " ").replace(ZONE_WORD, " "));
const LIST_TITLE = /\b(?:deadlines|dates|timeline|schedule|calendar)\b/i;
// A line that names a step by itself: no title of a column, link of a menu or note about all of them.
const STEP = /\S.*\b(?:deadlines?|due|clos(?:es?|ed|ing)|notifications?|decisions?|submissions?|camera[- ]ready|ends?)\b|\b(?:notifications?|decisions?|camera[- ]ready)\b.*\S/i;
const NO_STEP = /\d|\b(?:all|guidelines?|instructions?|templates?|polic\w+|portal|system|site|information|forms?|dates|milestones?|opens?|calls? for)\b/i;
// Three dates or more in a row and as many names in a row, or the names first: the two columns of a list. Nothing but
// a heading or the end may stand after them, so none is left over, and the days run from early to late.
function columns(units, heads) {
  const out = [], day = (i) => i < units.length && !heads.has(i) && (isLone(units[i]) || (!datesIn(units[i]) && units[i].length < 40 && NO_DATE_YET.test(units[i].trim())));
  const word = (i) => i < units.length && !heads.has(i) && !day(i) && !datesIn(units[i]) && /\p{L}{3}/u.test(units[i]) && units[i].length <= 80 && !/[.!?]$/.test(units[i]);
  const run = (i, is) => { let n = 0; while (is(i + n)) n++; return n; };
  for (let i = 1; i < units.length; i++) {
    const first = day(i) ? day : word(i) ? word : null;
    if (!first || first(i - 1)) continue;
    const n = run(i, first), second = first === day ? word : day, end = i + 2 * n;
    if (n < 3 || run(i + n, second) !== n || (end < units.length && !heads.has(end))) continue;
    // Marks of the list, "\u25cf", may stand between it and its heading.
    let top = i - 1; while (top >= 0 && !/[\p{L}\d]/u.test(units[top])) top--;
    const [d, w] = first === day ? [i, i + n] : [i + n, i], days = [...Array(n).keys()].filter((k) => isLone(units[d + k]));
    const at = days.map((k) => findDates(units[d + k]).dates[0]), late = at.some((x, k) => k && (x.year - at[k - 1].year || x.month - at[k - 1].month || x.day - at[k - 1].day) < 0);
    if (!heads.has(top) || days.length < 2 || at.some((x) => !x.year || x.range) || late || [...Array(n).keys()].some((k) => !STEP.test(units[w + k]) || NO_STEP.test(units[w + k]))) continue;
    // The title says that a list of days follows, and no second row of days stands under the next heading. An answer to
    // the authors within two weeks tells of an old day and a new one side by side.
    const time = (k) => dayOf(at[k]) / 86_400_000;
    if (!LIST_TITLE.test(units[top]) || EVENT_DATES.test(units[top]) || (day(end + 1) && day(end + 2))) continue;
    if (days.some((k, x) => x && kindOf(units[w + k]) === "notification" && time(x) - time(x - 1) <= 14)) continue;
    // Day after day: the days of the event beside the links of a menu.
    if (days.every((k, x) => !x || time(x) - time(x - 1) === 1)) continue;
    for (const k of days) out.push([d + k, w + k]);
  }
  return out;
}
function loneDates(units, heads) {
  // The nearest line that is more than an hour. "More info" is no name, but a name may stand behind it.
  const near = (i, step, tell) => {
    let close = true;
    for (let j = i + step, n = 0; n < 3 && j >= 0 && j < units.length && !datesIn(units[j]); j += step, n++) {
      if (step > 0 && heads.has(j) && !heads.has(i)) return null;
      // "15 January" / "Abstract" / "Up to 300 words." / "15 March": the heading may be the name of either date.
      if (step < 0 && n > 0 && heads.has(j) && datesIn(units[j - 1] || "")) return null;
      if (isName(units[j])) return tell ? close : j;
      if (!isFiller(units[j])) { close = false; if (units[j].length > 40) return null; }
    }
    return null;
  };
  const list = [...units.keys()].filter((i) => isLone(units[i])).map((i) => ({ i, before: near(i, -1), after: near(i, 1) }));
  const names = new Map(), chains = [], ways = new Set();
  for (let from = 0, to; from < list.length; from = to) {
    for (to = from + 1; to < list.length && list[to].before !== null && list[to].before === list[to - 1].after;) to++;
    const chain = list.slice(from, to), first = chain[0], last = chain.at(-1);
    // The heading over a list is the title of the list, not the name of its first date.
    const title = heads.has(first.before) && first.after !== null && !(heads.get(first.after) <= heads.get(first.before)) && (chain.length === 1 || !heads.has(chain[1].before));
    const way = first.before === null || title ? "after" : last.after === null ? "before"
      // A name right beside its date counts for more than one with other words in between.
      : near(first.i, -1, true) === near(last.i, 1, true) ? null : near(last.i, 1, true) ? "after" : "before";
    if (way && first.before !== last.after) ways.add(way);
    chains.push({ chain, way });
  }
  // One list runs one way. When its parts tell both, the end with no text beyond it decides, or no date has a name.
  const headed = (from, to) => { for (let j = from + 1; j <= to; j++) if (heads.has(j)) return true; return false; };
  const plain = (j) => j >= 0 && j < units.length && !heads.has(j) && !datesIn(units[j]);
  for (let from = 0, to; from < chains.length; from = to) {
    for (to = from + 1; to < chains.length && !headed(chains[to - 1].chain.at(-1).i, chains[to].chain[0].i); to++);
    const part = chains.slice(from, to);
    if (new Set(part.map((c) => c.way).filter(Boolean)).size < 2) continue;
    const over = plain(part[0].chain[0].i - 1), below = plain(part.at(-1).chain.at(-1).i + 1);
    for (const c of part) c.way = over === below ? "none" : below ? "after" : "before";
  }
  const usual = ways.size === 1 ? [...ways][0] : null;
  for (const { chain, way } of chains) if (way === "none") for (const d of chain) names.set(d.i, null); else for (const d of chain) names.set(d.i, way || usual ? d[way || usual] : null);
  // Date, name, a line about it, date: the name can be that of either date. A name over the first date and none under the
  // last tells that names come first, the other way round that they come after. Otherwise no date of the list has one.
  const look = (j) => heads.get(j) ?? 0, dated = (j) => datesIn(units[j]) > 0, lines = (a, b) => [...Array(Math.max(0, b - a - 1)).keys()].map((k) => a + 1 + k);
  // Under a heading, a line that is a name itself and no sentence: the heading may be the title of a section.
  const named = (j) => !heads.has(j) && isName(units[j]) && !/[.!?]$/.test(units[j]);
  // The name in the lines between two dates: their heading, or the first line that reads like one. -1: another list starts here, -2: under the title of a section.
  const between = (a, b) => {
    const all = lines(a, b), titles = all.filter((j) => heads.has(j)), [j = null] = titles.length ? titles.filter((h) => isName(units[h])) : all.filter((h) => isName(units[h]));
    // "7 June 2027" / "Workshops" / "Submission" / "1 February 2027": the title of a section stands over the name of the
    // next date, and nothing is left for the date before it. Another list starts there.
    if (titles.length === 1 && !isName(units[titles[0]]) && all.some((h) => h > titles[0] && named(h)) && !all.some((h) => h < titles[0] && named(h))) return -2;
    return !all.length || all.length > 5 || all.some(dated) || titles.length > 1 || (titles.length && (LIST_TITLE.test(units[titles[0]]) || all.some((h) => h < titles[0] && isName(units[h])))) ? -1 : j;
  };
  // A date without a day can own the name under it, as a date with one can.
  const open = (j) => undated(units[j]);
  // "TBA" alone on a line, or "9 February 2027 (online)", stands in the place of a date and has a name like one.
  const hinted = (j) => { const { dates, rest } = findDates(units[j]); return dates.length === 1 && !heads.has(j) && units[j].length <= 60 && !units[j].includes(" | ") && !isName(rest.trim()); };
  const rows = [...units.keys()].filter((j) => names.has(j) || (!heads.has(j) && open(j) && kindOf(units[j]) === null) || hinted(j));
  // Names come after their dates only when the title of the list, and nothing else, stands over the first date.
  const titled = (i) => { for (let j = i - 1; j >= 0 && j >= i - 3 && !dated(j) && !open(j) && !open(i); j--) { if (LIST_TITLE.test(units[j])) return !EVENT_DATES.test(units[j]); if (heads.has(j) || isName(units[j])) return false; } return false; };
  // A list runs from early to late. A first date that is later than the next is the day of the event over the list.
  const turnsBack = (a, b) => { const [x, y] = [a, b].map((k) => findDates(units[k]).dates[0]); return !!x?.year && x.year === y?.year && (x.month - y.month || x.day - y.day) > 0; };
  // An hour, a zone or a weekday may stand between a date and its name.
  const isHour = (u) => isFiller(u.replace(/\d|\b(?:AoE|(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day)\b/g, " "));
  const solo = new Set(list.map((d) => d.i));
  for (let from = 0, to, part = false; from < rows.length; from = to) {
    const inner = [], cutOver = part;
    part = false;
    for (to = from + 1; to < rows.length; to++) { const j = between(rows[to - 1], rows[to]); if (j < 0 && j !== null) { part = j === -2; break; } inner.push(j); }
    const run = rows.slice(from, to), last = run.at(-1), found = inner.filter((j) => j !== null), gaps = run.slice(1).map((i, k) => lines(run[k], i));
    // A heading that stands between two dates and does not read like a name leaves both without one.
    if (!found.length && run.some((i) => isLone(units[i])) && gaps.some((g) => g.some((j) => heads.has(j)))) { for (const i of run) names.set(i, null); continue; }
    if (!found.length || !run.some((i) => isLone(units[i]))) continue;
    for (const i of run) solo.delete(i);
    const style = look(found[0]), same = found.every((j) => look(j) === style);
    // Over the first date: a name, a line that may be one (odd), or neither.
    let top = null, bare = null, odd = gaps.some((g) => g.some((j) => heads.has(j)) && g.some(named)), inside = odd || gaps.some((g) => g.filter(named).length > 1);
    for (let j = run[0] - 1; j >= 0 && j >= run[0] - 3 && !dated(j) && !open(j) && !LIST_TITLE.test(units[j]); j--) {
      // Right over the name stands a date that has no name of its own: the name can be that one's.
      if (isName(units[j]) && look(j) === style) { if (j && dated(j - 1) && !isName(findDates(units[j - 1]).rest.trim())) odd = true; else if (!style && j === run[0] - 1 && /^(?:submissions?|registration):?$/i.test(units[j])) bare = j; else if (SAYS.test(units[j]) || (!style && BARE.test(units[j]))) odd = true; else top = j; break; }
      if (style && named(j)) odd = inside = true;
      if (heads.has(j) ? style && (look(j) === style || isName(units[j])) : !style && units[j].length <= 40 && !isHour(units[j])) odd = true;
      if (heads.has(j)) break;
    }
    const next = [last + 1, last + 2, last + 3].filter((j) => j < units.length), stop = next.find((j) => dated(j)) ?? units.length;
    const e = next.find((j, k) => j < stop && (heads.has(j) || (isName(units[j]) && next.slice(0, k).every((h) => isFiller(units[h].replace(/\d/g, " ")))))) ?? units.length, below = e < units.length && !dated(e) && look(e) === style, end = below && isName(units[e]);
    // "Submission" over the first date is its name when every later date has one before it and none follows the last.
    if (bare !== null) { if (found.length === inner.length && found.length && (last + 1 === units.length || heads.has(last + 1))) top = bare; else odd = true; }
    // Where a section ends the list, a short line behind its last date may be that date's name in words we do not know.
    const t = next.find((j) => !isHour(units[j])) ?? units.length, tail = units[t] ?? "", loose = (part || cutOver) && !heads.has(t) && !end && /\p{L}{2}/u.test(tail) && tail.length <= 80 && !(/[.!?]$/.test(tail) && tail.split(" ").length > 4) && !dated(t);
    const first = same && top !== null && !inside && !loose && (!end || (style > 0 && top === run[0] - 1 && found.length === inner.length && !(top && open(top - 1)))), after = same && top === null && !odd && isLone(units[run[0]]) && titled(run[0]) && !turnsBack(run[0], run[1]) && (style ? below : end);
    run.forEach((i, k) => names.set(i, first ? (k ? inner[k - 1] : top) : after ? (k < inner.length ? inner[k] : end ? e : null) : null));
  }
  // A single date between two lines that could each name it, or over the heading of the next section.
  for (const i of solo) {
    const j = names.get(i) ?? null;
    if (j === null) continue;
    const up = [i - 1, i - 2, i - 3].find((k) => k < 0 || dated(k) || LIST_TITLE.test(units[k]) || isName(units[k])) ?? -1;
    const under = [i + 1, i + 2].find((k) => k < units.length && !isFiller(units[k].replace(/\d/g, " ")));
    const both = j < i ? heads.has(j) && !heads.has(i) && heads.get(under) > heads.get(j) : up >= 0 && !dated(up) && !LIST_TITLE.test(units[up]);
    const q = [i + 1, i + 2, i + 3].find((k) => k < units.length && !isHour(units[k]));
    // A line over the date that names no date, or one with another short line in between that the date can be for.
    const loose = j < i && (SAYS.test(units[j]) || (!heads.has(j) && BARE.test(units[j])) || (!heads.has(j) && q !== undefined && isName(units[q]) && (heads.has(q + 1) || ![q + 1, q + 2].some((k) => k < units.length && (dated(k) || open(k))))) || lines(j, i).some((k) => !isFiller(units[k]) && units[k].length <= 40 && !/[.!?]$/.test(units[k])));
    if (both || loose || (j > i ? !titled(i) : j > 0 && open(j - 1))) names.set(i, null);
  }
  // "4 May 2027" / "Submission opens" / "18 May 2027" / "Decisions": each date is a heading with a line of its own under it.
  // The first may say "Now open" instead. With a line between them and the heading above, that line would be the first name.
  const at = [...heads.keys()].sort((a, b) => a - b);
  for (let from = 0, to; from < at.length; from = to) {
    for (to = from + 1; to < at.length && heads.get(at[to]) === heads.get(at[from]);) to++;
    const run = at.slice(from, to), end = at[to] ?? units.length, own = (h, k) => (run[k + 1] ?? end) - h;
    if (run.filter((h) => isLone(units[h])).length < 2 || (from > 0 && !(at[from - 1] === run[0] - 1 && heads.get(at[from - 1]) < heads.get(run[0]))) || !run.every((h, k) => own(h, k) > 1 && (k === run.length - 1 || own(h, k) <= 3) && !dated(h + 1))) continue;
    for (const h of run) if (names.get(h) === null && isLone(units[h]) && isName(units[h + 1])) names.set(h, h + 1);
  }
  const weak = new Map();
  for (const i of rows) if (!isLone(units[i])) { if (names.has(i) && dated(i) && !inSentence(units[i])) weak.set(i, names.get(i)); names.delete(i); }
  for (const [i, j] of columns(units, heads)) names.set(i, j);
  return [names, weak];
}
// "Track | Abstract | Paper" over "Research | 1 February | 8 February": two days or more in one row, each named by its row
// and its column. A row with a day that has no name over it stays one sentence, since the days can be an old and a new one.
function tableDates(tables = []) {
  const out = [], isDay = (c) => datesIn(c) === 1 && isLone(c);
  for (const rows of tables) rows.forEach(([from, to, cells], r) => {
    const at = [...cells.keys()].filter((c) => isDay(cells[c]));
    if (at.length < 2 || cells.some((c, k) => datesIn(c) && !at.includes(k))) return;
    // The names stand in the first row, in a row with nothing in its first cell, or in the row after another row of days.
    const heads = rows.slice(0, r).filter(([, , row], k) => !k || !row[0] || rows[k - 1][2].some(isDay)).reverse();
    const over = (c) => heads.map((row) => row[2][c] ?? "").find((t) => !datesIn(t) && !undated(t)), row = isDay(cells[0]) ? "" : cells[0];
    const names = at.map((c) => over(c));
    if (names.every((t) => /\p{L}{3}/u.test(t ?? "") && t.length <= 80) && new Set(names).size === names.length) out.push({ from, to, days: at.map((c, k) => ({ text: cells[c], name: [row, names[k]].filter(Boolean).join(": ") })) });
  });
  return out;
}
// "Submission" / "2 November 2026" in one box of the markup, a list item, a card or a row: what else the box says is the
// name of its one date, whichever stands first. The line over a row of such boxes is their title.
function boxedDates(units, from, heads, blocks, lone) {
  const out = new Map(), at = new Map(), dated = (j) => datesIn(units[j]) > 0;
  from.forEach((line, j) => { if (at.has(line)) at.get(line).push(j); else at.set(line, [j]); });
  const boxes = (blocks || []).map(([a, b]) => [...Array(b - a + 1).keys()].flatMap((n) => at.get(a + n) || [])).sort((x, y) => x.length - y.length);
  const text = (u) => /\p{L}{2}/u.test(u) && !isFiller(u.replace(/\d/g, " ")) && !BUTTON.test(u) && !MARK.test(u) && !LIST_TITLE.test(u);
  const inBox = new Map();
  for (const box of boxes) {
    const [i, second] = box.filter(dated);
    if (i === undefined || second !== undefined || (out.has(i) && !out.get(i).bare) || !isLone(units[i]) || heads.has(i)) continue;
    const rest = box.filter((j) => j !== i && text(units[j]));
    if (!rest.length) continue;
    const names = rest.filter((j) => isName(units[j])), name = names.length ? names : rest.length === 1 && units[rest[0]].length <= 160 ? rest : [], bare = name.length === 1 && !ownWords(units[name[0]]).length;
    // "Games" / "Deadline" / "23 February 2027": the lines before say of what. When this box has none, a larger one may.
    if (name.length && name.every((j) => j < i) && !ownWords(units[name.at(-1)]).length) name.splice(0, name.length - 1, ...rest.filter((j) => j < name.at(-1) && units[j].length <= 80 && !/[.?]$/.test(units[j])));
    // A box with more in it than a date and its name is a section, not an entry.
    if (!name.length || name.length > 3 || (name.length > 2 && name.at(-1) > i) || rest.length > 3 || rest.some((j) => undated(units[j]))) continue;
    if (out.has(i) && name.length < 2) continue;
    out.set(i, { name, title: null, first: box[0], bare: bare && name.length < 2 });
    for (const j of box) inBox.set(j, i);
  }
  // "15 January 2027" over a list, "Notification: 15 March" / "New papers" / "Posters": under "Deadlines" all of them are due
  // that day. Under any other heading the date has no name, and no line of the next entry is one.
  for (const box of boxes) {
    const i = box[0], rest = box.slice(1).filter((j) => !dated(j));
    if (box.length < 3 || out.has(i) || !isLone(units[i]) || heads.has(i) || !rest.length || box.length === rest.length + 1 || box.length > 9 || rest.some((j) => heads.has(j) || !text(units[j]) || undated(units[j]) || units[j].length > 60 || /[.!?]$/.test(units[j])) || box.slice(1).some((j) => dated(j) && isLone(units[j]))) continue;
    const head = [...heads.keys()].filter((h) => h < i).at(-1);
    out.set(i, { name: /\b(?:deadlines?|due)\b/i.test(units[head] ?? "") ? rest : null, list: true, title: null, first: i });
  }
  for (const [i, d] of [...out].sort((a, b) => a[0] - b[0])) {
    const j = d.first - 1, u = units[j] ?? "";
    if (d.list) continue;
    if (inBox.has(j)) d.title = out.get(inBox.get(j)).title;
    else if (j >= 0 && !heads.has(j) && !dated(j) && u.length <= 80 && /\p{L}{3}/u.test(u) && !/[.!?]$|\b(?:open|closed)\b/i.test(u) && !undated(u) && !SOON.test(u) && !undated(units[j - 1] ?? "") && text(u) && (boxes.find((box) => box.includes(j)) ?? [d.first]).includes(d.first)) d.title = u.replace(/:$/, "");
  }
  // "Due 25 January 2027" over "Main track" in one card: the title says what is due, not the line before the card.
  for (const box of boxes) {
    const [i, more] = box.filter(dated), [h] = box.filter((j) => heads.has(j));
    if (more === undefined && h > i && !out.has(i) && !lone.has(i) && !ownWords(lineName(units[i])).length) out.set(i, { over: units[h] });
  }
  // The line before the date is no name of it when it stands in an entry of its own.
  for (const [i, j] of lone) if (j !== null && j < i && !out.has(i) && boxes.some((box) => box.length > 1 && box.includes(j) && !box.includes(i))) lone.set(i, null);
  return out;
}
// A unit with the name its date goes by.
const nameAt = (page, i) => (page.lone.has(i) ? page.said.get(i) ?? page.units[page.lone.get(i)] ?? null : undefined);
const saying = (page, i) => (nameAt(page, i) ? `${nameAt(page, i)}: ${page.units[i]}` : page.units[i]);

// "Nov (TBD): Notification" gives no day. It names no other line's date and heads no list.
const UNSET = /\bto be (?:announced|confirmed|determined)\b|\bTB[ACD]\b/i;
const NO_DAY = new RegExp(`[:|\\u2013-]\\s*(?:TB[ACD]|to be \\w+)[\\s.)]*$`, "i");
const NO_DAY_FIRST = new RegExp(`^(?:(?:${MONTH})\\b\\.?\\s*(?:\\([^)]*)?)?(?:TB[ACD]|to be (?:announced|confirmed|determined))\\b`, "i");
const NO_DATE_YET = new RegExp(`^(?:open|closed|rolling(?: basis)?|ongoing|passed|coming soon|to follow|n/a|soon|(?:(?:early|mid|late|end of|beginning of)[ -]?)?(?:${MONTH}\\.?(?: ?[/\u2013-] ?${MONTH}\\.?)?|spring|summer|autumn|fall|winter|q[1-4])(?: 20\\d\\d)?(?: \\([a-z]{1,12}\\))?)[.!]?$`, "i");
// "mid - June 2027: Authors notified", "Review outcomes: June 2027".
const PART = "(?:(?:early|mid|late|end|beginning)(?: of)?[ -]*)?", MONTH_ONLY = new RegExp(`^${PART}${MONTH}\\.? 20\\d\\d:\\s|:\\s*${PART}${MONTH}\\.? 20\\d\\d$`, "i");
// A line that stands where a date would and gives no day.
const undated = (u) => UNSET.test(u) || unset(u) || (u.length < 60 && NO_DATE_YET.test(u.trim()));
const unset = (u) => NO_DAY_FIRST.test(u) || MONTH_ONLY.test(u) || (UNSET.test(noted(u)) && NO_DAY.test(noted(u).trim()));
// "Notification of acceptance (TBA)" is an entry of the list, "Demo track (chairs TBD)" a name over the lines below it.
const entry = (u) => UNSET.test(u) && !unset(u) && !/\btracks?\b|\b(?:papers|workshops|tutorials|sessions|posters|demos)\s*$/i.test(noted(u).trim()) && (kindOf(noted(u)) !== null || /\bdeadlines?\b/i.test(noted(u)));

// "All dates are in 2027." holds for every date without a year, as long as no date on the page has another one.
const ALL_DATES = /(?<!\bnot )\ball (?:[\w-]+ ){0,3}(?:dates|deadlines) (?:[\w-]+ )?(?:are|fall|refer to) (?:in |to )?(?:the year )?(20\d\d)\b/i;
// "2026" and "2027", each alone on a line between the dates of one list, are the years of the dates below them. One such
// line can be the year of the event. The months may not run backwards, or a year is missing. The same line under both
// years means two editions, and the papers of 2027 may be due in 2026.
const YEAR_LINE = /^(20\d\d):?$/;
function yearsOf(units, heads) {
  const out = new Map();
  const yearAt = (n) => Number(YEAR_LINE.exec(units[n] || "")?.[1]) || null;
  for (let n = 0; n < units.length; n++) {
    if (!yearAt(n) || datesIn(units[n - 1] || "")) continue;
    const found = [], said = new Map();
    let year = yearAt(n), years = 1, month = 0, i = n + 1, sound = true;
    const once = (line) => { if ((said.get(line) ?? year) !== year) sound = false; said.set(line, year); };
    // Under headings that are years, "18 February" and its name can be two lines.
    const beside = (k) => heads.has(n) && [k - 1, k + 1].some((m) => m > n && m < units.length && !yearAt(m) && (isLone(units[m]) || undated(units[m])));
    for (; i < units.length && (!heads.has(i) || yearAt(i)); i++) {
      const next = yearAt(i), { dates } = findDates(units[i]);
      if (next) { if (next !== year + 1 || !month) sound = false; [year, month] = [next, 0]; years++; continue; }
      if (!dates.length && !unset(units[i])) { if (undated(units[i])) continue; if (!beside(i)) break; once(units[i]); continue; }
      if (!dates.length) continue;
      if (dates.some((d) => d.year) || dates[0].month < month || dates.at(-1).month < dates[0].month) sound = false;
      month = dates.at(-1).month;
      const { rest } = findDates(units[i]);
      if (!isLone(units[i]) || !heads.has(n)) once([kindOf(rest), ...ownWords(rest).sort()].join(" "));
      found.push([i, year]);
    }
    if (sound && years > 1 && month) for (const [k, y] of found) out.set(k, y);
    n = i - 1;
  }
  const bare = (i) => { const { dates } = findDates(units[i]); return dates.length > 0 && !dates.some((d) => d.year); };
  // "February 23" / "2027" / "Paper submission deadline": every date of the list has its year on the line below it.
  for (let n = 0, end; n < units.length; n = end) {
    const days = [];
    let years = 0;
    for (end = n; end === n || (end < units.length && !heads.has(end)); end++) if (yearAt(end)) years++; else if (bare(end)) days.push(isLone(units[end]) ? end : -1);
    if (days.length > 1 && years === days.length && days.every((i) => i >= 0 && yearAt(i + 1))) for (const i of days) out.set(i, yearAt(i + 1));
  }
  const all = units.find((u) => ALL_DATES.test(u)), year = Number(ALL_DATES.exec(all)?.[1]);
  if (all && units.every((u) => findDates(u).dates.every((d) => !d.year || d.year === year))) { out.said = all.slice(0, 160); units.forEach((u, i) => { if (bare(i)) out.set(i, year); }); }
  return out;
}

// "Programme released mid-May 2027", and "Tutorial proposals: Closed" over "Panel proposals: February 1", are entries of
// a list, with a word for the day. "Cycle 1 (closed)" over its own dates is the name of the lines under it.
const NAMED_PART = /\b(?:round|cycle|phase|stage|track|wave|batch|call)s?\b/i;
const SOON = new RegExp(`\\b(?:early|mid|late|(?:end|beginning)(?: of)?)[ -](?:${MONTH})\\b`, "i");
const spoken = (u, next) => {
  const last = u.match(/(?<!\p{L})(\p{L}{4,}):?\s+\(?closed\)?[.!]?$/iu)?.[1];
  return !NAMED_PART.test(u) && (SOON.test(u) || (!!last && next.toLowerCase().split(/[^\p{L}]+/u).includes(last.toLowerCase())));
};
const titleAt = (page, i) => (page.lone.has(i) && !page.titles.has(i) ? null : groupAt(page, i));
// The plain line over a few dated lines: "Posters" / "Jan. 21 Submission due" / "Feb. 18 Notification".
const groupAt = (page, i) => (page.titles.has(i) ? page.titles.get(i) : page.groups[i]);
function groupsOf(units, under, lone) {
  const out = [];
  units.forEach((_, i) => {
    const u = units[i - 1], head = under[i].at(-1);
    out.push(!i || lone.has(i - 1) || under[i - 1].at(-1) !== head ? null : datesIn(u) || unset(u) || entry(u) || spoken(u, units[i]) ? out[i - 1]
      : u.length <= 80 && !/^[(*]|[.!?]$/.test(u) && /\p{L}{3}/u.test(u) && u !== head?.text ? u.replace(/:$/, "") : null);
  });
  // "Papers 1 May" / "DEADLINE" / "Notification 1 June" / "NOTIFICATION": in a list that starts with a date and ends with
  // such a line, each of them belongs to the date over it and is no title of the next.
  const dated = (i) => datesIn(units[i] ?? "") > 0, word = (i) => under[i]?.at(-1) === under[i - 1]?.at(-1) && !dated(i) && units[i]?.length <= 40;
  units.forEach((_, i) => {
    if (!dated(i) || out[i] || dated(i - 1)) return;
    let k = i;
    while (word(k + 1) && dated(k + 2) && under[k + 2].at(-1) === under[i].at(-1)) k += 2;
    if (k > i && word(k + 1)) for (; k > i; k -= 2) out[k] = null;
  });
  return out;
}

// "October 1, 2026" / "Abstract deadline" / "Deadline for exhibitors" / "Deadline for all payments": the first line names
// the date, and the others under it that say something is due are quoted beside it.
const ALSO_DUE = /\b(?:deadline|due|required(?=\.?$)|submit|this date)\b(?!.*\bsubmissions?$)/i;
function alsoDue(page, i) {
  const first = page.lone.get(i);
  if (!(first > i) || page.from[first] !== page.from[i] + 1) return [];
  let end = first + 1;
  while (page.units[end] !== undefined && page.under[end] === page.under[first] && !page.lone.has(end) && !undated(page.units[end])) end++;
  return page.units.slice(first + 1, end).filter((u) => ALSO_DUE.test(u) && !datesIn(u) && !page.said.get(i)?.includes(u));
}

// Where a line stands when the page repeats it for other deadlines: "Camera-ready: April 2" under two calls.
function placesOf(page, unit) {
  const out = [];
  (page.places.get(unit) || []).forEach((i) => {
    const lone = page.lone.has(i), head = page.under[i].findLast((h) => !squash(h.text).includes(unit)), group = titleAt(page, i);
    const name = page.said.has(i) ? [...overName(page, i, page.said.get(i)), page.said.get(i)].join(": ") : lone ? [head?.text, nameAt(page, i)].filter(Boolean).join(": ") : [head?.text, group].filter(Boolean).join(": ");
    if (!out.length || (name && out[0].name && !out.some((p) => p.name === name) && (lone || group || out[0].level === head?.level))) out.push({ i, name, level: head?.level });
  });
  return out;
}

const squash = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

// The whole sentence the quote sits in. A model that quotes only the old half of "extended
// from March 1 to March 15" is judged on the full sentence.
function sentenceWith(quote, page) {
  const q = squash(quote);
  const one = page.units.find((u) => u.includes(q));
  if (one) return one;
  for (let i = 0; i < page.units.length; i++) {
    let joined = page.units[i];
    for (let j = i + 1; j < Math.min(i + 6, page.units.length) && joined.length < q.length + 600; j++) {
      joined += ` ${page.units[j]}`;
      // A quote that runs over several sentences: use the only one that has a date.
      if (joined.includes(q)) {
        const dated = page.units.slice(i, j + 1).filter((u) => datesIn(u) && (q.includes(u) || u.includes(q.slice(0, 40)) || u.includes(q.slice(-40))));
        return dated.length === 1 ? dated[0] : joined;
      }
    }
  }
  return null;
}

// Rows of two tracks in one table are two deadlines. Only a column whose heading says so holds
// tracks: any other column, such as weekdays or old and new, may tell two dates for one deadline apart.
const TRACKS = /^(?:tracks?|categor(?:y|ies)|streams?|calls?|(?:submission |paper |contribution )?types?)$/i;
const cells = (u) => u.split(" | ").map((c) => c.replace(/^[|\s]+|[|\s]+$/g, ""));
function otherTrack(a, b, page) {
  const x = cells(a), y = cells(b);
  if (x.length < 3 || x.length !== y.length) return false;
  return x.some((cell, i) => cell && y[i] && flat(cell) !== flat(y[i])
    && page.units.some((u) => { const head = cells(u); return head.length === x.length && TRACKS.test(head[i]) && !datesIn(u); }));
}

// Across pages of one event, a track's name counts only when a table lists it under a track heading.
// A line is about that track when it stands in the row, or when the name is a whole part of its page's title.
const trackCell = (u, page) => {
  const row = cells(u);
  if (row.length < 3 || !datesIn(u)) return null;
  for (const v of page.units) {
    const head = cells(v), i = head.length === row.length && !datesIn(v) ? head.findIndex((c) => TRACKS.test(c)) : -1;
    if (i >= 0) return flat(row[i]) || null;
  }
  return null;
};
function trackOf(u, page, names) {
  const own = trackCell(u, page);
  if (own) return own;
  const titled = [...new Set(String(page.title || "").split(/\s+[-|\u2013\u2014]\s+|:\s+/).map((part) => flat(part.trim())))].filter((part) => names.has(part));
  return titled.length === 1 && ![...names].some((n) => n !== titled[0] && flat(u).includes(n)) ? titled[0] : null;
}

// Two calls on one page, each under its own heading, are two deadlines: "Industry Track" and "Doctoral Consortium".
// Headings that share a kind, or that speak of a change, may tell two dates for one deadline apart.
const CALLS = [["paper", /\bpapers?\b/i], ["workshop", /\bworkshops?\b/i], ["tutorial", /\btutorials?\b/i], ["doctoral", /\bdoctoral\b/i], ["industry", /\bindustr(?:y|ial)\b/i],
  ["demo", /\bdemos?\b|\bdemonstrations?\b/i], ["poster", /\bposters?\b/i], ["late", /\bLBR\b|\blate[- ]breaking\b/i], ["student", /\bstudents?\b/i], ["competition", /\bcompetitions?\b|\bchallenges?\b/i],
  ["arts", /\barts?\b/i], ["satellite", /\bsatellites?\b/i], ["panel", /\bpanels?\b/i], ["session", /\bspecial sessions?\b/i], ["progress", /\bwork[- ]in[- ]progress\b|\bWiPs?\b/i], ["journal", /\bjournals?\b/i], ["community", /\bcommunity\b/i]];
const callsIn = (text) => CALLS.filter(([, re]) => re.test(text)).map(([kind]) => kind);
// "Regular Paper Submission" and "Work-in-Progress Paper Submission" in one list are two deadlines: each line has a
// word of its own. A word on one side alone ("Paper submission", "Full paper submission") tells nothing apart, and
// neither do sentences, which say one thing in many ways.
const COMMON = /^(?:the|an?|of|for|to|and|or|on|at|by|in|is|are|be|will|all|with|your|our|submissions?|submit(?:ted|ting)?|deadlines?|due|dates?|final|initial|revised|new|updated?|extended|postponed|corrected|correction|tentative|confirmed|provisional|hard|firm|strict|extensions?|no|technical|contributions?|opens?|close[sd]?|closing|ends?|online|system|authors?|time|calls?|cfp|important|key|(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*)$/;
const ONE_WORD = [[/^(?:papers?|manuscripts?|articles?)$/, "paper"], [/^(?:notif\w*|decisions?|accept\w*|results?)$/, "notification"], [/^regist\w*$/, "registration"]];
const ownWords = (text) => (noted(text).replace(CITY_TIME, " ").replace(FILLER, " ").replace(ZONE_WORD, " ").toLowerCase().match(/\p{L}[\p{L}-]+/gu) || [])
  .map((w) => ONE_WORD.find(([re]) => re.test(w))?.[1] ?? w).filter((w) => !COMMON.test(w)).map((w) => w.replace(/s$/, ""));
// Without its notes in brackets: "Manuscript deadline (for late-breaking abstracts)" is about manuscripts.
// "Inform the Abstract team of the change" is not about an abstract.
const TEAM = /\b(?:abstracts?|papers?|submissions?|registration|posters?|workshops?|tutorials?|demos?)\s+(?:teams?|offices?|committees?|desks?|chairs?)\b/gi;
const noted = (s) => {
  // "If your abstract is accepted, register by 15 April" is about the registration.
  const bare = s.replace(/\([^()]*\)/g, " ").replace(/^(?:if|once|when|after) (?:your|the|an?) (?:\w+ ){1,3}(?:is|are|has been|have been) accepted,/i, " ");
  return /\bsubmi|\bsen[dt]\b|\be-?mail/i.test(bare) ? bare : bare.replace(TEAM, " ");
};
// The words of a sentence are those of one line and not of the other: it names what sets the two apart.
const wordsOver = (page, i) => ownWords([page.under[i].at(-1)?.text, groupAt(page, i)].filter(Boolean).join(" "));
const WHOLE = /\b(?:all|every|each|any|both)\s+((?:[\w-]+\s+){0,2}?)(?:papers?|submissions?|tracks?|deadlines?|contributions?|manuscripts?)\b|\binclud\w+\s+(?:[\w-]+\s+){0,2}?(?:papers|workshops?|tracks?|posters?|demos?)\b/i;
// "All papers" speaks for every line, "all workshop papers" for the workshops only.
const forAll = (u) => { const m = WHOLE.exec(u); return !!m && !callsIn(m[1] || "").length; };
const belongs = (said, one, other) => said.some((w) => one.includes(w) && !other.includes(w)) && !said.some((w) => other.includes(w) && !one.includes(w));
const apart = (a, b) => a.some((w) => !b.includes(w)) && b.some((w) => !a.includes(w));
const MARK = /^\W*(?:next|done|passed|past|upcoming|open|closed)$/i;
const listed = (line) => {
  const u = cells(line).filter((c, n) => !n || !MARK.test(c)).join(" | "), { dates, rest } = findDates(u), d = dates[0];
  // A table row may say "old" or "new" in a cell, so only its heading tells tracks apart (otherTrack).
  return dates.length === 1 && cells(u).filter((c) => c && !(findTimes(c).length && isFiller(c.replace(/\d/g, " ")))).length < 3 && u.length <= 200 && !(/[.!?]$/.test(u) && !/[ap]\.m\.$/.test(u) && !/:\s*(?:\w+day,? *)?$/.test(rest.slice(0, d?.index))) && (d.index < 4 || isFiller(rest.slice(d.index)));
};
// "October announcement", "Dates at a glance", "Information for authors": the dates of a call told once more.
const RETOLD = new RegExp(`\\b(?:announcements?|versions?|updates?|news|glance|overview|summary|dates|schedule|timeline|calendar|information(?= (?:for|on|about)\\b|\\W*$)|guide(?:lines)?|instructions|${MONTH})\\b`, "i");
// Plain lines that head their own few dates: "First deadline:" and "Second deadline:", or "Posters" and "Panels". Two
// that differ may be an old and a new list. With three that hold the same line, the page lists tracks.
const wordsAt = (page, i) => {
  const line = (k) => squash(findDates(page.units[k]).rest).toLowerCase(), said = line(i), head = page.under[i].at(-1);
  const groups = new Set([...page.units.keys()].filter((k) => page.under[k].at(-1) === head && line(k) === said && datesIn(page.units[k])).map((k) => groupAt(page, k)).filter(Boolean));
  return ownWords(`${findDates(saying(page, i)).rest} ${groups.size >= 3 && ![...groups].some((g) => RETOLD.test(g)) ? groupAt(page, i) : ""}`);
};
// One table of dates in parts, "Paper Submissions", "Workshops", "Reviewers": from three parts on, each has dates of its own.
// With two, their names must be two kinds of call, since they may be an old and a new list.
const tableParts = (page, head) => {
  const parts = new Set([...page.units.keys()].filter((k) => page.under[k].at(-1) === head && page.units[k].includes(" | ") && datesIn(page.units[k])).map((k) => groupAt(page, k)).filter(Boolean));
  const [x, y] = [...parts].map((p) => callsIn(p));
  for (const p of parts) if (RETOLD.test(p)) parts.delete(p);
  return parts.size >= 3 || (parts.size === 2 && x.length && y.length && !x.some((k) => y.includes(k))) ? parts : new Set();
};
// "Second call for papers" or "Papers, December" may be the same call with new dates.
const AGAIN = /\bcalls?\b/i;
const ORDER = /\b(?:first|second|third|final|last)\b/i;
// Plain lines under one heading, "Demonstration track", "Industrial track", "Tutorials", that each head two dates or more.
// From three on they are tracks when their names differ on both sides; two may be an old and a new list.
const tracksUnder = (page, head, g, h) => {
  const dates = new Map();
  for (const k of page.units.keys()) if (page.under[k].at(-1) === head && titleAt(page, k) && datesIn(page.units[k])) dates.set(titleAt(page, k), (dates.get(titleAt(page, k)) || 0) + 1);
  if ([...dates.values()].filter((n) => n > 1).length < 3 || !(dates.get(g) > 1 && dates.get(h) > 1)) return false;
  const [x, y] = [g, h].map(callsIn);
  if ([g, h].some((t) => RETOLD.test(t) || ORDER.test(t))) return false;
  return x.length > 0 && y.length > 0 && (!x.some((k) => y.includes(k)) || (apart(ownWords(g), ownWords(h)) && ![g, h].some((t) => AGAIN.test(t))));
};
const roundOf = (s) => { const m = ROUND.exec(s || ""); return m && (m[1] || m[2]).toLowerCase(); };
const RENEWED = /\b(?:old|previous|original|former|current)\b/i;

// Three parts of a page that each list something due and an answer to it are its calls, whatever they are named:
// "Doctoral Consortium", "Discovery Contest". "How to submit" is not, nor is a part that tells a date in a sentence. A part
// is a heading, or a plain line over its own dates; at tells which part a line is in.
// "Papers are due by March 15" against "Papers: March 15" and "March 15 | Papers".
const inSentence = (u) => { const [d] = findDates(u).dates; return !!d && (/^(?:by|on|until|before)\b/i.test(u) || d.index > 3) && !/[:|\u2013\u2014-]\W*$/.test(u.slice(0, d.index)); };
const GUIDE = /\b(?:submi\w+|submit|format\w*|guid\w+|instructions?|polic\w+|rules|registration|program(?:me)?|dates|deadlines|overview|venue|fees|authors?|contacts?|templates?|notes?|faq|latex|easychair|cmt|openreview|camera)\b/i;
// "Research track" and "Full papers" can be two names of the main call.
const MAIN = /\b(?:research|scientific|full|main|regular|technical|general)\b/i;
const areCalls = (page, x, y, at) => {
  const calls = new Map(), told = new Set();
  for (const k of page.units.keys()) {
    const part = at(k);
    if (!part || datesIn(page.units[k]) !== 1) continue;
    const said = saying(page, k), has = calls.get(part) || calls.set(part, new Set()).get(part);
    if (kindOf(noted(said)) === "notification") has.add("answer"); else if (asksFor(said)) has.add("due"); else continue;
    if (!page.lone.has(k) && inSentence(page.units[k])) told.add(part);
  }
  if ([...calls].filter(([part, has]) => has.size === 2 && !RETOLD.test(part)).length < 3) return false;
  const isCall = (t) => calls.get(t)?.size === 2 || (calls.has(t) && (callsIn(t).some((k) => !["paper", "student"].includes(k)) || /\b(?:track|contests?|consortium|hackath?ons?|dissertations?)\b/i.test(t)));
  return isCall(x) && isCall(y) && !(MAIN.test(x) && MAIN.test(y)) && ![x, y].some((t) => told.has(t)) && ![x, y].some((t) => GUIDE.test(t)) && ![x, y].some((t) => RETOLD.test(t) || ORDER.test(t) || AGAIN.test(t)) && apart(ownWords(x), ownWords(y));
};
const besides = (page, a, b) => {
  const over = new Map(page.under.map((path) => [path.at(-1), path.at(-2)]));
  return a.level === b.level && over.get(a) === over.get(b) && areCalls(page, a.text, b.text, (k) => { const h = page.under[k].at(-1); return h?.level === a.level && over.get(h) === over.get(a) ? h.text : null; });
};
// A late-breaking call opens after the regular one, so their days differ. A line there on the regular deadline is not
// of it, and where one list under it says that it is the late one, the others are not.
const LATE = /\blate[- ]breaking\b|\bLBRs?\b/i;
const isLate = (page, i) => {
  if (/\b(?:regular|general|full|all)\b/i.test(page.units[i])) return false;
  const over = page.under[i].find((h) => LATE.test(h.text));
  return !!over && !page.under.some((path) => path.includes(over) && path.slice(path.indexOf(over) + 1).some((h) => LATE.test(h.text)));
};

// "Submission deadline: Nov. 15" says not of what. Where the list, or its title, has the abstract on that day, it is the
// abstract's, and says nothing about "Full paper: 31 Dec".
const saysWhat = (page, i) => ownWords(findDates(saying(page, i)).rest).length > 0;
const nameless = (page, i, other) => listed(page.units[i]) && !saysWhat(page, i) && !qualifiers(saying(page, i)) && saysWhat(page, other)
  && page.units.some((w, n) => n !== i && listed(w) && kindOf(noted(w)) === "abstract" && page.under[n].at(-1) === page.under[i].at(-1) && ((page.under[other].at(-1) === page.under[i].at(-1) && groupAt(page, other) === groupAt(page, i)) || w === page.under[i].at(-1)?.text) && !callsIn(w).length && kindOf(noted(page.units[other])) !== "abstract" && asksFor(w) && findDates(w).dates[0].year && same(findDates(w).dates[0], findDates(page.units[i]).dates[0]));

// The event has one registration, and "Posters and late-breaking results" is the posters' call too.
const lateOnly = (page, i, j) => [i, j].every((n) => kindOf(noted(saying(page, n))) !== "registration")
  && [i, j].flatMap((n) => page.under[n]).every((h) => !LATE.test(h.text) || !/\b(?:and|or|including|posters?|demos?|papers?)\b|[&+/,]/i.test(h.text))
  && ![i, j].some((n) => inSentence(page.units[n]));

// "EMI 2027" over "June 7-10, 2027 | Orlando": a page that lists events, each with a year in its name and its days right
// under it. Two are no list: one event that moved looks the same.
const eventsOf = (units, under) => {
  const out = new Map();
  under.forEach((path, k) => {
    const h = path.at(-1), { dates } = h && units[k] === h.text && !out.has(h) ? findDates(units[k + 1] || "") : { dates: [] };
    if (dates.length === 1 && dates[0].range && dates[0].year && dates[0].index < 4 && /\b20\d\d\b|\D20\d\d$/.test(h.text) && !datesIn(h.text) && !DUE.test(h.text) && !/\b(?:phase|period|window|schedule|dates|cancel\w*|mov(?:ed?|es|ing)|relocat\w+|reschedul\w+)\b/i.test(h.text)) out.set(h, dates[0]);
  });
  for (const h of [...out.keys()]) if ([...out.keys()].filter((o) => o.level === h.level).length < 3) out.delete(h);
  return out;
};
const eventAt = (page, i) => { const head = [...(page.under[i] || [])].reverse().find((h) => page.events.has(h)); return head ? { head, day: page.events.get(head) } : null; };
// One list from early to late. An answer to the authors between two things due, or a thing due between two answers, makes
// them two steps when they have names of their own: "Call for submissions" / "Notification" / "Draft papers due".
const twoSteps = (page, i, j) => {
  const [from, to] = i < j ? [i, j] : [j, i];
  if (page.units.some((u) => NEW_SCHEDULE.test(u) || (EXTENDED.test(u) && NOTE.test(u)))) return false;
  if (page.under[i].at(-1) !== page.under[j].at(-1) || groupAt(page, i) !== groupAt(page, j) || page.lone.has(i) !== page.lone.has(j)) return false;
  const rows = [...Array(to - from + 1).keys()].map((n) => from + n).filter((k) => datesIn(page.units[k]));
  const days = rows.map((k) => { const d = findDates(page.units[k]).dates[0]; return d.year && d.valid ? dayOf(d) : NaN; });
  if (!rows.every((k) => listed(page.units[k])) || !days.every((d, n) => !n || d >= days[n - 1])) return false;
  const type = (k) => (kindOf(noted(saying(page, k))) === "notification" ? "answer" : asksFor(saying(page, k)) ? "due" : ""), words = (k) => { const { rest } = findDates(saying(page, k)); return [...new Set([...ownWords(rest), ...(rest.toLowerCase().match(/\b(?:final|initial)\b/g) || [])])].sort().join(" "); };
  return !!type(i) && type(i) === type(j) && words(i) !== words(j) && rows.slice(1, -1).some((k) => type(k) && type(k) !== type(i));
};
// "Artifact registration (tool papers)" and "(non-tool papers)": the same line for two groups.
const inBrackets = (page, k) => ownWords((saying(page, k).match(/\([^()]*\)/g) || []).join(" ").replace(/[()]/g, " "));
// The heading that tells the two lines apart, "" when their own names do, or null when nothing does.
function otherCall(i, j, page) {
  const a = page.under[i]?.at(-1), b = page.under[j]?.at(-1), changed = (t) => NEW_SCHEDULE.test(t) || EXTENDED.test(t) || CORRECTION.test(t) || RENEWED.test(t);
  if (i < 0) return null;
  const [e, f] = [i, j].map((k) => eventAt(page, k));
  if (e && f && e.head !== f.head && e.head.level === f.head.level && !same(e.day, f.day) && ![e, f].some((x) => changed(x.head.text) || RETOLD.test(x.head.text)) && apart(ownWords(e.head.text), ownWords(f.head.text))) return e.head.text;
  const [g, h] = [i, j].map((k) => titleAt(page, k));
  if ([g, h].every((t) => t && !changed(t)) && roundOf(g) && roundOf(h) && roundOf(g) !== roundOf(h)) return g;
  if (listed(page.units[i]) && listed(page.units[j])) {
    // Cards side by side, each with its own name and day: "Technical papers: Paper deadline", "Technical papers: Upload deadline".
    const [x, y] = [i, j].map((k) => [...new Set(ownWords(page.said.get(k) ?? ""))].sort().join(" "));
    if (a === b && x && y && x !== y && ![saying(page, i), saying(page, j)].some(changed)) return "";
    if (apart(wordsAt(page, i), wordsAt(page, j))) return "";
    if (![page.units[i], page.units[j]].some(changed) && (twoSteps(page, i, j) || (a === b && groupAt(page, i) === groupAt(page, j) && apart(inBrackets(page, i), inBrackets(page, j))))) return "";
  }
  if (g && h && g !== h && ![g, h].some(changed) && a === b && ([i, j].every((k) => tableParts(page, a).has(groupAt(page, k))) || tracksUnder(page, a, g, h))) return g;
  if (isLate(page, i) !== isLate(page, j) && !page.under[i].some((h) => LATE.test(h.text) && page.under[j].includes(h)) && lateOnly(page, i, j) && ![page.units[i], page.units[j]].some(changed)) return isLate(page, i) && a ? a.text : "";
  if (g && h && g !== h && a === b && ![g, h, page.units[i], page.units[j]].some(changed) && areCalls(page, g, h, (k) => (page.under[k].at(-1) === a ? titleAt(page, k) : null))) return g;
  if (!a || !b || a === b || page.under[i].includes(b) || page.under[j].includes(a)) return null;
  if ([a.text, b.text, page.units[i], page.units[j]].some(changed)) return null;
  if (besides(page, a, b)) return a.text;
  if (roundOf(a.text) && roundOf(b.text)) return roundOf(a.text) === roundOf(b.text) ? null : a.text;
  // "Cycle 2" and "Posters" that each list a submission and a notification are two calls.
  const lines = (h) => new Set([...page.units.keys()].filter((k) => page.under[k].at(-1) === h && datesIn(page.units[k])).map((k) => ownWords(findDates(page.units[k]).rest).join(" ")));
  const [own, their] = [a, b].map((h) => [...ownWords(h.text), roundOf(h.text)].filter(Boolean).join(" ")), both = lines(b);
  if (own && their && own !== their && [...lines(a)].filter((l) => both.has(l)).length > 1) return a.text;
  if (a.level !== b.level) return null;
  const [x, y] = [a, b].map((t) => callsIn(t.text));
  return x.length > 0 && y.length > 0 && (!x.some((k) => y.includes(k)) || apart(ownWords(a.text), ownWords(b.text))) ? a.text : null;
}

const NEW_SCHEDULE = /\b(?:revised|new|updated|changed|extended(?!\s+(?:abstracts?|papers?|versions?|summar\w+)\b)|postponed)\s+(?:\w+\s+)?(?:deadlines?|dates?|schedules?|timelines?|notifications?|decisions?)\b/i;

// "March 2, 2027: Abstract Submission Deadlines:" says on the next line whose deadlines they are.
const ASIDE = /\d.*:\s*$/;
const POSTED = /\b(?:posted|published|embargoed|appeared online)\b|^(?!.*\b(?:due|deadlines?|submit|(?<!\bcalls? for (?:[\w-]+ ){0,3})submissions?|by|until|through|last day|clos\w+)\b).*\bcalls? for [\w-]+(?: [\w-]+){0,3} (?:(?:was|is|has been) )?(?:sent|issued|circulated|distributed|announced|released|out)\b/i;
// "Call for Papers Updated 9 Dec 2026": the day the page was changed.
const STAMP = /\b(?:last (?:updated|modified|revised|edited|changed)|updated)(?: on)?\W*$/i;
const stamped = (u) => { const { dates, rest } = findDates(u); return dates.length === 1 && STAMP.test(rest.slice(0, dates[0].index).replace(/\b\w+day\b|\b(?:mon|tue|wed|thu|fri|sat|sun)\b/gi, " ").trimEnd()) && !/\b(?:deadlines?|due|submissions?|dates?)\b/i.test(rest); };
const happens = (text) => POSTED.test(text) || stamped(text) || !asksFor(text);

function disagreement(claim, unit, at, said, kind, mine, page, pages, now) {
  let calls = null;
  const wants = qualifiers(said);
  const event = pages.filter((p) => p === page || sameEvent(page, p));
  const names = new Set(event.flatMap((p) => p.units.map((u) => trackCell(u, p)).filter(Boolean)));
  const track = trackOf(unit, page, names);
  for (const other of event) {
    const here = other === page;
    for (const [i, u, more] of [...other.units.entries()].flatMap(([i, u]) => [[i, u], ...alsoDue(other, i).map((line) => [i, u, line])])) {
      const text = more ? `${more}: ${u}` : saying(other, i);
      if (u === unit || (here && (ASIDE.test(u) || ASIDE.test(unit))) || OPENS.test(text) || (here && otherTrack(unit, u, page))) continue;
      const theirTrack = here || !track ? null : trackOf(u, other, names);
      if (theirTrack && theirTrack !== track) continue;
      const k = kindOf(noted(text)) ?? kindOf(text);
      const disputes = here && !k && CORRECTION.test(u) && NOTE.test(u);
      if (!disputes) {
        // The day a paper is published or posted says nothing about the day it is due.
        if (here && at >= 0 && happens(saying(page, at)) !== happens(text)) continue;
        if (kind ? k !== kind : !flat(text).includes(flat(claim.label))) continue;
        const has = qualifiers(text);
        if (here ? has !== wants : has && wants && has !== wants) continue;
      }
      const theirs = readUnit(u, other, claim.label, i);
      if (theirs.dates.length !== 1 || !theirs.date.valid || theirs.date.range || theirs.date.unclear || !theirs.date.year) continue;
      const days = Math.abs(dayOf(theirs.date) - dayOf(mine.date)) / 86_400_000;
      if (days >= 300) continue; // last year's edition
      const settled = settle(theirs, now);
      const differs = days > 0 || (settled.start && mine.start && !settled.timeAssumed && !mine.timeAssumed && settled.start !== mine.start);
      if (!differs) continue;
      // The day on which a piece of news or the call itself was posted is no other day for the deadline.
      if (!disputes && !more && saysDue(other, i) === false) continue;
      const apart = here && !disputes && !more ? otherCall(at, i, page) : null;
      if (apart !== null) { calls ||= apart; continue; }
      // "You have until December 14 to submit your paper" repeats the line "Full paper deadline | December 14", and
      // that line is about something else than this one.
      if (here && !disputes && at >= 0 && !EXTENDED.test(u) && !NEW_SCHEDULE.test(u) && !forAll(u) && page.units.some((w, n) => n !== i && n !== at && listed(w) && belongs(ownWords(findDates(u).rest), [...ownWords(findDates(saying(page, n)).rest), ...wordsOver(page, n).filter((x) => callsIn(x).length)], [...ownWords(findDates(saying(page, at)).rest), ...wordsOver(page, at)]) && kindOf(noted(saying(page, n))) === k && same(findDates(w).dates[0], theirs.date) && (findDates(w).dates[0].year || page.years.has(n)) && otherCall(at, n, page) !== null)) continue;
      if (here && !disputes && at >= 0 && !EXTENDED.test(unit) && !EXTENDED.test(u) && (nameless(page, i, at) || nameless(page, at, i))) continue;
      if (here && EXTENDED.test(unit) && !EXTENDED.test(u)) continue;
      // An extension moves a date to a later day, so one that names an earlier day is about something else.
      if (here && EXTENDED.test(u) && !EXTENDED.test(unit) && dayOf(theirs.date) < dayOf(mine.date)) continue;
      const found = { url: other.url, quote: u, date: isoDate(theirs.date) };
      return { reason: here && EXTENDED.test(u) && !EXTENDED.test(unit) ? "replaced" : "sources_disagree", other: found };
    }
  }
  return calls ? { calls } : null;
}

// FNV-1a. The id covers the instant shown to the visitor, so an id they confirmed cannot
// later stand for another date.
function idOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `d${(h >>> 0).toString(36)}`;
}

export const pageOf = (claim, pages) => pages.find((p) => p.url === claim.url || p.asked === claim.url);

// claim: {url, label, date, quote}. pages: every page read so far (preparePage).
// at: the line that is meant (judgeRow). repeated: the page has the same line for other deadlines too.
export function judge(claim, pages, now, at, repeated = at !== undefined) {
  const claimed = squash(claim.date), page = pageOf(claim, pages);
  let label = squash(claim.label), place = "";
  const verdict = (reason, x = {}, unit = null) => ({
    id: idOf([page?.url || claim.url, reason === "label_mismatch" ? label : "", unit || squash(claim.quote), claimed, ...(place ? [place] : [])].join("|")), status: "held", label, event: page?.event || page?.title || null, claimed,
    quote: unit || squash(claim.quote), url: page?.url || claim.url, reason, message: HELD[reason]({ claimed, url: page?.url, ...x }), ...(x.other ? { other: x.other } : {}), ...(x.instead ? { page_says: { date: isoDate(readUnit(x.instead, page).date), quote: x.instead } } : {}),
  });
  if (!page) return verdict("page_not_read");
  if (at === undefined && squash(claim.quote).length < 8) return verdict("quote_too_short");
  const unit = at === undefined ? sentenceWith(claim.quote, page) : page.units[at];
  if (!unit) {
    // An outdated quote is common, so name the page's own sentence when only one is about the same thing.
    const kind = kindOf(squash(claim.quote));
    const about = kind ? page.units.filter((u) => kindOf(u) === kind && datesIn(u) === 1) : [];
    return verdict("quote_not_on_page", { instead: about.length === 1 ? about[0] : null });
  }
  const i = at ?? page.units.indexOf(unit), asked = kindOf(label);
  // Beside a date that stands alone, the page's own words are its name, not the model's.
  const named = nameAt(page, i);
  if (named) label = page.said.has(i) ? [...overName(page, i, named), named].join(": ").slice(0, 160) : named;
  const x = readUnit(unit, page, label, i);
  const s = settle(x, now);
  if (repeated) {
    place = placesOf(page, unit).find((p) => p.i === i)?.name || "";
    const own = named || lineName(unit) || label;
    label = named ? place : `${place}: ${own}`;
  }
  const all = { ...x, ...s };
  if (["no_date_in_quote", "several_dates", "date_range", "impossible_date", "unclear_format", "year_missing"].includes(s.reason)) return verdict(s.reason, all, unit);
  if (claimed.slice(0, 10) !== isoDate(x.date)) return verdict("date_not_in_quote", all, unit);
  if (named === null) return verdict("date_alone", { ...all, between: [i - 1, i + 1].map((j) => page.units[j]).filter(Boolean).map((u) => `"${u.slice(0, 120)}"`).join(", ") }, unit);
  const said = i < 0 ? unit : saying(page, i), kind = kindOf(noted(said)) ?? kindOf(said);
  if (at === undefined && !named && kind && asked && kind !== asked) return verdict("label_mismatch", all, unit);
  const clash = !OPENS.test(said) && disagreement({ label }, unit, i, said, kind, all, page, pages, now);
  // "Submission: 11 December" with "19 December" alone on the next line: most likely moved, and the page does not say so.
  // In a list of news, a day without a name stands over this line too.
  const next = i >= 0 && nameAt(page, i + 1) === null && nameAt(page, i - 1) !== null ? readUnit(page.units[i + 1], page).date : null;
  if (next?.valid && next.year && !same(next, x.date)) return verdict("sources_disagree", { ...all, other: { url: page.url, quote: page.units[i + 1], date: isoDate(next) } }, unit);
  if (clash?.calls && !place && !label.includes(clash.calls)) label = `${clash.calls}: ${label}`;
  if (clash?.reason) return verdict(clash.reason, { ...all, ...clash }, unit);
  // The sentence proves the day, and no line gives it an hour in a time zone. The hour, if any, is the page's own.
  if (["no_time_zone", "zone_for_others", "zone_elsewhere", "no_hour"].includes(s.reason)) {
    const end = Date.UTC(x.date.year, x.date.month - 1, x.date.day + 1) + 720 * 60_000;
    if (end <= now) return verdict("already_past", { ...all, start: `${isoDate(x.date)}T` }, unit);
    if (end > now + 3 * 366 * 86_400_000) return verdict("too_far", all, unit);
    const t = x.times.length === 1 && x.times[0].valid && !x.midnight ? x.times[0] : null;
    return {
      id: idOf([page.url, unit, isoDate(x.date), "day", ...(place ? [place] : [])].join("|")), status: "day", label, event: page.event || page.title || null, date: isoDate(x.date),
      weekday: WEEKDAYS[new Date(dayOf(x.date)).getUTCDay()], ...(t ? { time: `${pad(t.h)}:${pad(t.min)}` } : {}),
      quote: unit, ...(named ? { named } : {}), ...(page.years.has(i) ? { year_line: page.years.said ?? String(page.years.get(i)) } : {}), url: page.url, message: HELD[s.reason](x),
    };
  }
  if (s.reason) return verdict(s.reason, all, unit);
  return {
    id: idOf([page.url, unit, s.start, ...(place ? [place] : [])].join("|")), status: "proven", label, event: page.event || page.title || null, date: isoDate(x.date), weekday: s.actual,
    time: s.time, time_assumed: s.timeAssumed, zone: s.zone, start_utc: s.start, quote: unit, ...(named ? { named } : {}), ...(page.years.has(i) ? { year_line: page.years.said ?? String(page.years.get(i)) } : {}), ...(x.zoneQuote ? { zone_quote: x.zoneQuote } : {}), url: page.url,
  };
}

// The list of a page: one row for each sentence with a date and each place it stands in. The code makes it before
// a model is asked, so no date can be left out. A model only names the rows.
function rowsOf(page) {
  const rows = [], seen = new Set();
  for (const u of page.units) {
    if (seen.has(u)) continue;
    seen.add(u);
    if (!datesIn(u)) continue;
    const places = placesOf(page, u);
    for (const { i } of places) rows.push({ i, repeated: places.length > 1 });
  }
  rows.sort((a, b) => a.i - b.i);
  let text = page.units.map((u) => findDates(u).rest).join("\n");
  for (const re of ODD) text = text.replace(re, (all, ...args) => {
    const d = oddDate(args.at(-1), all), i = text.slice(0, args.at(-3)).split("\n").length - 1;
    if (d) rows.push({ i, odd: { claimed: d, quote: page.units.slice(i, i + all.split("\n").length).join(" ") } });
    return d ? all.replace(/[^\n]/g, " ") : all;
  });
  const shown = new Set(page.units.flatMap((u) => findDates(u).dates.map(isoDate)));
  for (const quote of page.unread ?? []) { const [d] = findDates(quote).dates, claimed = d?.valid && isoDate(d); if (claimed && !shown.has(claimed)) { shown.add(claimed); rows.push({ i: 0, odd: { claimed, quote, unread: true } }); } }
  return rows.map((r, n) => ({ row: n + 1, ...r }));
}

const stems = (s) => new Set((String(s).toLowerCase().match(/\p{L}{3,}/gu) || []).filter((w) => !/^(?:the|and|for)$/.test(w)).map((w) => w.slice(0, 5)));

// A line without its date, weekday and hour.
const HOUR = /(?:\b(?:at|by)\s+)?\b\d{1,2}(?::\d\d(?::\d\d)?(?:\s?[ap]\.?m\b\.?)?|\s?[ap]\.?m\b\.?)(?:[\s/]*(?:AoE|(?:UTC|GMT)(?:\s?[+-]\d{1,2}(?::\d\d)?)?|[A-Z]{1,4}T)\b)?/gi;
const PLACE_TIME = /\b(?:[A-Z]\w+,?\s+){1,2}time\b/g;
const lineName = (unit) => squash(findDates(unit).rest.replace(/\([^()]*\d(?::\d\d|\s?[ap]\.?m\b)[^()]*\)|\((?:[^()]*[\s,])?(?:AoE|anywhere on earth|UTC|GMT|CES?T|[ECMP][SD]?T)\b[^()]*\)/gi, " ").replace(/\b(?:mon|tues?|wed|thu|fri|sat|sun)[a-z]*\b\s+(?:through|to|\u2013|-)\s+[a-z]+\s+the\s+\d{1,2}(?:st|nd|rd|th)\b/gi, " ").replace(HOUR, " ").replace(PLACE_TIME, " ").replace(/\b(?:AoE|anywhere on earth)\b/gi, " ")
  .replace(/\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:mon|tue|wed|thu|fri|sat|sun)\b(?=\s*(?:[|,]|$))|\([\s,;:\u2013-]*\)/gi, " "))
  .replace(/^(?:or|and|&)\s+\d{1,2}\b(?:,?\s*20\d\d)?/i, "").replace(/^[\s:,.|\-\u2013\u2014\u00b7]+|(?:[\s:,.|\-\u2013\u2014\u00b7]|\s(?:by|on|until|before|is|are|will be)(?![^\s:,.|]))+$/gi, "");

// A row's name in the page's own words: its line, under its heading when that says more than "Key dates".
const PLAIN_HEAD = /\b(?:important|key|information|details|pacific|eastern|central|time|dates?|deadlines?|timeline|schedule|calendar|aoe|20\d\d|january|february|march|april|may|june|july|august|september|october|november|december)\b/gi;
// "Posters" / "Poster abstracts due" / "Paper submission deadline" / "Registration ends": where the lines under a title
// say themselves what they are for, a line for something else is not under it.
function ownNames(page, i, group) {
  // A workshop or a consortium has papers and a registration of its own, posters and demos hardly do.
  const call = CALLS.find(([k, re]) => ["poster", "demo", "tutorial"].includes(k) && re.test(group ?? ""))?.[1], own = page.units[i];
  if (!call || call.test(own)) return false;
  return (kindOf(own) === "registration" || callsIn(own).length) && page.units.some((u, k) => groupAt(page, k) === group && page.under[k].at(-1) === page.under[i].at(-1) && datesIn(u) && call.test(u));
}
function rowName(page, i) {
  const own = lineName(page.units[i]);
  if (page.weak.get(i) === null) return "";
  if (!/\p{L}{3}/u.test(own)) return "";
  // "The deadline for this is May 31": what it is for stands in the sentence before.
  const before = page.units[i - 1] ?? "", points = /\b(?:this|these|it|that)\b/i.test(own) && !ownWords(own.replace(/\b(?:this|these|it|that)\b/gi, " ")).length;
  return [...(points && page.under[i - 1] === page.under[i] && !datesIn(before) ? [before.replace(/[.:]$/, "").slice(0, 150 - own.length)] : overName(page, i, own)), own].join(": ").slice(0, 160);
}
function overName(page, i, own) {
  // "Important Dates" as a plain line below the text of "For reviewers": the heading is not about these dates.
  const head = page.under[i].at(-1), stale = head && !callsIn(head.text).length && !/\b(?:track|round|cycle|phase)/i.test(head.text) && page.units.some((u, k) => k < i && page.under[k].at(-1) === head && u !== head.text && /^(?:important|key) dates\b.{0,30}$/i.test(u) && !datesIn(u));
  const group = groupAt(page, i), event = stems(`${page.title} ${page.event ?? ""}`), said = (t) => [...stems(t.replace(PLAIN_HEAD, " "))];
  return (page.weak.has(i) ? [page.units[page.weak.get(i)]] : [stale ? null : head?.text, /^[(*]|\bvia\b/i.test(group ?? "") || ownNames(page, i, group) ? null : group])
    .map((t) => t?.replace(/[\s:]+$/, "")).filter((t) => t && t.length <= 80 && !/ \|/.test(t) && !datesIn(t) && !own.startsWith(t) && said(t).some((w) => !event.has(w)));
}

// "Important Dates" or "deadline 4" for a row whose line has words of its own.
const noName = (label, page, i) => { const own = squash(label).toLowerCase(); return /\p{L}{3}/u.test(lineName(page.units[i])) && (/^(?:deadline|date|row|item|entry)\s*#?\d+$/.test(own) || [...page.under[i].map((h) => h.text), groupAt(page, i)].some((t) => t && squash(t).replace(/[\s:]+$/, "").toLowerCase() === own)); };

// The plain lines below a line that ends in a colon, up to the next date.
const listUnder = (page, i) => { const end = page.units.findIndex((u, k) => k > i && datesIn(u)); return page.units.slice(i + 1, end < 0 ? i + 8 : Math.min(end, i + 8)).join(" "); };

// Words of another section in a row's name: under "Call for Papers", "Call for Workshops: notification of decision".
// A whole heading of another part of the page counts, and so do two or more words of one of its plain lines.
function strayName(label, around, page) {
  const here = stems(around), stray = new Set([...stems(label)].filter((w) => !here.has(w)));
  if (!stray.size) return false;
  const others = (text, least) => { const w = [...stems(text)].filter((x) => !here.has(x)); return w.length >= least && w.every((x) => stray.has(x)); };
  const heads = new Set([...page.under.flat().map((h) => h.text), ...page.groups.filter(Boolean)]);
  return [...heads].some((h) => others(h, 1)) || page.units.some((u) => u.length < 120 && others(u, 2));
}

// A model that miscounts gives a row the name of the line above or below it. Every word of such a name stands in
// a dated line close by, and not every one in the row's own. A row whose line says nothing has no other name to go by.
function nextDoor(label, around, page, i) {
  const words = [...stems(label)], here = stems(around);
  const row = page.rows.findIndex((r) => r.i === i), near = [...page.rows.slice(Math.max(0, row - 3), row + 4).map((r) => page.units[r.i]), ...page.units.slice(Math.max(0, i - 3), i + 4).filter(unset)];
  return words.some((w) => !here.has(w)) && /\p{L}{3}/u.test(lineName(page.units[i])) && near.some((u) => u !== page.units[i] && words.every((w) => stems(u).has(w)));
}

const claimedOn = (page, i) => { const x = readUnit(page.units[i], page, "", i); return x.date?.year ? (x.date.range ? [x.date.day, x.date.other].sort((a, b) => a - b).map((day) => isoDate({ ...x.date, day })).join(" to ") : isoDate(x.date)) : x.dates.map((d) => d.text).join(", "); };

// The verdict on one row. name: {label, deadline} from the model, or nothing. A name that speaks of something
// else than the line, its headings and the line before it is no name.
export function judgeRow(row, page, pages, now, name) {
  if (row.odd) { const { claimed, quote, unread } = row.odd; return { id: idOf([page.url, quote, claimed, row.i].join("|")), row: row.row, unnamed: true, status: "held", label: "Name not confirmed", event: page.event || page.title || null, claimed, quote, url: page.url, reason: "no_name", message: unread ? "The page has this date only in a part that is hidden or was not read, so what it is for is not confirmed." : HELD.no_name() }; }
  const v = verdictOn(row, page, pages, now, name), next = page.units[row.i + 1] || "";
  const also = SAME_DAY.test(next) && !datesIn(next) ? next : v.unnamed ? "" : alsoDue(page, row.i).join(" ");
  return also ? { ...v, also } : v;
}
// "Papers are due by May 3. At the same time, registration is required": the second sentence is shown with the first.
const SAME_DAY = /^(?:at the same time|(?:by|on) the same (?:day|date|deadline))\b/i;
function verdictOn(row, page, pages, now, name = page.called.get(row.row)) {
  const { i, repeated } = row, unit = page.units[i], before = page.units[i - 1] || "", claimed = claimedOn(page, i);
  const said = [page.under[i].at(-1)?.text, groupAt(page, i), saying(page, i)].filter(Boolean).join(" ");
  let label = squash(name?.label).replace(/^[\s|:,-]+|[\s|:,-]+$/g, "");
  const around = [page.title, ...page.under[i].map((h) => h.text), datesIn(before) || unset(before) ? "" : before, said].join(" ");
  if (name && nextDoor(label, around, page, i)) { name = { deadline: asksFor(saying(page, i)) || (name.deadline && !OPENS.test(saying(page, i))) }; label = ""; }
  // The model may answer a row without a name, or with the title of its section or a number: its own line says it.
  if (name && (!label || noName(label, page, i) || strayName(label, `${around} ${ASIDE.test(unit) ? listUnder(page, i) : ""}`, page))) label = rowName(page, i);
  const kinds = kindsOf(label), own = kindsOf(said);
  const fits = kinds.length && own.length ? kinds.some((k) => own.includes(k)) : !/[a-z]{3}/i.test(findDates(unit).rest) || [...stems(label)].some((w) => stems(around).has(w));
  // "Registration" / "16 February 2027 - 5 July 2027": a period right under its heading, or in a list whose names stand over their dates.
  const period = findDates(unit), head = page.under[i].at(-1), near = [...page.lone].filter(([k, j]) => j >= 0 && j !== null && page.under[k].at(-1) === head);
  const spans = period.dates.length > 1 && isFiller(period.rest) && (head?.text === before || (near.length > 1 && near.every(([k, j]) => j === k - 1) && !datesIn(before)));
  if (spans) label = before;
  // "Early bird" / "until 15 April | Regular" / "after 15 April": the line over it is the other half of a period.
  const known = spans || !!nameAt(page, i) || (!!label && fits && !/^\W*after\W*$/i.test(findDates(unit).rest));
  const v = { ...judge({ url: page.url, label: known ? label : "", date: claimed, quote: unit }, pages, now, i, repeated), row: row.row };
  if (!known) {
    v.unnamed = true;
    v.label = repeated ? v.label : "Name not confirmed";
    // Two lines disagree only when it is known that both are about one thing.
    return v.status === "held" && (v.reason !== "sources_disagree" || own.length) ? { ...v, message: `${HELD.no_name()} ${v.message}` } : { id: v.id, row: v.row, unnamed: true, status: "held", label: v.label, event: v.event, claimed, quote: unit, url: v.url, reason: "no_name", message: HELD.no_name() };
  }
  // A posting day or the event itself. A line that says something is due stays a deadline, whatever the model says,
  // and one that only says that something opens or is shown is none.
  const due = saysDue(page, i), none = name?.deadline === false && kindOf(saying(page, i)) !== "notification" && !asksFor(saying(page, i)) ? "Not a deadline."
    : due === false ? "This line does not say that something is due on this day." : "";
  if (none) return { id: v.id, row: v.row, status: "other", label: v.label, event: v.event, claimed, quote: unit, url: v.url, message: none };
  return due === null && v.status !== "held" ? { ...v, status: "held", claimed, reason: "not_sure", message: HELD.not_sure() } : v;
}

// Only a line of a shape that is known to say so is shown as a day on which something is due (true). A line with such words
// in another shape is held (null), so a wording nobody has thought of makes no deadline. The rest are plain dates (false).
const SEND = /\b(?:submi(?:t\w*|ssions?)|proposals?|applications?|appl(?:y|ied)|(?:pre-?)?regist(?:er(?:ed|ing)?|rations?)|enrol\w*|camera[- ]?ready|(?:final|revised) (?:\w+ )?(?:versions?|files?|manuscripts?)|manuscripts?|papers?|abstracts?|rebuttals?|responses?|uploads?|withdraw\w*|cancell?ations?|refunds?|payments?|nominations?|commitments?|early[- ]?bird)\b/i;
// These name something due only beside a word such as "until".
const ALSO = /\b(?:pay|send|cancel|fees?|rates?|discounts?|book(?:ings?)?|reserv\w+|hotels?|housing|rooms?|posters?|demos?|articles?|contributions?|materials?|art[ei]facts?|slides?|videos?|files?|requests?|nominat\w+|confirm\w*|copyright|forms?|drafts?|reviews?|scholarships?|grants?|awards?|visas?|orders?|exhibit\w*|sponsor\w*|entr(?:y|ies)|votes?|voting|ballots?|bids?|volunteer\w*|tickets?|member\w*|complet\w*|supplement\w*|corrections?|updates?|interest|intent|standard|regular|late|calls?)\b/i;
const ANSWER = /(?:notif(?:y|ies|ied|ications?)|decisions?|outcomes?|results?|acceptances?|selections?|approvals?|informed)\b/i;
const FIXED = /\b(?:deadlines?|due(?! to\b)|last (?:day|date)|final day|no later than|cut[- ]?off)\b|\ub9c8\uac10|\uae30\ud55c|\uae4c\uc9c0/i;
const LIMIT = /\b(?:clos(?:e|es|ed|ing)|ends?|must|required)\b/i;
const DAY_NAME = "(?: on| at| from| the| midnight| noon)*\\W*(?:\\w+day\\W*)?$";
const UP_TO = new RegExp(`\\b(?:until|till|by|before|clos(?:e|es|ed|ing)|ends?|through)${DAY_NAME}`, "i");
const FROM = new RegExp(`\\b(?:after|from|since|start\\w*|begin\\w*|(?:re-?)?open(?:s|ed|ing)?)${DAY_NAME}`, "i");
const HAPPENING = /\b(?:(?:re-?)?open\w*|start\w*|beg[iu]n\w*|embargo\w*|ceremony|desk|sessions?\W*$)/i;
const SHOWN = /\b(?:launch\w*|releas\w*|publi(?:sh|c)\w*|post(?:ed|ing)|live|online|announc\w*|conferred|(?:been|are) invited|held|tak(?:es?|ing) place|book|calls? for|on-?site|check-?in|breakfast|coffee|lunch|welcome|(?:days?|receptions?|presentations?|awards?|talks?|period|week)\W*$)/i;
const TOLD = /\b(?:be|been|are|is) (?:\w+ )?(?:notified|informed|sent|communicated|announced|told|released|available|made)\b|\b(?:we|will) (?:notify|inform|announce|send)\b/i;
// "Regular registration: 1 February" is the first day or the last. It is the last when the page lets the next fee begin then.
const TIER = /^\W*(?:regular|standard|normal|general|late|on-?site) (?:\w+ )?registrations?\W*$/i;
const nextFee = (page, d) => page.units.some((u) => { const { dates: [e], rest } = findDates(u); return e && /\bregist/i.test(u) && FROM.test(rest.slice(0, e.index)) && [0, 864e5].includes(dayOf({ ...e, year: 2000 }) - dayOf({ ...d, year: 2000 })); });
const nameOf = (page, i) => (page.lone.has(i) ? nameAt(page, i) ?? "" : lineName(page.units[i]));
const saysDue = (page, i) => {
  const { dates, rest } = findDates(page.units[i]), lone = page.lone.has(i), name = nameOf(page, i).replace(/\([^()]*\)/g, " ");
  if (dates.length !== 1 || dates[0].range || (lone && !name)) return true;
  const before = rest.slice(0, dates[0].index).replace(/\([^()]*\)/g, " ");
  // "Full papers | 12 February | Submissions open": behind the date the word is a mark of today, before it the name.
  const own = !lone && ownWords(before).length ? name.replace(/\bopen\W*$/i, "") : name, send = SEND.test(own), also = ALSO.test(lone ? own : before), unsure = (send || ALSO.test(own) || ANSWER.test(own)) && !HAPPENING.test(own) && !SHOWN.test(own) ? null : false;
  // "... will be held on the last day, 6 June" tells the day of the event; "details on registration will be available by 1 May" that of the details.
  if (stamped(page.units[i]) || FROM.test(before) || /\b(?:held|tak(?:es?|ing) place) (?:on|from|during)\b[^:;]*$/i.test(before)) return false;
  if (!FIXED.test(own) && /\b(?<!\bmust )(?:be|is|are) (?:made )?(?:available|released|announced|published|posted)\b/i.test(before)) return ANSWER.test(own) || unsure;
  if (FIXED.test(own) || ((send || also) && UP_TO.test(before) && !/embargo|\bdesk\b/i.test(own))) return true;
  if (!lone && (/\b(?:must|will|is|are|be|been|can|may|you|we|your|our|they)\b/i.test(own) || own.split(" ").length > 14)) return (ANSWER.test(own) && TOLD.test(own)) || (send && LIMIT.test(own)) || unsure;
  if (HAPPENING.test(own)) return false;
  if (TIER.test(own) && !nextFee(page, dates[0])) return null;
  return ANSWER.test(own) || ((send || ALSO.test(own)) && LIMIT.test(own)) || (send && !SHOWN.test(own)) || unsure;
};

// A day by which something is due, not a decision, an opening day or the event itself.
const DUE = /\b(?:last day (?:for|to)|deadlines?|due|clos(?:es?|ing)|until|no later than|submit|be submitted|submissions?|proposals?|applications?)\b/i;
const HAPPENS = /\b(?:acceptances?|results?|announce\w*|releas\w+|posted|publi(?:sh|c)\w*|sessions?|days?|desk)\b/i;
// "Workshops: February 8", "Doctoral Consortium Day: June 8": the event itself, unless what is over the line
// says that they are due.
const EVENT_DAY = /^(?:workshops|tutorials|.{0,60}\bday)$/i;
const asksFor = (quote) => isDeadline({ label: "", quote });
export const isDeadline = (v) => {
  const words = squash(findDates(v.quote).rest).replace(/^[\s|:,.-]+|[\s|:,.-]+$/g, "");
  if (EVENT_DAY.test(words) && !DUE.test(words) && (/day$/i.test(words) || !/\b(?:deadlines?|due)\b/i.test(v.label))) return false;
  const said = `${v.label} ${v.quote}`;
  if (!DUE.test(said) && (HAPPENS.test(said) || ["demo", "poster", "tutorial"].includes(kindOf(said)))) return false;
  return kindOf(said) !== "notification" && !OPENS.test(said) && !/\b(?:starts?|begins?|takes? place|held (?:on|from)|expir\w+|last modified|published online)\b/i.test(said)
    && (kindOf(said) !== null || /\b(?:last day (?:for|to)|deadlines?|due|clos(?:es?|ing)|until|no later than|by)\b/i.test(said));
};

// What the model reads: each row with its number, under its heading and beside the line before it, and the lines
// on time zones and on dates to be announced. In parts, because one model answer holds about 35 rows and a longer
// one loses all of them.
export function partsOf(page, all = page.rows, max = 6000) {
  const rows = all.filter((r) => !r.odd);
  // Even parts of about 20: after a last part of one row, the model sent all the earlier rows again.
  const size = Math.ceil(rows.length / Math.max(1, Math.round(rows.length / 20)));
  const at = new Map(rows.map((r) => [r.i, r.row])), loose = new Set([...page.units.keys()].filter((i) => {
    const u = page.units[i];
    return !at.has(i) && !datesIn(u) && ((NOTE.test(u) && findZones(u).zones.length) || UNSET.test(u));
  }));
  const parts = [];
  if (!rows.length) return parts;
  let part = null, head, group;
  for (const i of [...at.keys(), ...loose].sort((a, b) => a - b)) {
    const text = page.units[i].slice(0, 600);
    if (!part || (at.has(i) && (part.rows.length === size || part.text.length + text.length > max))) { part = { text: "", rows: [] }; parts.push(part); head = group = null; }
    if (!at.has(i) && part.text.length > max) continue;
    const over = page.under[i].at(-1), title = at.has(i) && !page.lone.has(i) ? groupAt(page, i) : null, add = (s) => { part.text += `${s}\n`; };
    if (over && over !== head) { add(`# ${over.text}`); group = null; }
    if (title && title !== group) add(title);
    [head, group] = [over, title];
    const before = page.units[i - 1];
    if (before && !at.has(i - 1) && !loose.has(i - 1) && before !== over?.text && before.replace(/:$/, "") !== title && !page.lone.has(i)) add(before.slice(0, 300));
    if (at.has(i)) { part.rows.push(at.get(i)); add(`[${at.get(i)}] ${saying(page, i).slice(0, 700)}`); } else add(text);
  }
  return parts;
}
