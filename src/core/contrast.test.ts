import { describe, expect, it } from "vitest";
import { contrast, readableOn } from "./contrast";

const BLACK = 0xff000000;
const WHITE = 0xffffffff;

describe("contrast", () => {
  it("is 21 between black and white, and 1 between equal colors", () => {
    expect(contrast(BLACK, WHITE)).toBeCloseTo(21, 1);
    expect(contrast(WHITE, BLACK)).toBeCloseTo(21, 1);
    expect(contrast(0xff336699, 0xff336699)).toBe(1);
  });

  it("matches the values of the WCAG formula", () => {
    expect(contrast(0xff777777, WHITE)).toBeCloseTo(4.48, 2);
    expect(contrast(0xffff0000, WHITE)).toBeCloseTo(4.0, 1);
  });
});

describe("readableOn", () => {
  it.each([
    [0xffffd400, "#000000"],
    [0xffffffff, "#000000"],
    [0xff0066cc, "#FFFFFF"],
    [0xff000000, "#FFFFFF"],
  ])("chooses the text color with the better contrast on %i", (background, expected) => {
    expect(readableOn(background)).toBe(expected);
  });

  it("chooses white where the color is only known to the system", () => {
    expect(readableOn({ semantic: ["systemBlue"] })).toBe("#FFFFFF");
    expect(readableOn(undefined)).toBe("#FFFFFF");
  });
});
