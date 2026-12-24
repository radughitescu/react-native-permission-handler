import { describe, expect, it } from "vitest";
import type { CheckedStatus } from "../types";
import {
  type Knowledge,
  NOTHING_KNOWN,
  afterAnswer,
  afterCheck,
  afterReturn,
  conditionOf,
  longestSilentAnswer,
  statusOf,
} from "./knowledge";

const CERTAIN = true;
const UNCERTAIN = false;

const checked = (status: CheckedStatus, knowledge = NOTHING_KNOWN) => afterCheck(knowledge, status);
const answered = (status: CheckedStatus, knowledge = NOTHING_KNOWN) =>
  afterAnswer(knowledge, status, true);
const silent = (status: CheckedStatus, knowledge = NOTHING_KNOWN) =>
  afterAnswer(knowledge, status, false);

const read = (knowledge: Knowledge, isCertain: boolean) => [
  statusOf(knowledge, isCertain),
  conditionOf(knowledge, isCertain),
];

describe("before the first check", () => {
  it.each([CERTAIN, UNCERTAIN])("nothing is known (certain checks: %s)", (isCertain) => {
    expect(read(NOTHING_KNOWN, isCertain)).toEqual(["unknown", "askable"]);
  });
});

describe("where a check tells everything", () => {
  it.each([
    ["granted", "granted"],
    ["limited", "granted"],
    ["denied", "askable"],
    ["blocked", "blocked"],
    ["unavailable", "unavailable"],
  ] as const)("a check that reports %s makes the permission %s", (status, condition) => {
    expect(read(checked(status), CERTAIN)).toEqual([status, condition]);
  });

  it("the answer to a request counts like a check", () => {
    expect(read(answered("blocked"), CERTAIN)).toEqual(["blocked", "blocked"]);
    expect(read(answered("denied"), CERTAIN)).toEqual(["denied", "askable"]);
  });

  it("the latest report wins", () => {
    expect(read(checked("denied", answered("blocked")), CERTAIN)).toEqual(["denied", "askable"]);
    expect(read(afterReturn(checked("blocked")), CERTAIN)).toEqual(["blocked", "blocked"]);
  });
});

describe("where a check does not tell whether a dialog is left", () => {
  it.each([
    ["granted", "granted", "granted"],
    ["limited", "limited", "granted"],
    ["denied", "denied", "askable"],
    ["blocked", "denied", "doubtful"],
    ["unavailable", "unavailable", "unavailable"],
  ] as const)("a check that reports %s reads as %s, %s", (reported, status, condition) => {
    expect(read(checked(reported), UNCERTAIN)).toEqual([status, condition]);
  });

  it("a refused dialog can appear again", () => {
    expect(read(answered("denied"), UNCERTAIN)).toEqual(["denied", "askable"]);
  });

  it("an answer without a dialog proves the block", () => {
    expect(read(silent("blocked"), UNCERTAIN)).toEqual(["blocked", "blocked"]);
  });

  it("a block after the first dialog of the session is not certain, since the user may have only closed it", () => {
    expect(read(answered("blocked"), UNCERTAIN)).toEqual(["denied", "doubtful"]);
  });

  it("a block after a second refusal is certain", () => {
    expect(read(answered("blocked", answered("denied")), UNCERTAIN)).toEqual([
      "blocked",
      "blocked",
    ]);
  });

  it("a block stays uncertain however often the user closes the dialog", () => {
    const closedTwice = answered("blocked", answered("blocked"));
    expect(read(closedTwice, UNCERTAIN)).toEqual(["denied", "doubtful"]);

    const refusedOnce = answered("denied", closedTwice);
    expect(read(refusedOnce, UNCERTAIN)).toEqual(["denied", "askable"]);
    expect(read(answered("blocked", refusedOnce), UNCERTAIN)).toEqual(["blocked", "blocked"]);
  });

  it("a refusal from before a visit to Settings does not count", () => {
    const back = afterReturn(answered("blocked", answered("denied")));
    expect(read(answered("blocked", back), UNCERTAIN)).toEqual(["denied", "doubtful"]);
  });

  it("what the system remembers counts more than the session", () => {
    const refusedEarlier = afterAnswer(NOTHING_KNOWN, "blocked", true, true);
    expect(read(refusedEarlier, UNCERTAIN)).toEqual(["blocked", "blocked"]);

    const forgotten = afterAnswer(answered("denied"), "blocked", true, false);
    expect(read(forgotten, UNCERTAIN)).toEqual(["denied", "doubtful"]);
  });

  it("later checks do not hide a proven block", () => {
    const proven = silent("blocked");
    expect(read(checked("denied", proven), UNCERTAIN)).toEqual(["blocked", "blocked"]);
    expect(read(checked("blocked", proven), UNCERTAIN)).toEqual(["blocked", "blocked"]);
  });

  it("later checks do not hide a doubt", () => {
    expect(read(checked("denied", answered("blocked")), UNCERTAIN)).toEqual(["denied", "doubtful"]);
  });

  it("a block is doubtful after the user was away, but still shown", () => {
    const away = afterReturn(silent("blocked"));
    expect(read(away, UNCERTAIN)).toEqual(["blocked", "doubtful"]);
    expect(read(checked("denied", away), UNCERTAIN)).toEqual(["blocked", "doubtful"]);
    expect(read(silent("blocked", away), UNCERTAIN)).toEqual(["blocked", "blocked"]);
  });

  it("being away changes nothing without a block", () => {
    expect(afterReturn(answered("denied"))).toEqual(answered("denied"));
  });

  it("a dialog that appears again ends the block", () => {
    const again = answered("denied", afterReturn(silent("blocked")));
    expect(read(again, UNCERTAIN)).toEqual(["denied", "askable"]);
  });

  it("access forgets every refusal", () => {
    for (const granted of [
      checked("granted", silent("blocked")),
      answered("limited", silent("blocked")),
    ]) {
      const revoked = checked("denied", granted);
      expect(read(revoked, UNCERTAIN)).toEqual(["denied", "askable"]);
      expect(read(answered("blocked", revoked), UNCERTAIN)).toEqual(["denied", "doubtful"]);
    }
  });
});

describe("the longest time that an answer without a dialog takes", () => {
  it("is a second", () => {
    expect(longestSilentAnswer(NOTHING_KNOWN)).toBe(1_000);
    expect(longestSilentAnswer(answered("denied"))).toBe(1_000);
  });

  it("grows as long as nobody can tell whether there was a dialog, as on a slow phone", () => {
    const once = answered("blocked");
    const twice = answered("blocked", once);
    expect([once, twice].map(longestSilentAnswer)).toEqual([1_500, 2_000]);
    expect(longestSilentAnswer(answered("denied", twice))).toBe(1_000);
    expect(longestSilentAnswer(silent("blocked", twice))).toBe(1_000);
  });
});
