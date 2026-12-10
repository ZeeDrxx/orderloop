import { describe, expect, it } from "vitest";

import { toCsv } from "../src/core/o2c.ts";

describe("toCsv", () => {
  it("quotes only what needs quoting and formats dates as days", () => {
    const csv = toCsv([
      { a: "plain", b: 'say "hi"', c: new Date("2026-03-04T15:00:00Z"), d: null },
      { a: "comma, inside", b: "line\nbreak", c: undefined, d: ["x", "y"] },
    ]);
    expect(csv).toBe('a,b,c,d\r\nplain,"say ""hi""",2026-03-04,\r\n"comma, inside","line\nbreak",,x y\r\n');
  });

  it("keeps the requested column order and writes a header for empty input", () => {
    expect(toCsv([{ b: 1, a: 2 }], ["a", "b"])).toBe("a,b\r\n2,1\r\n");
    expect(toCsv([], ["a", "b"])).toBe("a,b\r\n");
  });
});
