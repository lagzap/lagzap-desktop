import { describe, expect, test } from "bun:test";
import { sessionReason } from "../utils/sessionReason";
import en from "../i18n/locales/en.js";
import fa from "../i18n/locales/fa.js";

describe("session reason", () => {
  test("a timed out request", () => {
    expect(sessionReason('http sync failed: Post "https://example.com/sync": context deadline exceeded')).toBe("timeout");
    expect(sessionReason("i/o timeout")).toBe("timeout");
  });
  test("a server that cannot be reached", () => {
    expect(sessionReason("dial tcp: lookup example.com: no such host")).toBe("unreachable");
    expect(sessionReason("websocket: close 1006")).toBe("unreachable");
  });
  test("the server's own refusal", () => {
    expect(sessionReason("session limit reached")).toBe("refused");
  });
  test("nothing said", () => {
    expect(sessionReason("")).toBe("other");
    expect(sessionReason(null)).toBe("other");
  });
  test("every reason has its text in every language", () => {
    for (const messages of [en, fa]) {
      for (const key of ["title", "timeout", "unreachable", "refused", "other"]) {
        expect((messages as any).session[key]).toBeString();
      }
    }
  });
});
