import { describe, expect, it } from "vitest";
import type { FamilyTask } from "@/data/tasks";
import { dayLabel, taskWhen, weekRack } from "@/components/simple/weekRack";

const TODAY = "2026-12-29"; // Tuesday
const task = (id: string, dueDate: string, more: Partial<FamilyTask> = {}) =>
  ({ id, title: id, description: "", owner: "", category: "בית", priority: "medium", status: "open", dueDate, ...more }) as FamilyTask;
const ids = (tasks: FamilyTask[]) => tasks.map((item) => item.id);

describe("weekRack", () => {
  it("has seven hooks from today, across the year's end", () => {
    const { days, lit } = weekRack([], TODAY);
    expect(days.map((day) => `${day.label} ${day.day}`)).toEqual(["היום 29", "מחר 30", "ה׳ 31", "ו׳ 1", "שבת 2", "א׳ 3", "ב׳ 4"]);
    expect(lit).toBeNull();
  });

  it("lights today when something waits today, by hour, and leaves the rest below", () => {
    const rack = weekRack([task("late-hour", TODAY, { time: "17:00" }), task("next", "2026-12-30"), task("no-hour", TODAY), task("early", TODAY, { time: "08:00" })], TODAY);
    expect(rack.lit).toBe(TODAY);
    expect(ids(rack.now)).toEqual(["early", "late-hour", "no-hour"]);
    expect(ids(rack.next)).toEqual(["next"]);
  });

  it("moves the light to the nearest day when today is free", () => {
    const rack = weekRack([task("b", "2027-01-03"), task("a", "2027-01-01")], TODAY);
    expect(rack.lit).toBe("2027-01-01");
    expect(ids(rack.now)).toEqual(["a"]);
  });

  it("hangs an overdue task on today, first", () => {
    const rack = weekRack([task("today", TODAY), task("old", "2026-12-20")], TODAY);
    expect(ids(rack.now)).toEqual(["old", "today"]);
    expect(rack.days[0]).toMatchObject({ count: 2, late: 1 });
  });

  it("counts everything on a hook even when the list shows only four", () => {
    const rack = weekRack(Array.from({ length: 6 }, (_, index) => task(`t${index}`, TODAY)), TODAY);
    expect(rack.days[0].count).toBe(6);
    expect(rack.now).toHaveLength(4);
  });

  it("keeps a task a week ahead in the list, with its date, and drops done, undated and later ones", () => {
    const rack = weekRack([task("week", "2027-01-05"), task("later", "2027-01-06"), task("done", TODAY, { status: "done" }), task("undated", "")], TODAY);
    expect(ids(rack.now)).toEqual(["week"]);
    expect(rack.days.every((day) => day.count === 0)).toBe(true);
    expect(dayLabel("2027-01-05", TODAY)).toBe("יום ג׳, 5.1");
    expect(dayLabel("2027-01-02", TODAY)).toBe("שבת");
  });
});

describe("taskWhen", () => {
  const when = (dueDate: string, time?: string) => taskWhen({ dueDate, time }, TODAY);
  it("adds only what the group's heading does not say", () => {
    expect([when(TODAY), when(TODAY, "09:00"), when("2026-12-30", "16:30"), when("")]).toEqual(["", "09:00", "16:30", ""]);
    expect([when("2027-01-01", "11:00"), when("2027-01-05"), when("2027-01-14", "08:30"), when("2026-12-27")]).toEqual(["יום ו׳ 11:00", "יום ג׳, 5.1", "14.1 08:30", "מ־27.12"]);
  });
  it("writes the year when the date is far away", () => {
    expect([when("2027-12-01"), when("2025-12-27")]).toEqual(["1.12.2027", "מ־27.12.2025"]);
  });
});
