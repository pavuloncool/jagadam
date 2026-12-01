/**
 * Zaproszenie kalendarzowe (iCalendar, RFC 5545) dla kursanta: jedna lekcja, METHOD:REQUEST albo CANCEL.
 * Ten sam UID dla lekcji przez cały czas; SEQUENCE rośnie przy każdej zmianie, więc kalendarz kursanta
 * (Google, Apple, Outlook) nadpisuje albo usuwa wydarzenie zamiast dodawać nowe.
 */
export type Invite = {
  uid: string;
  sequence: number;
  start: number; // UTC, s
  end: number;
  title: string;
  description: string;
  organizer: string; // e-mail
  organizerName: string;
  attendee: string;
  attendeeName: string;
  method: "REQUEST" | "CANCEL";
};

const utc = (s: number) => new Date(s * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Tekst w polu iCalendar: ucieczka \ ; , i nowych linii. */
const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Zawijanie linii do 75 bajtów (wymóg RFC; dłuższe linie część klientów ucina). */
function fold(line: string) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function buildInvite(i: Invite) {
  const lines = [
    "BEGIN:VCALENDAR",
    "PRODID:-//Jagadam//Lekcje//PL",
    "VERSION:2.0",
    "CALSCALE:GREGORIAN",
    `METHOD:${i.method}`,
    "BEGIN:VEVENT",
    `UID:${i.uid}`,
    `SEQUENCE:${i.sequence}`,
    `DTSTAMP:${utc(Math.floor(Date.now() / 1000))}`,
    `DTSTART:${utc(i.start)}`,
    `DTEND:${utc(i.end)}`,
    `SUMMARY:${esc(i.title)}`,
    `DESCRIPTION:${esc(i.description)}`,
    `ORGANIZER;CN=${esc(i.organizerName)}:mailto:${i.organizer}`,
    `ATTENDEE;CN=${esc(i.attendeeName)};ROLE=REQ-PARTICIPANT;PARTSTAT=${i.method === "CANCEL" ? "DECLINED" : "NEEDS-ACTION"};RSVP=FALSE:mailto:${i.attendee}`,
    `STATUS:${i.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
