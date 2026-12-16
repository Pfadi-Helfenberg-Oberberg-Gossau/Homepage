// Builds iCalendar (.ics) feeds from Directus program entries.
//
// Written by hand instead of with a library: the times come from Directus
// as local Swiss times, so they are written as-is with TZID=Europe/Zurich
// and need no timezone conversion.

export type ProgramEntry = {
  id: number;
  status: "published" | "draft" | string;
  /** All Stufen this entry belongs to, e.g. ["Wolfsstufe", "Pfadistufe"] */
  stufen: string[] | null;
  Titel?: string | null;
  Ort?: string | null;
  Schlussort?: string | null;
  Startzeit?: string | null;
  Schlusszeit?: string | null;
  Mitnehmen?: string | string[] | null;
  Zusatzinfos?: string | null;
  Datum: string;
  Enddatum?: string | null;
};

export type FeedOptions = {
  /** Calendar name shown in the calendar app */
  name: string;
  /** Stufe of this feed, used in the default title of untitled entries */
  stufe: string;
  /** Link shown at the end of each description */
  pageUrl: string;
};

const TZID = "Europe/Zurich";

/** Appended to the title of planned entries whose details are not known yet */
const PROVISORISCH_SUFFIX = " (provisorisch)";

// Static VTIMEZONE for Europe/Zurich (CET/CEST, EU rules)
const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  `TZID:${TZID}`,
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0200",
  "TZNAME:CEST",
  "DTSTART:19700329T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0200",
  "TZOFFSETTO:+0100",
  "TZNAME:CET",
  "DTSTART:19701025T030000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];

// ---------------------------------------------------------------- helpers

const dateOnly = (value: string) => value.slice(0, 10);

/** "2026-12-05" -> "20261205" */
const icsDate = (value: string) => dateOnly(value).replaceAll("-", "");

/** "14:00:00" or "14:00" -> "140000" */
const icsTime = (value: string) => {
  const [h = "00", m = "00", s = "00"] = value.split(":");
  return `${h.padStart(2, "0")}${m.padStart(2, "0")}${s.slice(0, 2).padStart(2, "0")}`;
};

/** "2026-12-05" -> "2026-12-06" (all-day events end exclusive) */
const nextDay = (value: string) => {
  const [y, m, d] = dateOnly(value).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + 1));
  return date.toISOString().slice(0, 10);
};

/** Current time in UTC, e.g. "20261216T230000Z" */
const icsNowUtc = () =>
  new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Escape text values as RFC 5545 requires */
const escapeText = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");

/** Fold lines longer than 75 octets (UTF-8 aware) */
const fold = (line: string) => {
  const encoder = new TextEncoder();
  let out = "";
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      out += current + "\r\n ";
      current = "";
      bytes = 1; // the leading space of the continuation line
    }
    current += char;
    bytes += size;
  }
  return out + current;
};

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü",
  szlig: "ß", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç",
  laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…",
};

/** Turn WYSIWYG HTML from Directus into plain text for calendar apps */
export const htmlToText = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name] ?? match)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const formatTime = (time: string) => time.slice(0, 5);

const formatPunkt = (time?: string | null, ort?: string | null) =>
  [time && `${formatTime(time)} Uhr`, ort].filter(Boolean).join(", ");

// ----------------------------------------------------------------- events

function buildDescription(p: ProgramEntry, pageUrl: string) {
  const parts: string[] = [];

  if (p.status !== "published") {
    parts.push("Infos folgen. Zeiten und Treffpunkt werden in der Woche vor der Aktivität ergänzt.");
  } else {
    const start = formatPunkt(p.Startzeit, p.Ort);
    const end = formatPunkt(p.Schlusszeit, p.Schlussort || p.Ort);
    if (start) parts.push(`Startpunkt: ${start}`);
    if (end) parts.push(`Schlusspunkt: ${end}`);
    if (p.Mitnehmen) {
      const mitnehmen = Array.isArray(p.Mitnehmen) ? p.Mitnehmen.join(", ") : p.Mitnehmen;
      parts.push(`Mitnehmen / Anziehen: ${mitnehmen}`);
    }
  }

  if (p.Zusatzinfos) {
    const text = htmlToText(p.Zusatzinfos);
    if (text) parts.push(`Zusatzinfos:\n${text}`);
  }

  parts.push(`Alle Infos: ${pageUrl}`);
  return parts.join("\n\n");
}

function buildEvent(p: ProgramEntry, options: FeedOptions, stamp: string) {
  const lastDay = p.Enddatum || p.Datum;

  // Confirmed programs with a start time get real times, everything else
  // (planned dates without details) is shown as an all-day event.
  const timed = p.status === "published" && Boolean(p.Startzeit);
  const provisorisch = p.status !== "published";

  const baseTitle = p.Titel || `Pfadiaktivität ${options.stufe}`;
  const summary = provisorisch ? baseTitle + PROVISORISCH_SUFFIX : baseTitle;

  const lines = [
    "BEGIN:VEVENT",
    `UID:program-${p.id}@pfadigossau.ch`,
    `DTSTAMP:${stamp}`,
  ];

  if (timed) {
    // Without an end time, assume the program ends after three hours
    const endTime = p.Schlusszeit || addHours(p.Startzeit!, 3);
    lines.push(
      `DTSTART;TZID=${TZID}:${icsDate(p.Datum)}T${icsTime(p.Startzeit!)}`,
      `DTEND;TZID=${TZID}:${icsDate(lastDay)}T${icsTime(endTime)}`,
    );
  } else {
    lines.push(
      `DTSTART;VALUE=DATE:${icsDate(p.Datum)}`,
      `DTEND;VALUE=DATE:${icsDate(nextDay(lastDay))}`,
    );
  }

  lines.push(
    `SUMMARY:${escapeText(summary)}`,
    // Official marker for provisional events, shown by e.g. Outlook
    `STATUS:${provisorisch ? "TENTATIVE" : "CONFIRMED"}`,
  );
  if (timed && p.Ort) lines.push(`LOCATION:${escapeText(p.Ort)}`);
  lines.push(
    `DESCRIPTION:${escapeText(buildDescription(p, options.pageUrl))}`,
    // Planned dates are shown as free so they do not block the calendar
    `TRANSP:${timed ? "OPAQUE" : "TRANSPARENT"}`,
    "END:VEVENT",
  );

  return lines;
}

function addHours(time: string, hours: number) {
  const [h, m] = time.split(":").map(Number);
  const total = Math.min(h + hours, 23) * 60 + (h + hours > 23 ? 59 : m);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}:00`;
}

// ------------------------------------------------------------------- feed

export function buildCalendar(entries: ProgramEntry[], options: FeedOptions) {
  const stamp = icsNowUtc();

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pfadi Gossau//Programm//DE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(options.name)}`,
    `X-WR-TIMEZONE:${TZID}`,
    // Hints for how often apps should refresh (not every app follows them)
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
    ...VTIMEZONE,
    ...entries.flatMap((p) => buildEvent(p, options, stamp)),
    "END:VCALENDAR",
  ];

  return lines.map(fold).join("\r\n") + "\r\n";
}