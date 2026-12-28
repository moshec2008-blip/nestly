import { describe, expect, it } from "vitest";
import { groupByDepartment, guessDepartment } from "./departments";

describe("guessDepartment", () => {
  it.each([
    ["חלב 3%", "מוצרי חלב וביצים"],
    ["עגבניות שרי", "ירקות ופירות"],
    ["לחם אחיד", "לחם ומאפים"],
    ["טחינה גולמית", "יבשים"],
    ["אפונה קפואה", "קפואים"],
    ["נייר טואלט", "ניקיון"],
    ["חזה עוף", "בשר עוף ודגים"],
    ["מיץ ענבים", "שתייה"],
    ["רסק עגבניות", "יבשים"],
    ["פיתות", "לחם ומאפים"],
    ["דגני בוקר", "יבשים"],
    ["פלפל שחור", "יבשים"],
    ["פלפל אדום", "ירקות ופירות"],
    ["יוגורט תות", "מוצרי חלב וביצים"],
    ["ירקות קפואים", "קפואים"],
    ["מרכך כביסה", "ניקיון"],
    ["משהו לא מוכר", "אחר"],
  ])("%s → %s", (title, department) => {
    expect(guessDepartment(title)).toBe(department);
  });
});

describe("groupByDepartment", () => {
  it("orders groups the way a store is walked", () => {
    const groups = groupByDepartment(["ניקיון", "ירקות ופירות", "יבשים"], (d) => d);
    expect(groups.map(([d]) => d)).toEqual(["ירקות ופירות", "יבשים", "ניקיון"]);
  });
});
