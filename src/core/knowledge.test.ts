import { describe, expect, it } from "vitest";
import type { CheckedStatus } from "../types";
import {
  type Knowledge,
  NOTHING_KNOWN,
  afterAnswer,
  afterCheck,
  afterReturn,
  conditionOf,
  statusOf,
} from "./knowledge";

const CERTAIN = true;
const UNCERTAIN = false;

const checked = (status: CheckedStatus, knowledge = NOTHING_KNOWN) => afterCheck(knowledge, status);
const refused = (status: CheckedStatus, knowledge = NOTHING_KNOWN) =>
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
    expect(read(refused("blocked"), CERTAIN)).toEqual(["blocked", "blocked"]);
    expect(read(refused("denied"), CERTAIN)).toEqual(["denied", "askable"]);
  });

  it("the latest report wins", () => {
    expect(read(checked("denied", refused("blocked")), CERTAIN)).toEqual(["denied", "askable"]);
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
    expect(read(refused("denied"), UNCERTAIN)).toEqual(["denied", "askable"]);
  });

  it("an answer without a dialog proves the block", () => {
    expect(read(silent("blocked"), UNCERTAIN)).toEqual(["blocked", "blocked"]);
  });

  it("a block after the first dialog of the session is not certain, since the user may have only closed it", () => {
    expect(read(refused("blocked"), UNCERTAIN)).toEqual(["denied", "doubtful"]);
  });

  it("a block after a second refusal is certain", () => {
    expect(read(refused("blocked", refused("denied")), UNCERTAIN)).toEqual(["blocked", "blocked"]);
    expect(read(refused("blocked", refused("blocked")), UNCERTAIN)).toEqual(["blocked", "blocked"]);
  });

  it("later checks do not hide a proven block", () => {
    const proven = silent("blocked");
    expect(read(checked("denied", proven), UNCERTAIN)).toEqual(["blocked", "blocked"]);
    expect(read(checked("blocked", proven), UNCERTAIN)).toEqual(["blocked", "blocked"]);
  });

  it("later checks do not hide a doubt", () => {
    expect(read(checked("denied", refused("blocked")), UNCERTAIN)).toEqual(["denied", "doubtful"]);
  });

  it("a block is doubtful after the user was away, but still shown", () => {
    const away = afterReturn(silent("blocked"));
    expect(read(away, UNCERTAIN)).toEqual(["blocked", "doubtful"]);
    expect(read(checked("denied", away), UNCERTAIN)).toEqual(["blocked", "doubtful"]);
    expect(read(silent("blocked", away), UNCERTAIN)).toEqual(["blocked", "blocked"]);
  });

  it("being away changes nothing without a block", () => {
    expect(afterReturn(refused("denied"))).toEqual(refused("denied"));
  });

  it("a dialog that appears again ends the block", () => {
    const again = refused("denied", afterReturn(silent("blocked")));
    expect(read(again, UNCERTAIN)).toEqual(["denied", "askable"]);
  });

  it("access forgets every refusal", () => {
    for (const granted of [
      checked("granted", silent("blocked")),
      refused("limited", silent("blocked")),
    ]) {
      const revoked = checked("denied", granted);
      expect(read(revoked, UNCERTAIN)).toEqual(["denied", "askable"]);
      expect(read(refused("blocked", revoked), UNCERTAIN)).toEqual(["denied", "doubtful"]);
    }
  });
});
