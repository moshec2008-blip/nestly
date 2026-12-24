import { describe, expect, it } from "vitest";
import { alertIsSilenced, cleanReading, flightLooksWrong, flightMinutes, momentOf, forOtherPeople, nextFlight, suggestReminders } from "./tripDocs";

// A made-up ticket.
const reading = cleanReading({
  kind: "flight", title: "טיסה לקרקוב", bookingRef: "ABC123", total: 400.5, currency: "usd", issueDate: "2027-01-03",
  flights: [
    { number: "XX2", from: "KRK", fromCity: "קרקוב", to: "TLV", toCity: "תל אביב", departDate: "2027-02-14", departTime: "23:55", arriveDate: "2027-02-15", arriveTime: "04:25", durationMinutes: 210 },
    { number: "XX1", from: "TLV", fromCity: "תל אביב", to: "KRK", toCity: "קרקוב", terminal: "TERMINAL 3", departDate: "2027-02-10", departTime: "05:40", arriveDate: "2027-02-10", arriveTime: "08:35", durationMinutes: 235 },
  ],
});
const early = Date.parse("2027-01-10T00:00:00Z");

describe("trip documents", () => {
  it("orders the flights and computes real durations across time zones", () => {
    expect(reading.flights.map((f) => f.number)).toEqual(["XX1", "XX2"]);
    expect(reading.flights.map(flightMinutes)).toEqual([235, 210]);
    expect(reading.flights.some(flightLooksWrong)).toBe(false);
    expect(reading.currency).toBe("USD");
    expect(reading.endDate).toBe("2027-02-15");
  });
  it("never gives Ben Gurion's arrival terminal to the airport abroad", () => {
    const read = cleanReading({ flights: [{ from: "KRK", to: "TLV", terminal: "3" }, { from: "LHR", to: "TLV", terminal: "Terminal 4" }] });
    expect(read.flights.map((f) => f.terminal)).toEqual([undefined, "4"]);
  });
  it("two passengers at the same price are two payments on one flight", () => {
    const f = { number: "XX1", from: "TLV", to: "KRK", departDate: "2027-02-10", departTime: "05:40" };
    const pay = (number: string, passenger: string) => ({ number, passenger, amount: 443.57, currency: "USD" });
    const read = cleanReading({ total: 443.57, currency: "USD", flights: [f, f], payments: [pay("1", "A"), pay("2", "B"), pay("2", "B")] });
    expect(read.total).toBe(887.14);
    expect(read.flights).toHaveLength(1);
    const doc = { id: "1", kind: "flight" as const, title: "x", flights: [], files: [], addedAt: "", passengers: ["ISRAELI/ISRAEL MR"] };
    expect(forOtherPeople(doc, ["ISRAELI/DAN MR"])).toBe(true);
    expect(forOtherPeople(doc, ["Israel Israeli"])).toBe(false);
  });
  it("flags a misread time", () => {
    expect(flightLooksWrong({ ...reading.flights[0], arriveTime: "03:35" })).toBe(true);
    expect(flightLooksWrong({ ...reading.flights[0], arriveTime: "09:35" })).toBe(true);
  });
  it("suggests check-in and airport times on the departure airport's clock", () => {
    const list = suggestReminders(reading.flights, early);
    expect(list.map((s) => [s.date, s.time, s.zone])).toEqual([
      ["2027-02-09", "05:40", undefined], ["2027-02-10", "02:40", undefined],
      ["2027-02-13", "23:55", "Europe/Warsaw"], ["2027-02-14", "20:55", "Europe/Warsaw"],
    ]);
    expect(list[1].place).toBe("תל אביב, טרמינל 3");
  });
  it("a check-in already open is due today; a flight that left gets nothing", () => {
    const now = momentOf("2027-02-09", "18:00", "Asia/Jerusalem");
    expect(suggestReminders(reading.flights, now)[0]).toMatchObject({ date: "2027-02-09", time: "" });
    expect(suggestReminders(reading.flights, momentOf("2027-02-10", "06:00", "Asia/Jerusalem"))).toHaveLength(2);
  });
  it("a connection gets no reminders of its own", () => {
    const second = { ...reading.flights[0], number: "XX9", from: "KRK", to: "JFK", departTime: "11:00", fromZone: "Europe/Warsaw" };
    expect(suggestReminders([reading.flights[0], second], early)).toHaveLength(2);
  });
  it("finds the next flight, and knows the weekly quiet hours", () => {
    const doc = { id: "1", kind: "flight" as const, title: "x", flights: reading.flights, files: [], addedAt: "" };
    expect(nextFlight([doc], momentOf("2027-02-11", "06:00", "Asia/Jerusalem"))?.flight.number).toBe("XX2");
    expect(alertIsSilenced({ date: "2027-02-13", time: "12:00" })).toBe(true);
    expect(alertIsSilenced({ date: "2027-02-12", time: "14:30" })).toBe(false);
    expect(alertIsSilenced({ date: "2027-02-13", time: "21:30" })).toBe(false);
  });
  it("survives a malformed reading", () => {
    expect(cleanReading({ flights: [{ from: 5, departTime: "25:00" }], total: "x" })).toMatchObject({ total: 0, currency: "ILS", kind: "other" });
    expect(cleanReading(null).flights).toEqual([]);
  });
});
