import { describe, expect, it } from "vitest";
import { buddyHelp } from "./help";

describe("buddy help", () => {
  it("suggests planning in the morning and wrapping up in the evening", () => {
    expect(buddyHelp({ hour: 8, path: "/today", voice: true })).toMatchObject({ intro: "morning", suggestion: "planDay" });
    expect(buddyHelp({ hour: 18, path: "/week", voice: true })).toMatchObject({ intro: "evening", suggestion: "wrapUp" });
    expect(buddyHelp({ hour: 14, path: "/today", voice: true })).toMatchObject({ intro: "default", suggestion: null });
    expect(buddyHelp({ hour: 2, path: "/today", voice: true }).suggestion).toBeNull();
  });

  it("offers to sort the inbox on the inbox page, whatever the time", () => {
    expect(buddyHelp({ hour: 8, path: "/inbox", voice: false })).toMatchObject({ intro: "inbox", suggestion: "sortInbox" });
  });

  it("only offers voice where the browser can listen", () => {
    expect(buddyHelp({ hour: 14, path: "/", voice: true }).items).toContain("voiceAdd");
    expect(buddyHelp({ hour: 14, path: "/", voice: false }).items).not.toContain("voiceAdd");
    expect(buddyHelp({ hour: 14, path: "/", voice: false }).items[0]).toBe("quickAdd");
  });

  it("leads with the chat once there's a key to answer with", () => {
    expect(buddyHelp({ hour: 14, path: "/", voice: false, ai: true }).items[0]).toBe("chat");
    expect(buddyHelp({ hour: 14, path: "/", voice: false }).items).not.toContain("chat");
  });

  it("offers installing only where it's possible", () => {
    expect(buddyHelp({ hour: 14, path: "/today", voice: false, install: true }).items).toContain("install");
    expect(buddyHelp({ hour: 14, path: "/today", voice: false }).items).not.toContain("install");
    expect(buddyHelp({ hour: 14, path: "/today", voice: false, install: true }).items.at(-1)).toBe("hide");
  });
});
