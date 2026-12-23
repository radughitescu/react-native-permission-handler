import { describe, expect, it } from "vitest";
import type { PermissionFlowEvent, PermissionFlowState } from "../types";
import { transition } from "./state-machine";

describe("transition — idle", () => {
  it("transitions to checking on CHECK", () => {
    expect(transition("idle", { type: "CHECK" })).toBe("checking");
  });

  it("ignores unrelated events", () => {
    expect(transition("idle", { type: "PRE_PROMPT_CONFIRM" })).toBe("idle");
    expect(transition("idle", { type: "PRE_PROMPT_DISMISS" })).toBe("idle");
    expect(transition("idle", { type: "OPEN_SETTINGS" })).toBe("idle");
    expect(transition("idle", { type: "SETTINGS_RETURN" })).toBe("idle");
  });
});

describe("transition — checking", () => {
  it("transitions to granted on granted status", () => {
    expect(transition("checking", { type: "CHECK_RESULT", status: "granted" })).toBe("granted");
  });

  it("transitions to limited on limited status", () => {
    expect(transition("checking", { type: "CHECK_RESULT", status: "limited" })).toBe("limited");
  });

  it("transitions to prePrompt on denied status", () => {
    expect(transition("checking", { type: "CHECK_RESULT", status: "denied" })).toBe("prePrompt");
  });

  it("transitions to blockedPrompt on blocked status", () => {
    expect(transition("checking", { type: "CHECK_RESULT", status: "blocked" })).toBe(
      "blockedPrompt",
    );
  });

  it("transitions to unavailable on unavailable status", () => {
    expect(transition("checking", { type: "CHECK_RESULT", status: "unavailable" })).toBe(
      "unavailable",
    );
  });

  it("ignores unrelated events", () => {
    expect(transition("checking", { type: "CHECK" })).toBe("checking");
    expect(transition("checking", { type: "PRE_PROMPT_CONFIRM" })).toBe("checking");
  });
});

describe("transition — prePrompt", () => {
  it("transitions to requesting on PRE_PROMPT_CONFIRM", () => {
    expect(transition("prePrompt", { type: "PRE_PROMPT_CONFIRM" })).toBe("requesting");
  });

  it("transitions to denied on PRE_PROMPT_DISMISS", () => {
    expect(transition("prePrompt", { type: "PRE_PROMPT_DISMISS" })).toBe("denied");
  });

  it("re-enters checking on CHECK", () => {
    expect(transition("prePrompt", { type: "CHECK" })).toBe("checking");
  });

  it("ignores unrelated events", () => {
    expect(transition("prePrompt", { type: "OPEN_SETTINGS" })).toBe("prePrompt");
  });
});

describe("transition — requesting", () => {
  it("transitions to granted on granted status", () => {
    expect(transition("requesting", { type: "REQUEST_RESULT", status: "granted" })).toBe("granted");
  });

  it("transitions to limited on limited status", () => {
    expect(transition("requesting", { type: "REQUEST_RESULT", status: "limited" })).toBe("limited");
  });

  it("transitions to denied on denied status", () => {
    expect(transition("requesting", { type: "REQUEST_RESULT", status: "denied" })).toBe("denied");
  });

  it("transitions to blockedPrompt on blocked status", () => {
    expect(transition("requesting", { type: "REQUEST_RESULT", status: "blocked" })).toBe(
      "blockedPrompt",
    );
  });

  it("transitions to unavailable on unavailable status", () => {
    expect(transition("requesting", { type: "REQUEST_RESULT", status: "unavailable" })).toBe(
      "unavailable",
    );
  });

  it("ignores unrelated events", () => {
    expect(transition("requesting", { type: "CHECK" })).toBe("requesting");
    expect(transition("requesting", { type: "PRE_PROMPT_CONFIRM" })).toBe("requesting");
  });
});

describe("transition — blockedPrompt", () => {
  it("transitions to openingSettings on OPEN_SETTINGS", () => {
    expect(transition("blockedPrompt", { type: "OPEN_SETTINGS" })).toBe("openingSettings");
  });

  it("transitions to denied on BLOCKED_PROMPT_DISMISS", () => {
    expect(transition("blockedPrompt", { type: "BLOCKED_PROMPT_DISMISS" })).toBe("denied");
  });

  it("re-enters checking on CHECK", () => {
    expect(transition("blockedPrompt", { type: "CHECK" })).toBe("checking");
  });

  it("ignores unrelated events", () => {
    expect(transition("blockedPrompt", { type: "PRE_PROMPT_CONFIRM" })).toBe("blockedPrompt");
  });
});

describe("transition — openingSettings", () => {
  it("transitions to recheckingAfterSettings on SETTINGS_RETURN", () => {
    expect(transition("openingSettings", { type: "SETTINGS_RETURN" })).toBe(
      "recheckingAfterSettings",
    );
  });

  it("ignores unrelated events", () => {
    expect(transition("openingSettings", { type: "CHECK" })).toBe("openingSettings");
    expect(transition("openingSettings", { type: "OPEN_SETTINGS" })).toBe("openingSettings");
  });
});

describe("transition — recheckingAfterSettings", () => {
  it("transitions to granted on granted status", () => {
    expect(
      transition("recheckingAfterSettings", {
        type: "RECHECK_RESULT",
        status: "granted",
      }),
    ).toBe("granted");
  });

  it("transitions to limited on limited status", () => {
    expect(
      transition("recheckingAfterSettings", {
        type: "RECHECK_RESULT",
        status: "limited",
      }),
    ).toBe("limited");
  });

  it("transitions to blockedPrompt on blocked status", () => {
    expect(
      transition("recheckingAfterSettings", {
        type: "RECHECK_RESULT",
        status: "blocked",
      }),
    ).toBe("blockedPrompt");
  });

  it("transitions to blockedPrompt on denied status", () => {
    expect(
      transition("recheckingAfterSettings", {
        type: "RECHECK_RESULT",
        status: "denied",
      }),
    ).toBe("blockedPrompt");
  });

  it("transitions to unavailable on unavailable status", () => {
    expect(
      transition("recheckingAfterSettings", {
        type: "RECHECK_RESULT",
        status: "unavailable",
      }),
    ).toBe("unavailable");
  });

  it("ignores unrelated events", () => {
    expect(transition("recheckingAfterSettings", { type: "CHECK" })).toBe(
      "recheckingAfterSettings",
    );
  });
});

describe("transition — terminal states allow re-checking", () => {
  it("granted → checking on CHECK", () => {
    expect(transition("granted", { type: "CHECK" })).toBe("checking");
  });

  it("limited → checking on CHECK", () => {
    expect(transition("limited", { type: "CHECK" })).toBe("checking");
  });

  it("denied → checking on CHECK", () => {
    expect(transition("denied", { type: "CHECK" })).toBe("checking");
  });

  it("unavailable → checking on CHECK", () => {
    expect(transition("unavailable", { type: "CHECK" })).toBe("checking");
  });

  it("granted ignores unrelated events", () => {
    expect(transition("granted", { type: "OPEN_SETTINGS" })).toBe("granted");
  });

  it("limited ignores unrelated events", () => {
    expect(transition("limited", { type: "OPEN_SETTINGS" })).toBe("limited");
  });

  it("denied ignores unrelated events", () => {
    expect(transition("denied", { type: "OPEN_SETTINGS" })).toBe("denied");
  });

  it("unavailable ignores unrelated events", () => {
    expect(transition("unavailable", { type: "OPEN_SETTINGS" })).toBe("unavailable");
  });
});

describe("transition — blocked state", () => {
  it("stays blocked on unrelated events", () => {
    expect(transition("blocked", { type: "OPEN_SETTINGS" })).toBe("blocked");
    expect(transition("blocked", { type: "PRE_PROMPT_CONFIRM" })).toBe("blocked");
  });

  it("re-enters checking on CHECK so a later attempt can show the blocked prompt", () => {
    expect(transition("blocked", { type: "CHECK" })).toBe("checking");
  });

  it("blocked → requesting on REFRESH", () => {
    expect(transition("blocked", { type: "REFRESH" })).toBe("requesting");
  });
});

describe("transition — refusal in the system dialog", () => {
  it("rests in blocked, without a prompt, when the user just refused", () => {
    expect(
      transition("requesting", { type: "REQUEST_RESULT", status: "blocked", justDenied: true }),
    ).toBe("blocked");
  });

  it("shows the blocked prompt when the permission was already blocked", () => {
    expect(
      transition("requesting", { type: "REQUEST_RESULT", status: "blocked", justDenied: false }),
    ).toBe("blockedPrompt");
  });

  it("ignores justDenied for every other status", () => {
    for (const status of ["granted", "limited", "denied", "unavailable"] as const) {
      expect(transition("requesting", { type: "REQUEST_RESULT", status, justDenied: true })).toBe(
        status,
      );
    }
  });
});

describe("transition — REQUEST event", () => {
  const requestable: PermissionFlowState[] = [
    "idle",
    "checking",
    "prePrompt",
    "denied",
    "blocked",
    "blockedPrompt",
    "openingSettings",
    "recheckingAfterSettings",
  ];

  for (const state of requestable) {
    it(`${state} → requesting`, () => {
      expect(transition(state, { type: "REQUEST" })).toBe("requesting");
    });
  }

  const unaffected: PermissionFlowState[] = ["requesting", "granted", "limited", "unavailable"];

  for (const state of unaffected) {
    it(`${state} stays ${state}`, () => {
      expect(transition(state, { type: "REQUEST" })).toBe(state);
    });
  }
});

describe("transition — SYNC event", () => {
  const settled: PermissionFlowState[] = [
    "idle",
    "checking",
    "prePrompt",
    "granted",
    "limited",
    "denied",
    "blocked",
    "blockedPrompt",
    "openingSettings",
    "recheckingAfterSettings",
    "unavailable",
  ];

  for (const state of settled) {
    for (const status of ["granted", "limited", "unavailable"] as const) {
      it(`${state} → ${status} when the system reports ${status}`, () => {
        expect(transition(state, { type: "SYNC", status })).toBe(status);
      });
    }
  }

  it("ends a request in flight once access exists", () => {
    for (const status of ["granted", "limited"] as const) {
      expect(transition("requesting", { type: "SYNC", status })).toBe(status);
    }
  });

  it("leaves a request in flight alone while access is missing", () => {
    for (const status of ["denied", "blocked", "unavailable"] as const) {
      expect(transition("requesting", { type: "SYNC", status })).toBe("requesting");
    }
  });

  it("opens no prompt when access that existed is gone", () => {
    for (const state of ["granted", "limited", "unavailable"] as const) {
      expect(transition(state, { type: "SYNC", status: "denied" })).toBe("denied");
      expect(transition(state, { type: "SYNC", status: "blocked" })).toBe("blocked");
    }
  });

  it("takes over what the user has just answered, and closes an open prompt", () => {
    for (const state of [
      "checking",
      "prePrompt",
      "blockedPrompt",
      "granted",
      "limited",
      "denied",
      "blocked",
      "unavailable",
    ] as const) {
      for (const status of ["denied", "blocked"] as const) {
        expect(transition(state, { type: "SYNC", status, justDenied: true })).toBe(status);
      }
    }
  });

  it("leaves a flow alone that has not started, or waits for its own result, after a refusal", () => {
    for (const state of [
      "idle",
      "requesting",
      "openingSettings",
      "recheckingAfterSettings",
    ] as const) {
      for (const status of ["denied", "blocked"] as const) {
        expect(transition(state, { type: "SYNC", status, justDenied: true })).toBe(state);
      }
    }
  });

  it("does not reopen a prompt the user already closed", () => {
    for (const state of ["idle", "denied", "blocked"] as const) {
      expect(transition(state, { type: "SYNC", status: "denied" })).toBe(state);
      expect(transition(state, { type: "SYNC", status: "blocked" })).toBe(state);
    }
  });

  it("keeps an open prompt open while access is still missing", () => {
    expect(transition("prePrompt", { type: "SYNC", status: "denied" })).toBe("prePrompt");
    expect(transition("blockedPrompt", { type: "SYNC", status: "denied" })).toBe("blockedPrompt");
    expect(transition("blockedPrompt", { type: "SYNC", status: "blocked" })).toBe("blockedPrompt");
  });

  it("closes the pre-prompt without opening another prompt when the permission became blocked", () => {
    expect(transition("prePrompt", { type: "SYNC", status: "blocked" })).toBe("blocked");
  });

  it("leaves checks and the Settings round-trip to their own results", () => {
    for (const state of ["checking", "openingSettings", "recheckingAfterSettings"] as const) {
      expect(transition(state, { type: "SYNC", status: "denied" })).toBe(state);
      expect(transition(state, { type: "SYNC", status: "blocked" })).toBe(state);
    }
  });
});

describe("transition — REFRESH event", () => {
  it("granted → requesting on REFRESH", () => {
    expect(transition("granted", { type: "REFRESH" })).toBe("requesting");
  });

  it("limited → requesting on REFRESH", () => {
    expect(transition("limited", { type: "REFRESH" })).toBe("requesting");
  });

  it("denied → requesting on REFRESH", () => {
    expect(transition("denied", { type: "REFRESH" })).toBe("requesting");
  });

  it("unavailable → requesting on REFRESH", () => {
    expect(transition("unavailable", { type: "REFRESH" })).toBe("requesting");
  });

  it("idle is a no-op on REFRESH (developer should call check() first)", () => {
    expect(transition("idle", { type: "REFRESH" })).toBe("idle");
  });

  it("checking is a no-op on REFRESH (already in flight)", () => {
    expect(transition("checking", { type: "REFRESH" })).toBe("checking");
  });

  it("requesting is a no-op on REFRESH (already in flight)", () => {
    expect(transition("requesting", { type: "REFRESH" })).toBe("requesting");
  });

  it("prePrompt is a no-op on REFRESH (user hasn't decided yet)", () => {
    expect(transition("prePrompt", { type: "REFRESH" })).toBe("prePrompt");
  });

  it("blockedPrompt is a no-op on REFRESH (recovery UI is visible)", () => {
    expect(transition("blockedPrompt", { type: "REFRESH" })).toBe("blockedPrompt");
  });

  it("openingSettings is a no-op on REFRESH", () => {
    expect(transition("openingSettings", { type: "REFRESH" })).toBe("openingSettings");
  });

  it("recheckingAfterSettings is a no-op on REFRESH", () => {
    expect(transition("recheckingAfterSettings", { type: "REFRESH" })).toBe(
      "recheckingAfterSettings",
    );
  });
});

describe("transition — RESET from any state", () => {
  const allStates: PermissionFlowState[] = [
    "idle",
    "checking",
    "prePrompt",
    "requesting",
    "granted",
    "limited",
    "denied",
    "blocked",
    "blockedPrompt",
    "openingSettings",
    "recheckingAfterSettings",
    "unavailable",
  ];

  for (const state of allStates) {
    it(`${state} → idle on RESET`, () => {
      expect(transition(state, { type: "RESET" })).toBe("idle");
    });
  }
});

describe("transition — robustness: no state throws on any event", () => {
  const allStates: PermissionFlowState[] = [
    "idle",
    "checking",
    "prePrompt",
    "requesting",
    "granted",
    "limited",
    "denied",
    "blocked",
    "blockedPrompt",
    "openingSettings",
    "recheckingAfterSettings",
    "unavailable",
  ];

  const allEvents: PermissionFlowEvent[] = [
    { type: "CHECK" },
    { type: "CHECK_RESULT", status: "granted" },
    { type: "CHECK_RESULT", status: "denied" },
    { type: "CHECK_RESULT", status: "blocked" },
    { type: "CHECK_RESULT", status: "unavailable" },
    { type: "CHECK_RESULT", status: "limited" },
    { type: "PRE_PROMPT_CONFIRM" },
    { type: "PRE_PROMPT_DISMISS" },
    { type: "BLOCKED_PROMPT_DISMISS" },
    { type: "RESET" },
    { type: "REQUEST_RESULT", status: "granted" },
    { type: "REQUEST_RESULT", status: "denied" },
    { type: "REQUEST_RESULT", status: "blocked" },
    { type: "REQUEST_RESULT", status: "limited" },
    { type: "OPEN_SETTINGS" },
    { type: "SETTINGS_RETURN" },
    { type: "RECHECK_RESULT", status: "granted" },
    { type: "RECHECK_RESULT", status: "denied" },
    { type: "RECHECK_RESULT", status: "blocked" },
    { type: "RECHECK_RESULT", status: "limited" },
    { type: "RECHECK_RESULT", status: "unavailable" },
    { type: "REQUEST_RESULT", status: "unavailable" },
    { type: "REFRESH" },
    { type: "REQUEST" },
    { type: "REQUEST_RESULT", status: "blocked", justDenied: true },
    { type: "SYNC", status: "granted" },
    { type: "SYNC", status: "denied" },
    { type: "SYNC", status: "blocked" },
    { type: "SYNC", status: "limited" },
    { type: "SYNC", status: "unavailable" },
    { type: "SYNC", status: "denied", justDenied: true },
    { type: "SYNC", status: "blocked", justDenied: true },
  ];

  for (const state of allStates) {
    for (const event of allEvents) {
      it(`does not throw: state=${state}, event=${event.type}`, () => {
        expect(() => transition(state, event)).not.toThrow();
      });
    }
  }
});
