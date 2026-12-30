// The model proposes a date and a quote, the page decides.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:[uar]+y)?|feb(?:[rua]+y)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|[temb]+er)?|oct(?:[ob]+er)?|nov(?:[emb]+er)?|dec(?:[emb]+er)?)"; // "Februray"
const WEEKDAY = "(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*", TH = "(?:st|nd|rd|th)?";
const DAY = `(\\d{1,2})${TH}(?!\\d)`;
const DASH = "\\s*[-~\\uff5e\\u2010-\\u2015]\\s*";
const TO_DAY = `(?:(?:\\s*\\(${WEEKDAY}\\.?\\)(?=${DASH}))?(${DASH}|\\s+to\\s+|\\s+(?:and|or|&)\\s+(?=\\d{1,2}${TH},?\\s*\\d{4}))(\\d{1,2})${TH}(?!\\d|:\\d))?`;
const YEAR = `(?:(?:\\s*\\(${WEEKDAY}\\.?\\))?(?:\\s?,|[-/.])?\\s*(\\d{4}|['\u2019]\\d{2})(?!\\d))?`;
const FORMS = [
  // "Mar 2027 31 Wed", a leaf of a calendar read from the top down
  { re: new RegExp(`\\b(${MONTH})\\.? (20\\d\\d) (\\d\\d?)(?= ${WEEKDAY}(?!\\p{L}))`, "giu"), read: (m) => [m[2], monthOf(m[1]), m[3]] },
  // "due by 2027, May 31st". After a name ("CVPR 2027, November 13") the year is the event's.
  { re: new RegExp(`(?<=(?:^|[:(]|\\b(?:is|are|by|until|till))\\s*)(\\d{4}),?\\s+(${MONTH})\\.?\\s+${DAY}${TO_DAY}(?!,?\\s*\\d{4}|\\s+(?:is|are|was|will)\\b)`, "gi"), read: (m) => [m[1], monthOf(m[2]), m[3], m[5], m[2]] },
  { re: new RegExp(`\\b(${MONTH})(?:(?:\\.|(?<!\\d\\s?${MONTH})-)\\s*|\\s+|,?\\s*(?=\\d\\d?${TH}(?:${DASH}\\d\\d?${TH})?,?\\s*20\\d\\d))${DAY}(?![.:]\\d\\d(?!\\d)|\\s?[ap]\\.?m\\b)${TO_DAY}${YEAR}`, "gi"), read: (m) => [m[5], monthOf(m[1]), m[2], m[4], m[1]] },
  { re: new RegExp(`(?:\\b(\\d{1,2})${TH}(?:${DASH}|\\s+(?:to|and|or|&)\\s+)(?:${WEEKDAY}\\.?,?\\s+)?)?(?<!['\u2019])\\b${DAY}(?:[-/.]?\\s*|\\s+of\\s+|,\\s*(?=${MONTH},?\\s*20\\d\\d))(${MONTH})\\b\\.?${YEAR}`, "gi"), read: (m) => [m[4], monthOf(m[3]), m[2], m[1], m[3]] },
  { re: /\b(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)/g, read: (m) => [m[1], m[3], m[4]] },
  { re: /(\d{4})\s*\ub144\s*(\d{1,2})\s*\uc6d4\s*(\d{1,2})\s*\uc77c/g, read: (m) => [m[1], m[2], m[3]] },
  { re: /(?<![\d./-])(\d{1,2})( ?\/ ?|[-.])(\d{1,2})(?:(?<=\/ ?\d+) ?\/ ?|\2)(\d{4})(?![\d-])/g, read: (m) => (Number(m[1]) > 12 ? [m[4], m[3], m[1]] : Number(m[3]) > 12 ? [m[4], m[1], m[3]] : [m[4], m[1], m[3], false, null, true]) },
  // "2027 15 January", the year in a box of its own before the day
  { re: new RegExp(`^(20\\d\\d)\\s+${DAY}\\s+(${MONTH})\\b(?!,?\\s*20\\d\\d)`, "gi"), read: (m) => [m[1], monthOf(m[3]), m[2]] },
  // "12. 4. 2027": with a space after each dot the day comes first.
  { re: /(?<![\d./-])(\d{1,2})\.\s(0?[1-9]|1[0-2])\.\s(20\d\d)(?![\d-])/g, read: (m) => [m[3], m[2], m[1]] },
  // "8/15/27"
  { re: /(?<![\d./-])(\d{1,2})\/(\d{1,2})\/(2[6-9])(?![\d/-]|\.\d)/g, read: (m) => { const y = `'${m[3]}`; return Number(m[1]) > 12 ? [y, m[2], m[1]] : [y, m[1], m[2], false, null, Number(m[2]) <= 12]; } },
];
// A date in another shape is unsure, but may not go missing.
const WORLD_MONTHS = new Map(["en", "de", "fr", "es", "it", "pt", "nl", "sv", "pl"].flatMap((l) => ["long", "short"].flatMap((month) => [...Array(12).keys()].map((n) => [new Intl.DateTimeFormat(l, { day: "numeric", month, timeZone: "UTC" }).formatToParts(Date.UTC(2027, n, 15)).find((p) => p.type === "month").value.toLowerCase().replace(".", ""), n + 1]))));
const GAP = "[\\s.,/|'\u2019\u2010-\u2015-]{0,3}", BESIDE = `(?:\\(?${WEEKDAY}\\)?${GAP})?`, ANY_MONTH = `(?<m>${[...WORLD_MONTHS.keys()].join("|")}|(?:${MONTHS.join("|")})\\p{L}{0,7}|\\p{L}{5,10}(?=[\\s,.]+(?:\\d{1,2}(?:st|nd|rd|th)?[\\s,.]+)?20\\d\\d))(?!\\p{L})`;
const ANY_DAY = "(?<!['\u2019])(?<d>\\d{1,2})(?:st|nd|rd|th|er|[\u00ba\u00aa\u00b0])?(?!\\d)", ANY_YEAR = "(?<y>(?:19|20)\\d\\d|(?<=[-/'\u2019])\\d\\d)?(?!\\d)";
const ODD = [`(?<![\\d.:])${ANY_DAY}${GAP}${BESIDE}(?:(?:of|de|del|di)\\s)?${ANY_MONTH}${GAP}(?:(?:de|del)\\s)?${ANY_YEAR}`, `(?<!\\p{L})${ANY_MONTH}${GAP}(?:the\\s)?${ANY_DAY}${GAP}${BESIDE}${ANY_YEAR}`, "(?<![\\d./-]|\\bv\\.? ?)(?<a>\\d{1,2}|\\d{4})\\s?([./-])\\s?(?<b>\\d{1,2})\\s?\\2\\s?(?<c>\\d{4}|\\d\\d?)(?![\\d./-])",
  "(?<![\\d.])(?<y>20\\d\\d)(?<m>0[1-9]|1[0-2])(?<d>[0-2]\\d|3[01])(?!\\d)", "(?:(?<y>\\d{4})\\s*[\u5e74\ub144]\\s*)?(?<m>\\d{1,2})\\s*[\u6708\uc6d4]\\s*(?<d>\\d{1,2})\\s*[\u65e5\uc77c]"].map((r) => new RegExp(r, "giu"));
const MONTH_HEAD = new RegExp(`^\\W*(${MONTH})\\W*(20\\d\\d)?\\W*$`, "i");
const REPEATS = /\b(?:first|last|\d{1,2}(?:st|nd|rd|th))(?: \w*day)? of (?:each|every|the (?:next|previous|following|same)) month\b/gi;
// "Jaunuary": one or two letters away from the name of a month that begins alike.
const misspelt = (word) => { const far = (a, b) => { let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) row = row.reduce((out, up, j) => [...out, j ? Math.min(up + 1, out[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])) : i], []); return row[b.length]; }; return [...WORLD_MONTHS.keys()].slice(0, 12).findIndex((name) => name[0] === word[0] && name.length > 4 && far(word, name) <= (name.length > 5 ? 2 : 1)) + 1 || 13; };
const oddDate = ({ y, m, d, a, b, c }, all) => {
  if (a) { if (a.length !== 4 && c.length === 1) return null; [y, m, d] = a.length === 4 ? [a, b, c] : a > 12 ? [c, b, a] : [c, a, b]; }
  const month = WORLD_MONTHS.get(m.toLowerCase()) ?? (Number(m) || monthOf(m) || misspelt(m.toLowerCase())), year = y && Number(y.length === 2 ? `20${y}` : y), sure = !a || a.length === 4 || a > 12 || b > 12;
  // Without a year only a capital makes a month: "Decision 10", "26 may be sent".
  if (month > 12 || !realDay({ year, month, day: Number(d) }) || (year ? year < 1990 || year > 2050 : !new RegExp(`^${MONTH}$|^\\d`, "i").test(m) || m[0] !== m[0].toUpperCase())) return null;
  return year && sure ? isoDate({ year, month, day: Number(d) }) : squash(all);
};
const monthOf = (word) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
const pad = (n) => String(n).padStart(2, "0");
const isoDate = (d) => `${d.year}-${pad(d.month)}-${pad(d.day)}`;
const dayOf = (d) => Date.UTC(d.year, d.month - 1, d.day);
const realDay = (d) => { const real = new Date(dayOf({ ...d, year: d.year ?? 2000 })); return d.day > 0 && real.getUTCMonth() === d.month - 1 && real.getUTCDate() === d.day; };
const same = (a, b) => a.month === b.month && a.day === b.day && (a.year === b.year || !a.year || !b.year);

// The rules ask for the same lines often.
const kept = (read) => {
  const all = new Map(), copy = ({ dates, rest }) => ({ dates: dates.map((d) => ({ ...d })), rest });
  return (text) => { if (all.size > 5000) all.clear(); if (!all.has(text)) all.set(text, read(text)); return copy(all.get(text)); };
};
const keptText = (read) => { const all = new Map(); return (text) => { if (all.size > 5000) all.clear(); if (!all.has(text)) all.set(text, read(text)); return all.get(text); }; };
// A zone in full, by the short name or the hours that mean only this one. The length stays: the places of the dates count on it.
const IN_FULL = { "eastern standard": "EST", "eastern daylight": "EDT", "central standard": "UTC-6", "central daylight": "CDT", "mountain standard": "UTC-7", "mountain daylight": "MDT", "pacific standard": "PST", "pacific daylight": "PDT", "australian eastern standard": "AEST", "australian eastern daylight": "AEDT",
  "central european summer": "CEST", "british summer": "UTC+1", "greenwich mean": "GMT", "coordinated universal": "UTC", "indian standard": "UTC+5:30", "india standard": "UTC+5:30", "china standard": "UTC+8", "singapore standard": "SGT" }, FULL_ZONE = new RegExp(`\\b(?:${Object.keys(IN_FULL).join("|")}) time\\b`, "gi");
export const findDates = kept((text) => {
  let rest = text.replace(/https?:\S+/g, (u) => " ".repeat(u.length)).replace(FULL_ZONE, (z) => IN_FULL[z.toLowerCase().replace(/ time$/, "")].padEnd(z.length));
  const found = [];
  for (const { re, read } of FORMS) {
    rest = rest.replace(re, (...args) => {
      const all = args[0], index = args.find((v, i) => i > 0 && typeof v === "number");
      const [year, month, day, range, word, unclear] = read(args);
      // "may 3 authors" is a verb, "May 3" a month.
      if (word && !year && word[0] !== word[0].toUpperCase() && /^ma[ry]/.test(word)) return all;
      const d = { year: year ? Number(year.replace(/^\D/, "20")) : null, month: Number(month), day: Number(day), text: all, index, range: !!range, other: Number(range), unclear: !!unclear };
      d.valid = realDay(d);
      found.push(d);
      return " ".repeat(all.length);
    });
  }
  found.sort((a, b) => a.index - b.index);
  return { dates: found, rest };
});

const LOOSE_FROM = new RegExp(`\\b(?:early|mid|late|(?:beginning|end)(?: of)?)[ -](?:${MONTH})\\W{0,3}(?:to|until|till|[-\u2013\u2014])\\s*$`, "i");
const TO = /^\s*(?:\((?:sun|mon|tue|wed|thu|fri|sat)\w*\))?\s*,?\s*(?:[-\u2013\u2014~]|to|until|till|through|(?:and|,) (?:will )?(?:close[sd]?|ends?)(?: on)?)\s*(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\s*)?$/i;
// "April 15, 2027 - 1:00 AM CEST - July 31, 2027 - 11:59 PM CEST"
const HOUR_BETWEEN = /^\W*\d{1,2}[:.]\d\d(?:\s?[ap]\.?m\b\.?)?(?:\s\(?[A-Z]{2,4}\b\)?)?(?=\s*[-\u2013\u2014])/i;
// A period of two weeks and more has a last day ("1 December to 31 January"): that day is the date, the first one is kept beside it.
export const datesOf = kept((text) => {
  const { dates, rest } = findDates(text), [a, b = a] = dates;
  // "mid-August to 31 August 2026" is no single day.
  const loose = dates.length === 1 && !a.range && !/\bopen\b/i.test(text.slice(0, a.index)) && LOOSE_FROM.exec(text.slice(0, a.index));
  if (loose) return { dates: [{ ...a, text: text.slice(loose.index, a.index + a.text.length), index: loose.index, range: true, other: a.day }], rest: rest.slice(0, loose.index) + " ".repeat(a.index - loose.index) + rest.slice(a.index) };
  if (a && !a.unclear && !b.unclear && (dates.length === 1 ? a.range : dates.length === 2 && !a.range && !b.range && TO.test(text.slice(a.index + a.text.length, b.index).replace(HOUR_BETWEEN, "")) && !/\b(?:extended|postponed|moved|changed|shifted) from\W*$/i.test(text.slice(0, a.index)))) {
    const [p, q] = b !== a ? [a, b] : [{ ...a, day: Math.min(a.day, a.other) }, { ...a, day: Math.max(a.day, a.other) }], late = p.month * 100 + p.day > q.month * 100 + q.day;
    const year = q.year ?? (p.year && p.year + (late ? 1 : 0)), first = { ...p, year: p.year ?? (year && year - (late ? 1 : 0)) }, last = { ...q, year }, days = (dayOf({ ...last, year: year ?? 2001 }) - dayOf({ ...first, year: first.year ?? (late ? 2000 : 2001) })) / 864e5;
    if (realDay(first) && realDay(last) && days > 13 && days < (late && !p.year ? 300 : 367)) {
      const start = text.slice(0, a.index).search(/(?:\b(?:from|between)\s+)?(?:\w+day,?\s+)?$/i), end = b.index + b.text.length;
      return { dates: [{ ...last, text: text.slice(a.index, end), index: a.index, at: q.index ?? a.index, range: false, valid: true, from: first }], rest: rest.slice(0, start) + " ".repeat(end - start) + rest.slice(end) };
    }
  }
  return { dates, rest };
});

// "23.59 CET", "by 23.59 on 17 January" and "17h00" are hours. "1.5 pages", "v2.10" and "EUR 12.50" are not.
const DOT = "\\.(?=[0-5]\\d\\s?\\(?(?:h(?:rs|ours)?|uhr|CES?T|UTC|GMT|AoE)\\b)|(?<=\\b(?:at|by|until|before) \\d{1,2})\\.(?=[0-5]\\d(?:,|\\s+on\\b|\\W*$))|h(?=[0-5]\\d\\b)";
const TIME = new RegExp(`\\b(\\d{1,2})(?:[:.](\\d{2})(?::\\d{2})?)?\\s*([ap])\\.?m\\b\\.?|\\b(\\d{1,2})(?::|${DOT})(\\d{2})(?::\\d{2})?(?!\\d)`, "gi");
function findTimes(rest) {
  const out = [];
  for (const m of rest.matchAll(TIME)) {
    let h = Number(m[1] ?? m[4]);
    const min = Number(m[2] ?? m[5] ?? 0), half = m[3]?.toLowerCase();
    const valid = min < 60 && (half && !(h > 12 && half === "p") ? h >= 1 && h <= 12 : h < 24 || (h === 24 && min === 0));
    if (half && h <= 12) h = (h % 12) + (half === "p" ? 12 : 0);
    out.push({ h, min, valid });
  }
  if (/\bnoon\b/i.test(rest)) out.push({ h: 12, min: 0, valid: true });
  if (/\bend of (?:the )?day\b/i.test(rest)) out.push({ h: 23, min: 59, valid: true });
  return out.filter((t, i) => out.findIndex((u) => u.h === t.h && u.min === t.min) === i);
}

const ZONES = { AoE: -720, AOE: -720, UTC: 0, GMT: 0, KST: 540, JST: 540, HKT: 480, SGT: 480, AEST: 600, AEDT: 660, PST: -480, PDT: -420, MDT: -360, CDT: -300,
  EST: -300, EDT: -240, CET: 60, CEST: 120, EET: 120, EEST: 180, WET: 0, WEST: 60, PT: "America/Los_Angeles", ET: "America/New_York" };
const LONG_ZONES = [[/anywhere on earth/i, "AoE", -720], [/\bUK time\b/i, "UK time", "Europe/London"], [/\bpacific time\b|(?<=\d\s?[ap]\.?m\.?,?\s\(?)pacific\b/i, "Pacific Time", "America/Los_Angeles"], [/\beastern time\b|(?<=\d\s?[ap]\.?m\.?,?\s\(?)eastern\b(?! \w+ time)/i, "Eastern Time", "America/New_York"],
  [/(?<!\b(?:australian?|adelaide|darwin|indonesian?|WITA)\b.*)(?:\bcentral time\b|(?<=\d\s?[ap]\.?m\.?,?\s\(?)CT\b)(?!.*\b(?:australian?|adelaide|darwin|indonesian?|WITA)\b)/i, "Central Time", "America/Chicago"], [/\bmountain time\b|(?<=\d\s?[ap]\.?m\.?,?\s\(?)(?:mountain|MT)\b/i, "Mountain Time", "America/Denver"],
  [/\bcentral european time\b/i, "Central European Time", "Europe/Paris"], [/\bkorea(?:n)? (?:standard )?time\b/i, "KST", 540], [/\bjapan (?:standard )?time\b/i, "JST", 540], [/\birish (?:standard )?time\b/i, "Irish time", "Europe/Dublin"], [/\bindian? (?:standard )?time\b(?:\s*\(IST\))?|\bIST\b(?=\W{0,3}india\b)/i, "IST", 330]];
const CITIES = new Map((Intl.supportedValuesOf?.("timeZone") || []).filter((z) => /^(?:Africa|America|Asia|Atlantic|Australia|Europe|Pacific)\//.test(z)).map((z) => [z.split("/").at(-1).replaceAll("_", " "), z]));
CITIES.set("Beijing", "Asia/Shanghai");
const CITY_TIME = /\b(\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?)(?: local)? [Tt]ime\b|\blocal time (?:in|of) (\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?)|(?<=\(\d\d?[:.]\d\d,? )(\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?)(?=\))/gu;
const TWO_ZONES = new Set(["IST", "CST", "BST", "AST", "MST"]);

// "Japanese Science and Technology Agency (JST)" is no time zone.
export const withoutInitials = (text) => text.replace(/\(([A-Z]{2,4})\)/g, (all, short, at) => {
  const over = text.slice(Math.max(0, at - 120), at).split(/[^\p{L}\s'-]/u).at(-1), long = over.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w));
  return !/\b(?:time\w*|standard|daylight|summer|earth|central|eastern|western|pacific|mountain|\w+day)\b/i.test(over) && long.length >= short.length && long.map((w) => w[0]).join("").endsWith(short) ? " ".repeat(all.length) : all;
});

function findZones(rest) {
  const zones = [];
  if (!/\d|\btimes?\b/i.test(rest)) rest = rest.replace(/\bUTC (?=\p{Lu}\p{Ll}{3})/gu, "    "); // a university in France
  rest = withoutInitials(rest);
  rest = rest.replace(/\b(?:UTC|GMT)\s?\/\s?(?=(?:UTC|GMT)\b)/gi, (all) => " ".repeat(all.length)); // "GMT/UTC-12:00" is one zone
  let left = rest.replace(/\b(?:UTC|GMT)\s*([+\-\u2212\u2013])\s*(\d{1,2})(?::?(\d{2}))?/gi, (all, sign, h, m) => {
    const offset = (sign === "+" ? 1 : -1) * (Number(h) * 60 + Number(m || 0));
    zones.push({ name: `UTC${sign === "+" ? "+" : "-"}${Number(h)}${m ? `:${m}` : ""}`, zone: offset });
    return " ";
  });
  for (const [re, name, zone] of LONG_ZONES) left = left.replace(new RegExp(re.source, "gi"), () => { zones.unshift({ name, zone }); return " "; });
  left = left.replace(CITY_TIME, (all, one, two, three) => { const city = one ?? two ?? three; if (!CITIES.has(city)) return all; zones.unshift({ name: all, zone: CITIES.get(city) }); return " "; });
  let unclear = null;
  for (const [word] of left.matchAll(/(?<!\p{L}-)\b[A-Za-z]{2,4}\b/gu)) {
    if (Object.hasOwn(ZONES, word)) zones.unshift({ name: word === "AOE" ? "AoE" : word, zone: ZONES[word] });
    else if (TWO_ZONES.has(word)) unclear = word;
  }
  const odd = unclear || zones.length ? null : left.match(/(?:\d\s?[ap]\.?m\b\.?|\d[:.]\d\d|\bmidnight|\bnoon)\s*\(?([A-Z]{1,3}[SD]{1,2}T)\b/i)?.[1], place = unclear || zones.length ? null : left.match(/(?:\d\s?[ap]\.?m\b\.?|\d[:.]\d\d|\bmidnight|\bnoon)\s*\(?((?:\p{Lu}\p{Ll}+ )?local time(?: (?:in|of|at) (?:the )?[\p{L}]+)?|(?!Submission|Deadline|Closing|The\b)\p{Lu}\p{Ll}{3,} [Tt]ime)\b/u)?.[1];
  return { zones, unclear: zones.length ? null : unclear, odd: odd && odd === odd.toUpperCase() ? odd : place ?? null, times: findTimes(left) };
}

function offsetMinutes(zone, year, month, day) {
  if (typeof zone === "number") return zone;
  const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(new Date(Date.UTC(year, month - 1, day, 20)))
    .find((p) => p.type === "timeZoneName").value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  return m ? (m[1] === "+" ? 1 : -1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

const linesOf = (page, is) => [...page.units.keys()].filter(is);
const wordy = (text) => /\p{L}{3}/u.test(text ?? "");
const datesIn = (text) => datesOf(text).dates.length, restOf = (text) => datesOf(text).rest, firstDay = (text) => datesOf(text).dates[0];
// "Full papers" over "Important dates": the upper title tells more.
const headAt = (page, i) => page.under[i].at(page.twice.has(page.under[i].at(-1)?.text) ? -2 : -1), kindIn = (text) => kindOf(noted(text));

const NOT_AN_END = /(?:\b(?:notif|subm|abstr|mon|tues?|wed|thu(?:rs)?|fri|sat|sun|approx|max|incl|conf|dept|univ|intl|resp|suppl?|ca|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|no|vs|dr|jr|sr|prof|st|e\.g|i\.e|a\.m|p\.m)|\b[A-Z])\.$/i;
function clauses(unit) {
  const parts = unit.match(/\S[^;]*(?:;|$)/g) || [];
  if (parts.length > 1 && parts.every((p) => datesIn(p))) return parts;
  for (const m of unit.matchAll(/,? (?:and|while|but|whereas) (?=\S+ (?!on\b))/g)) {
    const both = [unit.slice(0, m.index), unit.slice(m.index + m[0].length)];
    if (both.every((p, n) => datesIn(p) === 1 && !firstDay(p).range && !firstDay(p).from && (n ? /^(?:\S+ ){1,8}(?:is|are|closes?|ends?|must|will|due)\b/ : /\b(?:is|are|closes?|ends?|must|will|due)\b.*\d/).test(p.slice(0, n ? firstDay(p).index : undefined)))) return both;
  }
  return [unit];
}
const DAY_GOES_ON = new RegExp(`^(?:20\\d\\d\\b|(?:0?[1-9]|1[0-2])\\.\\s20\\d\\d\\b|[-\u2013]\\s?\\d|${MONTH}\\W*\\d)`, "i");
const OLD_DAY = /\s*\((?:previously|originally|formerly|initially|was|extended from)\b[^()]{3,50}\)|^previously\b[^|]{3,50}\| /gi;
export function unitsOf(text) {
  const units = [];
  // A pictogram starts the next piece of news.
  const row = (line) => { const c = line.split(" | "); return c.length === 2 && c[0].length < 200 && !datesIn(c[0]) && isLone(c[1]); };
  for (const raw of text.split(/\n| (?=[\u{1f4e2}\u{1f514}\u{1f449}\u{1f4c5}\u{1f4c6}\u{1f6a8}\u{2728}] ?\p{L})/u)) {
    const line = raw.replace(OLD_DAY, (all) => ((all = all.replace(/,/g, ""), datesIn(all) === 1 && !/\d/.test(restOf(all))) ? "" : all));
    if (row(line)) { units.push(line); continue; }
    let start = 0;
    for (const m of line.matchAll(/[.!?]["')\]\u201d\u2019]?\s+/g)) {
      const end = m.index + m[0].trimEnd().length;
      const next = m.index + m[0].length;
      if (/^[^.?]{0,40}\b(?:deadlines?|due)\W*!\s*$/i.test(line.slice(start, end)) && firstDay(line.slice(next))?.index < 12) continue;
      if (!start && line.startsWith("| ", next) && wordy(line.slice(0, end)) && !line.slice(0, end).includes(" | ") && !line.slice(next + 2).includes(" | ") && firstDay(line.slice(next + 2))?.index < 12) continue;
      if (NOT_AN_END.test(line.slice(Math.max(start, m.index - 8), m.index + 1)) || (/\bMay\.$/.test(line.slice(start, m.index + 1)) && /^\d\d?\b/.test(line.slice(next))) || (m[0][1] === ")" && /^\p{Ll}/u.test(line.slice(next))) || (/\d$/.test(line.slice(0, m.index)) && DAY_GOES_ON.test(line.slice(next)))) continue;
      if (/^\([^()]*\)\W*$/.test(line.slice(next)) && isLone(line.slice(next)) && !datesIn(line.slice(start, end))) continue; // "... of the abstract. (March 31st, 2026)"
      units.push(...clauses(line.slice(start, end)));
      start = m.index + m[0].length;
    }
    if (start < line.length) units.push(...clauses(line.slice(start).replace(/[\s.\u2026_]{6,}$/, "")));
  }
  return units;
}

const STANDS = [["demo", /\bdemos?\b|\bdemonstrations?\b/i], ["poster", /\bposters?\b/i], ["tutorial", /\btutorials?\b/i]];
const KINDS = [
  ["notification", /\bnotif(?!ied to the\b|y us\b)|\bdispositions?\b|\bdecisions?\b|\b(?:accept\w+|selection|review)\s+(?:notices?|letters?|e-?mails?|results?|outcomes?|announcements?)\b|\boutcomes? (?:of )?(?:\w+ )?selection\b|^(?!.*\b(?:submit(?!ter)\w*|submissions|must|due|send|with|until)\b).*\b(?:outcomes?|results?)\b[^.]{0,40}\b(?:communicated|sent|e-?mailed|available|announced|released)\b/i], ["camera_ready", /\bcamera[- ]?ready\b|\bfinal (?:full )?(?:versions?|papers?|manuscripts?|form)\b/i], ["abstract", /\babstracts?\b/i],
  ["grant", /\bgrants?\b|\bscholarships?\b/i], ...STANDS,
  ["workshop", /\bworkshop proposals?\b/i], ["registration", /(?<!\bhave )\bregist(?:er|ered(?!\s+reports?\b)|ration)\b|\benrol(?:l?ment)\b/i], ["rebuttal", /\brebuttals?\b|\bauthor responses?\b/i],
  ["paper", /\bpapers?\b|\bmanuscripts?\b|\bsubmissions?\b|\bsubmit\b/i],
];
export const kindsOf = (s) => KINDS.filter(([, re]) => re.test(s)).map(([kind]) => kind);
export const kindOf = (s) => KINDS.find(([, re]) => re.test(s))?.[0] ?? null;
const ROUND = new RegExp(`\\b(?:round|cycle|phase|stage|track)\\s+(\\d{1,2}|[ivx]+|one|two|three|[a-d])\\b|\\b((?:first|second|third|fall|spring|summer|winter)(?=[- ](?:submission )?deadline)|(?:first|second|third|fall|spring|summer|winter|${MONTH})(?=[- ](?:round|cycle|phase|stage|track))|(?<!\\d )${MONTH}(?= submission\\W*$))\\b`, "i");
const SORT = /\b(early|late|standard|on-?site|student|industry|short|long|draft|slide|video|poster|oral|visa|fee|pa(?:id|y)|cancel|refund|(?<!\b(?:submi|edit|chang|upload).*)withdraw|bid|resubmi|(?:major|minor) revision|revised(?! \w*(?:date|deadline|schedule))|proposal|award|prize|first|second|third|accepted(?= [pam])|artifact|supplementary|conditional|preliminary|journal(?= paper)|direct|encore|assignment|\d+(?=[- ]page)|new(?= submission)|original(?= abstract)|final(?= [nda])|(?<=(?:paper|abstract|script|submission) )update)/g;
const qualifiers = (s) => { const low = s.toLowerCase(), about = (a, b) => a.test(low) && b.test(low); return [...new Set([...low.match(SORT) ?? [], roundOf(s), about(/\bregist/, /\b(?:author|present|speaker)/) && "author", about(/\borgani[sz]er|\bapplicant/, /\b(?:notif|inform|accept)/) && "organizer", /\breviews? (?:is |are )?(?:due|dead|compl|sub|ph|per|end|of)|\breview\w* (?:deadline|due)/.test(low) && "review"].filter(Boolean))].sort().join(" "); };
const EXTENDED = /\b(?:extended(?! (?:abstracts?|papers?|versions?|summar\w+)\b)|postponed|new deadline)\b/i;
const CORRECTION = /\b(?:actually|correction|corrected|no longer)\b/i;
const OPENS = /\b(?:(?:re-?)?open(?:s|ing)?|onwards?)\b/i;
const ON_TIME = /\d[:.]\d\d|\d\s?[ap]\.?m\b|\b(?:dates?|deadlines?|due|times|midnight|noon|AoE|UTC|GMT|earth)\b/i;
const NOTE = /\b(?:deadlines?|dates?|times?|due|submissions?)\b/i;

function noteCovers(note, said, due) {
  if (/\b(?:dates|times)\b|\b(?:each|every|any) (?:date|time)\b/i.test(note.replace(/\b(?:deadline|submission|due|(?:indicat|list|giv|stat|specifi)e[dn]|above|respective) (?:dates?|times?)(?: and (?:dates?|times?))?/gi, " "))) return true;
  if (!due || (/\bsubmissions?\b/i.test(note) && /\b(?:hotels?|room(?:s| block)?|housing|accommodation|visas?)\b/i.test(`${said.label} ${said.quote}`))) return false;
  return !/\bsubmissions?\b/i.test(note) || !["registration", "grant", "rebuttal"].includes(kindOf(`${said.label} ${said.quote}`));
}

const EVERY = /\b(?:all|every|each|any|unless|otherwise)\b/i;
const ONE_TRACK = /\b(?:workshops?|tutorials?|demos?|demonstrations?|posters?|doctoral|industry|industrial|students?|competitions?|challenges?|tracks?|satellites?|panels?|special sessions?|arts?|exhibit\w*)\b/i;
// "All times are in EDT" over the sessions of April says nothing about a day in January.
const SUMMER = { EDT: "America/New_York", CDT: "America/Chicago", MDT: "America/Denver", PDT: "America/Los_Angeles", CEST: "Europe/Paris", EEST: "Europe/Athens", AEDT: "Australia/Sydney" };
const inSeason = (note, d) => /\b(?:deadlines?|due|submissions?)\b/i.test(note.unit) || !d?.year || note.zones.every((z) => !SUMMER[z.name] || offsetMinutes(SUMMER[z.name], d.year, d.month, d.day) === z.zone);
const STAR = /^\s*(\*+|[\u2020\u2021])/;
function noteReaches(note, at, page) {
  // "* closes at 23:59 AoE" is said of the days that carry the star, if any does.
  const star = note.unit.match(STAR)?.[1], starred = (k) => [page.units[k], nameOf(page, k)].some((t) => t && !STAR.test(t) && t.includes(star));
  if (star && at >= 0 && !starred(at) && page.units.some((u, k) => k !== note.at && datesIn(u) && starred(k))) return false;
  // "Deadline 11:00 PM PDT | Notification | Camera Ready": the hour is for its own column.
  const columns = cells(note.unit), name = columns.length > 1 && at >= 0 ? nameOf(page, at) : "";
  if (name && columns.some((c) => wordy(c) && name.endsWith(c) && !findZones(c).zones.length) && columns.some((c) => findZones(c).zones.length)) return false;
  const over = page.under[note.at] || [], own = over.at(-1);
  if (!own || (page.under[at] || []).includes(own) || /\bon this page\b/i.test(note.unit)) return true;
  return EVERY.test(note.unit) && !over.some((h) => ONE_TRACK.test(h.text));
}

function readUnit(unit, page, label = "", at = page.units.indexOf(unit)) {
  const { dates, rest } = datesOf(unit);
  for (const d of dates) if (d.unclear && page.dayFirst !== null) { d.unclear = false; if (page.dayFirst) [d.month, d.day] = [d.day, d.month]; }
  const over = page.years.get(at);
  for (const d of dates) if (!d.year && (over || unit.match(/^\W*(0?\d|1[0-2])\/20\d\d\b/)?.[1] == d.month)) { d.year = over || +unit.match(/20\d\d/)[0]; d.valid = realDay(d); if (d.from && !d.from.year) d.from = { ...d.from, year: d.year - (order(d.from) > order(d) ? 1 : 0) }; }
  let current = dates.filter((d, i) => dates.findIndex((e) => same(e, d)) === i);
  const [, last] = current, gap = last && unit.slice(dates[0].index + dates[0].text.length, last.index);
  if (current.length === 2 && (((EXTENDED.test(unit) || /\b(?:changed|moved|postponed|shifted)\b/i.test(unit)) && /\bfrom\b[^\d]{0,20}$/i.test(unit.slice(0, dates[0].index)) && /^\s*(?:,\s*\d{4}\s*)?to\b/i.test(gap)) || /\bextended (?:to|until|till)\W*$|^\W*(?:updated|moved|changed|postponed) (?:to|until|till)\W*$/i.test(gap))) current = [last];
  // "27 February 2026 6 March 2026 (AoE) (extended deadline)"
  if (current.length === 2 && dates.length === 2 && /^\W*$/.test(gap) && order(last) > order(dates[0]) && (!last.year || !dates[0].year || last.year === dates[0].year) && /^\s*(?:\((?:AoE|[A-Z]{2,4}T?)\)\s*)?\((?:extended|new)(?: (?:firm|final|hard))? (?:deadline|date)\)/i.test(unit.slice(last.index + last.text.length))) current = [last];
  const written = current.length === 1 ? dates.filter((d) => same(d, current[0])) : [];
  const date = written.find((d) => d.year) || written[0] || null;
  const out = { dates: current, date, ...findZones(dates.length === 2 && current.length === 1 && /\b(?:changed|moved|extended|shifted)\b[^.;]*\bfrom\W*$/i.test(unit.slice(0, dates[0].index)) && /\bto\W*$/i.test(unit.slice(dates[0].index + dates[0].text.length, dates[1].index)) ? rest.slice(dates[1].index) : rest), zoneQuote: null, weekday: null };
  // BST is also the time of Bangladesh. On a page of a British event, in the months of summer time, it is not.
  if (out.unclear === "BST" && date?.month > 3 && date.month < 11 && /\b(?:UK|United Kingdom|England|Scotland|Wales|Northern Ireland)\b/.test(page.text) && !/\b(?:Bangladesh|Dhaka|Bougainville)\b/i.test(page.text)) Object.assign(out, { zones: [{ name: "BST", zone: 60 }], unclear: null });
  const twice = /\b(\d\d?)[:.](\d\d)\s?([A-Z]{3,4})\s?[(\/=]\s?(\d\d?)[:.](\d\d)\s?(?:UTC|GMT)\b/.exec(rest); // one moment on two clocks
  if (twice && out.times.length === 2) {
    const [, h, min, name, h0, min0] = twice, zone = ((h - h0) * 60 + (min - min0) + 2160) % 1440 - 720, known = { BST: [60, 360], IST: [60, 120, 330], CST: [-360, 480], AST: [-240, 180], MST: [-420, 480] }[name] ?? [ZONES[name]];
    if (known.includes(zone)) Object.assign(out, { times: [out.times[0]], zones: [{ name, zone }], unclear: null });
  }
  out.midnight = /\bmidnight\b/i.test(rest) && !(out.times.length === 1 && out.times[0].h * 60 + out.times[0].min >= 1439);
  if (date) out.weekday = unit.slice(0, date.at ?? date.index).match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s*(?:the\s+)?$/i)?.[1].toLowerCase() ?? null;
  const said = { label, quote: unit }, below = page.units[at + 1];
  // "April 23, 2027: Early bird deadline" / "23:00 CET.": the hour stands under its day.
  if (date && !out.zones.length && !out.unclear && !out.times.length && below && (isLone(unit) || (current.length === 1 && !(findTimes(page.units[at - 1] ?? "").length && isFiller(page.units[at - 1]) && !datesIn(page.units[at - 2] ?? "")))) && (isFiller(below) || ZONE_FIRST.test(below)) && !datesIn(below)) {
    const hour = findZones(below);
    if (hour.zones.length && (hour.times.length || ZONE_FIRST.test(below))) Object.assign(out, hour, { zoneQuote: below });
  }
  if (date?.from && (!closes(page, at) || (isLone(unit) && page.units[at - 1] === headAt(page, at)?.text && framed(page, at, date)))) date.range = true;
  out.deadline = isDeadline(said) || (at >= 0 && !!date && ![nameOf(page, at), titleAt(page, at), headAt(page, at)?.text].some((t) => t && ANSWER.test(t) && (!/\bdeadline\b/i.test(t.split(/[,;]/)[0]) || ANSWER.test(t.split(/[,;]/)[0]))) && saysDue(page, at) === true);
  if (out.zones.length && !out.times.length && !out.midnight) out.times = page.notes.find((n) => n.times.length && n.zones[0].zone === out.zones[0].zone && noteReaches(n, at, page) && noteCovers(n.unit, said, out.deadline))?.times ?? [];
  if (!out.zones.length && !out.unclear && !out.odd && page.notes.length) {
    const starred = (n) => { const star = n.unit.match(STAR)?.[1]; return !!star && at >= 0 && [unit, nameOf(page, at)].some((t) => t?.includes(star)); };
    const notes = page.notes.filter((n) => noteReaches(n, at, page) && (starred(n) || noteCovers(n.unit, said, out.deadline)) && inSeason(n, date));
    if (notes.length) {
      out.zones = notes.flatMap((n) => n.zones);
      out.zoneQuote = notes[0].unit;
      if (!out.times.length && !out.midnight) out.times = notes[0].times;
    } else [out.elsewhere, out.zoneLine] = !out.deadline && page.notes.some((n) => noteReaches(n, at, page) && /\b(?:deadlines?|due|submissions?)\b/i.test(n.unit)) ? ["zone_for_others"] : ["zone_elsewhere", page.notes[0].unit];
  }
  if (!out.zones.length && !out.elsewhere && page.zoned && page.zoned !== unit) {
    // An hour under another day is that day's.
    const under = (k) => (k > 0 && isFiller(page.units[k]) && datesIn(page.units[k - 1]) === 1 && findZones(page.units[k]).zones.length ? `${page.units[k - 1]} ${page.units[k]}` : ""), its = under(page.units.indexOf(page.zoned));
    [out.elsewhere, out.zoneLine] = ["zone_elsewhere", its && date ? page.units.map((u, k) => under(k)).find((l) => l && same(firstDay(l), date)) ?? its : page.zoned];
  }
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
  zone_elsewhere: (x) => `The page names a time zone on another line${x.zoneLine && (!datesIn(x.zoneLine) || same(firstDay(x.zoneLine), x.date)) ? `: "${x.zoneLine.slice(0, 160)}"` : ", not for this date."}`,
  no_hour: () => "The page gives no time for this day.",
  hour_elsewhere: (x) => `Another line on this page has an hour for this day: "${x.zoneLine.slice(0, 160)}"`,
  zones_disagree: () => "More than one time zone is given for this deadline.",
  unclear_time: () => "\"Midnight\" can mean the start or the end of that day.",
  impossible_time: () => "The time given does not exist.",
  several_times: () => "The sentence has more than one time in it.",
  already_past: (x) => `This deadline passed on ${x.start.slice(0, 10)} (UTC).`,
  too_far: () => "The date is more than three years away.",
  replaced: (x) => `The page has a newer date: "${x.other.quote}"`,
  sources_disagree: (x) => `Another ${x.other.url === x.url ? "line on this page" : "page"} says ${x.other.date}: "${x.other.quote}"`,
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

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
  if (offsets.size === 2 && x.times.length === 2 && !x.midnight && x.times.every((t) => t.valid)) {
    const [p, q] = offsets, [t, u] = x.times.map((t) => t.h * 60 + t.min), own = [[p, q], [q, p]].find(([a, b]) => t - a === u - b)?.[0];
    if (own !== undefined) return settle({ ...x, times: [x.times[0]], zones: x.zones.filter((z) => offsetMinutes(z.zone, d.year, d.month, d.day) === own) }, now);
  }
  if (offsets.size > 1) return { reason: "zones_disagree" };
  if (x.midnight) return { reason: "unclear_time" };
  if (x.times.some((t) => !t.valid)) return { reason: "impossible_time" };
  if (x.times.length > 1) return { reason: "several_times" };
  // "Due that day" means until its end. Decisions have no such hour.
  if (!x.times.length && !x.deadline) return { reason: "no_hour" };
  const t = x.times[0] || { h: 23, min: 59 };
  const at = Date.UTC(d.year, d.month - 1, d.day, t.h, t.min) - [...offsets][0] * 60_000;
  const start = new Date(at).toISOString().replace(".000Z", "Z");
  const more = { start, at, actual, time: `${pad(t.h)}:${pad(t.min)}`, timeAssumed: !x.times.length, zone: x.zones[0].name };
  if (at <= now) return { ...more, reason: "already_past" };
  if (at > now + 3 * 366 * 86_400_000) return { ...more, reason: "too_far" };
  return more;
}

// The instant of a day whose hour and zone were copied from the page, or why there is none.
export function momentOf({ year, month, day }, time, zone, now) {
  const { zones, unclear, odd } = findZones(`${time} ${zone}`), midnight = /\bmidnight\b/i.test(time);
  let times = findTimes(time);
  // "End-of-day" is an hour that the page gives, unlike "close of business", which no two offices share.
  if (!times.length && /\bend[\s-]+of[\s-]+(?:the[\s-]+)?day\b/i.test(time)) times = [{ h: 23, min: 59, valid: true }];
  if (time && !times.length && !midnight) return { reason: "impossible_time", message: "That hour could not be read." };
  const x = { dates: [1], date: { year, month, day, valid: true }, zones, unclear, odd, times, midnight, deadline: true }, s = settle(x, now);
  return s.reason ? { ...s, message: HELD[s.reason]({ ...x, ...s }) } : s;
}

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
const originOf = (url) => { try { return new URL(url).origin; } catch { return null; } };
// Pages shown as one: the same site and the same conference. One host can serve many conferences.
// A page that names no conference goes with the others of its site.
export const together = (a, b) => a === b || (originOf(a.url) === originOf(b.url) && (!a.event || !b.event || sameEvent(a, b)));

const UNFINISHED = /\s(?:for|of|to|the|and|&)$/i, DAY_LAST = new RegExp(`:.*\\d(?:st|nd|rd|th)? ${MONTH}$`, "i"), LEAF = new RegExp(`^(?:${MONTH} \\d\\d?(?:st|nd|rd|th)?(?: ?[-\u2013] ?\\d\\d?)?|\\d\\d?(?:st|nd|rd|th)? ?${MONTH}),? 20\\d\\d$|^\\d\\d? ${MONTH}$`, "i");
export function preparePage(raw) {
  const titled = (raw.headings || []).filter((h) => h.level === 1).map((h) => h.text).join(" ");
  // "33 days to register" beside the day of a course counts down and names nothing.
  const lines = raw.text.split("\n").map((l) => (/^\W*(?:calculating|loading|please wait)\W*$|^\W*\d+ (?:days?|weeks?|hours?) (?:to|left|until|till|remaining)\b[^|]{0,30}$/i.test(l) ? "" : l)), units = [], under = [], from = [], heads = new Map(), rest = [...(raw.headings || [])];
  let path = [], ends = [];
  // "30 April Deadline for" / "Symposium Submission" is one name over two lines.
  // "April" / "16" / "2027": a leaf. In a whole calendar a number stands before it.
  // "January 2 -" / "February 28, 2027" goes on in the next line. "2" over the heading "January 2027" is the number of a step.
  for (const size of [3, 2]) lines.forEach((l, n) => { const leaf = lines.slice(n, n + size), all = leaf.join(" "), next = lines[n + size] ?? ""; if (leaf.length === size && leaf.every(Boolean) && (LEAF.test(all) ? !/^\d\d?$/.test(lines[n - 1]) && !rest.some((h) => h.line === n + size - 1) && (/\d{4}$/.test(all) || (wordy(next) && !datesIn(next))) : size < 3 && (((/\d\W*[-\u2013]$/.test(l) || /^(?:to|through) /i.test(leaf[1])) && isLone(l) && isLone(leaf[1].replace(/^(?:to|through) /i, ""))) || (/\banywhere on$/i.test(l) && /^earth\b/i.test(leaf[1])) || (/^20\d\d$/.test(leaf[1]) && DAY_LAST.test(l) && !isLone(l)) || (datesIn(l) && wordy(leaf[1]) && UNFINISHED.test(l) && !datesIn(leaf[1]) && leaf[1].length < 80 && !rest.some((h) => h.line === n + 1))))) lines.splice(n, size, all, ...leaf.slice(1).fill("")); });
  // "Fri, Feb 12, 2027 Add to calendar": the button is no name.
  lines.forEach((l, n) => { const { dates: [d, more] } = datesOf(l), end = d && d.index + d.text.length; if (d && !more && BUTTON.test(l.slice(end).replace(/^[\s|+]+/, "")) && isLone(l.slice(0, end))) lines[n] = l.slice(0, end); });
  // "Mar 2027" / "31" / "Wed": the same leaf from the top down.
  lines.forEach((l, n) => { if (monthly(l) && /^\p{L}+\.? \d{4}$/u.test(l) && /^\d\d?$/.test(lines[n + 1]) && /^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*$/i.test(lines[n + 2])) lines.splice(n, 3, `${l} ${lines[n + 1]} ${lines[n + 2]}`, "", ""); });
  // News: "Oct. 26, 2026 Early Bird Registration Ends January 20, 2027" was written on the first day.
  const posted = (l) => { const { dates: [d] } = datesOf(l ?? ""); return d?.year && !d.index && /^,? \p{L}/u.test(l.slice(d.text.length)) ? d.text.length : 0; };
  lines.forEach((l, n) => { const at = posted(l), more = at && datesOf(l).dates; if (more?.length === 2 && [lines[n - 1], lines[n + 1]].some((x) => posted(x) && datesIn(x) === 1) && /\b(?:ends?|until|by|deadline|closes?|extended to|due)\W*$/i.test(l.slice(at, more[1].index))) lines[n] = l.slice(at).trim(); });
  const columns = (n) => { const c = [lines[n], lines[n + 1]].map((l) => cells(l ?? "").filter(Boolean)); return c[0].length > 0 && c[0].every((x) => COLUMN.test(x)) && (c[0].length > 1 || (c[1].length === 1 && COLUMN.test(c[1][0]))); };
  if (rest.every((h) => h.line >= 0)) {
    lines.forEach((l, n) => { if (columns(n + 1) && !columns(n) && wordy(l) && l.length <= 80 && !l.includes(" | ") && !datesIn(l) && !/[.!?)]$/.test(l) && !FIXED.test(l) && !ANSWER.test(l) && (!n || (datesIn(lines[n - 1]) && !/^\W*(?:d|when)/i.test(lines[n + 1])) || rest.some((h) => h.line === n - 1)) && !rest.some((h) => h.line === n)) rest.push({ level: 7, text: l, line: n }); });
    rest.sort((x, y) => x.line - y.line);
  }
  const dated = new Set();
  const inTable = tableDates(raw.tables), split = new Set(inTable.flatMap(({ from: a, to: b }) => [...Array(b - a + 1).keys()].map((k) => a + k)));
  lines.forEach((line, n) => {
    for (const [h, before] of [...ends].reverse()) if (n > h.end) path = path.flatMap((p) => (p === h ? before : [p]));
    const next = rest.findIndex((h) => (h.line === undefined ? h.text === line : h.line === n));
    if (next >= 0) { const h = rest.splice(0, next + 1).at(-1); if (h.end !== undefined) ends.push([h, path.filter((p) => p.level >= h.level)]); if (!/^\([^()]*\)$/.test(h.text) || !path.length) {
        // A second "Important Dates" beside "Poster and Demo Sessions" is about these.
        const over = path.filter((p) => p.level < h.level && p.aside === h.aside), own = LIST_TITLE.test(h.text) && dated.has(squash(h.text)) ? path.find((p) => p.level === h.level && !LIST_TITLE.test(p.text) && callOf(p.text)) : null;
        if (LIST_TITLE.test(h.text)) dated.add(squash(h.text));
        path = [...over, ...(own ? [own] : []), h];
      } }
    for (const u of split.has(n) ? line.split(/\s*\|\s*/).filter(Boolean) : pairsOf(line) ?? unitsOf(line)) { if (next >= 0) heads.set(units.length, path.at(-1).level); units.push(u); under.push(path); from.push(n); }
  });
  const last = datesOf(raw.title ?? "").dates;
  if (last.length === 1 && /\bdeadline\b/i.test(raw.title) && !units.some((u) => datesOf(u).dates.some((d) => same(d, last[0])))) { units.push(squash(raw.title)); under.push([]); from.push(lines.length); }
  const marked = units.map((unit, at) => ({ unit, at })).filter(({ unit, at }) => ((NOTE.test(unit) && ON_TIME.test(unit)) || (heads.has(at) && /\([^)]*\)$/.test(unit))) && !datesIn(unit) && !ZONE_YEAR.test(unit) && !/\bat any time\b|\b(?:between|from) \d.*\b(?:and|to) \d/i.test(unit) && !overHours(units, at) && !deskHours(units, at)).map((n) => ({ ...n, ...findZones(n.unit) })).filter((n) => n.zones.length && new Set(n.zones.filter((z) => /\d/.test(z.name)).map((z) => z.zone)).size < 2);
  // "01/08/2027" can be read two ways, unless another date of the page tells.
  const ways = new Set([...raw.text.matchAll(/\b(\d{1,2})([-/.])(\d{1,2})\2(?:\d{4}|2[6-9])(?![\d/-]|\.\d)/g)].flatMap((m) => (m[1] > 12 && m[3] <= 12 ? [true] : m[3] > 12 && m[1] <= 12 ? [false] : [])));
  const zoned = units.find((u) => { const { zones, unclear } = findZones(restOf(u)); return !u.endsWith("?") && (((zones.length || unclear) && (ON_TIME.test(u) || /^\(UTC[+-]\d\d:\d\d\) \p{Lu}/u.test(u)) && !ZONE_YEAR.test(u)) || /^(?!.*\byour time).*\btime ?zone\b|\ball (?:\w+ and )?(?:dates|deadlines|times)\b.* (?!any|same|this|on|full|that|the|what|day)\w+ time\b/i.test(u)); });
  const struck = (raw.struck ?? []).flatMap(([line, said]) => { const { dates } = datesOf(said), i = from.indexOf(line), now = i >= 0 && from[i + 1] !== line ? datesOf(units[i]).dates : []; return dates.length === 1 && dates[0].valid && now.length === 1 && now[0].year && now[0].valid ? [{ i, day: dates[0], now: now[0] }] : []; });
  const places = new Map();
  units.forEach((u, i) => { if (places.has(u)) places.get(u).push(i); else places.set(u, [i]); });
  const low = new Map(), boldLines = new Set(raw.bold), bold = new Set(from.flatMap((n, i) => (boldLines.has(n) ? [i] : []))), [lone, weak] = loneDates(units, heads, bold), titles = new Map(), said = new Map(), also = new Map(), told = new Set();
  for (const [i, { name, title, list, over }] of boxedDates(units, from, heads, raw.blocks, lone, also, told)) if (over) { titles.set(i, over); low.set(i, over); } else if (!name) lone.set(i, null); else { lone.set(i, name[0]); said.set(i, name.map((j) => (list ? units[j].replace(/[.:;]+$/, "") : units[j])).join(list || name.every((j) => /\b(?:deadline|due|clos(?:es?|ing)|ends?|proposal submissions?)\W*$|^\W*(?:last day (?:for|to)|deadline for|notification of)\b/i.test(units[j])) || name.every((j) => /\bnotifications?\b/i.test(units[j])) ? "; " : ": ")); titles.set(i, title); }
  for (const [a, b, to] of raw.sides ?? []) {
    const last = from.lastIndexOf(b);
    if (lone.get(last + 1) === last && lone.get(last + 3) === last + 2) continue; // each day here has a name of its own over it, and this is the first of them
    // The next heading of the same kind, when it is not the name of a day, starts another part.
    const own = from.indexOf(a), called = new Set(lone.values()), stop = heads.has(own) ? units.findIndex((u, k) => k > own && from[k] > b && from[k] <= to && heads.get(k) <= heads.get(own) && !called.has(k) && wordy(u) && !datesIn(u)) : -1, end = stop < 0 ? to : from[stop] - 1;
    const all = lines.slice(a, b + 1), title = /^all\b/i.test(all[0]) ? all[0] : all.join(all.length < 3 ? ": " : ", "); if (wordy(title) && title.length < 160 && !all.some((l) => /[.!?]$/.test(l) || LIST_TITLE.test(l) || OPENS.test(l))) from.forEach((n, i) => { if (n > b && n <= end && lone.has(i) && !all.some((l) => said.get(i)?.includes(l)) && (!titles.get(i) || all.includes(titles.get(i)))) titles.set(i, title); }); }
  const marks = [...lone.keys()].filter((i) => i > 1 && [i - 1, i - 2].every((k) => !heads.has(k) && !datesIn(units[k]) && wordy(units[k])) && units[i - 2].length <= 40 && (i === 2 || heads.has(i - 3) || datesIn(units[i - 3]) || units[i - 3] === units[i - 2]));
  if (marks.length > 3 && !datesIn(units[marks[0] - 3] ?? "") && new Set(marks.map((i) => units[i - 2])).size < marks.length / 1.5) for (const i of marks) { lone.set(i, i - 1); titles.set(i, units[i - 2]); said.delete(i); }
  for (const { from: a, to: b, days } of inTable) {
    let i = from.findIndex((n) => n >= a);
    for (const { text, name } of days) { while (i < units.length && from[i] <= b && units[i] !== text) i++; if (from[i] <= b) { lone.set(i, -1); said.set(i, name); titles.set(i++, null); } }
  }
  const besides = new Set(lone.values()), notes = marked.filter((n) => heads.has(n.at) || EVERY.test(n.unit) || !(besides.has(n.at) || (ZONE_FIRST.test(n.unit) && datesIn(units[n.at - 1] ?? "") === 1))), over = new Map();
  for (const path of under) if ([LIST_TITLE, STEP_TITLE, DUE_TITLE].some((re) => re.test(path.at(-1)?.text ?? ""))) over.set(path.at(-1).text, (over.get(path.at(-1).text) ?? new Set()).add(path.at(-2)));
  const twice = new Set([...over].filter(([, up]) => up.size > 1 && !up.has(undefined)).map(([t]) => t));
  const names = (i) => isName(units[i] ?? "");
  const colons = [...lone.keys()].filter((i) => names(i - 1) && /:$/.test(units[i - 1])).length;
  // "2 August 2026" / "Paper Submission Deadline" / "The deadline has been extended from July 15 to 2 August 2026.": told again under the same name.
  units.forEach((u, i) => {
    const d = !lone.has(i) && /^\W*the (?:new |submission )?deadline (?:has been|was|is) (?:further )?(?:extended|moved|postponed|changed)\b/i.test(u) && datesOf(u).dates.at(-1), k = d && [i - 1, i - 2, i - 3].find((k) => datesIn(units[k] ?? ""));
    if (k >= 0 && lone.get(k) > k && lone.get(k) < i && same(firstDay(units[k]), d)) { lone.set(i, lone.get(k)); if (said.has(k)) said.set(i, said.get(k)); titles.set(i, titles.get(k)); }
  });
  // "8 January" / "The deadline will not be extended!" / "Abstract Submission Deadline"
  for (const [i, j] of lone) if (j > i && FIRM.test(units[j])) { const k = [j + 1, j + 2].find((n) => names(n)); if (k && units.slice(i + 1, k).every((u) => !datesIn(u))) { lone.set(i, k); said.delete(i); } }
  for (const [i, j] of lone) if (j === null && units[i] === units[i - 2] && (lone.get(i - 2) === i - 1 || (lone.get(i - 2) === null && names(i - 1) && !names(i - 3) && !names(i + 1)))) { lone.set(i - 2, i - 1); lone.set(i, i - 1); }
    else if (/:$/.test(units[i]) ? j < i && names(i + 1) : names(i - 1) && /(?::|\b(?:until|by))$/.test(units[i - 1]) && (j === null || (j > i && colons > 1))) { lone.set(i, /:$/.test(units[i]) ? i + 1 : i - 1); said.delete(i); }
  // "Abstract submission deadline" / "31 August 2026" / "7 September 2026 Extended!!"
  for (const i of lone.keys()) if (EXTENDED.test(units[i]) && lone.has(i - 1) && !EXTENDED.test(units[i - 1]) && names(i - 2) && (lone.get(i) === null || lone.get(i) === i - 2)) for (const k of [i - 1, i]) { lone.set(k, i - 2); said.delete(k); }
  // Two columns read as one: as many names as days, but two days stand together and the last name has none. Which goes with which is not told.
  for (let a = 0, b; a < units.length; a = b + 1) {
    const day = (k) => lone.has(k) && lone.get(k) !== -1 && !EXTENDED.test(units[k]), label = (k) => k < units.length && !datesIn(units[k]) && wordy(units[k]) && units[k].length <= 80 && !/[.!?]$/.test(units[k]);
    for (b = a; label(b) || day(b); b++);
    const all = [...Array(b - a).keys()].map((k) => a + k), days = all.filter(day), start = days[0] - 1, end = days.at(-1) + 1, run = all.filter((k) => k >= start && k <= end);
    if (days.length > 2 && start >= a && run.length === 2 * days.length && end < b && names(end) && heads.get(end) === heads.get(start) && run.some((k) => day(k) && day(k + 1)) && run.every((k, n) => !n || day(k) || day(k - 1) || k === run.at(-1))) for (const k of days) { lone.set(k, null); said.delete(k); }
  }
  // "Full paper | March 15, 2026" and under it, twice or more in one table, a second day: one line has two days, so neither is sure.
  const second = [...lone].filter(([i, j]) => j === null && !heads.has(i) && isLone(units[i]) && / \| /.test(units[i - 1] ?? "") && isLone(cells(units[i - 1]).at(-1)) && datesIn(units[i - 1]) === 1 && wordy(lineName(units[i - 1])) && (i + 1 >= units.length || heads.has(i + 1) || datesIn(units[i + 1]))).map(([i]) => i);
  if (second.length > 1) for (const i of second) { lone.set(i, -1); said.set(i, lineName(units[i - 1])); titles.delete(i); }
  // "Final camera-ready papers" / "(see the Paper Instructions):"
  for (const [i, j] of lone) if (j > 0 && !said.has(i) && /^\([^()]*\)\W*$/.test(units[j]) && wordy(units[j - 1]) && !datesIn(units[j - 1]) && units[j - 1].length <= 100 && !/[.!?:]$/.test(units[j - 1])) said.set(i, `${units[j - 1]} ${units[j]}`);
  const years = yearsOf(units, heads);
  // "February 2027" over "February 24: Papers due"
  units.forEach((u, i) => { const d = firstDay(u); if (!d || d.year || years.has(i)) return; const k = units.findLastIndex((x, j) => j < i && MONTH_YEAR.test(x)), m = k >= 0 && MONTH_YEAR.exec(units[k]); if (m && monthOf(m[1]) === d.month && (heads.has(k) || !heads.size) && i - k < 12) years.set(i, +m[2]); });
  for (const [line, text] of raw.struck ?? []) { const d = datesOf(text).dates, i = from.indexOf(line), now = i >= 0 && from[i + 1] !== line ? datesOf(units[i]).dates : []; if (d.length === 1 && d[0].year && d[0].valid && now.length === 1 && !now[0].year && order(now[0]) > order(d[0]) && !years.has(i)) years.set(i, d[0].year); }
  const bare = [...lone.keys()].filter((i) => !firstDay(units[i]).year), beside = bare.filter((i) => /^20\d\d$/.test(units[i + 1] ?? ""));
  if (beside.length > 1 && beside.length === bare.length) for (const i of beside) years.set(i, +units[i + 1]);
  for (const [i, j] of lone) if (j !== null && j >= 0) {
    // A name can run on in the next line, and "deadline2027" has the year of its date at its end.
    let name = said.get(i) ?? units[j];
    if (j > i && /(?:\b(?:and|or|of|for|the|with|&)|[,&])$/i.test(name) && isLone(units[i]) && !lone.has(j + 1) && !datesIn(units[j + 1] ?? "") && !heads.has(j + 1) && wordy(units[j + 1] ?? "")) name = `${name} ${units[j + 1]}`;
    if (/^\((?!.*(?:!|\b(?:may|will|is|are|can|must|subject)\b))[^()\d]{3,60}\)$/i.test(units[j + 1] ?? "") && !lone.has(j + 1) && wordy(units[j + 1]) && !name.includes(units[j + 1])) name = `${name} ${units[j + 1]}`;
    if (/^(?:time|venue|location|place|where)\b/i.test(name)) { lone.set(i, null); said.delete(i); continue; }
    const year = name.match(/\p{Ll}(20\d\d)$/u)?.[1], told = name.match(/\((20\d\d)\)\W*$/)?.[1];
    if (told && !firstDay(units[i]).year) years.set(i, +told);
    if (year && !firstDay(units[i]).year) { years.set(i, +year); name = name.slice(0, -4); }
    if (name !== units[j]) said.set(i, name);
  }
  // "Harbor Conference 2027", its day, "Deadline for full papers": what is due stands under the day.
  const cards = [...lone.keys()].filter((i) => isLone(units[i]) && lone.get(i) === i - 1 && !lone.has(i + 1) && !isLone(units[i + 2] ?? "") && !datesIn(units[i + 1] ?? "") && (FIXED.test(units[i + 1]) || ANSWER.test(units[i + 1])) && [FIXED, ANSWER, SEND].every((re) => !re.test(units[i - 1])));
  if (cards.length > 1) for (const i of cards) said.set(i, `${units[i - 1]}: ${units[i + 1]}`);
  // A second line in the cell beside a day is a second thing of that day, and no title of the rows below.
  const inCell = new Set();
  for (const [a, b, cell] of (raw.tables ?? []).flat()) {
    if (!(b > a && b - a < 4) || !cell || cell.length < 2) continue;
    const all = from.flatMap((n, i) => (n >= a && n <= b ? [i] : [])), [i, ...more] = all;
    if (i === undefined || !datesIn(units[i]) || lone.has(i) || more.some((k) => datesIn(units[k]) || heads.has(k))) continue;
    for (const k of more) inCell.add(k);
    const due = more.filter((k) => units[k].length <= 120 && !/[.!?]$/.test(units[k]) && (ANSWER.test(units[k]) || FIXED.test(units[k])) && !OPENS.test(units[k]));
    if (due.length && !/:\W*$/.test(lineName(units[i])) && !/:$/.test(units[i])) also.set(i, [...(also.get(i) ?? []), ...due.map((k) => units[k])]);
  }
  const groups = groupsOf(units, under, lone, said, raw.bold && bold, inCell);
  // A box without a title of its own, where the title of every box beside it is the one the page puts over it.
  const boxes = [...titles].filter(([, t]) => t), over1 = (i) => boxes.filter(([k]) => under[k] === under[i]);
  for (const [i, t] of titles) if (!t && groups[i] && lone.get(i) !== -1 && over1(i).length > 1 && over1(i).every(([k, u]) => u === groups[k])) titles.delete(i);
  // The first cell of the last row says nothing about the lines after the table.
  // A row of one cell in the table, "Research Track", is over the days of the rows after it.
  for (const rows of raw.tables ?? []) for (const [i, t] of titles) if (!t && lone.get(i) === -1 && groups[i] && from[i] >= rows[0][0] && from[i] <= rows.at(-1)[1] && units.some((u, k) => k < i && from[k] >= rows[0][0] && u === groups[i])) titles.set(i, groups[i]);
  for (const rows of raw.tables ?? []) { const last = from.findLastIndex((n) => n <= rows.at(-1)[1]), g = groups[last]; if (g && units.some((u, k) => k <= last && from[k] >= rows[1][0] && u === g)) for (let i = last + 1; groups[i] === g; i++) groups[i] = null; }
  const page = { ...raw, boldAt: raw.bold && bold, low, twice, names: titled, event: eventOf(raw), units, under, from, notes, dayFirst: ways.size === 1 ? [...ways][0] : null, lone, weak, titles, said, also, told, groups, years, places, zoned, struck, second: new Set(second.length > 1 ? second : []) };
  return Object.assign(page, { rows: rowsOf(page), called: new Map() });
}

const FILLER = /\b(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\b|\b(?:at|by|on|the|until|before|noon|midnight|end of (?:the )?day|anywhere on earth|(?:pacific|eastern|central|mountain|central european|UK|local) time|USA)\b|\b[ap]\.?m\b/gi;
const ZONE_WORD = new RegExp(`\\b(?:${[...Object.keys(ZONES), ...TWO_ZONES].join("|")})\\b`, "g");
// "All times are in Eastern Daylight Time" over "8:00 am \u2013 12:00 pm | Workshops" speaks of the sessions.
const ZONE_FIRST = /^\W*(?:AoE|anywhere on earth)\b(?:\W*\((?:AoE|anywhere on earth)\))?\s+[-\u2013|]\s+\p{Lu}/iu; // "AoE (Anywhere on Earth) - Submission Portal"
const HOURS = /^\W*\d\d?(?:[:.]\d\d)?\s?(?:[ap]\.?m\.?)?\s?(?:[-\u2013\u2014]|to)\s?\d\d?(?:[:.]\d\d|\s?[ap]\.?m\b)/i;
const deskHours = (units, at) => /\btimes?\b/i.test(units[at]) && !/\bdeadlines?\b/i.test(units[at]) && units.slice(Math.max(0, at - 9), at).some((u) => /\b(?:opening|desk|office) hours\b/i.test(u));
const overHours = (units, at) => !/\b(?:deadlines?|dates|due|submi\w+)\b/i.test(units[at]) && units.slice(at + 1, at + (/\b(?:schedule|programme?|sessions?|agenda)\b/i.test(units[at]) ? 12 : 5)).some((u) => HOURS.test(u));
const ZONE_YEAR = new RegExp(`${ZONE_WORD.source} 20\\d\\d`); // "MIT CET 2027" is a test, no time zone
const unfilled = (s) => s.replace(FILLER, " ").replace(ZONE_WORD, " ");
const STATE = /[([]\s*(?:(?:closed|extended|new|updated|passed|over|no|final|firm|hard|strict(?:ly)?|tentative|expected|provisional|TBC|AoE|time|deadline|(?:further )?extensions?|mandatory|optional|if applicable)\b[\s,;&]*(?:and\s)?)+!*[)\]]|\bEXTENDED(?: to)?\b|\bstep ?\d\d?\b|\s-{2,3}\s+to help\b[^|]*$/gi;
const DAY_END = /\b(?:23:59(?::59)?|24:00|11:59(?::59)?\s*[Pp]\.?[Mm]\b\.?)\s*\(?(?:\p{Lu}\p{L}{2,20} ?){1,2}\)?\s*$/u;
const FEE_HEAD = /\b(?:fees?|rates?|registration|early|late|regular|standard|advance|on-?site|prices?|bird)\b/i;
const pairsOf = (line) => {
  // "Category | Early fee until 14 April 2027 | Regular fee until 30 June 2027"
  const heads = line.split(/\s*\|\s*/), dated = heads.filter(datesIn);
  if (dated.length && heads.length > 2 && !datesIn(heads[0]) && !/[$\u20ac\u00a3]|\b(?:EUR|USD|GBP)\b/.test(line) && heads.slice(1).every((c) => FEE_HEAD.test(c) && !/\b(?:submission|notification|deadline)\b/i.test(c)) && dated.every((c) => wordy(restOf(c).replace(FILLER, " ")))) return heads.filter(Boolean);
  // "29 January 2027: Proposals 28 February 2027: Notification 28 May 2027: Final copies"
  const { dates } = datesOf(line);
  if (dates.length > 2 && !dates[0].index && !line.includes(" | ") && dates.every((d) => /^ ?: \p{L}/u.test(line.slice(d.index + d.text.length)))) return dates.map((d, k) => line.slice(d.index, dates[k + 1]?.index).trim());
  // "Opened 1 Feb 2027 Reduced fee until 30 Apr 2027 Closing 31 May 2027": a label before each day, and the last day ends the line.
  if (dates.length > 1 && !line.includes(" | ")) {
    const ends = [0, ...dates.map((d) => { const end = d.index + d.text.length; return end + /^[\s,(]*(?:(?:at )?\d\d?[:.]\d\d(?:\s?[ap]\.?m\.?)?)?\s*\(?(?:AoE|UTC|GMT|CES?T|[ECMP][SD]?T)?\)?\s*/i.exec(line.slice(end))[0].length; })];
    if (ends.at(-1) >= line.length && dates.every((d, k) => { const label = line.slice(ends[k], d.index); return /^\p{Lu}[\p{L}\d &\/'\u2019()-]{3,45}:?\s*(?:\p{L}+day,?\s*)?$/u.test(label) && /\p{L}{4}/u.test(label.replace(/\b(?:from|until|till|start(?:s|ing)?|begin(?:s|ning)?|ends?|ending|through|date|between|\p{L}+day)\b/giu, " ")); })) return dates.map((_, k) => line.slice(ends[k], ends[k + 1]).trim());
  }
  if (dates.length > 2 && !line.includes(" | ")) {
    const items = line.split(/ [-\u2013] (?=\p{Lu})/u), days = items.filter((t, k) => k && datesIn(t));
    if (days.length > 2 && days.every((t) => { const { dates: [d], rest } = datesOf(t); return datesIn(t) === 1 && d.index > 4 && d.index < 80 && wordy(rest.slice(0, d.index)) && !/\p{L}/u.test(t.slice(d.index + d.text.length)); })) return items.flatMap(unitsOf);
  }
  const all = line.split(/\s*\|\s*/), day = all.map(isLone);
  if (all.length > 1 && all.some(datesIn) && [(c) => /^[^:]{4,60}: \S/.test(c), (c) => datesIn(c) === 1 && wordy(restOf(c).replace(FILLER, " "))].some((is) => all.every(is))) return all;
  return all.length > 3 && all.length % 2 === 0 && all.every((c, n) => (day[n] ? day[n] !== day[n ^ 1] : wordy(c) && !datesIn(c))) && day.every((d, n) => d === day[n % 2]) ? all.flatMap((c, n) => (n % 2 ? [] : [`${c} | ${all[n + 1]}`])) : null;
};
const isLone = (u) => { const { dates, rest } = datesOf(u); return dates.length === 1 && !/\p{L}{2,}/u.test(unfilled(rest.replace(CITY_TIME, " ").replace(/^\W*(?:dates?\b|postponed to\b)/i, " ").replace(/\s\W*(?:now )?extended\W*$/i, " ").replace(STATE, " ").replace(DAY_END, " "))); };
const SAYS = /\b(?:is|are|was|were|has|have) (?:now |already |been )*(?:open|opened|closed|available|live|online)\b/i;
const BARE = /^\W*(?:deadlines?|event|milestone|activity|submissions?|registration|call for \w+)\W*$/i;
const COLUMN = /^\W*(?:events?|dates?|deadlines?|milestones?|activit(?:y|ies)|actions?|description|steps?|tasks?|when|what)\W*$/i;
const EVENT_DATES = /\b(?:conference|event|meeting|congress|symposium|workshop|school|exhibition)s? dates?\b|\bvenue\b|\blocation\b|\bplace\b/i;
const CHIP = /^0\d ?\p{Lu}/u;
const BUTTON = /^\W*(?:(?:submit|register|apply|upload|book)(?: (?:now|here|online|today|papers?|your \w+|an? \w+|(?:via|through|at|on) .{1,40}))?|(?:submission|registration|upload) (?:site|link|page|form|portal|system)|(?:learn|find out) more|(?:view|visit|download)(?: [\w&-]+){1,6}|(?:see|read) more|(?:view|see|show|convert)\b.{0,40}\b(?:local|your) time(?: ?zone)?|more (?:info\w*|details)|details|click here|add to (?:my |your |google )?calendar|(?:save|export) to calendar|\+? ?(?:ics|ical|google calendar))\W*$/i;
const FIRM = /\b(?:will not|won['\u2019]t|cannot|not) be (?:further )?extended\b/i;
const isName = (u) => u.replace(/\([^()]{40,}\)/g, "").length <= (/^\W*(?:last day|deadline) (?:to|for)\b/i.test(u) ? 180 : 120) && !FIRM.test(u) && !/^\W*(?:important|key) dates\b/i.test(u) && !BUTTON.test(u) && !CHIP.test(u) && !undated(u) && !(/[.!?]$/.test(u) && !/\betc\.$/.test(u) && (u.split(" ").length > 4 || /^(?:we|you|please|our)\b/i.test(u))) && !datesIn(u) && (kindOf(u) !== null || DUE.test(u) || HAPPENS.test(u) || /\b(?:deadlines?|starts?|begins?|opens?|ends?)\b|\bon or before$|^early[- ]?bird\W*$|^\W*calls? for (?:workshops|tutorials|posters|demos|proposals|contributions|participation|sessions|symposia)\W*$|^\W*announcement of (?:the )?accepted\b/i.test(u));
const isFiller = (u) => !/\p{L}{2,}/u.test(unfilled(u.replace(CITY_TIME, " ").replace(STATE, " ")));
const LIST_TITLE = /\b(?:deadlines|dates|timeline|schedule|calendar)\b/i;
const STEP = /\S.*\b(?:deadlines?|due|clos(?:es?|ed|ing)|notifications?|decisions?|submissions?|camera[- ]ready|ends?)\b|\b(?:notifications?|decisions?|camera[- ]ready)\b.*\S/i;
function loneDates(units, heads, bold = new Set()) {
  const near = (i, step, tell) => {
    let close = true;
    for (let j = i + step, n = 0; n < 3 && j >= 0 && j < units.length && !datesIn(units[j]); j += step, n++) {
      if (step > 0 && heads.has(j) && !heads.has(i)) return null;
      if (isName(units[j])) return tell ? close : j;
      if (!isFiller(units[j])) { close = false; if (units[j].length > 40) return null; }
    }
    return null;
  };
  const list = [...units.keys()].filter((i) => isLone(units[i])).map((i) => ({ i, before: near(i, -1), after: near(i, 1) }));
  const names = new Map(), chains = [];
  for (let from = 0, to; from < list.length; from = to) {
    for (to = from + 1; to < list.length && list[to].before !== null && list[to].before === list[to - 1].after;) to++;
    const chain = list.slice(from, to), first = chain[0], last = chain.at(-1);
    const title = heads.has(first.before) && first.after !== null && !(heads.get(first.after) <= heads.get(first.before)) && (chain.length === 1 || !heads.has(chain[1].before));
    const way = first.before === null || title ? "after" : last.after === null ? "before"
      : near(first.i, -1, true) === near(last.i, 1, true) ? null : near(last.i, 1, true) ? "after" : "before";
    chains.push({ chain, way });
  }
  const headed = (from, to) => { for (let j = from + 1; j <= to; j++) if (heads.has(j)) return true; return false; };
  const plain = (j) => j >= 0 && j < units.length && !heads.has(j) && !datesIn(units[j]);
  for (let from = 0, to; from < chains.length; from = to) {
    for (to = from + 1; to < chains.length && !headed(chains[to - 1].chain.at(-1).i, chains[to].chain[0].i); to++);
    const part = chains.slice(from, to);
    if (new Set(part.map((c) => c.way).filter(Boolean)).size < 2) continue;
    const over = plain(part[0].chain[0].i - 1), below = plain(part.at(-1).chain.at(-1).i + 1);
    for (const c of part) c.way = over === below ? "none" : below ? "after" : "before";
  }
  for (const { chain, way } of chains) if (way === "none") for (const d of chain) names.set(d.i, null); else for (const d of chain) names.set(d.i, way ? d[way] : null);
  const look = (j) => heads.get(j) ?? 0, dated = (j) => datesIn(units[j]) > 0, lines = (a, b) => [...Array(Math.max(0, b - a - 1)).keys()].map((k) => a + 1 + k);
  const named = (j) => !heads.has(j) && isName(units[j]) && !/[.!?]$/.test(units[j]);
  // The name between two dates. -1: another list starts here, -2: under the title of a section.
  const between = (a, b) => {
    const all = lines(a, b), titles = all.filter((j) => heads.has(j)), [j = null] = titles.length ? titles.filter((h) => isName(units[h])) : all.filter((h) => isName(units[h]));
    if (titles.length === 1 && !isName(units[titles[0]]) && all.some((h) => h > titles[0] && named(h)) && !all.some((h) => h < titles[0] && named(h))) return -2;
    return !all.length || all.length > 5 || all.some(dated) || titles.length > 1 || (titles.length && (LIST_TITLE.test(units[titles[0]]) || COLUMN.test(units[titles[0] + 1]) || all.some((h) => h < titles[0] && isName(units[h])))) ? -1 : j;
  };
  const open = (j) => undated(units[j]);
  const hinted = (j) => { const { dates, rest } = datesOf(units[j]); return dates.length > 0 && !heads.has(j) && units[j].length <= 60 && !units[j].includes(" | ") && !isName(rest.replace(/\([^()]*\)/g, " ").trim()); };
  const rows = [...units.keys()].filter((j) => names.has(j) || ((heads.has(j) ? units[j].length < 20 && UNSET.test(units[j]) : open(j)) && kindOf(units[j]) === null) || hinted(j));
  const titled = (i) => { if (heads.has(i - 1) && !isName(units[i - 1])) return true; if (i > 1 && dated(i - 1) && !isLone(units[i - 1]) && isLone(units[i - 2]) && !heads.has(i - 1)) return titled(i - 2); for (let j = i - 1; j >= 0 && j >= i - 3 && !dated(j) && !open(j) && !open(i); j--) { if (LIST_TITLE.test(units[j])) return !EVENT_DATES.test(units[j]); if (heads.has(j) || isName(units[j])) return false; } return false; };
  const turnsBack = (a, b) => { const [x, y] = [a, b].map((k) => firstDay(units[k])); return !!x?.year && x.year === y?.year && (x.month - y.month || x.day - y.day) > 0; };
  const isHour = (u) => isFiller(u.replace(/\d|\b(?:AoE|(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day)\b/g, " "));
  const solo = new Set(list.map((d) => d.i));
  for (let from = 0, to, part = false; from < rows.length; from = to) {
    const inner = [], cutOver = part;
    part = false;
    for (to = from + 1; to < rows.length; to++) { const j = between(rows[to - 1], rows[to]); if (j < 0 && j !== null) { part = j === -2; break; } inner.push(j); }
    const run = rows.slice(from, to), last = run.at(-1), found = inner.filter((j) => j !== null), gaps = run.slice(1).map((i, k) => lines(run[k], i));
    if (!found.length || !run.some((i) => isLone(units[i]))) continue;
    for (const i of run) solo.delete(i);
    const style = look(found[0]), same = found.every((j) => look(j) === style);
    let top = null, bare = null, odd = gaps.some((g) => g.some((j) => heads.has(j)) && g.some(named)), inside = odd || gaps.some((g) => g.filter(named).length > 1);
    for (let j = run[0] - 1; j >= 0 && j >= run[0] - 3 && !dated(j) && !open(j) && !LIST_TITLE.test(units[j]); j--) {
      if (isName(units[j]) && look(j) === style) { if (j && dated(j - 1) && !isName(restOf(units[j - 1]).trim())) odd = true; else if (!style && j === run[0] - 1 && /^(?:submissions?|registration|call for [\w ]+):?$/i.test(units[j])) bare = j; else if (!COLUMN.test(units[j - 1] ?? "") && (SAYS.test(units[j]) || (!style && BARE.test(units[j]))) && !(j === run[0] - 1 && LIST_TITLE.test(units[j - 1] ?? "") && !EVENT_DATES.test(units[j - 1]) && (last + 1 >= units.length || heads.has(last + 1)))) odd = true; else top = j; break; }
      if (style && named(j)) odd = inside = true;
      if (heads.has(j) ? style && (look(j) === style || isName(units[j])) : !style && units[j].length <= 40 && !isHour(units[j])) odd = true;
      if (heads.has(j)) break;
    }
    const next = [last + 1, last + 2, last + 3].filter((j) => j < units.length), stop = next.find((j) => dated(j)) ?? units.length;
    const e = next.find((j, k) => j < stop && (heads.has(j) || (isName(units[j]) && next.slice(0, k).every((h) => isFiller(units[h].replace(/\d/g, " ")))))) ?? units.length, below = e < units.length && !dated(e) && look(e) === style, end = below && isName(units[e]);
    const plainName = (j, more) => more === undefined && look(j) === style && wordy(units[j] ?? "") && units[j].length <= 90 && !/[.!?]$/.test(units[j]) && !BUTTON.test(units[j]) && !isHour(units[j]) ? j : null;
    const at = (k) => inner[k] ?? plainName(...gaps[k]), full = gaps.every((_, k) => at(k) !== null), over = units[run[0] - 1] ?? "";
    if (bare !== null) { if (full && found.length && (last + 1 === units.length || heads.has(last + 1))) top = bare; else odd = true; }
    const t = next.find((j) => !isHour(units[j])) ?? units.length, tail = units[t] ?? "", loose = (part || cutOver) && !heads.has(t) && !end && /\p{L}{2}/u.test(tail) && tail.length <= 80 && !(/[.!?]$/.test(tail) && tail.split(" ").length > 4) && !dated(t);
    const tailName = full && gaps.every((g) => g.length === 1) && (heads.has(last + 2) || last + 2 >= units.length) ? plainName(last + 1) : null;
    const first = same && top !== null && !inside && !loose && (tailName === null || STEP.test(units[top])) && (!end || (style > 0 && top === run[0] - 1 && found.length === inner.length && !(top && open(top - 1)))), after = same && top === null && !odd && isLone(units[run[0]]) && (titled(run[0]) || (full && /[.!?:]$/.test(over) && over.split(" ").length > 4)) && !turnsBack(run[0], run[1]) && (style ? below : end || tailName !== null);
    // "<b>Last Date for Abstract</b><br>20 January 2027": all names are bold and no day is. The bold line before the first day, or after the last one, tells the way.
    if (!first && !after && top === null && run.length > 2 && titled(run[0]) && run.every((i) => bold.has(i)) && gaps.every((g) => g.length === 1 && !bold.has(g[0]) && !heads.has(g[0])) && plain(last + 1) && !bold.has(last + 1) && wordy(units[last + 1]) && units[last + 1].length <= 90) { run.forEach((i) => names.set(i, i + 1)); continue; }
    const strong = (j) => bold.has(j) && !heads.has(j) && !dated(j) && !open(j) && wordy(units[j]) && units[j].length <= 90 && !/[.!?]$/.test(units[j]) && !BUTTON.test(units[j]) && !LIST_TITLE.test(units[j]), [up, down] = [run[0] - 1, last + 1].map(strong);
    if (!first && !after && up !== down && run.length > 2 && !run.some((i) => bold.has(i)) && gaps.every((g) => g.length === 1 && strong(g[0]))) { run.forEach((i) => names.set(i, up ? i - 1 : i + 1)); continue; }
    run.forEach((i, k) => names.set(i, first ? (k ? at(k - 1) : top) : after ? (k < inner.length ? at(k) : end ? e : tailName) : null));
  }
  for (const i of solo) {
    const j = names.get(i) ?? null;
    if (j === null) continue;
    const up = [i - 1, i - 2, i - 3].find((k) => k < 0 || dated(k) || heads.has(k) || LIST_TITLE.test(units[k]) || isName(units[k])) ?? -1;
    const under = [i + 1, i + 2].find((k) => k < units.length && !isFiller(units[k].replace(/\d/g, " ")));
    const both = j < i ? heads.has(j) && !heads.has(i) && heads.get(under) > heads.get(j) : up >= 0 && isName(units[up]) && !LIST_TITLE.test(units[up]);
    const q = [i + 1, i + 2, i + 3].find((k) => k < units.length && !isHour(units[k]));
    const loose = j < i && (SAYS.test(units[j]) || (!heads.has(j) && BARE.test(units[j])) || (!heads.has(j) && q !== undefined && isName(units[q]) && (heads.has(q + 1) || ![q + 1, q + 2].some((k) => k < units.length && (dated(k) || open(k))))) || lines(j, i).some((k) => !isFiller(units[k]) && units[k].length <= 40 && !/[.!?]$/.test(units[k])));
    if (both || loose || (j > i ? !titled(i) : j > 0 && open(j - 1))) names.set(i, null);
  }
  const days = [...heads.keys()].filter((h) => isLone(units[h]) && names.get(h) === null && !heads.has(h + 1) && isName(units[h + 1] ?? ""));
  let top = days[0];
  while (top > 0 && !(heads.get(top) < heads.get(days[0]))) top--;
  if (days.length > 1 && heads.has(top + 1)) for (const h of days) names.set(h, h + 1);
  // Two names stand over the first of these headings, so the plain line under a day, not the one over it, is its name.
  const lit = [...heads.keys()].filter((h) => isLone(units[h])), [h0] = lit;
  if (lit.length > 1 && lit.every((h) => plain(h + 1) && wordy(units[h + 1]) && units[h + 1].length <= 90 && !/[.!?:]$/.test(units[h + 1])) && [h0 - 1, h0 - 2].every((k) => plain(k) && isName(units[k])) && !/^\W*(?:submit|register|read|learn|download|view|see|book|apply|sign|click|contact)\b/i.test(units[lit.at(-1) + 1]) && lit.some((h) => names.get(h) === h - 1)) for (const h of lit) names.set(h, h + 1);
  const weak = new Map();
  for (const i of rows) if (!isLone(units[i])) { if (names.has(i) && dated(i) && !inSentence(units[i])) weak.set(i, names.get(i)); names.delete(i); }
  return [names, weak];
}
const MONTH_YEAR = new RegExp(`^\\W*(${MONTH})\\W+(20\\d\\d)\\W*$`, "i");
const monthly = (t) => new RegExp(`\\b${MONTH}\\W+20\\d\\d\\b`, "i").test(t);
function tableDates(tables = []) {
  const out = [], isDay = (c) => datesIn(c) === 1 && isLone(c);
  for (const rows of tables) rows.forEach(([from, to, cells, part], r) => {
    const at = [...cells.keys()].filter((c) => isDay(cells[c]) && !part[c]);
    if (at.length < (rows.slice(0, r).some((x) => x[2].filter(isDay).length > 1) ? 1 : 2) || cells.some((c, k) => datesIn(c) && !part[k] && !at.includes(k))) return;
    const heads = rows.slice(0, r).filter(([, , row], k) => !k || !row[0] || rows[k - 1][2].some(isDay)).reverse();
    const over = (c) => heads.map((row) => row[2][c] ?? "").find((t) => wordy(t) && !datesIn(t) && !undated(t) && !monthly(t) && !/^\(.*\)$/.test(t)), row = (c) => { const k = [...Array(c).keys()].findLast((k) => k && wordy(cells[k]) && !at.includes(k) && !wordy(rows[0][2][k])); return k > at[0] ? cells[k] : [cells[0], ...cells.slice(1).filter(wordy)].slice(0, at[0]).filter((t, k, all) => all.indexOf(t) === k && !monthly(t)).join(", "); };
    const names = at.map((c) => (part[c + 1] ? "" : over(c)));
    if (names.every((t, k) => (wordy(t) && t.length <= 80) || (part[at[k] + 1] && wordy(row(at[k])))) && new Set(names).size === names.length) out.push({ from, to, days: at.map((c, k) => ({ text: cells[c], name: [row(c), names[k]].filter(Boolean).join(": ") })) });
  });
  return out;
}
const ALSO_DUE = /\b(?:deadline|due|required(?=\.?$)|submit|this date|authors? will be notified)\b(?!.*\bsubmissions?$)/i;
function boxedDates(units, from, heads, blocks, lone, also, told) {
  const out = new Map(), at = new Map(), dated = (j) => datesIn(units[j] ?? "") > 0;
  from.forEach((line, j) => { if (at.has(line)) at.get(line).push(j); else at.set(line, [j]); });
  // A list of one line, "April 30, 2027", is no box with the line over it: that can be the name of the day before.
  const boxes = (blocks || []).filter(([a, b, list]) => !(list && b - a === 1)).map(([a, b]) => [...Array(b - a + 1).keys()].flatMap((n) => at.get(a + n) || [])).sort((x, y) => x.length - y.length);
  const text = (u) => /\p{L}{2}/u.test(u) && !isFiller(u.replace(/\d/g, " ")) && !BUTTON.test(u) && !MARK.test(u) && !LIST_TITLE.test(u) && !CHIP.test(u);
  const inBox = new Map();
  for (const all of boxes) {
    const n = isLone(units[all[0]] ?? "") ? all.findIndex((j, k) => k > 0 && /[.!?]$/.test(units[j])) : -1, box = n < 2 ? all : all.slice(0, n), [i, second] = box.filter(dated);
    if (i === undefined || second !== undefined || (out.has(i) && !out.get(i).bare) || !isLone(units[i])) continue;
    const rest = box.filter((j) => j !== i && text(units[j]));
    if (!rest.length) continue;
    const names = rest.filter((j) => isName(units[j]) && !(PHASE.test(units[j]) && FIXED.test(units[j + 1] ?? ""))), name = names.length ? names : rest.length === 1 && units[rest[0]].length <= 160 ? rest : [], bare = name.length === 1 && !ownWords(units[name[0]]).length;
    if (name.length && name.every((j) => j < i) && !ownWords(units[name.at(-1)]).length) name.splice(0, name.length - 1, ...rest.filter((j) => j < name.at(-1) && units[j].length <= 80 && !/[.?]$/.test(units[j])));
    if (!name.length || name.length > 3 || (name.length > 2 && name.at(-1) > i && !name.every((j) => STEP.test(units[j]))) || rest.length > 3 || rest.some((j) => undated(units[j]))) continue;
    if (out.has(i) && name.length < 2) continue;
    const aside = rest.filter((j) => j > i && !name.includes(j) && SEND.test(units[j]) + ALSO.test(units[j]) && !/[.!?]$/.test(units[j]) && units[j].length <= 120).map((j) => units[j]);
    if (aside.length && name.some((j) => j > i)) also.set(i, aside);
    out.set(i, { name, title: null, first: box[0], bare: bare && name.length < 2, list: name.length > 2 && name[0] > i });
    for (const j of box) inBox.set(j, i);
  }
  const alike = new Map();
  for (const box of boxes) {
    const [i, second] = box.filter(dated), name = box.filter((j) => j !== i && text(units[j])), key = [name.length, i - box[0]].join();
    if (second === undefined && lone.get(i) === null && !out.has(i) && name.length > 1 && name.length < 4) alike.set(key, [...(alike.get(key) ?? []), [i, { name, title: null, first: box[0] }]]);
  }
  for (const group of alike.values()) if (group.length > 2) for (const [i, d] of group) { out.set(i, d); if (units.slice(0, i).some((u) => DUE_BELOW.test(u))) told.add(i); }
  const listed = new Set(), named = (j) => !heads.has(j) && text(units[j]) && !undated(units[j]) && units[j].length <= 90 && (!/[.!?]$/.test(units[j]) || /^last day to\b[^.!?]*\.$/i.test(units[j]));
  const give = (i, name) => { out.set(i, { name, list: true, title: null, first: i }); for (const j of name) listed.add(j); };
  const taken = new Map([...lone].map(([k, j]) => [j, k]));
  for (const [a, b, list] of blocks || []) {
    const i = at.get(a)?.at(-1), all = [...Array(b - a).keys()].flatMap((n) => at.get(a + n + 1) || []), name = all.filter((j) => !dated(j) && !/^note\b/i.test(units[j]));
    if (list && name.length && lone.has(i) && !all.some((j) => lone.has(j)) && name.every((j) => named(j) && (taken.get(j) ?? i) === i) && (listed.has(i - 1) || !(isName(units[i - 1] ?? "") || (name.length === 1 && !heads.has(i - 1) && named(i - 1))) || LIST_TITLE.test(units[i - 1]) || (name.length > 1 && name.every((j) => /^last day to\b/i.test(units[j]))))) give(i, name);
  }
  const under = (j, is) => { const all = []; while (units[++j] !== undefined && !heads.has(j) && !lone.has(j) && !undated(units[j]) && is(j)) all.push(j); return all; };
  for (const [i, first] of lone) {
    const own = out.get(i)?.name ?? [first];
    if (own.length === 1 && own[0] === i + 1 && from[i + 1] === from[i] + 1) {
      const more = under(i, () => true);
      if (PHASE.test(units[i + 1]) && FIXED.test(units[more[1]] ?? "")) { lone.set(i, more[1]); continue; }
      if (!OPENS.test(units[i + 1]) && more.some((k) => /\bauthors? will be (?:notified|informed)\b(?!.*\b(?:by|after)\b)/i.test(units[k]))) told.add(i);
      const last = more.length < 4 && lone.has(more.at(-1) + 1), second = (u) => ALSO_DUE.test(u) || (last && SEND.test(u) && !SHOWN.test(u) && !HAPPENING.test(u) && !OPENS.test(u) && u.length <= 90 && !/[.!?]$/.test(u));
      also.set(i, more.filter((k) => k > i + 1 && !dated(k) && second(units[k]) && !BUTTON.test(units[k])).map((k) => units[k]));
    }
    // The line under the day may name a second thing due: "Presenter registration and camera-ready paper upload."
    if (own.every((j) => j !== null && j < i) && from[i + 1] === from[i] + 1 && !heads.has(i + 1) && !dated(i + 1) && units[i + 1].length <= 120 && /\band\b/.test(units[i + 1]) && SEND.test(units[i + 1]) && boxes.some((box) => [...own, i, i + 1].every((j) => box.includes(j)) && box.filter(dated).length === 1)) also.set(i, [units[i + 1]]);
    if (out.has(i)) continue;
    const chain = [];
    if (dated(i - 1) ? !isLone(units[i - 1]) : !isName(units[i - 1] ?? "")) for (let j = i, name; lone.get(j) === null && !out.has(j) && (name = under(j, (k) => (FIXED.test(units[k]) || /\bdue ?[\u2013\u2014-]/.test(units[k])) && !/\d/.test(units[k]))).length; j = name.at(-1) + 1) chain.push([j, name]);
    if (chain.length > 1 || chain[0]?.[1].length > 1) for (const [j, name] of chain) give(j, name);
  }
  for (const [i, d] of [...out].sort((a, b) => a[0] - b[0])) {
    const j = d.first - 1, u = units[j] ?? "";
    if (d.list) continue;
    if (inBox.has(j)) d.title = out.get(inBox.get(j)).title;
    else if (j >= 0 && !heads.has(j) && !dated(j) && u.length <= 80 && wordy(u) && !/[.!?]$|\b(?:opens?|closed)\b/i.test(u) && !undated(u) && !SOON.test(u) && !undated(units[j - 1] ?? "") && text(u) && (boxes.find((box) => box.includes(j)) ?? [d.first]).includes(d.first) && !(d.name[0] > i && inBox.has(j - 1) && STEP.test(u))) d.title = u.replace(/:$/, "");
  }
  // Cards of two lines, "Deadline: 10 January 2027" and below it whose. Between a heading and a place, "1 - 3 September 2027" is the time of what the heading names.
  const period = (u) => datesIn(u) > 1 && /^\W*(?:[-\u2013\u2014]|to)\W*$/i.test(restOf(u));
  const cards = boxes.filter(([i, j, more]) => more === undefined && dated(i) && !(heads.has(i - 1) && period(units[i])) && !dated(j) && !lone.has(i) && !ownWords(lineName(units[i])).length && units[j] && text(units[j]) && units[j].length <= 120 && !/[.!?]$/.test(units[j]) && !heads.has(j) && !FIXED.test(units[j]) && !findZones(units[j]).zones.length);
  if (new Set(cards.map(([, j]) => units[j])).size > 1) for (const [i, j] of cards) if (!out.has(i)) out.set(i, { over: units[j] });
  for (const box of boxes) {
    const [i, more] = box.filter(dated), [h] = box.filter((j) => heads.has(j));
    if (more === undefined && h > i && !out.has(i) && !lone.has(i) && !ownWords(lineName(units[i])).length) out.set(i, { over: units[h] });
  }
  // One label under several days, each with a heading of its own below it: the heading is the name.
  const labels = new Map(), title = (j) => heads.has(j) && !heads.has(j - 1) && text(units[j]) && units[j].length <= 90 && boxes.some((box) => [j - 2, j - 1, j].every((k) => box.includes(k)) && box.filter(dated).length === 1);
  for (const [i, first] of lone) { const own = out.get(i)?.name ?? [first]; if (own.length === 1 && own[0] === i + 1 ) labels.set(units[i + 1], [...(labels.get(units[i + 1]) ?? []), i]); }
  for (const days of labels.values()) if (days.length > 1 && days.every((i) => title(i + 2)) && new Set(days.map((i) => units[i + 2])).size === days.length) for (const i of days) out.set(i, { ...(out.get(i) ?? { title: null }), name: [i + 2] });
  // "Abstracts close. Early-bird registration ends." under one day are two things due.
  const step = (j) => !dated(j) && (!heads.has(j) || /^\u2022/.test(units[j])) && units[j]?.split(" ").length < 10 && (FIXED.test(units[j]) || LIMIT.test(units[j]));
  const two = (js) => js.length > 1 && js.length < 4 && js.every((j) => j !== null && !dated(j) && /\.$/.test(units[j])) && js.some((j) => FIXED.test(units[j])) && js.some((j) => OPENS.test(units[j]) && !FIXED.test(units[j]));
  for (const [i, first] of lone) {
    let own = out.get(i)?.name ?? [first];
    const up = out.get(i - 1)?.name ?? [lone.get(i - 1)];
    if (own.length === 1 && own[0] === i + 1 && monthly(units[i + 1]) && lone.has(i - 1) && up.every((j) => j !== null && j >= 0 && j < i - 1)) {
      // "Submission Deadline", two days, "Notification of Acceptance April 2027": the last line has a month of its own.
      out.set(i, { title: null, ...out.get(i - 1), name: up });
    } else if (two(own) || (own[0] === null && heads.has(i) && lone.has(under(i, () => true).at(-1) + 1) && two(under(i, () => true)) && (own = under(i, () => true)))) {
      // "Submission deadline for workshops." and "Call for posters opens." under one day: only the first is due.
      also.set(i, own.filter((j) => !FIXED.test(units[j])).map((j) => units[j]));
      out.set(i, { title: null, ...out.get(i), name: own.filter((j) => FIXED.test(units[j])) });
    } else if (own.length === 1 && own[0] === null && !dated(i - 1) && /\p{L}.*\b(?:by|before|until|no later than)\W*$/iu.test(units[i - 1] ?? "") && units[i - 1].length <= 250) {
      out.set(i, { name: [i - 1], title: null, first: i - 1 });
    } else if (own.length === 1 && own[0] > i && step(own[0])) {
      const all = [], dot = /^\u2022/.test(units[own[0]]); for (let k = i + 1; dot ? /^\u2022/.test(units[k]) : from[k] === from[own[0]]; k++) all.push(k);
      if (all.length > 1 && all.length < 4 && all.includes(own[0]) && all.every(step)) out.set(i, { title: null, ...out.get(i), name: all, list: true });
    } else if (own.length === 1 && own[0] === null && from[i - 1] !== from[i] && from[i + 1] === from[i] && from[i + 3] !== from[i] && !dated(i + 1) && !/^(?:after|then|from|since|until|before|thereafter)\b/i.test(units[i + 1]) && wordy(units[i + 1]) && units[i + 1].length <= 160) {
      // "15 January 2027. Deadline for all proposals."
      out.set(i, { name: [i + 1], title: null, first: i });
    } else if (own.length === 1 && own[0] === null && /^\W*(?:before|until|till|up to)\b/i.test(units[i])) {
      let k = i - 1; while (k > i - 4 && k >= 0 && (dated(k) || monthly(units[k]))) k--;
      if (k > i - 4 && k >= 0 && /\b(?:early|regular|standard|late|regist\w+|submi\w+|abstracts?|papers?)\b/i.test(units[k]) && units[k].length <= 80 && !/[.!?:]$/.test(units[k])) out.set(i, { name: [k], title: null, first: k });
    }
  }
  for (const [i, j] of lone) if (j !== null && j < i && !out.has(i) && boxes.some((box) => box.length > 1 && box.includes(j) && !box.includes(i))) lone.set(i, null);
  return out;
}
const nameAt = (page, i) => (page.lone.has(i) ? page.said.get(i) ?? page.units[page.lone.get(i)] ?? null : undefined);
const saying = (page, i) => (nameAt(page, i) ? `${nameAt(page, i)}: ${page.units[i]}` : page.units[i]);
const sayings = (page, i) => (page.said.get(i)?.includes("; ") ? page.said.get(i).split("; ").map((name) => `${name}: ${page.units[i]}`) : [saying(page, i)]);

const UNSET = /\bto be (?:announced|confirmed|determined)\b|\bTB[ACD]\b/i;
const NO_DAY = new RegExp(`[:|\\u2013-]\\s*(?:TB[ACD]|to be \\w+)[\\s.)]*$`, "i");
const NO_DAY_FIRST = new RegExp(`^(?:(?:${MONTH})\\b\\.?\\s*(?:\\([^)]*)?)?(?:TB[ACD]|to be (?:announced|confirmed|determined))\\b`, "i");
const NO_DATE_YET = new RegExp(`^(?:open|closed|rolling(?: basis)?|ongoing|passed|coming soon|to follow|n/a|soon|(?:(?:early|mid|late|end of|beginning of)[ -]?)?(?:${MONTH}\\.?(?: ?[/\u2013-] ?${MONTH}\\.?)?|spring|summer|autumn|fall|winter|q[1-4])(?: 20\\d\\d)?(?: \\([a-z]{1,12}\\))?)[.!]?$`, "i");
const PART = "(?:(?:early|mid|late|end|beginning)(?: of)?[ -]*)?", MONTH_ONLY = new RegExp(`^${PART}${MONTH}\\.? 20\\d\\d:\\s|(?::|\\bcall for \\w+)\\s*${PART}${MONTH}\\.? 20\\d\\d(?:\\s*\\([^()]*\\))?$`, "i");
const undated = (u) => UNSET.test(u) || unset(u) || (u.length < 60 && NO_DATE_YET.test(u.trim()));
const unset = (u) => NO_DAY_FIRST.test(u) || MONTH_ONLY.test(u) || (UNSET.test(noted(u)) && NO_DAY.test(noted(u).trim()));
const entry = (u) => UNSET.test(u) && !unset(u) && !/\btracks?\b|\b(?:papers|workshops|tutorials|sessions|posters|demos)\s*$/i.test(noted(u).trim()) && (kindIn(u) !== null || /\bdeadlines?\b/i.test(noted(u)));

const ALL_DATES = /(?<!\bnot )\ball (?:[\w-]+ ){0,3}(?:dates|deadlines) (?:[\w-]+ )?(?:are|fall|refer to) (?:in |to )?(?:the year )?(20\d\d)\b/i;
const order = (d) => d.month * 100 + d.day;
const YEAR_LINE = /^(20\d\d):?$/;
function yearsOf(units, heads) {
  const out = new Map();
  const yearAt = (n) => Number(YEAR_LINE.exec(units[n] || "")?.[1]) || null;
  for (let n = 0; n < units.length; n++) {
    if (!yearAt(n) || datesIn(units[n - 1] || "")) continue;
    const found = [], said = new Map();
    let year = yearAt(n), years = 1, month = 0, i = n + 1, sound = true;
    const once = (line) => { if ((said.get(line) ?? year) !== year) sound = false; said.set(line, year); };
    const beside = (k) => heads.has(n) && [k - 1, k + 1].some((m) => m > n && m < units.length && !yearAt(m) && (isLone(units[m]) || undated(units[m])));
    for (; i < units.length && (!heads.has(i) || yearAt(i)); i++) {
      const next = yearAt(i), { dates } = datesOf(units[i]);
      if (next) { if (next !== year + 1 || !month) sound = false; [year, month] = [next, 0]; years++; continue; }
      if (!dates.length && !unset(units[i])) { if (undated(units[i])) continue; if (!beside(i)) break; once(units[i]); continue; }
      if (!dates.length) continue;
      if (dates.some((d) => d.year) || dates[0].month < month || dates.at(-1).month < dates[0].month) sound = false;
      month = dates.at(-1).month;
      const { rest } = datesOf(units[i]);
      if (!isLone(units[i]) || !heads.has(n)) once([kindOf(rest), ...ownWords(rest).sort()].join(" "));
      found.push([i, year]);
    }
    if (sound && years > 1 && month) for (const [k, y] of found) out.set(k, y);
    n = i - 1;
  }
  const bare = (i) => { const { dates } = datesOf(units[i]); return dates.length > 0 && !dates.some((d) => d.year); };
  for (const n of heads.keys()) {
    const year = Number(/\b(?:dates|deadlines|timeline|calendar)\b.* in (20\d\d)\W*$/i.exec(units[n])?.[1]), part = [];
    for (let i = n + 1; year && i < units.length && !heads.has(i); i++) part.push(i);
    if (part.every((i) => datesOf(units[i]).dates.every((d) => !d.year || d.year === year))) for (const i of part) if (bare(i)) out.set(i, year);
  }
  // "Important dates (2027)" over days that all come before the event in that year.
  for (const n of heads.keys()) {
    const year = Number(/^\W*(?:(?:important|key|main) )?(?:dates|deadlines|timeline)\W*(20\d\d)\W*$/i.exec(units[n])?.[1]), part = [];
    for (let i = n + 1; year && i < units.length && !(heads.get(i) <= heads.get(n)); i++) if (datesIn(units[i])) part.push(i);
    const event = year && units.slice(0, n).flatMap((u) => datesOf(u).dates).find((d) => d.year === year && d.valid), days = part.filter(bare);
    if (event && days.length > 2 && part.every((i) => datesOf(units[i]).dates.every((d) => (d.year ? d.year === year : order(d) < order(event))))) for (const i of days) if (!out.has(i)) out.set(i, year);
  }
  // "Submission deadline: 15 May 2027" / "Authors notified: 7 June", and the event in September 2027: the list goes on in the same year.
  out.by = new Map();
  const full = units.flatMap((u) => datesOf(u).dates.filter((d) => d.year && d.valid)), step = (u) => listed(u) && (kindOf(restOf(u)) !== null || /\bdeadline\b/i.test(u));
  for (let i = 1, k; i < units.length; i++) {
    if (!bare(i) || out.has(i) || !step(units[i]) || datesOf(units[i]).dates.length !== 1) continue;
    for (k = i - 1; k > i - 3 && k >= 0 && !datesIn(units[k]) && LIST_TITLE.test(units[k]); k--);
    if (k < 0 || !datesIn(units[k]) || !step(units[k])) continue;
    const a = firstDay(units[k]), y = a.year ?? (out.by.has(k) ? out.get(k) : null), days = y ? (dayOf({ ...firstDay(units[i]), year: y }) - dayOf({ ...a, year: y })) / 864e5 : 0;
    if (days > 0 && days < 200 && full.some((d) => d.year === y && dayOf(d) >= dayOf({ ...firstDay(units[i]), year: y })) && full.every((d) => d.year === y || d.month !== firstDay(units[i]).month || d.day !== firstDay(units[i]).day)) { out.set(i, y); out.by.set(i, out.by.get(k) ?? units[k]); }
  }
  // A list in the order of the calendar that runs up to the event: its year is that of the event, where the title of the list says the same year or the list ends on the days of the event.
  const events = units.flatMap((u) => { const d = datesOf(u).dates, y = [...new Set(u.match(/\b20\d\d\b/g))]; return d.length === 1 && d[0].range && !d[0].from && y.length === 1 && u.length < 300 && !SEND.test(u) && !FIXED.test(u) ? [{ month: d[0].month, first: Math.min(d[0].day, d[0].other), day: Math.max(d[0].day, d[0].other), year: +y[0], said: u }] : []; });
  const titled = (n) => /\b(?:dates|deadlines|timeline)\b/i.test(units[n]) && units[n].length < 80 && !datesIn(units[n]) ? [...new Set(units[n].match(/\b20\d\d\b/g))] : yearAt(n) ? [String(yearAt(n))] : [];
  for (let n = 0; events.length && n < units.length; n++) {
    if (!bare(n) || out.has(n)) continue;
    let from = n - 1, run = [], end = null, last = 0;
    while (from > n - 6 && from >= 0 && !datesIn(units[from]) && titled(from).length !== 1) from--;
    for (let i = n, idle = 0; i < units.length && idle < 7; i++) {
      const { dates } = datesOf(units[i]);
      if (!dates.length) { idle++; if (heads.has(i) && titled(i).length) break; continue; }
      idle = 0;
      const [d] = dates, same = events.filter((e) => d.range && e.month === d.month && e.first === Math.min(d.day, d.other) && e.day === Math.max(d.day, d.other));
      if (same.length && same.every((x) => x.year === same[0].year)) { [end] = same; break; }
      const first = d.range && !d.from ? { month: d.month, day: Math.min(d.day, d.other) } : d;
      if (dates.length !== 1 || d.year || !d.valid || order(first) < last) break;
      last = order(first); if (first === d) run.push(i);
    }
    const [y] = from >= 0 && from > n - 6 ? titled(from) : [], e = end ?? (y && events.find((x) => x.year === +y && run.filter((i) => order(firstDay(units[i])) > order(x)).length * 4 < run.length));
    if (run.length > 2 && e && full.every((d) => d.year === e.year || !run.some((i) => order(firstDay(units[i])) === order(d)))) for (const i of run) if (order(firstDay(units[i])) <= order(e)) { out.set(i, e.year); out.by.set(i, end ? e.said : units[from]); }
    if (run.length) n = run.at(-1);
  }
  // "Important Dates (2026):" / "April 1, 2026" / "April 15"
  for (let n = 0, y = null, title = "", before = 0, idle = 0; n < units.length; n++) {
    const { dates } = datesOf(units[n]);
    if (!dates.length) { const t = titled(n); if (t.length === 1 && !yearAt(n)) [y, title, before, idle] = [+t[0], units[n], 0, 0]; else if (t.length || heads.has(n) || LIST_TITLE.test(units[n]) || idle++ > 4) y = null; continue; }
    idle = 0;
    if (!y) continue;
    const [d] = dates, year = d.year ?? out.get(n);
    if (dates.length !== 1 || !d.valid || year > y) { y = null; continue; }
    if (year) { before = year === y ? order(d) : 0; continue; }
    if (!before || order(d.from ?? d) < before - 10 || !full.every((e) => e.year === y || order(e) !== order(d))) { y = null; continue; }
    out.set(n, y); out.by.set(n, title); before = Math.max(before, order(d));
  }
  const all = units.find((u) => ALL_DATES.test(u)), year = Number(ALL_DATES.exec(all)?.[1]);
  if (all && units.every((u) => datesOf(u).dates.every((d) => !d.year || d.year === year))) { out.said = all.slice(0, 160); units.forEach((u, i) => { if (bare(i)) out.set(i, year); }); }
  return out;
}

const NAMED_PART = /\b(?:round|cycle|phase|stage|track|wave|batch|call)s?\b/i;
const SOON = new RegExp(`\\b(?:early|mid|late|(?:end|beginning)(?: of)?)[ -](?:${MONTH})\\b`, "i");
const spoken = (u, next) => {
  const last = u.match(/(?<!\p{L})(\p{L}{4,}):?\s+\(?closed\)?[.!]?$/iu)?.[1];
  return !NAMED_PART.test(u) && (SOON.test(u) || (!!last && next.toLowerCase().split(/[^\p{L}]+/u).includes(last.toLowerCase())));
};
const titleAt = (page, i) => (page.lone.has(i) && !page.titles.has(i) ? null : groupAt(page, i));
const groupAt = (page, i) => { const t = page.titles.has(i) ? page.titles.get(i) : page.groups[i]; return t && COLUMN.test(t.split(" | ")[0]) ? null : t; };
const LOOSE = /^(?:the|an?|of|for|to|and|or|on|at|by|in|is|are|be|will|all|with|your|our|deadlines?|due|dates?|submissions?|submitted|clos(?:e|es|ed|ing)|ends?|online|no|later|than|time|until|before)$/;
const nameKey = (text) => { const w = (text.toLowerCase().match(/[\p{L}\d]+/gu) || []).filter((x) => !LOOSE.test(x)).map((x) => ONE_WORD.find(([re]) => re.test(x))?.[1] ?? x.replace(/s$/, "")); return [...new Set(w)].filter((x, _, all) => x !== "author" || !all.includes("notification")).sort().join(" ") || (/\bsubmi/i.test(text) ? "submission" : text.toLowerCase()); };
// The plain line that is a title of the lines below it, up to the next heading: bold as a whole and no link, or it ends in a colon,
// or it stands over a list as another line stands over a list with the same name in it.
const MENU = /^\W*(?:we['\u2019]re here|you are here|postponed|extended|last call|(?:main |site |close |open |toggle )?(?:menu|navigation)|search|share|home|(?:select |choose )?(?:your )?language|follow us|(?:quick|useful) links?)\W*$/i;
const PEOPLE = /^\W*\p{Lu}\p{Ll}+(?: \p{Ll}+)?: (?:\p{Lu}[\p{L}.'\u2019-]*(?: \p{Lu}[\p{L}.'\u2019-]*){1,3}(?:,? and |, |$)){2,}/u, CAPS = /^(?=.*\p{Lu}{4})[^\p{Ll}\d]{4,50}$/u;
const DATES_OF = /^\W*(?:important|key) dates\W*\([^()]{4,120}\):?$/i; // "Important dates (extended abstracts, only to be presented):"
const TOPIC = /^\W*(?:track|topic|theme|area|stream|pillar)s? ?#?(?:\d+|[ivx]+|[a-h])\b/i;
function groupsOf(units, under, lone, said, bold, inCell = new Set()) {
  const named = new Set([...lone.values()].filter((j) => j !== null)), below = new Set([...lone].flatMap(([k, j]) => (j > k ? [j] : []))), inRow = (i) => datesIn(units[i] ?? "") > 0 || (/:$/.test(units[i] ?? "") && datesIn(units[i + 1] ?? "") > 1 && isFiller(restOf(units[i + 1]))) || (named.has(i) && !(below.has(i) && datesIn(units[i + 1] ?? "") && !lone.has(i + 1))), over = new Map();
  let top = -1;
  units.forEach((u, i) => { if (!inRow(i)) top = wordy(u) ? i : top; else if (top >= 0 && datesIn(u) && under[top].at(-1) === under[i].at(-1) && units[top] !== under[top].at(-1)?.text) over.set(top, [...(over.get(top) || []), nameKey(said.get(i) ?? units[lone.get(i)] ?? lineName(u))]); });
  const like = (i) => over.has(i) && [...over].some(([k, names]) => k !== i && units[k] !== units[i] && under[k].at(-1) === under[i].at(-1) && names.some((x) => x && !/^dates?$/.test(x) && over.get(i).includes(x)));
  // Three bold lines with nothing between them are a list: only one right above a day is a title.
  const run = (i) => { let a = i, b = i; const on = (k) => bold?.has(k) && !inRow(k) && under[k] === under[i] && units[k].length < 80 && !/[.!?:]$/.test(units[k]); while (on(a - 1)) a--; while (on(b + 1)) b++; return b - a > 1; };
  let title = null, item = false, soft = false;
  return units.map((line, i) => {
    const [first, ...rest] = cells(line), top = rest.length > 0 && !COLUMN.test(first) && rest.every((c) => COLUMN.test(c)), u = top ? first : line;
    if (under[i].at(-1) !== under[i - 1]?.at(-1) || (item && below.has(i))) title = null;
    if (soft && title && datesIn(u) && callsIn(u).some((k) => callsIn(title).includes(k))) title = null;
    if (lone.get(i) === null && item) title = null; // a day alone over the next piece of news
    // "DEADLINES" after the last of the numbered topics is for all of them.
    if (title && TOPIC.test(title) && bold?.has(i) && /^\W*(?:(?:important|key|submission) )?(?:dates|deadlines)\W*$/i.test(u) && units.filter((t, k) => TOPIC.test(t) && under[k] === under[i]).length > 2) title = null;
    const out = title, bare = u.replace(/\([^()]*\)/g, "");
    if (inCell.has(i)) return out;
    // An address, or a list of people, is no title of the days after it, and ends the part before it.
    if (bold?.has(i) && !inRow(i) && (/^\W*(?:contact(?: us)?|venue|location|address)\W*$/i.test(u) || PEOPLE.test(u))) { title = null; soft = false; return out; }
    // Text that was pasted has no marks: there a short line right above a date is a title when it, or the title before it, names a call.
    const plain = (!bold || /^\W*calls? for\b/i.test(u)) && i + 1 < units.length && inRow(i + 1) && ((soft && title && !doing(bare)) || callOf(u) || TITLE_OF.test(u)) && u.split(" ").length < 7 && !/[.!?]\)?$|: |\b(?:submissions?|due|deadlines?)\b/i.test(bare);
    if (!inRow(i) && u !== under[i].at(-1)?.text && wordy(u) && !MENU.test(u) && !/ \| /.test(u) && (u.length <= 100 || DATES_OF.test(u)) && !COLUMN.test(cells(u)[0]) && !undated(bare) && !(OPENS.test(bare) && /\b20\d\d\b/.test(bare)) && !(/[.!?]$/.test(u) && u.split(" ").length > 5 && !(bold?.has(i) && /\?$/.test(u))) && (top || bold?.has(i) || (title && CAPS.test(u) && CAPS.test(title) && inRow(i + 1) && !lone.has(i + 1)) || (title && /^\W*registration\W*$/i.test(u) && inRow(i + 1) && !lone.has(i + 1)) || DATES_OF.test(u) || (/:$/.test(u) && u.split(" ").length < 10 && !/\b(?:is|are|will|must|should|may|can|includ\w+|you|please)\b/i.test(u)) || like(i) || plain) && !(i && datesIn(units[i - 1]) > 1 && isFiller(restOf(units[i - 1]))) && !/: .*\d|\binclud\w+:$|^\((?!round \w+\))[^()]*\)$|^\W*(?:(?:co-?)?chairs?|(?:guest )?editors?)\b|@|\(at\)|[$\u20ac\u00a3]\s?\d|\b\d{5}\b|^\d+ .*\b(?:street|avenue|road)\b/i.test(u)) { title = !top && bold?.has(i) && !/^\W*calls? for\b/i.test(u) && !(inRow(i + 1) && !/[.!?]$/.test(units[i + 1])) && run(i) ? null : u.replace(/:$/, ""); item = below.has(i) || lone.get(i - 1) === null; soft = plain; }
    return out;
  });
}

function placesOf(page, unit) {
  const out = [];
  (page.places.get(unit) || []).forEach((i) => {
    const lone = page.lone.has(i), others = page.places.get(unit).filter((k) => k !== i), head = page.under[i].findLast((h) => !squash(h.text).includes(unit) && !(others.length && !lone && h !== page.under[i][0] && others.every((k) => !page.under[k].includes(h) && page.under[k].some((o) => o.text === h.text)))), group = titleAt(page, i), name = [...new Set([page.under[page.lone.get(i)]?.includes(head) === false ? "" : head?.text, group, lone ? nameAt(page, i) : ""])].filter(Boolean).join(": ");
    if (!out.length || (name && out[0].name && !out.some((p) => p.name === name) && (lone || group || out[0].level === head?.level))) out.push({ i, name, level: head?.level });
  });
  return out;
}

const squash = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

function sentenceWith(quote, page) {
  const q = squash(quote);
  const one = page.units.find((u) => u.includes(q));
  if (one) return one;
  for (let i = 0; i < page.units.length; i++) {
    let joined = page.units[i];
    for (let j = i + 1; j < Math.min(i + 6, page.units.length) && joined.length < q.length + 600; j++) {
      joined += ` ${page.units[j]}`;
      if (joined.includes(q)) {
        const dated = page.units.slice(i, j + 1).filter((u) => datesIn(u) && (q.includes(u) || u.includes(q.slice(0, 40)) || u.includes(q.slice(-40))));
        return dated.length === 1 ? dated[0] : joined;
      }
    }
  }
  return null;
}

const TRACKS = /^(?:tracks?|categor(?:y|ies)|streams?|calls?|(?:submission |paper |contribution )?types?)$/i;
const cells = (u) => u.split(" | ").map((c) => c.replace(/^[|\s]+|[|\s]+$/g, ""));
function otherTrack(a, b, page) {
  const x = cells(a), y = cells(b);
  if (x.length < 3 || x.length !== y.length) return false;
  return x.some((cell, i) => cell && y[i] && flat(cell) !== flat(y[i])
    && page.units.some((u) => { const head = cells(u); return head.length === x.length && TRACKS.test(head[i]) && !datesIn(u); }));
}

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

const CALLS = [["paper", /\bpapers?\b/i], ["workshop", /\bworkshops?\b/i], ["symposium", /\bsymposia\b|\bsymposium proposals?\b/i], ...STANDS, ["doctoral", /\bdoctoral\b|\bph\.?d\b|\bpostgraduate\b/i], ["industry", /\bindustr(?:y|ial)\b/i],
  ["late", /\bLBR\b|\blate[- ]breaking\b/i], ["student", /\bstudents?\b/i], ["competition", /\bcompetitions?\b|\bchallenges?\b/i],
  ["arts", /\barts?\b/i], ["satellite", /\bsatellites?\b/i], ["panel", /\bpanels?\b/i], ["session", /\bspecial sessions?\b/i], ["progress", /\bwork[- ]in[- ]progress\b|\bWiPs?\b/i], ["journal", /\bjournals?\b/i], ["community", /\bcommunity\b/i]];
const callsIn = (text) => CALLS.filter(([, re]) => re.test(text)).map(([kind]) => kind);
const COMMON = /^(?:the|an?|of|for|to|and|or|on|at|by|in|is|are|be|will|all|with|your|our|submissions?|submit(?:ted|ting)?|deadlines?|due|dates?|final|initial|revised|new|updated?|extended|postponed|corrected|correction|tentative|confirmed|provisional|hard|firm|strict|extensions?|no|technical|contributions?|opens?|close[sd]?|closing|ends?|online|system|authors?|time|calls?|cfp|important|key|should|made|(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*)$/;
const ONE_WORD = [[/^(?:papers?|manuscripts?|articles?)$/, "paper"], [/^(?:notif\w*|decisions?|accept\w*|results?)$/, "notification"], [/^regist\w*$/, "registration"], [/^advanced$/, "advance"]];
const ownWords = (text) => (unfilled(noted(text).replace(CITY_TIME, " ")).toLowerCase().match(/\p{L}[\p{L}-]+/gu) || [])
  .map((w) => ONE_WORD.find(([re]) => re.test(w))?.[1] ?? w).filter((w) => !COMMON.test(w)).map((w) => w.replace(/s$/, ""));
const TEAM = /\b(?:abstracts?|papers?|submissions?|registration|posters?|workshops?|tutorials?|demos?)\s+(?:teams?|offices?|committees?|desks?|chairs?)\b/gi;
const MONTH_FIRST = new RegExp(`^${MONTH}\\.? 20\\d\\d [|\u2013-]`, "i");
const noted = (s) => {
  const bare = s.replace(/\([^()]*\)/g, " ").replace(/^(?:if|once|when|after) (?:your|the|an?) (?:\w+ ){1,3}(?:is|are|has been|have been) accepted,|^(?:up)?on (?:the |your )?(?:acceptance|selection)(?: of [^,]{3,40})?,/i, " ");
  return /\bsubmi|\bsen[dt]\b|\be-?mail/i.test(bare) ? bare : bare.replace(TEAM, " ");
};
const apart = (a, b) => a.some((w) => !b.includes(w)) && b.some((w) => !a.includes(w));
const FEE_CELL = /^[^\d|]{4,40}\((?:until|by|before|through|till|up to)\b[^()|]*\)$/i;
// "Full paper | 31 December 2026 | Full-length papers of more than 4500 words": the last cell only explains.
const short = (line) => { const c = cells(line), k = c.findIndex(isLone); return k > 0 && c.length > k + 1 && c.slice(k + 1).every((t) => t.split(" ").length > 5 && !datesIn(t)) ? c.slice(0, k + 1).join(" | ") : (!/\d/.test(restOf(line)) && c.find((t) => FEE_CELL.test(t) && datesIn(t))) || line; };
const MARK = /^\W*(?:next|done|passed|past|upcoming|open|closed)$/i;
const listed = (line) => {
  const u = cells(short(line).replace(STATE, " ").trim()).filter((c, n) => !n || !MARK.test(c)).join(" | "), { dates, rest } = datesOf(u), d = dates[0];
  return dates.length === 1 && cells(u).filter((c) => c && !(findTimes(c).length && isFiller(c.replace(/\d/g, " ")))).length < 3 && u.length <= 200 && !(/[.!?]$/.test(u) && !/[ap]\.m\.$/.test(u) && !/:\s*(?:\w+day,? *)?$/.test(rest.slice(0, d?.index)) && !(isFiller(rest.slice(0, d.index)) && /^\s*(?:\([^()]*\)\s*)?[:\u2013\u2014]/.test(u.slice(d.index + d.text.length)))) && (isFiller(rest.slice(0, d.index)) || isFiller(rest.slice(d.index)));
};
const RETOLD = new RegExp(`\\b(?:announcements?|versions?|updates?|news|glance|overview|summary|dates|schedule|timeline|calendar|information(?= (?:for|on|about)\\b|\\W*$)|guide(?:lines)?|instructions|${MONTH})\\b`, "i");
const roundOf = (s) => { const m = ROUND.exec(s || ""); return m && (m[1] || m[2]).toLowerCase(); };
const RENEWED = /\b(?:old|previous|original|former|current)\b/i;

const inSentence = (u) => { const [d] = datesOf(u).dates; return !!d && (/^(?:by|on|until|before)\b/i.test(u) || !isFiller(u.slice(0, d.index))) && !/[:|\u2013\u2014-]\W*$/.test(u.slice(0, d.index).replace(FILLER, " ")); };
const GUIDE = /\b(?:submi\w+|submit|format\w*|guid\w+|instructions?|polic\w+|rules|registration|program(?:me)?|dates|deadlines|overview|venue|fees|authors?|contacts?|templates?|notes?|faq|latex|easychair|cmt|openreview|camera)\b/i;
const MAIN = /\b(?:research|scientific|full|main|regular|technical|general)\b/i;
const NEW_SCHEDULE = /\b(?:revised|new|updated|changed|extended(?!\s+(?:abstracts?|papers?|versions?|summar\w+)\b)|postponed)\s+(?:\w+\s+)?(?:deadlines?|dates?|schedules?|timelines?|notifications?|decisions?)\b/i;

const ASIDE = /\d.*:\s*$/;
const POSTED = /\b(?:posted|published|embargoed|appeared online)\b|^(?!.*\b(?:due|deadlines?|submit|(?<!\bcalls? for (?:[\w-]+ ){0,3})submissions?|by|until|through|last day|clos\w+)\b).*\bcalls? for [\w-]+(?: [\w-]+){0,3} (?:(?:was|is|has been) )?(?:sent|issued|circulated|distributed|announced|released|out)\b/i;
const STAMP = /\b(?:last (?:updated|modified|revised|edited|changed)|updated)(?: on)?\W*$/i;
const stamped = (u) => { const { dates, rest } = datesOf(u); return dates.length === 1 && STAMP.test(rest.slice(0, dates[0].index).replace(/\b\w+day\b|\b(?:mon|tue|wed|thu|fri|sat|sun)\b/gi, " ").trimEnd()) && !/\b(?:deadlines?|due|submissions?|dates?)\b/i.test(rest); };
const happens = (text) => POSTED.test(text) || stamped(text) || !asksFor(text);

const MOVED = /\b(?:(?:is|are) now due|(?:has|have) (?:been )?(?:extended|moved|postponed)|(?:is|are|was|were) (?:extended|moved|postponed)|extended (?:un)?til|moved to)\b/i;
// What a sentence says is due, without the words for being due or moved.
const dueThing = (t) => nameKey(restOf(t).replace(/\([^()]*\)/g, " ").replace(/\b(?:must|should|shall|will|can|may|be|is|are|has|have|been|now|to|us|the|our|all|please|due|by|until|till|on|before|no later than|uploaded|submitted|received|reach|sent|send|submit|upload|extended|postponed|moved?|moves|changed|deadlines?|ends?|closes?)\b/gi, " "));
const changed = (t) => NEW_SCHEDULE.test(t) || EXTENDED.test(t) || CORRECTION.test(t) || RENEWED.test(t);
const callsOf = (t) => [...callsIn(t).filter((k) => k !== "paper"), OWN_CALL.exec(t.replace(/\b(?:research|main|technical|regular|general) track\b/gi, ""))?.[0].toLowerCase()].filter(Boolean);
const AT_LARGE = /^(?:paper|receipt|full|regular|research|extended|submission|call|released|for|was|midnight|noon|please|upload|send|sent|must|can)$/, STATUS = new RegExp(`${EXTENDED.source}|\\b(?:updated?|changed|corrected|old|new(?! submissions?)|original(?! abstract)|previous|current|former|next)\\b`, "gi");
const GUIDES = new RegExp(`${GUIDE.source}|\\b(?:papers?|calls?|how|where|proceedings|travel|tracks?|topics?)\\b`, "gi");
const WHEN = /\b(?:if|unless|then|once|after|earlier|later|other|additional|these|those|accepted|selected|returned)\b/i;
// Two days are held against each other only where the page gives a ground for saying that both lines speak of one deadline:
// one name, or a short sentence with nothing in it that the name does not have. Two names are two deadlines.
const retold = (t) => RETOLD.test(t) && !(callOf(t) && /\bdates\W*$/i.test(t)); // "Industry Track Important Dates"
// The other line may stand on another page (its), where the order of the lines says nothing.
const CALL_OF = /\bcalls? for (?:papers|abstracts)\b\W+(?=.*\b20\d\d\b).*\bconference\b/i;
function sameThing(page, i, j, a, b, its = page) {
  if (i < 0 || (its === page && Math.abs(i - j) === 1 && page.second.has(Math.max(i, j)))) return true;
  const share = (s) => s.match(/\b\d+ ?%|\bfull(?= refunds?\b)/i)?.[0].toLowerCase(), [m, n] = [a, b].map(share);
  if (m && n && m !== n) return false;
  // A page that calls for papers for several conferences has a day for each.
  const calls = (p) => new Set(p.under.flatMap((all) => all.map((h) => h.text)).filter((t) => CALL_OF.test(t))), call = (p, k) => p.under[k].findLast((h) => CALL_OF.test(h.text))?.text;
  const [g0, g1] = [i, j].map((k, n) => groupAt([page, its][n], k));
  if (its === page && g0 !== g1 && [g0, g1].every((t) => t && DATES_OF.test(t))) return false;
  if (its === page && call(page, i) !== call(page, j) && calls(page).size > 1) return false;
  const here = its === page, on = [page, its], lines = [page.units[i], its.units[j]], over = [i, j].map((k, n) => [...titlesOver(on[n], k), ...on[n].under[k].slice(-1).filter((h) => h.text.includes("|")).map((h) => h.text)]), anew = [a, b, ...lines, ...over.map((t) => (t[0] ?? "").replace(/^\W*new!+\W*/i, ""))].some((t) => changed(t) || t.search(STATUS) >= 0), list = here && headAt(page, i) === headAt(page, j) && groupAt(page, i) === groupAt(page, j);
  const [x, y] = [a, b].map((s) => nameKey(lineName(s).replace(STATUS, " ").replace(ZONE_WORD, " ")).split(" ")), more = (p, q) => p.some((w) => !q.includes(w) && (!AT_LARGE.test(w) || (w === "full" && q[0] === "submission"))), one = x.join() === y.join();
  const told = lines.map((l) => !listed(l.replace(/\([^()]*\)\W*$/, "")));
  if (one && here && told[0] && told[1] && x.length > 3 && [a, b].every((t) => FIXED.test(t)) && over.some((all) => all.some((t) => /\bfaqs?\b|\bquestions\b/i.test(t)))) return true; // the answers to questions say it again
  if (!one && ((list && !anew && !told.includes(true)) || (told[0] && told[1] && (more(x, y) || more(y, x))) || [[x, y, 0], [y, x, 1]].some(([p, q, n]) => (told[n] ? WHEN.test([a, b][n]) || p.length > 14 : more(p, q))))) return false;
  if (!anew && lines.some((l, n) => told[n] && /\b(?:was|were)\b/.test(l))) return false;
  const [r, z] = [a, b].map((s, n) => roundOf(s) ?? roundOf(over[n].find((t) => roundOf(t)) ?? roundOver(on[n], [i, j][n])));
  if (r && z && r !== z) return false;
  // Authors are told between one deadline and the other: an abstract first, then the manuscript.
  if (here && !one && !anew && !told.includes(true) && Math.abs(i - j) < 12 && (page.rowNames ?? []).some(([k, , name]) => (k - i) * (k - j) < 0 && kindOf(name) === "notification")) return false;
  const whose = (t) => ownWords(t.replace(GUIDES, " ")).length > 0, top = (p, k) => p.titles.get(k) ?? p.groups[k] ?? titlesOver(p, k)[0], [p0, q0] = [top(page, i), top(its, j)];
  // "Contributed Talks" / "(Deadline to submit: 23 February)" and the same words right under "Proceedings".
  if (one && here && !anew && p0 && q0 && p0 !== q0 && !retold(p0) && !retold(q0) && (whose(p0) || whose(q0)) && [[i, p0], [j, q0]].every(([k, t]) => squash(page.units[k - 1]).replace(/[\s:]+$/, "") === t && /^\(/.test(page.units[k]))) return false;
  const [late, last] = [a, b].map((s, n) => /\blate[- ]?break/i.test([s, ...over[n]].join(" ")));
  const steps = (n) => (on[n].rowNames ?? []).filter(([k, , name]) => k !== [i, j][n] && top(on[n], k) === [p0, q0][n] && name).map(([, , name]) => name);
  if ((one || !told.includes(true)) && ((one && late !== last) || (p0 && q0 && p0 !== q0 && !retold(p0) && !retold(q0) && (whose(p0) || whose(q0)))) && (late === last && one ? steps(0).length && steps(1).length : steps(0).some((name) => steps(1).includes(name)))) return false;
  if (kindOf(a) !== "registration") {
    const [c, d] = [a, b].map((s, n) => /\b(?:all|every|each) (?:\w+ )?(?:papers?|submissions?|deadlines?)\b/i.test(s) ? [] : [...callsOf(s), ...((callsOf(s).length && !one) || /\b(?:regular|main|general)\b/i.test(s) ? [] : over[n].filter((t) => !retold(t)).map(callsOf).find((l) => l.length) ?? [])]);
    if (![[c, d], [d, c]].some(([p, q]) => p.every((w) => q.includes(w)) && (p.length || !q.length))) return false;
  }
  const [g, h] = over.map((all, n) => all.find((t, m) => !retold(t) && (whose(t) || TITLE_OF.test(t) || /\btrack\W*$/i.test(t)) && !within(t, on[n].title) && (!over[1 - n].includes(t) || (!m && over[1 - n][0] !== t))));
  if ((one || !told.includes(true)) && !anew && g && h && (whose(g) || whose(h))) return false;
  const [s, t] = over.map(([t]) => (t && (STEP_TITLE.test(t) || DUE_TITLE.test(t)) ? kindOf(t) : null));
  if (one && s && t && s !== t) return false;
  if (!here) return true;
  // The second of two answers, with a revision between them.
  const day = (k) => { const e = firstDay(page.units[k]); return e?.year && e.valid ? dayOf(e) : NaN; }, [from, to] = [day(i), day(j)].sort((p, q) => p - q), answer = (k) => kindIn(saying(page, k)) === "notification";
  return anew || !one || !list || !answer(i) || !linesOf(page, (k) => datesIn(page.units[k]) && headAt(page, k) === headAt(page, i) && day(k) > from && day(k) < to).some((k) => !answer(k));
}
// The special issue of a journal has a submission deadline of its own.
const ofJournal = (page, i) => { for (let k = i; k >= 0 && k > i - 4 && (k === i || (!datesIn(page.units[k]) && headAt(page, k) === headAt(page, i))); k--) if (/\bspecial issues?\b|\bguest editors?\b/i.test(page.units[k])) return true; return /\bspecial issues?\b/i.test(headAt(page, i)?.text ?? ""); };
function disagreement(claim, unit, at, said, kind, mine, page, pages, now) {
  const wants = qualifiers(said);
  const event = pages.filter((p) => p === page || sameEvent(page, p));
  const names = new Set(event.flatMap((p) => p.units.map((u) => trackCell(u, p)).filter(Boolean)));
  const track = trackOf(unit, page, names);
  for (const other of event) {
    const here = other === page;
    for (const [i, u, text, more] of [...other.units.entries()].flatMap(([i, u]) => [...sayings(other, i).map((text) => [i, u, text]), ...(other.also.get(i) ?? []).map((line) => [i, u, `${line}: ${u}`, true])])) {
      if (u === unit || (here && [u, unit].includes(squash(page.title))) || (here && (ASIDE.test(u) || ASIDE.test(unit) || /\b(?:offline|maintenance|(?:is|be|was) down|unavailable|upgrade)\b/i.test(u))) || OPENS.test(text) || (here && otherTrack(unit, u, page))) continue;
      // "Authors submit their papers by June 1" in the text, "Full papers | 25 June (extended)" in the table.
      if (here && at >= 0 && EXTENDED.test(u) && !EXTENDED.test(unit) && !listed(unit) && !page.lone.has(at) && /\bsubmit (?:(?:their|your|the|an?) )?(?:(?:full|original|complete) )*(?:papers?|manuscripts?)\b/i.test(unit) && !callsOf(unit).length && !callsOf(text).length && /^\W*(?:(?:full|regular|long|research) )?(?:papers?|manuscripts?)\b/i.test(text) && !ANSWER.test(text)) {
        const [d] = readUnit(u, page, "", i).dates;
        if (d?.year && d.valid && mine.date.year && dayOf(d) > dayOf(mine.date)) return { reason: "replaced", other: { url: other.url, quote: u, date: isoDate(d) } };
      }
      // "Early registration ends on May 31" stays in the text while the news says "Early registration has been extended until June 14".
      if (here && at >= 0 && MOVED.test(u) && !MOVED.test(unit) && [u, unit].every((l) => l.split(" ").length > 4 && !/ \| /.test(l)) && !page.lone.has(at) && !page.lone.has(i) && /\p{L}{3}/u.test(dueThing(text)) && dueThing(text) === dueThing(said)) {
        const [d] = readUnit(u, page, "", i).dates;
        if (d?.year && d.valid && mine.date.year && dayOf(d) > dayOf(mine.date)) return { reason: "replaced", other: { url: other.url, quote: u, date: isoDate(d) } };
      }
      const theirTrack = here || !track ? null : trackOf(u, other, names);
      if (theirTrack && theirTrack !== track) continue;
      if (here && at >= 0 && ofJournal(page, at) !== ofJournal(other, i)) continue;
      const k = kindIn(text) ?? kindOf(text);
      const disputes = here && !k && CORRECTION.test(u) && NOTE.test(u);
      if (!disputes) {
        if (here && at >= 0 && happens(saying(page, at)) !== happens(text)) continue;
        if (kind || k === "notification" ? k !== kind : ![text, lineName(text)].some((s) => flat(s).includes(flat(claim.label)))) continue;
        const has = qualifiers(text), [s, t] = [said, text].map((x) => /\babstract/i.test(x) - /\bpaper/i.test(x));
        if (here && kind === "notification" && s * t < 0) continue;
        if (here ? has !== wants : has && wants && has !== wants) continue;
      }
      const theirs = readUnit(u, other, claim.label, i);
      if (theirs.dates.length !== 1 || !theirs.date.valid || theirs.date.range || theirs.date.unclear || !theirs.date.year) continue;
      // A period that starts after the other day is the next step or the next fee.
      if ([[mine.date, theirs.date], [theirs.date, mine.date]].some(([a, b]) => a?.from?.year && dayOf(a.from) > dayOf(b))) continue;
      const days = Math.abs(dayOf(theirs.date) - dayOf(mine.date)) / 86_400_000;
      if (days >= 300) continue; // last year's edition
      const settled = settle(theirs, now);
      const differs = days > 0 || (settled.start && mine.start && !settled.timeAssumed && !mine.timeAssumed && settled.start !== mine.start);
      if (!differs) continue;
      const due = disputes || more || saysDue(other, i);
      if (due === false || (!due && /; /.test(other.said.get(i)))) continue;
      if (!disputes && !sameThing(page, at, i, said, text, other)) continue;
      if (here && EXTENDED.test(unit) && !EXTENDED.test(u)) continue;
      if (here && EXTENDED.test(u) && !EXTENDED.test(unit) && dayOf(theirs.date) < dayOf(mine.date)) continue;
      const found = { url: other.url, quote: u, date: isoDate(theirs.date) };
      return { reason: here && EXTENDED.test(u) && !EXTENDED.test(unit) ? "replaced" : "sources_disagree", other: found };
    }
  }
  return null;
}

// FNV-1a over the instant, so a confirmed id never stands for another date.
export function idOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `d${(h >>> 0).toString(36)}`;
}

export const pageOf = (claim, pages) => pages.find((p) => p.url === claim.url || p.asked === claim.url);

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
    // An outdated quote is common: name the page's own sentence.
    const kind = kindOf(squash(claim.quote));
    const about = kind ? page.units.filter((u) => kindOf(u) === kind && datesIn(u) === 1) : [];
    return verdict("quote_not_on_page", { instead: about.length === 1 ? about[0] : null });
  }
  const i = at ?? page.units.indexOf(unit), asked = kindOf(label);
  const named = nameAt(page, i);
  if (named || (repeated && at !== undefined)) label = (named || lineName(unit) || label).slice(0, 160);
  const title = i < 0 || !label ? "" : titleFor(page, i, named || lineName(unit));
  label = withTitle(title, label);
  const extra = { ...(named ? { named } : {}), ...(page.years.has(i) ? { year_line: page.years.said ?? page.years.by?.get(i) ?? String(page.years.get(i)) } : {}) };
  const x = readUnit(unit, page, label, i);
  // The hour may stand in the name beside a date alone, or in another line about the same deadline.
  if (i >= 0 && x.date?.valid && !x.times.length && !x.unclear) {
    const own = saying(page, i), all = [page.lone.get(i) ?? -1, ...linesOf(page, (k) => k !== i && datesIn(page.units[k]) === 1 && same(firstDay(page.units[k]), x.date))].map((k, n) => { const line = page.units[k] ?? ""; return { k, n, line, ...findZones(restOf(line)), midnight: /\bmidnight\b/i.test(line), mine: !n || (kindIn(saying(page, k)) === kindIn(own) && sameThing(page, i, k, own, saying(page, k))) }; });
    if (!x.zones.length) {
      const hours = all.filter((h) => h.mine && h.zones.length === 1 && h.times.length < 2 && !h.unclear), [{ k, zones, times } = {}] = hours, other = all.find((h) => h.n && h.zones.length);
      if (hours.length && hours.every((h) => h.zones[0].name === zones[0].name && h.times[0]?.h === times[0]?.h && h.times[0]?.min === times[0]?.min)) Object.assign(x, { zones, times, zoneQuote: page.units[k], elsewhere: undefined, midnight: false });
      else if (other) Object.assign(x, { elsewhere: "zone_elsewhere", zoneLine: other.line });
    }
    // "End of day" is no guess to make where the page has an hour for that day.
    if (x.zones.length && !x.times.length && !x.midnight) {
      const timed = all.filter((h) => h.n && !/\d ?[-\u2013] ?\d+[:.]\d\d/.test(h.line) && (h.midnight || h.times.length)), hour = timed.find((h) => h.mine && !h.midnight && h.times.length === 1), late = timed.find((h) => h.midnight || h.times[0].h * 60 + h.times[0].min !== 1439);
      if (hour) x.times = hour.times;
      else if (late) Object.assign(x, { zones: [], elsewhere: "hour_elsewhere", zoneLine: late.line });
    }
  }
  // The name of a period is the name of its last day: "opens" is "closes", "open" is "open until".
  if (x.date?.from && !x.date.range) label = label.replace(/\b(?:will )?(?:(?<=will )open|opens|begins?|starts?)(?: on| from)?(?=\s*(?:[,(]|\W*$))/i, "closes").replace(/\b((?:open|available|accepted)(?: for [\w ]+)?)\W*$/i, "$1 until");
  if (x.date && /(?<!\bor )\bbefore\W*(?:\w+day\W*)?$/i.test(unit.slice(0, x.date.index))) label += /\bbefore\b/i.test(label) ? "" : " (before this day)";
  if (i >= 0 && !named && ASIDE.test(unit)) { const all = []; for (let k = i + 1; all.length < 3 && page.under[k] === page.under[i] && !datesIn(page.units[k]) && wordy(page.units[k]) && page.units[k].length < 90 && !/[.!?:]$|\d/.test(page.units[k]); k++) all.push(page.units[k]); if (all.length && !all.some((t) => label.includes(t))) label = `${label}: ${all.join("; ")}`.slice(0, 160); }
  const s = settle(x, now);
  if (repeated) place = placesOf(page, unit).find((p) => p.i === i)?.name || "";
  const all = { ...x, ...s };
  if (["no_date_in_quote", "several_dates", "date_range", "impossible_date", "unclear_format", "year_missing"].includes(s.reason)) return verdict(s.reason, all, unit);
  if (claimed.slice(0, 10) !== isoDate(x.date)) return verdict("date_not_in_quote", all, unit);
  if (named === null) return verdict("date_alone", { ...all, between: [i - 1, i + 1].map((j) => page.units[j]).filter(Boolean).map((u) => `"${u.slice(0, 120)}"`).join(", ") }, unit);
  const said = i < 0 ? unit : saying(page, i), kind = kindIn(said) ?? kindOf(said);
  let clash = null;
  if (at === undefined && !named && kind && asked && kind !== asked) return verdict("label_mismatch", all, unit);
  for (const one of i < 0 ? [unit] : sayings(page, i)) if (!clash?.reason && !OPENS.test(one)) clash = disagreement({ label }, unit, i, one, kindIn(one) ?? kindOf(one), all, page, pages, now);
  // "Submission: 11 December" / "19 December": most likely moved.
  const next = i >= 0 && nameAt(page, i + 1) === null && nameAt(page, i - 1) !== null && !/^\W*(?:deadline|last day|final day)\b/i.test(page.units[i + 2] ?? "") ? readUnit(page.units[i + 1], page).date : null;
  if (next?.valid && next.year && dayOf(next) > dayOf(x.date)) return verdict("sources_disagree", { ...all, other: { url: page.url, quote: page.units[i + 1], date: isoDate(next) } }, unit);
  if (clash?.reason) return verdict(clash.reason, { ...all, ...clash }, unit);
  // The day a list has crossed out for a later one still stands in a sentence.
  const cut = i >= 0 && !listed(unit) && !page.struck.some((s) => s.i === i) ? page.struck.find((s) => same(s.day, x.date) && kindOf(saying(page, s.i)) === kind && dayOf(s.now) > dayOf(x.date)) : null;
  if (cut) return verdict("sources_disagree", { ...all, other: { url: page.url, quote: page.units[cut.i], date: isoDate(cut.now) } }, unit);
  const hold = /^dates?$/i.test(named || lineName(unit)) ? "not_sure" : "";
  if (["no_time_zone", "zone_for_others", "zone_elsewhere", "hour_elsewhere", "no_hour"].includes(s.reason)) {
    const end = Date.UTC(x.date.year, x.date.month - 1, x.date.day + 1) + 720 * 60_000;
    if (end <= now) return verdict("already_past", { ...all, start: `${isoDate(x.date)}T` }, unit);
    if (end > now + 3 * 366 * 86_400_000) return verdict("too_far", all, unit);
    if (hold) return verdict(hold, all, unit);
    const t = x.times.length === 1 && x.times[0].valid && !x.midnight ? x.times[0] : null;
    return {
      id: idOf([page.url, unit, isoDate(x.date), "day", ...(place ? [place] : [])].join("|")), status: "day", label, event: page.event || page.title || null, date: isoDate(x.date),
      weekday: WEEKDAYS[new Date(dayOf(x.date)).getUTCDay()], ...(t ? { time: `${pad(t.h)}:${pad(t.min)}` } : {}),
      quote: unit, ...extra, url: page.url, message: HELD[s.reason](x),
    };
  }
  if (s.reason || hold) return verdict(s.reason || hold, all, unit);
  return {
    id: idOf([page.url, unit, s.start, ...(place ? [place] : [])].join("|")), status: "proven", label, event: page.event || page.title || null, date: isoDate(x.date), weekday: s.actual,
    time: s.time, time_assumed: s.timeAssumed, zone: s.zone, start_utc: s.start, quote: unit, ...extra, ...(x.zoneQuote ? { zone_quote: x.zoneQuote } : {}), url: page.url,
  };
}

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
  let text = page.units.map((u) => restOf(u)).join("\n");
  for (const re of ODD) text = text.replace(re, (all, ...args) => {
    const at = args.at(-3), d = /^,? [\p{L} .-]{2,30}\b(?:road|street|avenue|lane|rd|nagar)\b|^,? \p{Lu}[\p{L}]+(?:,? \p{Lu}[\p{L}]+)?,? \p{Lu}[\p{L}]+-(?:ku|shi|cho|gu|gun|si|dong)\b/iu.test(text.slice(at + all.length, at + all.length + 50)) || /\b(?:bte\.?|sort code\W?) *$/i.test(text.slice(0, at)) ? null : oddDate(args.at(-1), all), i = text.slice(0, args.at(-3)).split("\n").length - 1;
    if (d && !(/^\d+$/.test(page.units[i]) && page.under[i] !== page.under[i + 1])) rows.push({ i, odd: { claimed: d, quote: page.units.slice(i, i + all.split("\n").length).join(" ") } });
    return d ? all.replace(/[^\n]/g, " ") : all;
  });
  // "February" as a heading, "Fri 19 Abstracts for talks" under it.
  const inMonth = page.units.flatMap((u, i) => { const m = MONTH_HEAD.exec(headAt(page, i)?.text ?? ""), d = m && /^(?:(?:mon|tue|wed|thu|fri|sat|sun)\p{L}*\.?,? )?(\d\d?)(?:st|nd|rd|th)?:? +(?=\p{L}{3})(?!(?:am|pm|days?|euros?|rooms?|pages?)\b)/iu.exec(u); return d && +d[1] > 0 && +d[1] < 32 && !datesIn(u) ? [{ i, odd: { claimed: `${m[1]} ${+d[1]}${m[2] ? `, ${m[2]}` : ""}`, quote: u, message: `The day stands under "${headAt(page, i).text}" on the page. Read the lines there.` } }] : []; });
  if (inMonth.length > 1) rows.push(...inMonth);
  page.units.forEach((u, i) => { for (const [claimed] of u.matchAll(REPEATS)) rows.push({ i, odd: { claimed, quote: page.units.slice(i, i + 2).join(" "), message: "The page gives a rule for this day, not one date." } }); });
  const shown = new Set(page.units.flatMap((u) => datesOf(u).dates.map(isoDate)));
  for (const quote of page.unread ?? []) { const [d] = datesOf(quote).dates, claimed = d?.valid && isoDate(d); if (claimed && !shown.has(claimed)) { shown.add(claimed); rows.push({ i: 0, odd: { claimed, quote, message: "The page has this date only in a part that is hidden or was not read, so what it is for is not confirmed." } }); } }
  return rows.map((r, n) => ({ row: n + 1, ...r }));
}

const stems = (s) => new Set((String(s).toLowerCase().match(/\p{L}{3,}/gu) || []).filter((w) => !/^(?:the|and|for)$/.test(w)).map((w) => w.slice(0, 5)));

const HOUR = new RegExp(`(?:\\b(?:at|by)\\s+)?\\b\\d{1,2}(?:(?::|\\.(?=\\d\\d\\s?[ap]\\.?m\\b)|${DOT})\\d\\d(?::\\d\\d)?(?:\\s?(?:[ap]\\.?m\\b\\.?|(?:h(?:rs|ours)?|uhr)\\b))?|\\s?[ap]\\.?m\\b\\.?)(?:[\\s/]*(?:AoE|(?:UTC|GMT)(?:\\s?[+-]\\d{1,2}(?::\\d\\d)?)?|[A-Z]{1,4}T|(?:eastern|pacific|mountain)(?! time))\\b)?`, "gi");
const PLACE_TIME = /\b(?:[A-Z]\w+,?\s+){1,2}time\b/g;
// "... not available at the time of the original submission deadline (12 January)": the day is of that deadline.
const RECALLED = /\b(?:the|our) ((?:(?!the\b)[\w-]+ ){1,4}deadline) \((?:\w+day,? )?$/i;
// "Extended abstracts: 5 January 2027 Videos Submit here": another item goes on after the day.
const ahead = (t) => { const { dates: [d, more] } = datesOf(t), end = d && d.index + d.text.length; return d && !more && /:\s*$/.test(t.slice(0, d.index)) && ownWords(t.slice(0, d.index)).length && /^\s+(?:\u00b7\s+)?\p{Lu}\p{Ll}/u.test(t.slice(end)) ? t.slice(0, end) : t; };
const COUNTED = /\s\d+ (?:days?|weeks?) (?:left|to go|remaining)\W*$/i; // "61 days left" after the name
// "Abstract deadline: January 2027 \u00b7 early-bird rates until 20 March 2027": the first item has a month of its own.
const ownItem = (u) => { const all = u.split(" \u00b7 "), k = all.findIndex((t) => datesIn(t)); return k > 0 && all.slice(0, k).some(monthly) && wordy(restOf(all[k])) ? all.slice(k).join(" \u00b7 ") : u; };
const lineName = (line) => lineNameOf(/^\d\d? \d/.test(line) && firstDay(line)?.index < 4 && wordy(line.slice(firstDay(line).index + firstDay(line).text.length)) ? line.replace(/^\d\d? /, "") : line).replace(NEXT, "$1"); // "2 30 June 2027 Abstract deadline" is the second step
const NEXT = /(\b(?:deadlines?|submissions?|registrations?|notifications?|due))\b[\s|(]+next\)?\W*$/i; // the badge of the step that comes next
// "Create submission | Agronomy | 3/15/2027 | UTC-12 | Open | 54 days left": the zone and the state after the day are no name.
const CELL_STATE = /^\W*(?:(?:not yet |now |still )?open|closed|upcoming|active|inactive|done|passed|over|expired|pending|ongoing|(?:in )?\d+ days?(?: (?:left|to go|remaining|ago))?|AoE|UTC\S*|GMT\S*|[A-Z]{2,4}T)?\W*$/i;
const stateless = (line) => { let past = false; return line.includes(" | ") ? line.split(" | ").filter((c) => { const had = past; past ||= datesIn(c) > 0; return !had || !CELL_STATE.test(c); }).join(" | ") : line; };
const LEAD = /^(?:target|when|date|due|by|until|before|on)\W*$/i;
const lineNameOf = keptText((line) => { let unit = stateless(line); const d = firstDay(unit); if (d && LEAD.test(unit.slice(0, d.index)) && /^[^\p{L}|]*\p{Lu}\p{L}{2}/u.test(unit.slice(d.index + d.text.length))) unit = unit.slice(d.index); return RECALLED.exec(unit.slice(0, firstDay(unit)?.index))?.[1] ?? squash(restOf(ahead(short(ownItem(unit).replace(COUNTED, "").split(" \u2022 ").find((t) => datesIn(t) && wordy(restOf(t))) ?? unit))).replace(/\([^()]*\d(?::\d\d|\s?[ap]\.?m\b)[^()]*\)|\((?:[^()]*[\s,])?(?:AoE|anywhere on earth|UTC|GMT|CES?T|[ECMP][SD]?T|[ABI]ST|AEDT)\b[^()]*\)/gi, " ").replace(/\b(?:mon|tues?|wed|thu|fri|sat|sun)[a-z]*\b\s+(?:through|to|\u2013|-)\s+[a-z]+\s+the\s+\d{1,2}(?:st|nd|rd|th)\b/gi, " ").replace(HOUR, " ").replace(PLACE_TIME, " ").replace(/(?:\bat )?\b(?:12 )?(?:midnight|noon)\b(?: \(?(?:AoE|UTC|GMT|CES?T|[ECMP][SD]?T)\b\)?)?|\b(?:AoE|anywhere on earth|(?:eastern|central|mountain|pacific) time)\b/gi, " ")
  .replace(/\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:mon|tue|wed|thu|fri|sat|sun)\b(?=\s*(?:[|,]|$))|\([\s,;:\u2013-]*\)/gi, " "))
  .replace(/^(?:or|and|&)\s+\d{1,2}\b(?:,?\s*20\d\d)?|^(?:until|before|by|on)(?:\s*:|\s+[-\u2013])\s*(?=\p{L})/iu, "").replace(/^[\s:,.|\-\u2013\u2014\u00b7]+|(?:[\s:,.|\-\u2013\u2014\u00b7]|\s(?:by|on|before|is|are|will be|(?<!\bopens?\b.*|\b(?:available|valid|accepted|possible|extended|running) )until)(?![^\s:,.|]))+$/gi, ""); });

// What stands over a line, the nearest first. A name under another heading than its date is not under that heading.
const titlesOver = (page, i) => {
  const j = page.lone.get(i), heads = page.under[i].filter((h) => page.under[j]?.includes(h) ?? true).map((h) => meetingOf(h.text) ?? h.text).reverse();
  return [groupAt(page, i), ...heads].map((t) => t && cells(squash(t)).filter((c) => !/:\/\//.test(c)).join(" | ").replace(/[\s:]+$/, "")).filter((t, n, all) => t && wordy(t) && (t.length <= 100 || DATES_OF.test(t)) && !/ \| |!$|@\S*\.|^save the date|^\W*(?:at|during|after) the (?:conference|event|workshop|meeting)\W*$|\bha(?:ve|s) been \w+/i.test(t) && !datesIn(t) && all.indexOf(t) === n);
};
// "IETF 126 2026-07-18, Vienna, AT" over a table: the name is the title, the day is not.
const meetingOf = (t) => { const d = firstDay(t); return d && d.index > 5 && !FIXED.test(t) && !SEND.test(t) && /^[^,:(]*\p{Lu}{3,}[^,:(]*\d[^,:(]*$/u.test(t.slice(0, d.index)) ? t.slice(0, d.index).trim() : null; };
const OWN_CALL = /\b(?:track|contests?|consortium|hackath?ons?|dissertations?|artifacts?|volunteers?|calls? for .*reviewers|grants?|awards?|scholarships?|(?:special|focus|training) sessions?|training courses?|webinars?|funding|financial aid)\b|^\W*(?:spring|summer|fall|autumn|winter)\W*$/i;
const callOf = (t) => (callsIn(/^(?:\S+ ){3,}.*\bchallenges\b/i.test(t) ? t.replace(/\bchallenges\b/gi, "") : t).some((k) => k !== "paper") || OWN_CALL.test(t) || ROUND.test(t)) && !/\b(?:due|chairs?|committees?)\W*$/i.test(t);
const stepOf = (t) => kindOf(t.replace(/\bsubmi\w+/gi, "")) !== null || /\b(?:appl(?:y|ications?)|nominations?|proposals?)\b/i.test(t);
const TITLE_OF = /^(?!.*\bcalls? for (?:papers|abstracts|submissions)\W*$).*(?:\w\W+(?:papers|conference(?: 20\d\d)?)|\b(?:abstracts|posters|proposals|presentations|talks))\W*$/i; // "Research Papers", "The Harbor Conference 2027": whose dates these are
const SUBHEAD = /^\W*submissions? (?:(?:&|and) awards?|details|information|guidelines?|process|procedures?|instructions)\W*$/i;
const doing = (t) => [SEND, ANSWER, FIXED, LIMIT].some((re) => re.test(t));
// The title a name needs: one that tells it from a line of the same name on another day, or says for which call or for what it is.
const namesOn = (page) => page.rowNames ??= linesOf(page, (k) => datesIn(page.units[k])).map((k) => [k, nameOf(page, k), nameKey(nameOf(page, k))]);
function titleFor(page, i, own) {
  if (/^original\b/i.test(own)) return "";
  const call0 = /^\W*deadlines?\W*$/i.test(own) && page.units[i - 1] && !datesIn(page.units[i - 1]) && /^\W*(\p{Lu}.{4,60}?\b(?:submissions?|applications?|registration|proposals?)) (?:is|are) (?:now |currently |still )?(?:closed|open)\b/u.exec(page.units[i - 1])?.[1];
  if (call0) return call0;
  const over0 = /^\W*(?:the |our )?(?:new|extended|revised|updated|final) deadline (?:is|has|will|was)\b/i.test(own) ? headAt(page, i)?.text ?? "" : "";
  if (over0.length < 90 && !datesIn(over0) && /\b(?:papers?|abstracts?|proposals?|posters?|registrations?|submissions?|applications?|nominations?)\b/i.test(over0)) return over0;
  // "This rate is available until": what it points at is in the sentence before, not in the title.
  const said = page.units[i - 1];
  if (said && page.from[i - 1] === page.from[i] && !datesIn(said) && said.split(" ").length > 3) {
    if (/^\W*(?:if |once |when |unless )?(?:(?:please )?(?:send|submit|upload|e-?mail) )?(?:it|they|this|these|the same)\b/i.test(own)) return said.replace(/[.:;!]+$/, "").slice(-120).replace(/^\S*\s(?=.{100})/, "");
    if (/^deadlines?\W*(?:extended to)?$/i.test(own) && /^\W*(?:the )?(?:full|final|extended|short|camera|abstracts?|posters?|revised)\b/i.test(said)) return squash(noted(said)).replace(/[\s.:;!]+$/, "").slice(0, 100);
  }
  if (/^\W*(?:the )?applications? deadline\W*(?:is)?\W*$/i.test(own)) {
    const k = linesOf(page, (n) => n < i && n > i - 10 && datesIn(page.units[n])).at(-1);
    if (k !== undefined && page.boldAt?.has(k) && page.units[k].length < 100 && page.under[k] === page.under[i] && ownWords(lineName(page.units[k])).length > 1) return lineName(page.units[k]);
  }
  const day = (k) => { const d = firstDay(page.units[k]); return d ? `${d.month}-${d.day}` : ""; }, has = (k, t) => titlesOver(page, k).includes(t);
  namesOn(page);
  // A sentence under the last of several parts, when the one before has no day, may be for all of them.
  const back = (k) => { const t = page.groups[k]; while (k > 0 && page.groups[k] === t) k--; return k; }, top = back(i), last = page.groups[i] && page.groups[top] && /[.!?]$/.test(page.units[i]) && !linesOf(page, (k) => k < i && k > back(top) && datesIn(page.units[k])).length;
  const step = doing(own) && ownWords(own).length, mine = titlesOver(page, i).slice(last ? 1 : 0).filter((t, n, all) => !(/^\W*(?:on-?site |early |conference )?registrations?\W*$/i.test(t) && /\b(?:camera|notif\w+|paper|abstract|proposal|manuscript|submission)s?\b/i.test(own) && !/\bregist|\bfees?\b/i.test(own)) && !(SUBHEAD.test(t) && all.slice(n + 1).some((u) => u !== squash(page.under[i].find((h) => h.level === 1)?.text) && (OWN_CALL.test(u) || /\bprize\b/i.test(u)))) && !(step && kindOf(t) && /\b(?:deadline|due|clos(?:es?|ing)|ends?)\W*$/i.test(t)));
  if (/^deadlines?\W*$/i.test(own) && /\w\W+deadlines?\W*$/i.test(mine[0] ?? "") && ownWords(mine[0]).length) return mine[0];
  const event = squash(page.under[i].find((h) => h.level === 1)?.text), near = mine.find((t) => (event !== t || /\bcalls? for\b/i.test(t)) && (callOf(t) || TITLE_OF.test(t) || !(RETOLD.test(t) || stepOf(t))));
  // A call for papers has no fee, and a call for abstracts no final paper.
  const alien = (t) => (/\bcalls? for [\w &]+\W*$/i.test(t) && /\bregist|\bearly\W?bird\W+(?!\w+ sub)/i.test(own)) || (/\bcalls? for abstracts?\W*$/i.test(t) && /\b(?:final|full|camera|revis\w+|manuscripts?)\b/i.test(own)) || (/\b(?:early|regular|late|standard)\W(?:bird\W+)?regist|\bregist\w+ (?:fee|cancel)/i.test(own) && callOf(t) && !/\bregist|\bfees?\b/i.test(t));
  const names = near && !alien(near) && (callOf(near) || TITLE_OF.test(near)) && !callOf(own) && page.rowNames.some(([k]) => !has(k, near) || !within(near, page.title));
  const call = names && (roundOf(near) || (callOf(near) && !TITLE_OF.test(near) && page.under[i].some((h) => h.text.startsWith(near))) || !page.rowNames.some(([k, name]) => headAt(page, k) === headAt(page, i) && groupAt(page, k) === groupAt(page, i) && callsOf(name).some((c) => !callsOf(near).includes(c)))) ? near : "";
  const twins = page.rowNames.filter(([k, , x]) => k !== i && x === nameKey(own) && day(k) !== day(i));
  if (twins.length) {
    const t = mine.find((t, n) => twins.every(([k]) => !has(k, t) || (!n && t !== event && !RETOLD.test(t) && titlesOver(page, k)[0] !== t)) && !own.startsWith(t)) ?? roundOver(page, i);
    if (t) return call && t !== call && !callOf(t) && !TITLE_OF.test(t) ? `${t}: ${call}` : roundOf(t) && mine[0] && mine[0] !== t && mine.indexOf(t) < 0 && callOf(mine[0]) && !roundOf(mine[0]) ? `${t}: ${mine[0]}` : t;
  }
  if (/^dates?$/i.test(own)) return "";
  // "Paper, Panel, and Workshop" under "Notification to authors": read alone it is a day to submit.
  if (mine[0] && ANSWER.test(mine[0]) && STEP_TITLE.test(mine[0]) && ![ANSWER, FIXED, LIMIT, OPENS].some((re) => re.test(own)) && !/\b(?:submi\w+|regist\w+|camera|final|revis\w+|upload\w*|pay\w*|conference|event|days?)\b/i.test(own)) return mine[0];
  // "Camera Ready" under "Notes and Briefs", in a list with a title for each part.
  if (/^\W*(?:camera[- ]ready|(?:(?:author|acceptance|decision) )?notifications?|submissions?)\W*$/i.test(own) && groupAt(page, i) && mine.includes(groupAt(page, i)) && !RETOLD.test(groupAt(page, i)) && !stepOf(groupAt(page, i)) && new Set(page.rowNames.filter(([k]) => headAt(page, k) === headAt(page, i)).map(([k]) => groupAt(page, k)).filter(Boolean)).size > 1) return groupAt(page, i);
  const fits = (t) => !RETOLD.test(t) && !/\b(?:process|procedures?|policies|guidelines?|instructions?|requirements?|format|faqs?)\W*$|\bto be held\b/i.test(t) && !(/\bdeadlines?\b/i.test(t) && kindOf(t) && kindOf(own) && kindOf(t) !== kindOf(own)), over = mine.find(fits);
  // The same line once more: the title that differs, which may stand over a button they all have.
  const others = (page.places.get(page.units[i]) ?? []).filter((k) => k !== i), apart = mine.find((t) => fits(t) && others.some((k) => !has(k, t))), depth = Math.max(page.under[i].findLastIndex((h) => squash(h.text).replace(/[\s:]+$/, "") === apart), 0) || page.under[i].length - 1;
  const again = apart && others.some((k) => !has(k, apart) && page.under[k][depth]?.level === page.under[i][depth]?.level && page.under[k][depth - 1] === page.under[i][depth - 1]) ? apart : "";
  return call || again || (/^\W*(?:if|it|you|they|this|these|the same|after that)\b/i.test(own) && over) || ((!(doing(own) || own.split(" ").length > 5) || !ownWords(own).some((w) => !/^(?:early|bird|earlybird|regular|late|standard)$/.test(w))) && mine.find((t) => !alien(t) && (/\bearly\W?bird|\bregist/i.test(own) ? /\bregist|\bfees?\b|\brates?\b/i.test(t) : stepOf(t) || /\bsubmi|\bcalls? for\b/i.test(t)))) || "";
}
// "For papers to be revised" stands under both rounds: the round is named further up.
const roundOver = (page, k) => { let n = k; while (n > 0 && headAt(page, n) === headAt(page, k) && !roundOf(titleAt(page, n) ?? "")) n--; const t = titleAt(page, n) ?? ""; return roundOf(t) ? t : ""; };
const within = (t, all) => { const has = stems(all); return [...stems(t)].every((w) => has.has(w)); };
const withTitle = (title, name) => { const one = (t) => stems(t.replace(/\bcalls?\b|s\b/gi, "")), has = one(name); return title && [...one(title)].some((w) => !has.has(w)) ? `${title}: ${name}` : name; };
// "The lottery is open on 12 November and will close on 1 February": the second half has its subject in the first.
const ownName = (page, i) => `${(/^(?:will )?(?:close|end|expire)s?\b/i.test(page.units[i]) && page.from[i - 1] === page.from[i] && /^(.{3,70}?) (?:is|are|will|opens?)\b/.exec(page.units[i - 1])?.[1]) || ""} ${lineName(page.units[i])}`.trim();
// A cell of several lines, "Early Registration", "Before 24 Jan (Round 1)", "Before 28 Feb (Round 2)", and the head of the next cell on its last line.
const UNTIL = /^\W*(?:before|until|till|by|up to)\b[^|]*$/i;
function feeOver(page, i) {
  const [own, next = "fee", ...more] = cells(page.units[i]);
  if (more.length || !UNTIL.test(own) || datesIn(own) !== 1 || ownWords(restOf(own).replace(/\([^()]*\)/g, " ")).length || datesIn(next) || !/\bregist|\bfees?\b|\bbird\b/i.test(next)) return "";
  let k = i - 1; while (k > i - 4 && k >= 0 && UNTIL.test(page.units[k]) && datesIn(page.units[k])) k--;
  const title = cells(page.units[k] ?? "").at(-1) ?? "", round = /\(([^()\d]+ ?\d?)\)/.exec(restOf(own))?.[1];
  return !datesIn(title) && /\bregist|\bfees?\b|\bbird\b/i.test(title) && title.length < 60 ? `${title}${round ? ` (${round})` : ""}` : "";
}
function rowName(page, i) {
  // Two days over one title, "Paper deadline" under "December 1 January 10".
  const fee = feeOver(page, i) || (datesIn(page.units[i]) > 1 && page.low.get(i));
  if (fee) return fee;
  const all = ownName(page, i), limit = /^(?:until|by|before)(?=\W*(?:\||$))/i.exec(all)?.[0], own = limit ?? all;
  if (!limit && ((page.weak.get(i) === null && !ownWords(own).length) || !wordy(own))) return "";
  const before = page.units[i - 1] ?? "", points = limit || /\b(?:this|these|it|that)\b|^\(clos/i.test(own) && !ownWords(own.replace(/\b(?:this|these|it|that)\b/gi, " ")).length;
  return [...(points && page.under[i - 1] === page.under[i] && !datesIn(before) ? [(limit ? cells(before).at(-1) : before).replace(/[.:]$/, "").slice(0, 150 - own.length)] : page.weak.has(i) ? [page.units[page.weak.get(i)]] : []), own].filter(Boolean).join(": ").slice(0, 160);
}

const noName = (label, page, i) => { const own = squash(label).toLowerCase(); return wordy(lineName(page.units[i])) && (/^(?:deadline|date|row|item|entry)\s*#?\d+$/.test(own) || [...page.under[i].map((h) => h.text), groupAt(page, i)].some((t) => t && squash(t).replace(/[\s:]+$/, "").toLowerCase() === own)); };

const listUnder = (page, i) => { const end = page.units.findIndex((u, k) => k > i && datesIn(u)); return page.units.slice(i + 1, end < 0 ? i + 8 : Math.min(end, i + 8)).join(" "); };

function strayName(label, around, page) {
  const here = stems(around), stray = new Set([...stems(label)].filter((w) => !here.has(w)));
  if (!stray.size) return false;
  const others = (text, least) => { const w = [...stems(text)].filter((x) => !here.has(x)); return w.length >= least && w.every((x) => stray.has(x)); };
  const heads = new Set([...page.under.flat().map((h) => h.text), ...page.groups.filter(Boolean)]);
  return [...heads].some((h) => others(h, 1)) || page.units.some((u) => u.length < 120 && others(u, 2));
}

function nextDoor(label, around, page, i) {
  const words = [...stems(label)], here = stems(around);
  const row = page.rows.findIndex((r) => r.i === i), near = [...page.rows.slice(Math.max(0, row - 3), row + 4).map((r) => page.units[r.i]), ...page.units.slice(Math.max(0, i - 3), i + 4).filter(unset)];
  return words.some((w) => !here.has(w)) && wordy(lineName(page.units[i])) && near.some((u) => u !== page.units[i] && words.every((w) => stems(u).has(w)));
}

const claimedOn = (page, i) => { const x = readUnit(page.units[i], page, "", i); return x.date?.year ? (x.date.range && x.date.from ? `${isoDate(x.date.from)} to ${isoDate(x.date)}` : x.date.range ? [x.date.day, x.date.other].sort((a, b) => a - b).map((day) => isoDate({ ...x.date, day })).join(" to ") : isoDate(x.date)) : x.dates.map((d) => d.text).join(", "); };

export function judgeRow(row, page, pages, now, name) {
  if (row.odd) { const { claimed, quote, message = HELD.no_name() } = row.odd; return { id: idOf([page.url, quote, claimed, row.i].join("|")), row: row.row, unnamed: true, status: "held", label: "Name not confirmed", event: page.event || page.title || null, claimed, quote, url: page.url, reason: "no_name", message }; }
  const v = verdictOn(row, page, pages, now, name), next = page.units[row.i + 1] || "";
  const list = page.said.get(row.i) ?? "", also = SAME_DAY.test(next) && !datesIn(next) ? next : list.length > 160 ? list : page.also.get(row.i)?.join(" ");
  const shown = stems(`${v.label} ${v.quote} ${page.title} ${page.event ?? ""}`), tells = (t) => wordy(t) && (!RETOLD.test(t) || t.split(" ").length > 6) && !datesIn(t) && [...stems(t)].some((w) => !shown.has(w)), above = [groupAt(page, row.i), headAt(page, row.i)?.text].filter((t, n, all) => tells(t) && all.indexOf(t) === n);
  // "The deadline is 15 January" alone: the words before it say of what.
  if (v.status !== "other" && !ownWords(v.label).length) { const k = Math.min(row.i, page.lone.get(row.i) ?? row.i), t = [k - 3, k - 2, k - 1].filter((j) => (j === k - 1 && !above.length) || page.from[j] === page.from[k]).map((j) => page.units[j] ?? "").join(" ").slice(0, 160); if (tells(t)) above.unshift(t); }
  // One name and one day twice, of two tracks or on two pages: a title that the other does not have, else the page's own.
  const mine = titlesOver(page, row.i), key = nameKey(nameOf(page, row.i)), twins = v.status === "other" || !key ? [] : pages.filter((p) => together(p, page)).flatMap((p) => namesOn(p).filter(([k, , name]) => (p !== page || k !== row.i) && name === key && claimedOn(p, k) === claimedOn(page, row.i)).map(([k]) => [p, titlesOver(p, k)]));
  if (twins.length && !above.some((t) => mine.includes(t) && !twins.some(([, all]) => all.includes(t)))) { const t = mine.find((t) => !twins.some(([, all]) => all.includes(t))) ?? (twins.some(([p]) => p.title !== page.title) ? squash(page.title) : ""); if (t && !v.label.includes(t)) above.push(t); }
  return { ...v, ...(also ? { also } : {}), ...(above.length ? { above } : {}) };
}
const SAME_DAY = /^(?:at the same time|(?:by|on) the same (?:day|date|deadline)|this (?:date |day )?is also (?:the|an?)\b)/i;
function verdictOn(row, page, pages, now, name = page.called.get(row.row)) {
  const { i, repeated } = row, unit = page.units[i], before = page.units[i - 1] || "", claimed = claimedOn(page, i);
  const said = [headAt(page, i)?.text, groupAt(page, i), saying(page, i)].filter(Boolean).join(" ");
  let label = squash(name?.label).replace(/^[\s|:,-]+|[\s|:,-]+$/g, "");
  const around = [page.title, ...page.under[i].map((h) => h.text), datesIn(before) || unset(before) ? "" : before, said].join(" ");
  if (name && nextDoor(label, around, page, i)) { name = { deadline: asksFor(saying(page, i)) || (name.deadline && !OPENS.test(saying(page, i))) }; label = ""; }
  if (name && (!label || noName(label, page, i) || strayName(label, `${around} ${ASIDE.test(unit) ? listUnder(page, i) : ""}`, page))) label = rowName(page, i);
  const kinds = kindsOf(label), own = kindsOf(said);
  const fits = kinds.length && own.length ? kinds.some((k) => own.includes(k)) : !/[a-z]{3}/i.test(restOf(unit)) || [...stems(label)].some((w) => stems(around).has(w));
  const period = datesOf(unit), head = headAt(page, i), near = [...page.lone].filter(([k, j]) => j >= 0 && j !== null && headAt(page, k) === head);
  const spans = !page.low.has(i) && period.dates.length > 1 && isFiller(period.rest) && (head?.text === before || (near.length > 1 && near.every(([k, j]) => j === k - 1) && !datesIn(before)));
  if (spans) label = before;
  const known = spans || !!nameAt(page, i) || (!!label && fits && !/^\W*after\W*$/i.test(restOf(unit)));
  const v = { ...judge({ url: page.url, label: known ? label : "", date: claimed, quote: unit }, pages, now, i, repeated), row: row.row };
  const bare = (status) => ({ id: v.id, row: v.row, status, label: v.label, event: v.event, claimed, quote: unit, url: v.url });
  if (!known) {
    v.unnamed = true;
    if (!repeated) v.label = "Name not confirmed";
    return v.status === "held" && (v.reason !== "sources_disagree" || own.length) ? { ...v, message: `${HELD.no_name()} ${v.message}` } : { ...bare("held"), unnamed: true, reason: "no_name", message: HELD.no_name() };
  }
  const due = saysDue(page, i), none = name?.deadline === false && kindOf(saying(page, i)) !== "notification" && !asksFor(saying(page, i)) ? "Not a deadline."
    : due === false ? "This line does not say that something is due on this day." : "";
  if (none) return { ...bare("other"), message: none };
  return due === null && v.status !== "held" ? { ...v, status: "held", claimed, reason: "not_sure", message: HELD.not_sure() } : v;
}

// true: due. null: held, so a new wording makes no deadline. false: a plain date.
const SEND = /\b(?:submi(?:t\w*|ssions?)|copyright|letters? of intent|expressions? of interest|revisions?|supplementa\w* (?:materials?|files?)|proposals?|applications?|apply|applied(?= (?:for|by)\b)|(?:pre-?)?regist(?:er(?:ed|ing)?|rations?)|enrol\w*|camera[- ]?ready|(?:final|revised) (?:\w+ )?(?:versions?|files?|manuscripts?|materials?)|sign-?ups?|manuscripts?|papers?|abstracts?|(?:technical|extended) summar(?:y|ies)|rebuttals?|responses?|uploads?|withdraw\w*|cancell?ations?|refunds?|payments?|nominations?|lottery|(?:ballot|survey)(?= (?:will )?close)|commitments?|contributions? to|requests?(?! for (?:papers|proposals)\b)|(?:author|presenter|speaker)s? confirmation|early[- ]?bird)\b/i;
const ALSO = /\b(?:pay|send|cancel|fees?|rates?|prices?|sales?|documents?|discounts?|book(?:ings?)?|reserv\w+|hotels?|housing|accomm?odations?|rooms?|posters?|demos?|articles?|contributions?|materials?|art[ei]facts?|slides?|videos?|files?|requests?|nominat\w+|confirm\w*|copyright|forms?|drafts?|reviews?|scholarships?|grants?|awards?|visas?|orders?|exhibitors?|sponsor\w*|entr(?:y|ies)|votes?|voting|ballots?|bids?|volunteer\w*|tickets?|member\w*|complet\w*|supplement\w*|corrections?|updates?|interest|intent|standard|regular|late|calls?)\b/i;
const ANSWER = /(?:(?:answers?|repl(?:y|ies)|letters?) (?:to|from|for) (?:all |the )?(?:authors?|applicants?|speakers?|us|everyone|teams?|artists?|presenters?)|(?:answers?|replies) go out|^\W*(?:[^:]*: )?(?:answer|reply)(?=\W*(?:by\W*)?$)|you hear from|authors? will be told|accept\w*\W+(?:or )?reject\w*|verdicts?|hear back|(?:authors|speakers|applicants|presenters|winners) (?:contacted|told)|offers? sent|announcements? of (?:successful|accepted|selected)|dispositions?|notif(?:y|ies|ied|ications?)|(?<!\b(?:business|clinical|treatment|investment|policy|better|informed) )decisions?|outcomes?|results?|accept(?:ance|ation)s?|selections?|approvals?|informed)\b/i;
const PHASE = /^(?:end|start|beginning) of\b/i;
const FIXED = /\b(?:deadlines?|(?:final|last) call for|closing dates?|due(?! (?:to|out|diligence|upon|(?:at|on) (?:signing|booking|receipt|arrival))\b)|last (?:day|date)|final day|not? later than|at the latest|release date for (?:these|the|our) rooms|by this date|cut[- ]?off|you have until|cfp clos(?:es|ing))\b|\(firm\)|\ub9c8\uac10|\uae30\ud55c|\uae4c\uc9c0/i;
const LIMIT = /\b(?:clos(?:e|es|ed|ing)|ends?|expir\w+|must|required|last changes)\b/i;
const ON = " on| or| at| from| the| midnight| noon| \\d\\d?[:.]\\d\\d", DAY_NAME = `(?:${ON})*\\W*(?:\\w+day\\W*)?$`;
const UP_TO = new RegExp(`\\b(?:until|till|up to|by|within|before|prior to|clos(?:e|es|ed|ing)|ends?|through)(?:${ON}| \\d\\d?(?:[:.]\\d\\d)?(?:\\s?[ap]\\.?m\\b\\.?)?| \\(?(?:AoE|UTC|GMT|CES?T|[ECMP][SD]?T)\\)?)*\\W*(?:\\w+day\\W*)?$`, "i");
const FROM = new RegExp(`\\b(?:after|from|since|start(?!-?ups?\\b)\\w*|begin\\w*|(?:re-?)?open(?:s|ed|ing)?(?: (?:on or )?(?:before|by))?)${DAY_NAME}`, "i");
const HAPPENING = /\b(?:increas\w+|move-?(?:in|out)|dismantl\w+|(?:booth|stand|exhibit\w*|poster) (?:set-?up|installation|build-?up)|tear-?down|(?<!\b(?:outcome|result|decision)s?\b.*)(?:un)?available\W*$|(?:rate|fee|price)s? appl(?:y|ies)|(?:re-?)?open\w*|start(?!-?ups?\b)\w*|beg[iu]n\w*|embargo\w*|ceremony|desk|(?<!\b(?:propos|notif|submi|revis)\w+ .*)\bsessions?(?:\W*$| and clos)|webinar(?! \w*(?:prop|sub)))/i;
const SHOWN = /\b(?:launch\w*|(?:distribut|circulat)ed|lists? of|releas\w*|(?<!\b(?:for|(?:licen[cs]e|consent|permission|agreement|right) to) )publi(?:sh(?!er)|c)\w*|post(?:ed|ing)|awarded|drawn|provided|live(?! demo)|online|announc\w*|conferred|(?:been|are) invited|reviews? complete\w*|assigned|instructions? sent|held|tak(?:es?|ing) place|book|calls? (?:for|of)|on-?site|check-?in|breakfast|coffee|lunch|welcome|(?:days?|^\W*(?:\w+ ){0,2}programm?e?|evenings?|assembl(?:y|ies)|dinners?|tours?|(?:field )?trips?|excursions?|receptions?|(?<!\b(?:upload|submi|with).*)presentations?|(?<!\b(?:for|of) .*)workshops?|(?<!\b(?:nomination|application)s?\b.*)awards?|talks?|period|week|(?<!\b(?:after|track|for)\b.*)reviews?)\W*$)/i;
const ORDER = /^\W*(?:please )?(?:tell|inform|let (?:us|the)|(?:return|complete) (?:the|your|signed)|provide|send|confirm)\b/i; // what the list asks its reader to do
const TOLD = /\b(?:be|been|are|is) (?:\w+ )?(?:notified|informed|sent|(?:e-?)?mailed|issued|communicated|announced|told|released|available|provided|made|expected)\b|\b(?:we|will) (?:notify|inform|announce|send)\b|\bwill (?:receive|get|be sent) an? (?:e-?mail|letter|message)\b/i;
// "Regular registration: 1 February" is the last day when the next fee begins then.
const TIER = /^\W*(?:regular|standard|normal|general|late|on-?site) (?:\w+ )?registrations?\W*$/i;
const nextFee = (page, d) => page.units.some((u) => { const { dates: [end], rest } = datesOf(u), e = end?.from ?? end; return e && /\bregist/i.test(u) && (end.from || FROM.test(rest.slice(0, end.index))) && [0, 864e5].includes(dayOf({ ...e, year: 2000 }) - dayOf({ ...d, year: 2000 })); });
// "Deadlines", "Camera Ready" say what their lines are, "Posters and Demos" only whose.
// "Deadlines, all 23:59 UTC-12"
const HOUR_TAIL = /[\s,:(]+(?:all |at |by )*(?:\d\d?(?:[:.]\d\d)?\s?(?:[ap]\.?m\b\.?)?\s?)?(?:AoE|anywhere on earth|(?:UTC|GMT)\S*|[A-Z]{2,4}T|\w+ time)\W*$/i;
// "Track | Deadline (23:59 AoE)" over "Theory | 2027-05-06": the column says what the row is.
const columnOf = (page, i) => {
  const cells = (k) => page.units[k].split(" | "), row = cells(i), at = row.findIndex((c) => datesIn(c));
  if (at < 1 || datesIn(page.units[i]) > 1 || !isLone(row[at])) return null;
  for (let k = i - 1; k >= 0 && cells(k).length > at && i - k < 40; k--) if (/^(?:final |closing |submission |paper )?(?:deadlines?|due(?: dates?)?|closing dates?)\b[^|]{0,30}$/i.test(cells(k)[at].trim())) return "Deadlines";
  return null;
};
const DUE_TITLE = /^\W*(?!(?:[\w-]+ )?dates (?:and|&) deadlines)(?:(?:[\w-]+ ){0,3}deadlines(?: (?:to|for) [\w ]+)?|(?:[\w-]+ ){0,3}(?:submission|notification|registration|camera[- ]ready) (?:(?:key|important) )?(?:dates?|deadlines?)(?: (?:and|&) [\w ]+)?|notifications?|camera[- ]ready)\W*(?:\([^()]*\)\W*)?$/i;
const STEP_TITLE = /^\W*(?:(?:[\w-]+ ){1,6}due|(?:[\w-]+ ){1,3}(?:closes?|notifications?|decisions?|notified)|(?:\w+ )?notifications?(?: (?:of|to) [\w ]+| dates?)?|decisions?|camera[- ]ready(?: \w+)?|(?:presenter|author|speaker)s? registrations?|(?:[\w-]+ )?(?:abstract|paper|proposal|manuscript)s? submissions?|(?:[\w-]+ ){0,2}submissions? (?:deadlines?|due))\W*$/i;
// "Submission: 1 December to 31 January" ends on its last day; a review period or a congress asks for nothing then.
const NOT_CLOSING = /\b(?:reviews?|reviewing|evaluation|evaluate|rebuttals?|discussion|held|takes? place|on-?site|published|(?<!\bbe )accepted|between|eligible|awarded|completed|defended|semester|internships?|stay|opening hours)\b/i;
const closes = (page, i) => {
  if (i < 0) return false;
  const name = nameOf(page, i), over = [titleAt(page, i), headAt(page, i)?.text].filter(Boolean), tier = /^\W*(?:super |very )?(?:early(?:[- ]bird)?|standard|regular|normal|late|advance)\W*$/i.test(name) && /\bregist|\bfees?\b/i.test(over[0] ?? ""), own = ownWords(name).length && !tier ? name : over[0] ?? "";
  return !NOT_CLOSING.test(own) && (SEND.test(own) || /\b(?:calls? for|fees?|rates?|prices?|discounts?|book\w*|nominat\w+|posters?|grants?|awards?)\b/i.test(own));
};
const framed = (page, i, { from, year, month, day }) => linesOf(page, (k) => k > i && headAt(page, k) === headAt(page, i) && datesIn(page.units[k])).slice(0, 4).filter((k) => { const d = { year, ...firstDay(page.units[k]) }; return dayOf({ ...d, year: d.year ?? year }) >= dayOf({ ...from, year: from.year ?? year }) && dayOf({ ...d, year: d.year ?? year }) < dayOf({ year, month, day }); }).length > 2;
const DUE_BELOW = /\b(?:due dates|deadlines) (?:\w+ )?below\b/i;
const nameOf = (page, i) => (page.lone.has(i) ? nameAt(page, i) ?? "" : ownName(page, i));
// What the organisers do, who may take part, what goes on until then.
const FROZEN = /\b(?:may not|cannot|can not|will not) be (?:edited|changed|modified|updated|revised|corrected)\b[^.;]* after\W*$/i;
const NOT_ASKED = [/\bage\b[^.;]*\b(?:exceed|more than|less than|under|over|above|below|years?|limit)\b/i, /\b(?:under|over|below|above) (?:the age of )?\d\d (?:years )?/i, /^\W*(?:for example|for instance|e\.g\.)/i, /\bmust have (?:received|obtained|earned|completed|defended|been awarded)\b[^.;]*\b(?:ph\.?\s?d|doctora\w*|degree|diploma|thesis|studies|training)\b/i,
  /\b(?:committee|chairs?|organi[sz]ers?|editors?|reviewers?|jury|board) (?:expects?|aims?|plans?|hopes?|intends?) to (?:complete|finish|conclude|finali[sz]e|open|publish|release)\b/i, /\b(?:chairs?|editors?|committee) (?:will )?assigns?\b/i,
  /\b(?:on (?:holiday|leave|vacation)|out of (?:the )?office|(?:office|secretariat) (?:is|will be) closed) until\W*$/i, /\b(?:(?:remain|stay)s?|be|is|are) on (?:display|show|view|exhibition)\b[^.;]*\buntil\W*$/i,
  /\b(?:exhibition|conference|congress|meeting|event|festival|fair|show|school|course|workshop|programme?) (?:runs?|lasts?|continues?|goes on)\b[^.;]*\b(?:until|to|through)\W*$/i,
  /\b(?:keynote|talk|lecture|webinar|seminar|session)\b.*\bis scheduled for\b/i, /^\W*(?:keynotes?|invited (?:talks?|lectures?|speakers?)|poster sessions?|round ?tables?|plenar(?:y|ies))\b(?!.*\b(?:due|deadlines?|submi\w+|proposals?|applications?|registration|by\W*$|until\W*$))/i, /\b(?:reviews?|evaluation|scoring|selection|discussion|(?<!\b(?:submission|registration|application|bidding|nomination|early[- ]bird|call|booking) )(?:phase|period))\b[^.;]* (?:lasts?|runs?|continues?) (?:until|to|through)\W*$/i,
  /\bwill be (?:made public|sent out|mailed out|put online)\b(?!.*\b(?:notif|decision|accept|result))/i, /\b(?:meets?|convenes?|gathers?|returns to [\p{L} ]+)\b[^.;]*\bon\W*$/iu, /^\W*closing (?:session|ceremony|keynote|plenary|remarks|dinner|party|reception|address|event|lecture)\b/i, /^\W*(?:colloquium|seminar|lecture|talk|keynote|plenary|session)\s+(?:on\b|by\b|["'\u201c\u2018])/i];
const ORGANISERS = /^\W*(?:the |our )?(?:[\w-]+ ){0,3}(?:organi[sz]ers?|committee|jury|chairs?|editors?|(?:team|board|office|agency|secretariat)) (?:will|plans?|aims?|expects?|hopes?|intends?|is going) /i;
const DID = /(?<!\b(?:be|is|are|being|get) )\b(?:was|were|met|moved|gave|took over|entered into|passed away|announced|decided|agreed|voted|adopted|signed|had (?:\w+ed|been))\b/i;
// What the reader is asked to do by then, or can do until then, and when he hears.
const BY = "\\b(?:by|until|till|before|no later than|up to(?: and including)?)(?: (?:the )?(?:close|end) of(?: the day)?| \\d\\d?(?:[:.]\\d\\d)?(?:\\s?[ap]\\.?m\\b\\.?)?| \\(?(?:AoE|UTC|GMT|CES?T|[ECMP][SD]?T)\\)?| midnight| noon| on| the)*\\W*(?:\\w+day\\W*)?$", ASKED = [
  `\\b(?:please|kindly|must|should|needs? to|ha(?:ve|s) to|(?:asked|invited|requested|required|advised|encouraged) to)\\b(?!.*\\b(?:remain|stay|keep|kept|arrive|mount|hang|remov\\w+|collect|pick up|set up|take down|leave|dismantle|check[- ]?in|present|attend|hold|have \\w+(?:ed|n)|be (?:\\w+ )?(?:available|published|open|ready|announced|released|members?|enrolled|aged|born|removed|mounted))\\b)[^.;]*${BY}`,
  `\\b(?:payable|wanted|allowed|permitted|possible)\\b[^.;]{0,20}${BY}`, `\\b(?:drop us|let us know|get in touch|opt out|write to us|we need|(?:invited|required)\\b[^.;]*\\bto (?:write|submit|send|deliver|register|pay|upload|return|confirm))\\b[^.;]*${BY}`, `\\b(?:update|send|upload|submit|book|reserve|return|confirm|check) (?:your|us|in your)\\b[^.;]*${BY}`,
  `\\bnot (?:been )?(?:settled|paid|received|confirmed|registered|submitted|returned)\\b[^.;]*${BY}`, `\\bdue to (?:the )?(?:chairs?|organi[sz]ers?|editors?|committee|reviewers?)\\W*$`, `\\b(?:stops? (?:accepting|taking)|(?:offer|discount)\\b[^.;]*\\b(?:runs out|expires|ends))\\b[^.;]*\\bon\\W*$`, `\\b(?:learn|find out|hear|know|told|informed) (?:whether|if)\\b[^.;]*\\b(?:on|by)\\W*$`, `\\bavailable only (?:until|till)\\W*$`, `\\b(?:can|may) (?:still )?(?:be )?(?:chang|edit|updat|modif|amend|cancel|withdr|transfer)\\w*\\b[^.;]*${BY}`,
  `^\\W*(?:tell|return|record|hand in|put your|share|send|complete|fill|enter|choose|vote|pay|order)\\b[^.;]*${BY}`, `\\b(?:hands?|signs?|puts?|fills?) (?:[\\w']+ ){0,4}(?:in|up|down|out|on)\\b[^.;]*${BY}`,
  "\\bmust (?:be|have) (?:\\w+ )?(?:\\w+ed|paid|sent|made)\\s*[:|\u2013\u2014-]\\W*$", `\\bif you (?:pay|book|register|order|cancel)\\b[^.;]*${BY}`, `^\\W*if you\\b(?!.*\\b(?:we|it) (?:will|are)\\b)[^.;]*,[^.;]*${BY}`, `\\b(?:who|which|that) have not (?:yet )?(?:confirmed|registered|paid|submitted|uploaded)\\b[^.;]*\\bby\\W*$`,
  `\\bhear (?:back )?from (?:us|the (?:\\w+ )?(?:committee|chairs?|organi[sz]ers?|editors?))\\b[^.;]*\\b(?:on|by)\\W*$`, `\\b(?:authors?|applicants?|candidates?|you) will (?:receive|get|hear|learn|find out|know)\\b[^.;]*\\b(?:decisions?|results?|outcomes?|notifications?|answers?|repl(?:y|ies))\\b[^.;]*\\b(?:on|by)\\W*$`].map((s) => new RegExp(s, "i"));
// The title of a talk or a rule about a deadline is no deadline.
const QUOTED = /["\u201c][^"\u201c\u201d]{6,}["\u201d]|\u2018[^\u2018\u2019]{6,}\u2019/g;
const unquoted = (s, d) => { const out = s.replace(QUOTED, (all, at) => (d && at <= d.index && at + all.length > d.index ? all : " ".repeat(all.length))); return ownWords(out).length ? out : s; };
const NEWS = /\b(?:news|(?:recent|latest) posts|updates|announcements|what['\u2019]?s new)\b/i;
// A short label that has the words of a step and is none: the organisers at work, a session, "paper mill". And the other way round.
const STAFF = "(?:reviewers?|organi[sz]ers?|committee|editors?|chairs?|jury|volunteers|t?pc|board|secretariat)", STEP_WORD = /\b(?:submi\w+|deadlines?|due|notif\w+|proposals?|papers?|abstracts?|regist\w+|camera|final|decisions?|accept\w*|early|authors?|clos\w+|demos?|posters?)\b/i;
const NO_STEP = /\b(?:(?:registration|conference|abstract|submission|acceptance|papers?) (?:kits?|bags?|desks?|counters?|statistics|figures|server|clinic|mills?|airplanes?|length rules|guidelines? (?:revised|published|updated|released|clarified))|(?:image|land) registration|abstract (?:algebra|expressionism|art)|papers? of the year|paper and pulp|pulp and paper|registered (?:guests|reports)|walk-?in registration|acceptance rate|post-?deadline papers?|last day of (?:the )?(?:[\w-]+ )?(?:conference|congress|workshops?|meeting|event|symposium|school|festival|exhibition|tutorials?|programme?)|final day of the (?:conference|congress|meeting|event))\b/gi;
const IDLE = [new RegExp(`^\\W*(?:the )?(?:[\\w-]+ ){0,2}${STAFF} (?:at work|meets?|meetings?|discuss\\w*|ranks?|reads?|builds?|scores?|converts?|packs?|assigns?|evaluates?|tours?|screens?|prepares?|compiles?|finali[sz]es?)\\b|\\((?:session \\w+|${STAFF}(?: only)?|internal|staff)\\)\\W*$|\\bat (?:the )?(?:closing|opening|gala|conference|welcome) (?:dinner|ceremony|session|banquet|reception)\\W*$`, "i"),
  /\b(?:assignment|distribution|screening|evaluation|typesetting|indexing|processing|printing|reviewing) (?:of|to) (?:the )?(?:[\w-]+ ){0,2}(?:papers?|abstracts?|submissions?|proposals?|manuscripts?|reviewers?|applications?|kits?|proceedings)\b/i,
  /\bdeadlines? (?:reminder|passed)\b|\bdeadline extensions? (?:was |is )?announced\b|\bdeadlines? to be announced\b|\b(?:down|closed) for maintenance\b/i,
  /\b(?:(?:paper|oral|poster|plenary|technical|parallel|breakout|regular|keynote) sessions? (?:\d\w?|[A-Z]|[ivx]+)|(?:oral|poster) presentations of|mini-?courses?|prize-?giving|(?:gallery|study|site) visits?|(?:library|city|campus|lab|harbou?r) tours?|clinic|closing prayer|vote of thanks|group photo|talks by|rehearsals?|dry run|migrated|activated|minted|appears? in)\b|, room \d+\W*$|\b(?:viewing|walk)\W*$|^\W*closing (?:and|&|\/) \w+/i,
  /\b(?:tea|coffee|breakfast|inauguration)\b[^.;]*\bregistration\b|\bregistration\W+(?:(?:and|with) )?(?:tea|coffee|breakfast|welcome|inauguration)\b|\bregistration at the (?:door|venue|desk)\b|\bregistration of (?:delegates|dignitaries|guests)\b/i];
const eventLabel = (name) => { const [, tail] = /^\W*(?:tutorial|workshop|panel|plenary|keynote|lecture|round ?table)s?\s*:\s+(.+)$/i.exec(name) ?? [], w = tail?.split(/\s+/) ?? []; return (w.length > 3 && (!STEP_WORD.test(`${w[0]} ${w[1]} | ${w.at(-1)}`) || / in (?:[\w-]+ ?){1,3}$/.test(tail))) || /^\W*(?:[\w-]+ ){3,}[\w-]+: (?:[\w-]+ ){1,2}session\W*$/i.test(name); };
const EVENT_ENDS = /\b(?:conference|congress|exhibit\w*|meeting|event|symposium|workshops?|festival|fair|doors?|desk|office|venue|museum|day|hall|school|bar|session|summit|reviews?|reviewing|discussion|phase|period|polls?)\b/i;
const DUE_LABEL = [/\b(?:hotel|hostel|housing|guest|room) (?:room )?blocks?\b.*\b(?:releas\w+|laps\w+|expir\w+|ends?|clos\w+)\W*$/i, /(?<!\bdiscuss\w*\b.*)\b(?:by|before|until|till|no later than|on or before|latest|up to this day)\W*$/i, /\bmust (?:reach|arrive|have|be)\b/i, /\bno (?:more |further )?refunds? (?:from|after)\W*$/i,
  /\b(?:returned?|back|sent|submitted|uploaded|e-?mailed|handed(?: in)?|lodged|filed|owed) to (?:the )?(?:[\w'-]+ ){0,3}(?:editors?|chairs?|organi[sz]ers?|secretar\w+|publishers?|printers?|treasurer|convenor|coordinator)\b/i, /\bto (?:the )?(?:[\w'-]+ ){0,2}(?:session|workshop|track|programme?|publications?|proceedings|volume|guest) (?:chairs?|editors?)\W*$/i,
  /\b(?:needed|wanted|owed|payable|handed in|lodged|(?:forms?|proofs?|slides?|agreements?|contracts?|files?|certificates?) returned)\W*$|\brsvp\b|\bto be (?:uploaded|lodged|served|supplied|attached|returned|received|submitted|confirmed|paid|settled)\b|\b(?:no longer|not) accepted (?:after|from)\W*$|\b(?:tell|let) us\b|\blast chance\b/i, /\b(?:bidding|sign-?up|offer|discount|rate|fee|price|sale|booking|reservation)s? (?:ends?|stops?|finish(?:es)?|expires?|shuts?)\W*$/i, /\b(?:applicants|candidates|students|artists|proposers|helpers|authors|speakers) (?:are |to be )?(?:told|informed|contacted|notified|hear\b|get (?:\w+ )?(?:answers?|decisions?|repl(?:y|ies)))/i, /\b(?:communication|answers?|repl(?:y|ies)|results?|decisions?)\b[^.;]{0,40}\bto (?:the |their |all )?(?:authors?|proposers?|applicants?|presenters?|candidates?|speakers?)\W*$/i];
const NOT_LABEL = /\b(?:remov\w+|dismantl\w+|clear\w*|collect\w*|announced|published|released|available|sent to (?:the )?(?:reviewers|press|print\w*))\b/i;
const labelSays = (name, whole = name) => {
  if (name.split(/\s+/).length > 14) return undefined;
  if (IDLE[0].test(whole) || eventLabel(name)) return false;
  if (/^\W*(?:final|last) call for papers\W*$/i.test(name)) return null; // sent out on that day, or closed on it
  if (!FIXED.test(name.replace(NO_STEP, " ")) || /\bdeadlines? (?:reminder|passed|to be)\b|\bextensions? (?:was |is )?announced\b/i.test(name)) {
    if (IDLE.some((re) => re.test(name))) return false;
    const left = name.replace(NO_STEP, " ");
    if (left !== name && ![SEND, ALSO, ANSWER, FIXED, LIMIT].some((re) => re.test(left))) return false;
  }
  if (DUE_LABEL[0].test(name)) return true;
  if ([OPENS, FROM, NOT_LABEL, HAPPENING].some((re) => re.test(name)) || ownWords(name).filter((w) => !/^(?:valid|open|available)$/.test(w)).length < 2) return undefined;
  return DUE_LABEL.some((re) => re.test(name)) || (/\b(?:closes?|shuts|locks)\W*$/i.test(name) && !EVENT_ENDS.test(name)) || undefined;
};
const saysDue = (page, i, name0 = nameOf(page, i)) => {
  const said = unquoted(name0), { dates, rest: all0 } = datesOf(page.units[i]), rest = unquoted(all0, dates[0]), lone = page.lone.has(i), bare = said.replace(/\((?!camera[- ]ready\))[^()]*\)/gi, " "), name = (wordy(bare) ? bare : said).replace(/(?<=\bsubmissions? of .*),? to be (?:made )?(?:available|published|shown|displayed|used)\b.*$/i, "").replace(/\bthis is not an? [\w -]*\bdeadline\b/gi, " ").replace(/[,;(\s]+upon (?:prior )?registration\b\)?/gi, " ").replace(/\bsubm\.(?= )/gi, "submission").replace(/\bnotif\.(?= )/gi, "notification").replace(/\bDL\b/g, "deadline");
  const head = headAt(page, i)?.text ?? "";
  if (lone && /; /.test(name) && dates.length === 1) {
    const all = name.split("; ").map((one) => (/\bdeadlines?\b/i.test(head) && !/\bdates\b/i.test(head)) || FIXED.test(one) || (saysDue(page, i, one) && (/\bdates\b/i.test(head) || null)));
    return all.every((x) => x === all[0]) ? all[0] : all.includes(true) && !all.includes(false) ? true : null;
  }
  if (dates.length > 1 && dates.every((d) => same(d, dates[0])) && /^\W*(?:posted|published|updated|modified) (?:on|by|at)\b/i.test(rest)) return false;
  // "You cannot register until 5 January": on that day it opens.
  if (dates.length === 1 && /\b(?:unable to|can ?not|can['\u2019]t|not be able to) (?:register|submit|apply|book|upload|pay)\b(?:[^.;]*\b(?:until|till|before)\W*$|(?=\W*$))/i.test(rest.slice(0, dates[0].index))) return false;
  if (/\b(?:registrations?(?! (?:desk|area|counter|office))|submissions?|calls?|applications?|nominations?|portal|bookings?|sales)\b[^.;,]* (?:(?:will|shall) )?(?:close[sd]?|ends?|stops?)(?: on(?: the)?)?\W*$|\b(?:ensure|make sure) (?:that )?(?:you|they|authors) (?:have )?(?:upload|submit|regist|pay|paid|sen[dt]|complet|book)\w*\b[^.;]*\bby\W*$|^\W*(?:save|secure|reserve) your (?:seat|place|spot)\b[^.;]*\b(?:before|by|until)\W*$/i.test(rest.slice(0, dates[0]?.index)) && dates.length === 1 && !dates[0].range) return true;
  if (/\byears? (?:prior to|before)\W*$|\bwill (?:then )?be (?:removed|withdrawn|excluded|dropped|deleted|taken out)\b[^.;]*\b(?:by|on)\W*$|\b(?:expected|scheduled|planned|due|likely) to (?:re-?)?open\b(?!.*\b(?:clos\w+|until|end)\b)/i.test(rest.slice(0, dates[0]?.index))) return false;
  if (/^\W*(?:peer |paper |abstract )?review(?:s|ing)?(?: (?:process|period|phase))? (?:ends?|closes?|completed?|concludes?)\W*$/i.test(name)) return false;
  const newsOf = page.units[i + 1] ?? ""; // the day a piece of news was written on, between its title and its text
  if (lone && page.lone.get(i) === i - 1 && NEWS.test(headAt(page, i)?.text ?? "") && /[.!?]$/.test(newsOf) && newsOf.split(" ").length > 5 && (/\bmore time\b/i.test(name) || !/\b(?:deadline|due|until|by|clos(?:es?|ing)|ends?)\b/i.test(name))) return false;
  if (lone && page.lone.get(i) > i && NEWS.test(headAt(page, i)?.text ?? "") && ![FIXED, ANSWER, LIMIT].some((re) => re.test(name)) && ownWords(name).length > 1 && !SEND.test(name.replace(/\bregist\w+/gi, ""))) return false; // the title of a piece of news under its day
  if (/\b(?:recent|latest) posts\b/i.test(head) && dates.length === 1 && !wordy(rest.slice(dates[0].index)) && !FIXED.test(name)) return false; // "Applications now being accepted November 30, 2026"
  if (/\bselect (?:a |your )?dates?\b/i.test(name)) return false; // a calendar to click on
  if (/\bfrom \d\d?[:.]\d\d(?: ?[ap]\.?m\.?)? (?:to|until|till) \d\d?[:.]\d\d\b/i.test(name) && !FIXED.test(name)) return false; // the hours of the desk
  if (dates.length === 1 && /\b(?:takes?|taking) place\b[^.;]*$/i.test(rest.slice(0, dates[0].index)) && !/\b(?:deadlines?|due|by|until|before)\b/i.test(rest.slice(0, dates[0].index))) return false;
  // A piece of news under the day it was written on, and the foot of the page.
  if (lone && (/^\W*(?:see|read|visit|check|go to|click)\b(?!.*\bdeadline\b)[^:]{0,60}$/i.test(name) || (/[.!]\W*$/.test(name) && /\b(?:was|were|has been|have been|is now|are now|is possible|are possible)\b/i.test(name) && !/\b(?:due|must|by|until|before)\b/i.test(name)))) return false;
  if (dates.length === 1 && (/\blast (?:update|change|modification|revision|edit)(?:ed|d)?(?: on)?\W*$|\blast (?:updated|modified|changed|revised|edited)\b[^.;]{0,12}$/i.test(rest.slice(0, dates[0].index)) || /^\W*(?:submitted|created|uploaded|added|written|edited)(?: (?:on|by [^:|]{2,40}))*\W*$/i.test(name))) return false;
  if (/\b(?:dates?|tracks?|venue|keynotes?|speakers?|programme?|hotels?|fees?|website|site|templates?)\b.*\b(?:fixed|set|chosen|added|changed|decided|found|updated)\W*$/i.test(name) && !/\b(?:must|to) be\b/i.test(name)) return false; // "Decision date fixed", a piece of news
  if (dates.length === 1 && !dates[0].range && !dates[0].from) {
    const [upTo, after] = [rest.slice(0, dates[0].index), rest.slice(dates[0].index)];
    if (NOT_ASKED.some((re) => re.test(upTo)) || (ORGANISERS.test(upTo) && !ANSWER.test(upTo) && !/\b(?:contact|respond|reply|answer|write to|accept|select|review|comment|feedback|invitation|letter|inform(?!ation)|let)\w*\b/i.test(upTo.replace(ORGANISERS, " "))) || (/^\W*(?:on|by)?\W*$/i.test(upTo) ? DID.test(after.replace(/\b(?:decisions?|results?|outcomes?|notifications?|acceptances?) announced\W*$/i, " ")) : /\bon\W*$/i.test(upTo) && DID.test(upTo) && !/\b(?:deadlines?|closing dates?)\b[^.;]{0,30}\b(?:was|were) on\W*$/i.test(upTo)) || /^\W*\d[\d,]* (?:\p{L}+ )?(?:abstracts|papers|submissions|registrations) (?:(?:were|have been) )?(?:received|accepted|submitted)\b/iu.test(after)) return false;
    if (FROZEN.test(upTo) || ASKED.some((re) => re.test(upTo)) || (/\b(?:booked|paid|ordered|registered) (?:and \w+ )?by\W*$/i.test(upTo) && /^\W*(?:is|are|will be) (?:offered|charged|eligible|considered|included|given)\b/i.test(after)) || (/^\W*after\W*$/i.test(upTo) && /^\W*(?:the |a )?(?:standard|regular|full|late|normal|on-?site) (?:registration )?(?:rate|fee|price)s?\b[^.;]*\b(?:appl(?:y|ies)|charged|valid)\b/i.test(after)) || (/\b(?:arriv\w+|received|submitted|sent|registered|cancell?\w*)\b[^.;]* after\W*$/i.test(upTo) && /\b(?:cannot|can not|will not|won['\u2019]t) (?:be|refund)\b/i.test(upTo + after)) || (/\b(?:find out|hear|learn|know|informed|told)\b[^.;]* (?:on|by)\W*$/i.test(upTo) && /^\W*(?:whether|if)\b.*\b(?:accept|select)/i.test(after))) return true;
  }
  if (/\b(?:party|reception|ice-?breaker|cocktails?|banquet|gala|breakfast|lunch|dinner)\b|^\W*meeting (?:and|at|for|point|with)\b/i.test(name) && !/\b(?:deadline|due|clos(?:e|es|ing)|last|until|before|by|book\w*|rsvp|tickets?|order\w*|sign\W?up|submi\w+|fees?|rates?|prices?|costs?)\b/i.test(name)) return false;
  if (dates.length === 1 && /\b(?:registrations?|submissions?|deadlines?|calls?|applications?|bird)\b[^.;]{0,30}\b(?:has|have) been extended (?:to|until|till)\W*(?:\w+day\W*)?$/i.test(rest.slice(0, dates[0].index))) return true;
  if (dates.length === 1 && !dates[0].range && /^\W*(?:conference|journal|workshops?|tutorials?|symposium)\W*$/i.test(name) && /\b(?:deadline|due)\W*$/i.test(titleAt(page, i) ?? "")) return true; // "Submission Deadline" / "Conference | 28 February"
  if (/\b(?:results?|decisions?|applications?|grants?|awards?) (?:(?:is|are|will be) )?(?:announced|communicated|sent|made known) to (?:the |all )?(?:applicants|authors|participants|candidates|nominees)\W*$/i.test(name) && dates.length === 1 && !dates[0].range) return true;
  if (/\belections? (?:results?|winners?)\b/i.test(name)) return false;
  if (dates.length === 1 && !dates[0].range && (/^\W*submissions? (?:to|for|of) (?!.*\b(?:open\w*|starts?|begins?|will|is|are|be|from|presented|held)\b)[^:]{3,60}$/i.test(noted(name).replace(/[\s:]+$/, "")) || /^\W*(?:last|final|second|third|1st|2nd|3rd) (?:cfp|call)\b[^.;]{0,30}\b(?:until|till|by)\W*$/i.test(rest.slice(0, dates[0].index)) || (/\bcloses?\W*$/i.test(name) && /\b(?:11|23)[:.]59/.test(page.units[i])))) return true;
  if (/^\W*exhibit\w* (?:move|load|set)[- ]?(?:in|up|out)\b|\bexhibits? open\b/i.test(name)) return false;
  if (/^\W*(?:[\w-]+ ){0,3}notifications?(?: (?:are )?(?:sent|out))?\W+(?:and )?registrations? opens?\W*$/i.test(name)) return true;
  if (/\b(?:registrations?|fees?|rates?|prices?|payments?|bookings?)\W+after\W*$/i.test(name) && !/\b(?:cancel|refund|withdr|chang)/i.test(name) && dates.every((d) => same(d, dates[0]))) return false; // the head of a column: "Registration after 3rd March 2027"
  if (/\bdue (?:upon|(?:at|on) (?:signing|booking|receipt|arrival))\b/i.test(name) && !FIXED.test(name)) return false;
  if (dates.length !== 1 || dates[0].range || dates[0].from || (lone && !name)) return true;
  const told = lone || listed(page.units[i]) ? labelSays(name, said) : undefined;
  if (told !== undefined) return told;
  // "Early fee before 12 January", "late fee from 12 January": the last day is the one before.
  if (/(?<!\bor )\bbefore\W*$/i.test(rest.slice(0, dates[0].index)) && page.units.some((u) => { const d = firstDay(u); return d && same(d, dates[0]) && /\b(?:from|since)\W*$/i.test(restOf(u).slice(0, d.index)); })) return null;
  const tier = rest.slice(0, dates[0].index);
  if (UP_TO.test(tier) && !OPENS.test(tier) && (/[$\u20ac\u00a3\u00a5]\s?\d|\d\s?(?:[$\u20ac\u00a3\u00a5]|euros?\b|pounds?\b|yen\b)|\b(?:EUR|USD|GBP|SEK|NOK|DKK|CHF|AUD|CAD)\s?\d/i.test(tier) || /^\W*(?:(?:super|very)[ -])?(?:early|advance|late|regular|standard|full|normal|lower)(?:[ -](?:bird|prices?|fees?|rates?|tickets?|bookings?|registrations?|payers?)){0,2}\W*(?:until|till|by|up to|through|ends?|before|to)?\W*$/i.test(tier))) return true;
  if (/\b(?:prices?|fees?|rates?|costs?)\b[^.;]*\b(?:go(?:es)? up|rises?|increases?) after\W*$/i.test(tier)) return true;
  const before = rest.slice(0, dates[0].index).replace(/\([^()]*\)|\b\w+day\W*$/gi, " ");
  const own = !lone && ownWords(before).length ? name.replace(/\bopen\W*$/i, "") : name, send = SEND.test(/^\W*(?:valid|open|available)\W*$/i.test(own) ? head : own), also = ALSO.test(lone || (!ownWords(before).length && !/\b(?:will|is|are|be)\b/i.test(own)) ? own : before), unsure = (send || ALSO.test(own) || ANSWER.test(own)) && !HAPPENING.test(own) && !SHOWN.test(own) ? null : false;
  if (/\((?:deadline|due)\b[^()]*\)/i.test(said) || /\bno (?:\w+ )?refunds?\b[^.;]*(?<!\bon or )\bafter\W*$/i.test(before) || (/\bcancel\w*\b[^.;]*(?<!\bon or )\bafter\W*$/i.test(before) && /\bfull (?:amount|fee|price)\b|\bno refund|\bnot (?:be )?refund|\bcharged? \w*\W?\d+ ?%|\bcancell?ation (?:fee|charge)/i.test(rest.slice(dates[0].index))) || /\b(?:rates?|fees?|prices?)\b.*\bincreas\w+\b.*\bafter\W*$/i.test(before)) return true;
  if (/\b(?:with|received?|have) no (?:\w+ )?(?:decision|answer|reply|response|notification|news|e-?mail) by\W*$/i.test(before) || /\bno longer appl|\bnotif\w+ .*\b(?:details|(?:presentation|session) times?|schedule|programme?)\W*$/i.test(name) || (NEWS.test(`${page.under[i].at(-1)?.text} ${titleAt(page, i)}`) && !wordy(before.replace(FILLER, " ")) && (/\b(?:released|closed|updated?|extended|extension|published|live|online|announced)\W*$|\b(?:added|delay|received|updated)\b|^\W*extended \w+\W*$/i.test(own) || (!FIXED.test(own) && (/[?!]\W*$|\bnow\b/i.test(own) || own.split(" ").length > 4 && !/\b(?:proposals?|papers?|abstracts?|submissions?|notifications?|applications?)\W*$/i.test(own)))))) return false;
  // "Papers accepted by 1 July will form the programme" asks for nothing.
  if (page.told.has(i) || (send && /\bopen\b.* from .* to\W*$/i.test(before))) return true;
  if (/\b(?:until|by)\W*$/i.test(head) || /^\W*closes(?: on)?\W*$/i.test(own) || (/^\W*by\W*$/i.test(before) && /\bmust\b/.test(own)) || /\b(?:must|ha(?:ve|s) to|needs? to|required to) (?:be (?:\w+ )?(?:registered|paid|submitted|received|completed|uploaded|sent|made|answered|returned)|register|submit|pay|send|confirm|upload|complete)\b[^.;]*\bby(?: the)?\W*$/i.test(before) || /\b(?:contact|(?<!\b(?:via|by) )e-?mail|notify|inform|let us know|rsvp|sign up)\b(?!.*\b(?:we|will)\b).* (?:by|before)\W*$|\b(?:hear from us|respond to .*applicants|(?:applicants|candidates|speakers) will be contacted|accepted \w+ will be announced\s*) by\W*$/i.test(before)) return true;
  if (stamped(page.units[i]) || (/\d:\d\d ?[-\u2013] ?\d+:\d\d/.test(said + page.units[i]) && !DUE.test(name)) || /^\W*(?:posted|published|updated|modified)\b(?!.*\bdue\b)|\((?:start|open|begin)\w*\)|[-\u2013(]\s*updated\b|^\W*\d\d?[:.]\d\d\W+(?:to )?\d\d?[:.]\d\d\b/i.test(said) || /\bembargoed\b|\bonwards?\b|\bdeadlines? .*\bwill be (?:announced|confirmed|published|posted)\b|\bwe expect\b|\brefunds will be\b|\b(?:on-?demand|recordings?|videos?)\b.*\b(?:access|viewing)\W*$|^\W*sending (?:out )?(?:of )?(?:the )?(?:instructions|information|programm?e|invitations)\b|\w.*\breminders?(?: before| by)?\W*$/i.test(own) || /\bwho (?:(?:have|had|has) )?(?:not )?(?:yet )?\w+ed\b(?:(?!\b(?:must|should|will|can|may|need|please|are|is|submit|register)\b)[^.;]){0,60}\b(?:before|by)\W*$/i.test(before) || FROM.test(wordy(before) ? before : own) || /\b(?:(?<!\bbe )(?:published|completed) before|as of|enrolled on|(?:membership|visa|passport)\b.* (?:through|to)|(?:videos?|recordings?|membership|visa)\b.* until|removed by(?: \d+[ap]m on)?)\W*$|\b(?:held|presented|moved|changed|tak(?:es?|ing) place) (?:on|from|during)\b[^:;]*$|\b(?:papers|abstracts|articles|manuscripts|posters|work|those) (?:accepted|selected|published|presented)(?: (?!must|should|need|have|has|can|may|will|are|is)[\w-]+){0,5} by\W*$/i.test(before)) return false;
  if ((listed(page.units[i]) || lone) && /^\W*(?:[\w-]+ ){0,3}(?:abstract|paper|manuscript|proposal)s? submissions?\W*$/i.test(name) && !/\b(?:open|start|begin|review|call)/i.test(name)) return true;
  if ((listed(page.units[i]) || lone) && [titleAt(page, i), head, ...name.split(": ").slice(0, -1)].some((t) => STEP_TITLE.test(t) && (/notif|decision/i.test(t) || !/\b(?:conference|congress|meeting|summit|event|ceremony|day)/i.test(own))) && !/\b(?:open|start|begin|review|releas|publi|announce|available|template|online\W*$)/i.test(own)) return true;
  if (/\b(?:11|23)[:.]59\b/.test(page.units[i]) && listed(page.units[i]) && [titleAt(page, i), head].some((t) => /\bdeadlines\b/i.test(t) && DUE_TITLE.test(t)) && !HAPPENING.test(own)) return true;
  if ([titleAt(page, i), head, columnOf(page, i)].some((t) => DUE_TITLE.test(t?.replace(HOUR_TAIL, ""))) && (listed(page.units[i]) || columnOf(page, i)) && !HAPPENING.test(own) && !SHOWN.test(own.replace(/\bcalls? for\b/i, "")) && !/\breviewe?|\bdiscussion|^(?!.*\b(?:for|doctoral)\b).*\b(?:conference|congress|symposium|meeting|summit|school|event|festival|workshops?|day|ceremony|webinars?)\b/i.test(own) && !(/\b20\d\d (?:tutorial|workshop|doctoral|conference|main|industry)/i.test(own) && !SEND.test(own))) return true;
  if ([titleAt(page, i), head].some((t) => /\bopen(?:s|ing)\W*$/i.test(t ?? "")) && ![FIXED, LIMIT, ANSWER].some((re) => re.test(own))) return false;
  if (!FIXED.test(own) && /\b(?<!\bmust )(?:be|is|are) (?:made )?(?:available(?! (?:until|till|through|up to)\b)|released|announced|published|posted|listed|distributed|circulated)\b/i.test(ownWords(before).length ? before : own)) return ANSWER.test(own.split(/\b(?:after|following|once)\b/i)[0]) || (/^\W*(?:(?:an?|the|more|further) )?(?:links?|details|information|instructions|templates?)\b/i.test(own) ? false : unsure);
  if (FIXED.test(own) || /^(?:\w+ )?notifications? (?:whether|if|of whether)\b/i.test(own) || ((send || also) && UP_TO.test(before) && !/embargo|\bdesk\b|\bappear/i.test(own))) return true;
  if (!lone && (/\b(?:must|will|is|are|be|been|can|may|you|we|your|our|they)\b/i.test(own) || (own.split(" ").length > 14 && !listed(page.units[i])))) return (ANSWER.test(own) && TOLD.test(own)) || (send && LIMIT.test(own)) || (ALSO.test(own) && /\bmust be (?:in|made|paid|sen[dt]|received|returned|completed|uploaded)\b/i.test(own)) || unsure;
  if (ORDER.test(own) || /\b(?:competitions?|contests?|challenges?|polls?|surveys?|lotter(?:y|ies)|auctions?) closes?\W*$|\b(?:system|portal|platform|site|website|window) (?:closes?|closing)\W*$/i.test(own)) return true;
  if (/^\W*(?:presenter|author|speaker)s?['\u2019]? registrations?\W*$/i.test(own) && page.notes.some((n) => /\ball (?:\w+ )?deadlines\b/i.test(n.unit) && noteReaches(n, i, page))) return true;
  if (HAPPENING.test(own) || /^\W*reviews? to authors/i.test(own)) return false;
  // "Résumé uploads", then "Uploads close".
  if (!LIMIT.test(own) && !ANSWER.test(own) && linesOf(page, (k) => { const d = firstDay(page.units[k]), t = nameOf(page, k); return d && k > i && k - i < 6 && /\bclos(?:e|es|ing)\W*$/i.test(t) && !OPENS.test(t) && ownWords(t).some((w) => w !== "registration" && ownWords(own).includes(w)); }).length) return null;
  if (!ANSWER.test(own) && linesOf(page, (k) => datesIn(page.units[k]) && (same(firstDay(page.units[k]), dates[0]) ? /\bregist/i.test(own) && /\bregist\w+ opens?\b/i.test(nameOf(page, k)) : [k, i].map((n) => titlesOver(page, n).find((t) => t !== nameOf(page, n))).every((t, _, all) => t === all[0]) && flat(nameOf(page, k)) === `${flat(own)} deadline`)).length) return null;
  if (UP_TO.test(before) && ownWords(own).length < 3 && /\bregist|\bfees?\b|\brates?\b/i.test(head)) return true;
  if (TIER.test(own) && !nextFee(page, dates[0])) return (dates[0].day > 1 && !/site/i.test(own) && linesOf(page, (k) => { const { dates: [e] } = datesOf(page.units[k]), u = saying(page, k); return e && /\bearly\b.*\bregist/i.test(u) && !OPENS.test(u) && dayOf({ ...dates[0], year: 2000 }) - dayOf({ ...e, year: 2000 }) > 7 * 864e5; }).length > 0) || null;
  return ANSWER.test(own) || ((send || ALSO.test(own)) && LIMIT.test(own)) || (send && !SHOWN.test(own)) || unsure;
};

const DUE = /\b(?:last day (?:for|to)|deadlines?|due(?! diligence)|clos(?:es?|ing)|until|no later than|submit|be submitted|submissions?|proposals?|applications?)\b/i;
const HAPPENS = /\b(?:accept(?:ance|ation)s?|results?|announce\w*|releas\w+|posted|publi(?:sh|c)\w*|sessions?|days?|desk)\b/i;
const EVENT_DAY = /^(?:workshops|tutorials|.{0,60}\bday)$/i;
const asksFor = (quote) => isDeadline({ label: "", quote });
export const isDeadline = (v) => {
  const words = squash(restOf(v.quote)).replace(/^[\s|:,.-]+|[\s|:,.-]+$/g, "");
  if (EVENT_DAY.test(words) && !DUE.test(words) && (/day$/i.test(words) || !/\b(?:deadlines?|due)\b/i.test(v.label))) return false;
  const said = `${v.label} ${v.quote}`;
  if (!DUE.test(said) && (HAPPENS.test(said) || ["demo", "poster", "tutorial"].includes(kindOf(said)))) return false;
  return kindOf(said) !== "notification" && !OPENS.test(said) && !/\b(?:starts?|begins?|takes? place|held (?:on|from)|expir\w+|last modified|published online)\b/i.test(said)
    && (kindOf(said) !== null || /\b(?:last day (?:for|to)|deadlines?|due(?! diligence)|clos(?:es?|ing)|until|no later than|by)\b/i.test(said));
};

// One answer holds about 35 rows, and a longer one loses all.
export function partsOf(page, all = page.rows, max = 6000) {
  const rows = all.filter((r) => !r.odd);
  const size = Math.ceil(rows.length / Math.max(1, Math.round(rows.length / 20)));
  const at = new Map(rows.map((r) => [r.i, r.row])), loose = new Set(linesOf(page, (i) => {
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
    const over = headAt(page, i), title = at.has(i) && !page.lone.has(i) ? groupAt(page, i) : null, add = (s) => { part.text += `${s}\n`; };
    if (over && over !== head) { add(`# ${over.text}`); group = null; }
    if (title && title !== group) add(title);
    [head, group] = [over, title];
    const before = page.units[i - 1];
    if (before && !at.has(i - 1) && !loose.has(i - 1) && before !== over?.text && before.replace(/:$/, "") !== title && !page.lone.has(i)) add(before.slice(0, 300));
    if (at.has(i)) { part.rows.push(at.get(i)); add(`[${at.get(i)}] ${saying(page, i).slice(0, 700)}`); } else add(text);
  }
  return parts;
}
