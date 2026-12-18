/** Retries a failed send on its own: five more tries, each after twice the
 * wait of the one before (2, 4, 8, 16, 32 seconds). An error that another try
 * cannot fix (a bad or too big file, a closed ticket) is thrown at once, and
 * so is any error once alive() says nobody is waiting for the send any more. */
export const SEND_RETRIES = 5;
const SEND_BACKOFF_MS = 2000;
const NO_RETRY =
  /invalid_payload|too_large|unsupported|ticket_closed|not_found|too_many_attachments|quota_exceeded|forbidden/;

export const isPermanentSendError = (error: unknown) =>
  NO_RETRY.test(String((error as Error)?.message ?? error));

export async function retrySend<T>(
  send: () => Promise<T>,
  alive: () => boolean = () => true,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (attempt >= SEND_RETRIES || isPermanentSendError(error) || !alive()) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, SEND_BACKOFF_MS * 2 ** attempt));
    }
  }
}
