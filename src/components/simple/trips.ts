"use client";

import { useCallback } from "react";
import { mutate, type ScannedReceipt } from "@/components/simple/data";
import { isFinanceTransaction, type FinanceTransaction } from "@/data/finance";
import { usePersistentArrayState } from "@/hooks/usePersistentArrayState";
import { storageKeys } from "@/lib/storageKeys";
import type { TripDoc } from "@/components/simple/tripDocs";
import { createUuid } from "@/utils/ids";

/**
 * A family trip: an optional budget, and the expenses that belong to it.
 * Expenses stay ordinary transactions with a `tripId`, so each one is counted
 * once — in its month, and again only as a view inside the trip.
 */
export type Trip = {
  id: string;
  name: string;
  budget?: number;
  /** Money already put aside for the trip. */
  saved?: number;
  startDate?: string;
  endDate?: string;
  ended?: boolean;
  /** The currency most expenses are paid in (default shekels). */
  currency?: string;
  /** A separate account: its expenses are not counted in the monthly budget. */
  apart?: boolean;
  /** Expenses that looked like one payment recorded twice, and the family said they are right. */
  checkedCosts?: string[];
  /** Expenses made during the trip that the family said are not part of it. */
  skippedCosts?: string[];
  /** Tickets and bookings (see tripDocs.ts). */
  docs?: TripDoc[];
  createdAt: string;
};

export const TRIP_CATEGORIES = ["טיסות", "לינה", "תחבורה", "אוכל", "אטרקציות", "אחר"] as const;

/** The monthly category every expense added from a trip gets. */
export const TRIP_MONTH_CATEGORY = "טיולים";

const optionalNumber = (value: unknown) =>
  value === undefined || (typeof value === "number" && Number.isFinite(value) && value >= 0);
const optionalText = (value: unknown) => value === undefined || typeof value === "string";

export function isTrip(value: unknown): value is Trip {
  if (!value || typeof value !== "object") return false;
  const trip = value as Partial<Trip>;
  return (
    typeof trip.id === "string" &&
    typeof trip.name === "string" &&
    trip.name.trim().length > 0 &&
    typeof trip.createdAt === "string" &&
    optionalNumber(trip.budget) &&
    optionalNumber(trip.saved) &&
    optionalText(trip.startDate) &&
    optionalText(trip.endDate) &&
    (trip.ended === undefined || typeof trip.ended === "boolean") &&
    (trip.apart === undefined || typeof trip.apart === "boolean") &&
    optionalText(trip.currency) &&
    (trip.docs === undefined || Array.isArray(trip.docs))
  );
}

/** A first guess for a trip expense from the everyday category. */
const TRIP_WORDS: Array<[string, RegExp]> = [
  ["תחבורה", /חני|חנה|parking|parkomat/i],
  ["לינה", /לינה|מלון|צימר|אכסני|הוסטל|נופש|booking|airbnb|hotel/i],
  // Food before flights: a cafe at the airport, or "sandwiches for the flight", is food.
  ["אוכל", /מסעד|קפה|פיצ|גלידה|מאפ|לחמני|סופר|שוק|מזנון|ארוח|restaura|cafe|coffee|piekarnia/i],
  ["טיסות", /טיס|אל על|ישראייר|ארקיע|נתב"ג|airline|airways|wizz|ryanair|easyjet|flight/i],
  ["תחבורה", /השכרת רכב|רכבת|מונית|אוטובוס|דלק|חניה|רב.?קו|gett|uber/i],
  ["אטרקציות", /רכבל|שלג|סקי|koleje linowe|cable car|כרטיס|פארק|מוזיאון|שמורה|אטרקצי|ספארי|גן חיות|סיור/i],
];

/** Trip expense type from the business name, then from the month category. */
export function guessTripCategory(category: string, title = ""): string {
  const byName = TRIP_WORDS.find(([, pattern]) => pattern.test(title));
  if (byName) return byName[0];
  if (category === "רכב") return "תחבורה";
  if (category === "סופר") return "אוכל";
  return "אחר";
}

export type TripSummary = {
  spent: number;
  count: number;
  left: number;
  over: number;
  byCategory: Array<{ category: string; total: number; share: number }>;
};

export function tripSummary(trip: Trip, transactions: FinanceTransaction[]): TripSummary {
  const items = transactions.filter((item) => item.tripId === trip.id && item.type === "expense");
  const spent = items.reduce((sum, item) => sum + item.amount, 0);
  const totals = new Map<string, number>();
  items.forEach((item) => {
    const key = item.tripCategory && (TRIP_CATEGORIES as readonly string[]).includes(item.tripCategory) ? item.tripCategory : "אחר";
    totals.set(key, (totals.get(key) ?? 0) + item.amount);
  });
  const budget = trip.budget ?? 0;
  return {
    spent,
    count: items.length,
    left: budget > 0 ? Math.max(0, budget - spent) : 0,
    over: budget > 0 ? Math.max(0, spent - budget) : 0,
    byCategory: Array.from(totals.entries())
      .map(([category, total]) => ({ category, total, share: spent > 0 ? total / spent : 0 }))
      .sort((a, b) => b.total - a.total),
  };
}

/** Expenses that could belong to a trip: not in another trip, around its dates (or recent). */
export function assignableExpenses(trip: Trip, transactions: FinanceTransaction[], today: string): FinanceTransaction[] {
  const day = 86_400_000;
  const from = trip.startDate
    ? new Date(Date.parse(trip.startDate) - 30 * day).toISOString().slice(0, 10)
    : new Date(Date.parse(today) - 60 * day).toISOString().slice(0, 10);
  const to = trip.endDate ? new Date(Date.parse(trip.endDate) + 30 * day).toISOString().slice(0, 10) : today;
  return transactions
    .filter((item) => item.type === "expense" && !item.tripId && item.date >= from && item.date <= to)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** The trip the family is on at this date: only one with both dates, so nothing joins a trip by accident. */
export function tripOn(trips: Trip[], date: string): Trip | undefined {
  return trips.find((trip) => !trip.ended && trip.startDate && trip.endDate && trip.startDate <= date && date <= trip.endDate);
}

/** Paid during the trip but not in it (added from "+", or from the money screen). */
export function missingExpenses(trip: Trip, transactions: FinanceTransaction[]): FinanceTransaction[] {
  const { startDate, endDate, skippedCosts = [] } = trip;
  if (!startDate || !endDate) return [];
  return transactions
    .filter((item) => item.type === "expense" && !item.tripId && item.date >= startDate && item.date <= endDate && !skippedCosts.includes(item.id))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Receipts from around the trip that belong to no trip and whose expense does not exist. */
export function looseReceipts(trip: Trip, receipts: ScannedReceipt[], transactions: FinanceTransaction[]): ScannedReceipt[] {
  if (!trip.startDate) return [];
  const shift = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
  const from = shift(trip.startDate, -30), to = shift(trip.endDate ?? trip.startDate, 30);
  const ids = new Set(transactions.map((item) => item.id));
  return receipts.filter((item) => !item.tripId && !(item.expenseId && ids.has(item.expenseId)) && item.date >= from && item.date <= to);
}

const NO_TRIPS: Trip[] = [];

export function useTrips() {
  const [trips] = usePersistentArrayState<Trip>(storageKeys.financeTrips, NO_TRIPS, isTrip);

  const saveTrip = useCallback((trip: Omit<Trip, "id" | "createdAt"> & { id?: string; createdAt?: string }) => {
    const id = trip.id ?? createUuid();
    mutate<Trip>(storageKeys.financeTrips, isTrip, (current) => {
      const full: Trip = { ...trip, id, createdAt: trip.createdAt ?? new Date().toISOString() };
      return current.some((item) => item.id === id)
        ? current.map((item) => (item.id === id ? full : item))
        : [full, ...current];
    });
    // The trip's choice decides for every expense already in it.
    mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) =>
      current.some((item) => item.tripId === id && Boolean(item.outsideMonth) !== Boolean(trip.apart))
        ? current.map((item) => (item.tripId === id ? withTripChoice(item, trip.apart) : item))
        : current
    );
    return id;
  }, []);

  /** Delete a trip; its expenses stay in the month, just without the trip. */
  const removeTrip = useCallback((id: string) => {
    mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) =>
      current.map((item) => (item.tripId === id ? withoutTrip(item) : item))
    );
    mutate<Trip>(storageKeys.financeTrips, isTrip, (current) => current.filter((item) => item.id !== id));
  }, []);

  return { trips, saveTrip, removeTrip };
}

/** Every receipt of the trip, newest first: scanned in it, or behind an expense that was assigned to it. */
export function tripReceipts(tripId: string, receipts: ScannedReceipt[], transactions: FinanceTransaction[]): ScannedReceipt[] {
  const tripOf = new Map(transactions.map((item) => [item.id, item.tripId]));
  return receipts
    .filter((receipt) => (receipt.expenseId && tripOf.has(receipt.expenseId) ? tripOf.get(receipt.expenseId) : receipt.tripId) === tripId)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.scannedAt ?? "").localeCompare(a.scannedAt ?? ""));
}

/** Receipts of no (existing) trip: the family's general list. A trip's receipts are kept in the trip only. */
export function generalReceipts(trips: Trip[], receipts: ScannedReceipt[], transactions: FinanceTransaction[]): ScannedReceipt[] {
  const inTrips = new Set(trips.flatMap((trip) => tripReceipts(trip.id, receipts, transactions).map((item) => item.id)));
  return receipts.filter((item) => !inTrips.has(item.id));
}

/** Take an expense out of its trip (an expense created for the trip goes back to "אחר"). */
export function withoutTrip(item: FinanceTransaction): FinanceTransaction {
  const rest = { ...item };
  delete rest.tripId;
  delete rest.tripCategory;
  delete rest.outsideMonth;
  if (rest.category === TRIP_MONTH_CATEGORY) rest.category = "אחר";
  return rest;
}

/** Mark an expense by its trip's choice: counted in the month, or a separate account. */
export function withTripChoice(item: FinanceTransaction, apart: boolean | undefined): FinanceTransaction {
  const rest = { ...item };
  delete rest.outsideMonth;
  return apart ? { ...rest, outsideMonth: true } : rest;
}

/** Active trips first (newest first), then trips that ended. */
const dayMonth = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;
const monthName = new Intl.DateTimeFormat("he-IL", { month: "long" });

/** The dates on a trip's tab: "28 עד 31 בדצמבר". A past year is written, this year is not. */
export function tripTab(trip: Pick<Trip, "startDate" | "endDate" | "ended">, today: string): string {
  const { startDate: start, endDate: end } = trip;
  const only = start || end;
  if (!only) return trip.ended ? "הסתיים" : "בלי תאריכים";
  const last = end || only;
  const year = last < today && last.slice(0, 4) !== today.slice(0, 4) ? last.slice(0, 4) : "";
  const full = (iso: string) => `ב${monthName.format(new Date(`${iso}T12:00:00`))}${year ? ` ${year}` : ""}`;
  if (!start) return `עד ${Number(last.slice(8, 10))} ${full(last)}`;
  if (!end) return `מ־${Number(start.slice(8, 10))} ${full(start)}`;
  if (start === end) return `${Number(start.slice(8, 10))} ${full(start)}`;
  if (start.slice(0, 7) === end.slice(0, 7)) return `${Number(start.slice(8, 10))} עד ${Number(end.slice(8, 10))} ${full(end)}`;
  return `${dayMonth(start)} עד ${dayMonth(end)}${year ? `.${year}` : ""}`;
}

/** Open trips as they lie in the pile: the one happening now or next on top, then the later ones, then those with no date or already over. */
export function openTrips(trips: Trip[], today: string): Trip[] {
  const waits = (trip: Trip) => Boolean(trip.startDate || trip.endDate) && (trip.endDate || trip.startDate || "") >= today;
  const from = (trip: Trip) => trip.startDate || trip.endDate || trip.createdAt;
  return trips
    .filter((trip) => !trip.ended)
    .sort((a, b) => Number(waits(b)) - Number(waits(a)) || (waits(a) ? from(a).localeCompare(from(b)) : from(b).localeCompare(from(a))));
}

export function sortTrips(trips: Trip[]): Trip[] {
  return [...trips].sort(
    (a, b) =>
      Number(Boolean(a.ended)) - Number(Boolean(b.ended)) ||
      (b.startDate ?? b.createdAt).localeCompare(a.startDate ?? a.createdAt)
  );
}
