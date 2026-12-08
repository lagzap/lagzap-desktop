/** Why the server has not given this app a session, from Go's error text:
 * the request timed out, the server could not be reached, or it answered
 * with a refusal (its own message is shown then). */
export type SessionReason = "timeout" | "unreachable" | "refused" | "other";

export function sessionReason(error: string | null | undefined): SessionReason {
  const text = (error ?? "").trim();
  if (!text) return "other";
  if (/deadline exceeded|timed? ?out/i.test(text)) return "timeout";
  if (/http sync failed|dial|no such host|connection (refused|reset)|unreachable|\bEOF\b|not connected|websocket|context canceled/i.test(text)) {
    return "unreachable";
  }
  return "refused";
}
