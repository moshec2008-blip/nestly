"use client";

import type { FinanceTransaction } from "@/data/finance";
import { mutate } from "@/components/simple/data";
import { isTrip, type Trip } from "@/components/simple/trips";
import type { FamilyTask } from "@/data/tasks";
import { isFamilyTask } from "@/data/tasks";
import { storageKeys } from "@/lib/storageKeys";
import { createUuid } from "@/utils/ids";

/** One flight as printed on the ticket: every time is local to its own airport. */
export type TripFlight = {
  number: string;
  from: string;
  fromCity: string;
  to: string;
  toCity: string;
  terminal?: string;
  departDate: string;
  departTime: string;
  arriveDate: string;
  arriveTime: string;
  /** IANA zones of the two airports, when known. */
  fromZone?: string;
  toZone?: string;
  /** Printed on the document; used only to check the times that were read. */
  durationMinutes?: number;
};

export const DOC_KINDS = [
  { id: "flight", label: "טיסה", icon: "✈️", category: "טיסות" },
  { id: "stay", label: "לינה", icon: "🛏️", category: "לינה" },
  { id: "transport", label: "רכב ותחבורה", icon: "🚗", category: "תחבורה" },
  { id: "ticket", label: "כרטיס כניסה", icon: "🎟️", category: "אטרקציות" },
  { id: "insurance", label: "ביטוח", icon: "🛡️", category: "אחר" },
  { id: "other", label: "אחר", icon: "📄", category: "אחר" },
] as const;
export type DocKind = (typeof DOC_KINDS)[number]["id"];
export const kindOf = (id: string) => DOC_KINDS.find((kind) => kind.id === id) ?? DOC_KINDS[DOC_KINDS.length - 1];

export type TripDoc = {
  id: string;
  kind: DocKind;
  title: string;
  bookingRef?: string;
  passengers?: string[];
  baggage?: string;
  startDate?: string;
  endDate?: string;
  flights: TripFlight[];
  /** The original file (see receiptPhotos.ts). */
  files: string[];
  /** What each file is ("שובר השכרה"), in the same order. */
  fileNames?: string[];
  expenseId?: string;
  taskIds?: string[];
  addedAt: string;
};

// ---------- Times ----------

/** Airports families here fly to most. Anything else uses the zone that was read, once checked. */
const ZONES: Record<string, string> = {};
const zone = (name: string, codes: string) => codes.split(" ").forEach((code) => (ZONES[code] = name));
zone("Asia/Jerusalem", "TLV ETM HFA");
zone("Europe/Warsaw", "KRK WAW WMI KTW WRO GDN POZ RZE LUZ LCJ");
zone("Europe/London", "LHR LGW STN LTN LCY MAN EDI GLA BHX BRS");
zone("Europe/Paris", "CDG ORY BVA NCE LYS MRS TLS SXB");
zone("Europe/Rome", "FCO CIA MXP LIN BGY VCE VRN NAP BLQ PSA CTA TRN");
zone("Europe/Berlin", "BER FRA MUC HAM DUS CGN STR FMM HHN");
zone("Europe/Zurich", "ZRH GVA BSL");
zone("Europe/Vienna", "VIE SZG INN");
zone("Europe/Budapest", "BUD DEB");
zone("Europe/Prague", "PRG");
zone("Europe/Bratislava", "BTS");
zone("Europe/Athens", "ATH SKG RHO HER CFU KGS JMK JTR");
zone("Asia/Nicosia", "LCA PFO");
zone("Europe/Bucharest", "OTP CLJ IAS SBZ");
zone("Europe/Chisinau", "KIV RMO");
zone("Europe/Sofia", "SOF VAR BOJ");
zone("Europe/Madrid", "MAD BCN AGP PMI VLC");
zone("Europe/Lisbon", "LIS OPO");
zone("Europe/Amsterdam", "AMS EIN");
zone("Europe/Brussels", "BRU CRL ANR");
zone("Europe/Copenhagen", "CPH");
zone("Europe/Stockholm", "ARN");
zone("Europe/Oslo", "OSL");
zone("Europe/Vilnius", "VNO KUN");
zone("Europe/Riga", "RIX");
zone("Europe/Belgrade", "BEG");
zone("Europe/Zagreb", "ZAG SPU DBV");
zone("Europe/Podgorica", "TGD TIV");
zone("Europe/Tirane", "TIA");
zone("Europe/Istanbul", "IST SAW AYT");
zone("Asia/Tbilisi", "TBS BUS KUT");
zone("Asia/Dubai", "DXB AUH DWC");
zone("America/New_York", "JFK EWR LGA MIA FLL BOS IAD PHL ATL MCO DTW CLE");
zone("America/Toronto", "YYZ YUL");
zone("America/Chicago", "ORD DFW IAH");
zone("America/Los_Angeles", "LAX SFO LAS SEA");
zone("America/Sao_Paulo", "GRU");
zone("America/Argentina/Buenos_Aires", "EZE");
zone("Asia/Bangkok", "BKK HKT");
zone("Africa/Johannesburg", "JNB CPT");

export function airportZone(code: string, suggested?: string): string | undefined {
  const known = ZONES[code.trim().toUpperCase()];
  if (known) return known;
  if (!suggested) return undefined;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: suggested }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isTime = (value: unknown): value is string => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Wall clock (as if UTC) shown in a zone at a moment. */
function wall(at: number, timeZone: string): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(at))
      .map((part) => [part.type, part.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** The moment a local date and time happen in a zone. */
export function momentOf(date: string, time: string, timeZone: string): number {
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  let guess = asUtc;
  for (let round = 0; round < 2; round++) {
    const shown = wall(guess, timeZone);
    guess += asUtc - Date.parse(`${shown.date}T${shown.time}:00Z`);
  }
  return guess;
}

/** Real minutes in the air, by the two airports' own clocks. */
export function flightMinutes(flight: TripFlight): number | null {
  const { departDate, departTime, arriveDate, arriveTime, fromZone, toZone } = flight;
  if (!fromZone || !toZone || !isDate(departDate) || !isTime(departTime) || !isDate(arriveDate) || !isTime(arriveTime)) return null;
  return Math.round((momentOf(arriveDate, arriveTime, toZone) - momentOf(departDate, departTime, fromZone)) / 60_000);
}

/** The times read do not add up: a wrong digit, a wrong day, or not the printed duration. */
export function flightLooksWrong(flight: TripFlight): boolean {
  const minutes = flightMinutes(flight);
  if (minutes === null) return !isDate(flight.departDate) || !isTime(flight.departTime);
  return minutes <= 0 || minutes > 20 * 60 || Boolean(flight.durationMinutes && Math.abs(minutes - flight.durationMinutes) > 10);
}

export function formatDuration(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")} שעות`;
}

// ---------- What was read ----------

export type ReadDoc = {
  kind: DocKind;
  title: string;
  bookingRef: string;
  passengers: string[];
  baggage: string;
  issueDate: string;
  startDate: string;
  endDate: string;
  total: number;
  currency: string;
  /** False: no currency was found beside the price, and the family has to choose it. */
  currencyRead: boolean;
  flights: TripFlight[];
  fileNames: string[];
  /** Separate tickets or bills that make up the total (two passengers, two tickets). */
  payments: Array<{ passenger: string; amount: number }>;
};

/** Every ticket counts, also at the same price; the same ticket number twice is one payment. */
function readPayments(raw: unknown, currency: string): ReadDoc["payments"] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : []).slice(0, 20).flatMap((item) => {
    const amount = Math.round(Number(item?.amount) * 100) / 100;
    const number = text(item?.number, 40).replace(/\W/g, "");
    const other = text(item?.currency, 3).toUpperCase();
    if (!(amount > 0) || (other && other !== currency) || (number && seen.has(number))) return [];
    if (number) seen.add(number);
    return [{ passenger: text(item?.passenger), amount }];
  });
}

const text = (value: unknown, max = 80) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/**
 * On a flight home the only terminal printed is often the arrival one at Ben Gurion, and the reading
 * hands it to the airport abroad. Better no terminal (the original has it) than a wrong one.
 */
function departureTerminal(value: string, to: string, arrival: string): string | undefined {
  const name = value.replace(/^(terminal|טרמינל)\s*/i, "").trim();
  return !name || (to === "TLV" && !arrival && /^[13]$/.test(name)) ? undefined : name;
}

/** The reading is only a proposal: anything malformed becomes empty, for the family to fill. */
export function cleanReading(raw: Record<string, unknown> | null | undefined): ReadDoc {
  const kind = kindOf(text(raw?.kind)).id;
  const flights = (Array.isArray(raw?.flights) ? (raw.flights as Array<Record<string, unknown>>) : [])
    .slice(0, 8)
    .map((item): TripFlight => {
      const from = text(item.from, 4).toUpperCase();
      const to = text(item.to, 4).toUpperCase();
      return {
        number: text(item.number, 12),
        from,
        to,
        fromCity: text(item.fromCity) || from,
        toCity: text(item.toCity) || to,
        terminal: departureTerminal(text(item.terminal, 12), to, text(item.arriveTerminal, 12)),
        departDate: isDate(item.departDate) ? item.departDate : "",
        departTime: isTime(item.departTime) ? item.departTime : "",
        arriveDate: isDate(item.arriveDate) ? item.arriveDate : "",
        arriveTime: isTime(item.arriveTime) ? item.arriveTime : "",
        fromZone: airportZone(from, text(item.fromZone)),
        toZone: airportZone(to, text(item.toZone)),
        durationMinutes: Number(item.durationMinutes) > 0 ? Math.round(Number(item.durationMinutes)) : undefined,
      };
    })
    // Two tickets for one flight are one flight.
    .filter((flight, index, all) => all.findIndex((item) => item.number === flight.number && item.from === flight.from && item.to === flight.to && item.departDate === flight.departDate && item.departTime === flight.departTime) === index)
    .sort((a, b) => `${a.departDate}${a.departTime}`.localeCompare(`${b.departDate}${b.departTime}`));
  const firstPayment = (Array.isArray(raw?.payments) ? raw.payments[0] : undefined) as Record<string, unknown> | undefined;
  const code = (text(raw?.currency, 3) || text(firstPayment?.currency, 3)).toUpperCase();
  const currencyRead = /^[A-Z]{3}$/.test(code);
  const currency = currencyRead ? code : "ILS";
  const payments = readPayments(raw?.payments, currency);
  // One price: the document's total. Several: added up here, not by the reading.
  const total = payments.length > 1 ? payments.reduce((sum, item) => sum + item.amount, 0) : Number(raw?.total);
  return {
    kind,
    title: text(raw?.title) || (flights[0] ? `טיסה ל${flights[0].toCity}` : ""),
    bookingRef: text(raw?.bookingRef, 30),
    passengers: (Array.isArray(raw?.passengers) ? raw.passengers : []).map((name) => text(name)).filter(Boolean).slice(0, 12),
    baggage: text(raw?.baggage, 120),
    issueDate: isDate(raw?.issueDate) ? raw.issueDate : "",
    startDate: isDate(raw?.startDate) ? raw.startDate : (flights[0]?.departDate ?? ""),
    endDate: isDate(raw?.endDate) ? raw.endDate : (flights[flights.length - 1]?.arriveDate ?? ""),
    total: total > 0 ? Math.round(total * 100) / 100 : 0,
    currency,
    currencyRead,
    payments,
    flights,
    fileNames: (Array.isArray(raw?.files) ? raw.files : []).slice(0, 6).map((name) => text(name, 60)),
  };
}

// ---------- Reminders ----------

export type Suggestion = { key: string; title: string; date: string; time: string; zone?: string; place: string; note?: string; on: boolean };

const HOME_ZONE = "Asia/Jerusalem";

function shift(date: string, time: string, minutes: number): { date: string; time: string } {
  const at = new Date(Date.parse(`${date}T${time}:00Z`) + minutes * 60_000).toISOString();
  return { date: at.slice(0, 10), time: at.slice(11, 16) };
}

/** A stop between two flights on the way, not a stay: no new check-in and no new trip to the airport. */
function isConnection(previous: TripFlight | undefined, flight: TripFlight): boolean {
  if (!previous || previous.to !== flight.from || !isDate(previous.arriveDate) || !isTime(previous.arriveTime)) return false;
  const gap = Date.parse(`${flight.departDate}T${flight.departTime}:00Z`) - Date.parse(`${previous.arriveDate}T${previous.arriveTime}:00Z`);
  return gap >= 0 && gap < 12 * 3_600_000;
}

/**
 * Check-in a day before, and being at the airport three hours before. Tickets rarely say either,
 * so both are common-practice proposals the family can move. Times are on the departure airport's clock.
 */
export function suggestReminders(flights: TripFlight[], nowMs: number): Suggestion[] {
  const out: Suggestion[] = [];
  flights.forEach((flight, index) => {
    if (!isDate(flight.departDate) || !isTime(flight.departTime) || isConnection(flights[index - 1], flight)) return;
    const timeZone = flight.fromZone ?? HOME_ZONE;
    const departs = momentOf(flight.departDate, flight.departTime, timeZone);
    if (departs <= nowMs) return;
    const place = [flight.fromCity, flight.terminal ? `טרמינל ${flight.terminal.replace(/^(terminal|טרמינל)\s*/i, "")}` : ""].filter(Boolean).join(", ");
    const name = `טיסה ${flight.number} ל${flight.toCity}`.replace(/\s+/g, " ");
    const zoneKept = timeZone === HOME_ZONE ? undefined : timeZone;
    const add = (key: string, title: string, hours: number, late: string) => {
      const when = shift(flight.departDate, flight.departTime, -hours * 60);
      if (departs - hours * 3_600_000 > nowMs) out.push({ key: `${key}-${index}`, title, ...when, zone: zoneKept, place, on: true });
      // Its time has passed but the flight has not: it is due now, today, without an hour.
      else out.push({ key: `${key}-${index}`, title, date: wall(nowMs, timeZone).date, time: "", place, note: late, on: true });
    };
    add("checkin", `צ׳ק־אין ל${name}`, 24, "פחות מיממה לטיסה — כדאי לבדוק עכשיו אם הצ׳ק־אין פתוח.");
    add("airport", `להיות בשדה התעופה — ${name} בשעה ${flight.departTime}`, 3, "פחות משלוש שעות לטיסה.");
  });
  return out;
}

/**
 * Phones stay quiet from Friday 14:00 to Saturday 21:00 (see send-reminders). An alert goes out in the
 * hour before; when that whole hour is inside the quiet time it never arrives.
 */
export function alertIsSilenced(item: { date: string; time: string; zone?: string }): boolean {
  if (!isDate(item.date) || !isTime(item.time)) return false;
  const at = momentOf(item.date, item.time, item.zone ?? HOME_ZONE);
  return [at - 3_600_000, at].every((moment) => {
    const local = wall(moment, HOME_ZONE);
    const day = new Date(`${local.date}T12:00:00Z`).getUTCDay();
    return (day === 5 && local.time >= "14:00") || (day === 6 && local.time < "21:00");
  });
}

// ---------- Keeping ----------

export function tripDocs(trip: Trip): TripDoc[] {
  return (trip.docs ?? []).filter(
    (doc) => doc && typeof doc.id === "string" && typeof doc.title === "string" && Array.isArray(doc.flights) && Array.isArray(doc.files)
  );
}

/** What to call one of the document's files. */
export function fileName(doc: Pick<TripDoc, "files" | "fileNames">, index: number): string {
  return doc.fileNames?.[index]?.trim() || (doc.files.length > 1 ? `קובץ ${index + 1}` : "המסמך המקורי");
}

const nameKey = (name: string) => name.toLowerCase().replace(/\b(mr|mrs|ms|mstr|miss|dr)\b/g, "").split(/[^\p{L}]+/u).filter(Boolean).sort().join(" ");
/** Another person's ticket: same flight and same price, but a payment of its own. */
export function forOtherPeople(doc: TripDoc | undefined, passengers: string[]): boolean {
  if (!doc?.passengers?.length || !passengers.length) return false;
  const known = new Set(doc.passengers.map(nameKey));
  return passengers.every((name) => !known.has(nameKey(name)));
}

/** Tickets of different people that point to one expense: the second one was probably never counted. */
export function ticketsWithoutExpense(trip: Trip, transactions: FinanceTransaction[]): Array<{ doc: TripDoc; expense: FinanceTransaction }> {
  const docs = tripDocs(trip);
  return docs.flatMap((doc, index) => {
    const expense = doc.expenseId ? transactions.find((item) => item.id === doc.expenseId) : undefined;
    if (!expense || trip.checkedCosts?.includes(doc.id)) return [];
    const first = docs.slice(0, index).find((item) => item.kind === doc.kind && item.expenseId === doc.expenseId);
    return first && forOtherPeople(first, doc.passengers ?? []) ? [{ doc, expense }] : [];
  });
}

/** The next flight that has not left yet. */
export function nextFlight(docs: TripDoc[], nowMs: number): { flight: TripFlight; doc: TripDoc; at: number } | null {
  const all = docs.flatMap((doc) =>
    doc.flights
      .filter((flight) => isDate(flight.departDate) && isTime(flight.departTime))
      .map((flight) => ({ flight, doc, at: momentOf(flight.departDate, flight.departTime, flight.fromZone ?? HOME_ZONE) }))
  );
  return all.filter((item) => item.at > nowMs).sort((a, b) => a.at - b.at)[0] ?? null;
}

export function saveTripDoc(tripId: string, doc: TripDoc): boolean {
  return mutate<Trip>(storageKeys.financeTrips, isTrip, (current) =>
    current.map((trip) => {
      if (trip.id !== tripId) return trip;
      const starts = trip.startDate || doc.startDate;
      const ends = trip.endDate || doc.endDate;
      return {
        ...trip,
        docs: tripDocs(trip).some((item) => item.id === doc.id) ? tripDocs(trip).map((item) => (item.id === doc.id ? doc : item)) : [...tripDocs(trip), doc],
        startDate: starts || undefined,
        endDate: ends && (!starts || ends >= starts) ? ends : trip.endDate,
      };
    })
  );
}

/** Reminders as ordinary tasks, so they show on the home screen and get the usual phone alert. */
export function addReminders(items: Suggestion[], createdBy: string): string[] {
  const tasks = items
    .filter((item) => item.title.trim() && isDate(item.date))
    .map((item): FamilyTask => ({
      id: createUuid(),
      title: item.title.trim(),
      description: "",
      owner: "",
      category: "טיול",
      priority: "high",
      status: "open",
      dueDate: item.date,
      time: item.time || undefined,
      timeZone: item.time ? item.zone : undefined,
      place: [item.place, item.time && item.zone ? "שעון מקומי" : ""].filter(Boolean).join(" · ") || undefined,
      kind: "task",
      createdBy,
    }));
  if (tasks.length) mutate<FamilyTask>(storageKeys.tasks, isFamilyTask, (current) => [...tasks, ...current]);
  return tasks.map((task) => task.id);
}

/** Take away a document's reminders that were not done yet. */
export function removeReminders(taskIds: string[] | undefined) {
  const ids = new Set(taskIds ?? []);
  if (ids.size) mutate<FamilyTask>(storageKeys.tasks, isFamilyTask, (current) => current.filter((task) => !ids.has(task.id) || task.status === "done"));
}

/** Remove the document and its open reminders. The expense stays: the money was paid. */
export function removeTripDoc(tripId: string, doc: TripDoc) {
  mutate<Trip>(storageKeys.financeTrips, isTrip, (current) =>
    current.map((trip) => (trip.id === tripId ? { ...trip, docs: tripDocs(trip).filter((item) => item.id !== doc.id) } : trip))
  );
  removeReminders(doc.taskIds);
}

