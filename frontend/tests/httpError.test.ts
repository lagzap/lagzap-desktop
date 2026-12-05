import { describe, expect, test } from "bun:test";
import { getNetworkFailureKind } from "../utils/httpError";

function fetchError(status: number | undefined, data?: unknown, message = "") {
  const err = new Error(message) as Error & Record<string, unknown>;
  err.name = "FetchError";
  if (status !== undefined) {
    err.status = status;
    err.statusCode = status;
    err.response = { status, _data: data };
    err.data = data;
  }
  return err;
}

describe("getNetworkFailureKind", () => {
  test("a 4xx answer from the server is not a network failure", () => {
    const err = fetchError(422, { message: "incorrect_otp" }, '[POST] "/user/contact": 422 Unprocessable Content');
    expect(getNetworkFailureKind(err)).toBeNull();
  });

  test("a 401 is not a network failure", () => {
    expect(getNetworkFailureKind(fetchError(401, { message: "unauthenticated" }))).toBeNull();
  });

  test("a request with no response is unreachable", () => {
    expect(getNetworkFailureKind(fetchError(undefined, undefined, '[POST] "/otp": <no response> Failed to fetch'))).toBe("unreachable");
  });

  test("a proxy 502 with a dial error is still unreachable", () => {
    expect(getNetworkFailureKind(fetchError(502, { message: "dial tcp: connection refused" }))).toBe("unreachable");
  });

  test("a timeout is a timeout", () => {
    expect(getNetworkFailureKind(fetchError(undefined, undefined, "context deadline exceeded"))).toBe("timeout");
  });
});
