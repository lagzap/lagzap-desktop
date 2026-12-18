import { defineStore, acceptHMRUpdate } from "pinia";
import { useLocale } from "vuetify";
import { Events } from "@wailsio/runtime";
import {
  CloseTicket,
  CreateTicket,
  CreateTicketFiles,
  GetTicketWindow,
  ListMyTickets,
  ReactTicketMessage,
  ReplyTicket,
  ReplyTicketFiles,
  SetHelpCenterView,
  SetTicketTyping,
} from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import type { Ticket } from "~/bindings/github.com/lagzap/zap/data";
import { releaseDraft, type DraftFile } from "~/composables/useTicketFiles";
import { retrySend } from "~/utils/sendRetry";
import { displayAlert, displayError } from "~/composables/alert";

function pickString(raw: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "string" && value) {
      return value;
    }
  }
  return "";
}

function pickNumber(raw: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const n = Number(value);
      if (Number.isFinite(n)) {
        return n;
      }
    }
  }
  return 0;
}

function pickBool(raw: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    if (!(key in raw)) {
      continue;
    }
    const value = raw[key];
    if (value === true || value === 1 || value === "1" || value === "true") {
      return true;
    }
    if (value === false || value === 0 || value === "0" || value === "false") {
      return false;
    }
  }
  return false;
}

function normalizeTicket(raw: unknown): Ticket | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  // Wails event payloads are often wrapped
  const unwrapped =
    "data" in raw && (raw as { data: unknown }).data
      ? (raw as { data: unknown }).data
      : raw;
  const source = (
    Array.isArray(unwrapped) ? unwrapped[0] : unwrapped
  ) as Record<string, unknown> | null;
  if (!source || typeof source !== "object") {
    return null;
  }

  const id = pickString(source, "id", "Id", "ID");
  if (!id) {
    return null;
  }

  const unreadMessages = pickNumber(
    source,
    "unread_messages",
    "unreadMessages",
    "UnreadMessages",
  );
  const unread =
    pickBool(
      source,
      "unread",
      "Unread",
      "creator_has_unread",
      "creatorHasUnread",
      "CreatorHasUnread",
    ) || unreadMessages > 0;

  const ticket = {
    ...source,
    id,
    type: pickString(source, "type", "Type") || (source.type as string) || "",
    status:
      pickString(source, "status", "Status") || (source.status as string) || "",
    subject:
      pickString(source, "subject", "Subject") ||
      (source.subject as string) ||
      "",
    body: pickString(source, "body", "Body") || (source.body as string) || "",
    requestable_type:
      pickString(source, "requestable_type", "requestableType", "RequestableType") ||
      null,
    requestable_id:
      pickString(source, "requestable_id", "requestableId", "RequestableId") ||
      null,
    close_reason:
      pickString(source, "close_reason", "closeReason", "CloseReason") || null,
    assignee_name:
      pickString(source, "assignee_name", "assigneeName", "AssigneeName") ||
      null,
    created_at:
      pickString(source, "created_at", "createdAt", "CreatedAt") || undefined,
    updated_at:
      pickString(source, "updated_at", "updatedAt", "UpdatedAt") || undefined,
    unread,
    unread_messages: unreadMessages,
    messages: (source.messages as Ticket["messages"]) ?? [],
  } as Ticket;
  // Messages staff deleted since the last update, to drop from the thread.
  ticket.deleted_message_ids = deletedIdsOf(source);

  return ticket;
}

/** Messages staff deleted, sent with a ticket update so they can be dropped. */
function deletedIdsOf(source: Record<string, unknown>): string[] {
  const raw =
    source.deleted_message_ids ?? source.deletedMessageIds ?? source.DeletedMessageIds;
  return Array.isArray(raw)
    ? raw.filter((id): id is string => typeof id === "string" && !!id)
    : [];
}

/** Drops deleted messages and marks quotes of them as deleted. */
function withoutDeleted(
  messages: Ticket["messages"] | undefined,
  gone: Set<string>,
): TicketMessageRow[] {
  return (messages ?? [])
    .filter((m) => !!m && !gone.has(m.id))
    .map((m) => {
      const quote = (m as { reply_to?: { id?: string } | null }).reply_to;
      return quote?.id && gone.has(quote.id)
        ? ({ ...m, reply_to: { id: quote.id, deleted: true } } as TicketMessageRow)
        : m;
    });
}

function clearLocalUnread(ticket: Ticket) {
  ticket.unread = false;
  (ticket as Ticket & { unread_messages?: number }).unread_messages = 0;
}

type TicketMessageRow = NonNullable<Ticket["messages"]>[number];

/** Messages of both lists by id, the newer copy winning, oldest first. A
 * chat is loaded a window at a time, so nothing ever replaces it whole. */
function mergeMessages(
  have: Ticket["messages"] | undefined,
  incoming: Ticket["messages"] | undefined,
): TicketMessageRow[] {
  const byId = new Map<string, TicketMessageRow>();
  const order: string[] = [];
  for (const message of [...(have ?? []), ...(incoming ?? [])]) {
    if (!message?.id) continue;
    if (!byId.has(message.id)) order.push(message.id);
    byId.set(message.id, message);
  }
  const out = order.map((id) => byId.get(id)!);
  // ISO times sort as strings; equal or missing ones keep their order.
  return out
    .map((message, i) => ({ message, i }))
    .sort((a, b) => {
      const at = a.message.created_at || "";
      const bt = b.message.created_at || "";
      return at && bt && at !== bt ? at.localeCompare(bt) : a.i - b.i;
    })
    .map(({ message }) => message);
}

/** How many messages a chat loads at a time. */
const MESSAGE_PAGE = 50;

function cloneTicket(ticket: Ticket): Ticket {
  return {
    ...ticket,
    messages: [...(ticket.messages ?? [])],
  } as Ticket;
}

export const useTicketsStore = defineStore("tickets", () => {
  const tickets = ref<Ticket[]>([]);
  /** Full ticket payloads keyed by id (detail cache). */
  const ticketById = ref<Record<string, Ticket>>({});
  const unreadCount = ref(0);
  const unreadMessagesTotal = ref(0);
  const loading = ref(false);
  const refreshing = ref(false);
  const loaded = ref(false);
  const activeTicket = ref<Ticket | null>(null);
  const activeLoading = ref(false);
  /** Whether a chat has messages before those loaded (scroll up for more). */
  const hasOlder = ref<Record<string, boolean>>({});
  const loadingOlder = ref(false);
  /** Chats whose newest page was loaded. A list row's preview message alone
   * doesn't count: catching up from it would skip the whole thread. */
  const threadLoaded = new Set<string>();
  /** Whole tickets popup session (list and/or chat). */
  const popupActive = ref(false);
  const popupTicketId = ref<string | null>(null);
  const popupMinimized = ref(false);
  let listening = false;
  let openRequestSeq = 0;

  const popupVisible = computed(() => popupActive.value);
  const popupOpen = computed(
    () => popupActive.value && !popupMinimized.value,
  );
  const popupShowingChat = computed(() => !!popupTicketId.value);

  const rememberTicket = (ticket: Ticket, { mergeList = true } = {}) => {
    if (!ticket?.id) {
      return;
    }
    const prev = ticketById.value[ticket.id];
    const deleted = ticket.deleted_message_ids;
    const gone = new Set(deleted ?? []);
    const next = {
      ...ticket,
      messages: gone.size
        ? withoutDeleted(mergeMessages(prev?.messages, ticket.messages), gone)
        : mergeMessages(prev?.messages, ticket.messages),
    } as Ticket;
    ticketById.value = { ...ticketById.value, [ticket.id]: cloneTicket(next) };
    if (mergeList) {
      const idx = tickets.value.findIndex((t) => t.id === ticket.id);
      if (idx >= 0) {
        tickets.value.splice(idx, 1, next);
      } else {
        tickets.value.unshift(next);
      }
      tickets.value.sort((a, b) => {
        const aAt = a.updated_at || a.created_at || "";
        const bAt = b.updated_at || b.created_at || "";
        return bAt.localeCompare(aAt);
      });
    }
  };

  const cachedTicket = (id: string): Ticket | null => {
    const full = ticketById.value[id];
    if (full) {
      return cloneTicket(full);
    }
    const listed = tickets.value.find((t) => t.id === id);
    return listed ? cloneTicket(listed) : null;
  };

  const upsertTicket = (ticket: Ticket) => {
    rememberTicket(ticket);
    if (activeTicket.value?.id === ticket.id) {
      activeTicket.value = cloneTicket(ticketById.value[ticket.id] ?? ticket);
    }
  };

  const refreshUnreadFromList = () => {
    unreadCount.value = tickets.value.filter((t) => t.unread).length;
    unreadMessagesTotal.value = tickets.value.reduce((sum, t) => {
      const n = Number(
        (t as Ticket & { unread_messages?: number }).unread_messages ?? 0,
      );
      return sum + (Number.isFinite(n) ? n : 0);
    }, 0);
  };

  const fetchTickets = async ({ silent = false } = {}) => {
    const hasCache = tickets.value.length > 0 || loaded.value;
    if (hasCache) {
      refreshing.value = true;
      if (!silent) {
        // Keep previous rows visible; only first load uses the big spinner.
      }
    } else {
      loading.value = true;
    }
    try {
      const result = await ListMyTickets();
      const list = (result?.tickets ?? [])
        .map((item) => normalizeTicket(item))
        .filter(Boolean) as Ticket[];

      // List rows are summaries: keep the messages already loaded.
      tickets.value = list.map((ticket) => {
        rememberTicket(ticket, { mergeList: false });
        return ticketById.value[ticket.id];
      });

      const resultAny = result as {
        unreadCount?: number;
        unreadMessagesTotal?: number;
      } | null;
      unreadCount.value =
        typeof resultAny?.unreadCount === "number"
          ? resultAny.unreadCount
          : list.filter((t) => t.unread).length;
      unreadMessagesTotal.value =
        typeof resultAny?.unreadMessagesTotal === "number"
          ? resultAny.unreadMessagesTotal
          : list.reduce((sum, t) => {
              const n = Number(
                (t as Ticket & { unread_messages?: number }).unread_messages ??
                  0,
              );
              return sum + (Number.isFinite(n) ? n : 0);
            }, 0);
      loaded.value = true;
      return result;
    } finally {
      loading.value = false;
      refreshing.value = false;
    }
  };

  /** A ticket the person just sent: the popup opens on it at once, its first
   * message shows sending (or failed, with retry) while it is created. */
  type TicketDraft = {
    type: string;
    subject: string;
    body: string;
    requestableType?: string | null;
    requestableID?: string | null;
    files: DraftFile[];
    createdAt: string;
    state: "sending" | "failed";
  };
  const drafts = ref<Record<string, TicketDraft>>({});
  const draftStarted = new Map<string, number>();
  const locale = useLocale();

  /** The ticket an earlier send of this draft already made, if any: same
   * subject and text, made since the draft was sent. */
  async function findCreated(draft: TicketDraft, since: number): Promise<Ticket | null> {
    try {
      await fetchTickets({ silent: true });
    } catch {
      return null;
    }
    return (
      tickets.value.find(
        (t) =>
          t.subject === draft.subject &&
          t.body === draft.body &&
          !!t.created_at &&
          Date.parse(t.created_at) >= since - 60_000,
      ) ?? null
    );
  }
  let draftSeq = 0;
  const isDraftId = (id: string | null | undefined) => !!id && id.startsWith("draft-ticket-");

  /** A report still being sent, shaped as a ticket for the list and the chat. */
  const draftAsTicket = (id: string, draft: TicketDraft) =>
    ({
      id,
      type: draft.type,
      status: "open",
      subject: draft.subject,
      body: "",
      requestable_type: draft.requestableType ?? null,
      requestable_id: draft.requestableID ?? null,
      messages: [],
      created_at: draft.createdAt,
      updated_at: draft.createdAt,
    }) as unknown as Ticket;
  const draftTickets = computed(() =>
    Object.entries(drafts.value).map(([id, draft]) => draftAsTicket(id, draft)),
  );

  const openDraftTicket = (draft: Omit<TicketDraft, "state" | "createdAt">) => {
    const id = `draft-ticket-${++draftSeq}`;
    const full: TicketDraft = { ...draft, createdAt: new Date().toISOString(), state: "sending" };
    drafts.value = { ...drafts.value, [id]: full };
    activeTicket.value = draftAsTicket(id, full);
    popupActive.value = true;
    popupMinimized.value = false;
    popupTicketId.value = id;
    ensureListeners();
    void sendDraft(id);
    return id;
  };

  const dropDraft = (id: string) => {
    const { [id]: gone, ...rest } = drafts.value;
    gone?.files.forEach(releaseDraft);
    drafts.value = rest;
    if (popupTicketId.value === id) {
      popupTicketId.value = null;
      clearActive();
    }
  };

  const retryDraft = (id: string) => {
    if (drafts.value[id]?.state === "failed") {
      void sendDraft(id);
    }
  };

  async function sendDraft(id: string) {
    const draft = drafts.value[id];
    if (!draft) {
      return;
    }
    drafts.value = { ...drafts.value, [id]: { ...draft, state: "sending" } };
    const alive = () => !!drafts.value[id];
    const startedAt = draftStarted.get(id) ?? Date.now();
    draftStarted.set(id, startedAt);
    let tried = false;
    // A send that failed may still have reached the server (the answer got
    // lost): look for the ticket before sending again, or each retry would
    // open another one.
    const send = (files: DraftFile[]) => async () => {
      if (tried) {
        const made = await findCreated(draft, startedAt);
        if (made) {
          return made;
        }
      }
      tried = true;
      return createTicket(draft.type, draft.subject, draft.body, draft.requestableType, draft.requestableID, files);
    };
    try {
      let ticket: Ticket;
      let withoutLogs = false;
      try {
        ticket = await retrySend(send(draft.files), alive);
      } catch (error) {
        // The server refused the files: the report matters more than its logs.
        if (!draft.files.length || !/invalid_payload/.test(String((error as Error)?.message ?? error))) {
          throw error;
        }
        ticket = await retrySend(send([]), alive);
        withoutLogs = true;
      }
      if (!alive()) {
        return;
      }
      const showing = popupTicketId.value === id;
      dropDraft(id);
      if (showing) {
        openTicketPopup(ticket.id);
      }
      if (withoutLogs) {
        displayAlert(locale.t("$vuetify.tickets.createdNoLogs"), "warning", 4000);
      }
    } catch (error) {
      if (!alive()) {
        return;
      }
      console.warn("ticket create failed", error);
      displayError(error);
      drafts.value = { ...drafts.value, [id]: { ...drafts.value[id]!, state: "failed" } };
    }
  }

  const createTicket = async (
    type: string,
    subject: string,
    body: string,
    requestableType?: string | null,
    requestableID?: string | null,
    files: DraftFile[] = [],
  ) => {
    const raw = files.length
      ? await CreateTicketFiles(
          type,
          subject,
          body,
          requestableType ?? null,
          requestableID ?? null,
          files.map((f) => ({
            kind: f.kind,
            name: f.name,
            mime: f.mime,
            data: f.data,
            duration_ms: f.durationMs,
          })),
        )
      : await CreateTicket(
          type,
          subject,
          body,
          requestableType ?? null,
          requestableID ?? null,
        );
    const ticket = normalizeTicket(raw);
    if (!ticket) {
      throw new Error("ticket_create_failed");
    }
    upsertTicket(ticket);
    return ticket;
  };

  const openTicket = async (id: string) => {
    // A ticket still being created has nothing on the server to read.
    if (isDraftId(id)) {
      return activeTicket.value;
    }
    const seq = ++openRequestSeq;
    const cached = cachedTicket(id);
    if (cached) {
      activeTicket.value = cached;
      // Soft refresh indicator only when we have nothing to show yet.
      activeLoading.value = false;
    } else {
      activeLoading.value = true;
    }

    try {
      // Loaded before: only what came after its newest message. First open:
      // the newest page; older ones load when scrolled up to (loadOlder).
      const newest = threadLoaded.has(id)
        ? ticketById.value[id]?.messages?.at(-1)?.id ?? ""
        : "";
      const raw = await GetTicketWindow(id, "", newest, newest ? 0 : MESSAGE_PAGE);
      const ticket = normalizeTicket(raw);
      if (seq !== openRequestSeq) {
        return ticket;
      }
      if (ticket) {
        if (!newest) {
          hasOlder.value = { ...hasOlder.value, [id]: !!raw?.has_older };
          threadLoaded.add(id);
        }
        // GET_TICKET marks seen server-side; clear local badge immediately.
        clearLocalUnread(ticket);
        rememberTicket(ticket);
        refreshUnreadFromList();
        activeTicket.value = cloneTicket(ticketById.value[id] ?? ticket);
      }
      return ticket;
    } finally {
      if (seq === openRequestSeq) {
        activeLoading.value = false;
      }
    }
  };

  /** Older messages of a chat, a page before the oldest one loaded. */
  const loadOlder = async (id: string) => {
    if (loadingOlder.value || !hasOlder.value[id]) {
      return false;
    }
    const oldest = ticketById.value[id]?.messages?.[0]?.id;
    if (!oldest) {
      return false;
    }
    loadingOlder.value = true;
    try {
      const raw = await GetTicketWindow(id, oldest, "", MESSAGE_PAGE);
      const ticket = normalizeTicket(raw);
      if (!ticket) {
        return false;
      }
      hasOlder.value = { ...hasOlder.value, [id]: !!raw?.has_older };
      clearLocalUnread(ticket);
      upsertTicket(ticket);
      return (ticket.messages?.length ?? 0) > 0;
    } finally {
      loadingOlder.value = false;
    }
  };

  /** replyToId quotes a message; clientId lets a retry get the stored copy
   * back instead of sending it twice. */
  const replyTicket = async (
    id: string,
    body: string,
    replyToId = "",
    clientId = "",
    files: DraftFile[] = [],
  ) => {
    const ticket = normalizeTicket(
      files.length
        ? await ReplyTicketFiles(
            id,
            body,
            replyToId,
            clientId,
            files.map((f) => ({
              kind: f.kind,
              name: f.name,
              mime: f.mime,
              data: f.data,
              duration_ms: f.durationMs,
            })),
          )
        : await ReplyTicket(id, body, replyToId, clientId),
    );
    if (!ticket) {
      throw new Error("ticket_reply_failed");
    }
    // A reply is when an answer is most likely: poll at the fastest pace.
    tellHelpCenterView();
    clearLocalUnread(ticket);
    upsertTicket(ticket);
    refreshUnreadFromList();
    return ticket;
  };

  /** One message of a ticket, changed in the chat and the cache. */
  const patchMessage = (
    ticketId: string,
    messageId: string,
    change: (message: TicketMessageRow) => TicketMessageRow,
  ) => {
    const known = ticketById.value[ticketId] ?? tickets.value.find((t) => t.id === ticketId);
    if (!known) {
      return;
    }
    upsertTicket({
      ...known,
      messages: (known.messages ?? []).map((m) => (m?.id === messageId ? change(m) : m)),
    } as Ticket);
  };

  /** My reaction on a message, Telegram style: one per message, the same
   * emoji again takes it away. Shown at once; the server's copy follows. */
  const reactTicketMessage = async (ticketId: string, messageId: string, emoji: string) => {
    const known = ticketById.value[ticketId] ?? tickets.value.find((t) => t.id === ticketId);
    const message = known?.messages?.find((m) => m?.id === messageId);
    if (!message) {
      return;
    }
    const before = message.reactions ?? [];
    const removing = before.some((r) => r?.mine && r.emoji === emoji);
    const next = before
      .map((r) => (r?.mine ? { ...r, mine: false, count: (r.count ?? 1) - 1, users: (r.users ?? []).filter((u) => !u?.me) } : r))
      .filter((r) => r && (r.count ?? 0) > 0);
    if (!removing) {
      const at = next.findIndex((r) => r?.emoji === emoji);
      const me = { name: "", is_staff: false, me: true };
      if (at >= 0) {
        next[at] = { ...next[at], mine: true, count: (next[at].count ?? 0) + 1, users: [...(next[at].users ?? []), me] };
      } else {
        next.push({ emoji, count: 1, mine: true, users: [me] });
      }
    }
    patchMessage(ticketId, messageId, (m) => ({ ...m, reactions: next }) as TicketMessageRow);
    try {
      const ticket = normalizeTicket(
        await ReactTicketMessage(ticketId, messageId, removing ? "" : emoji),
      );
      if (ticket) {
        clearLocalUnread(ticket);
        upsertTicket(ticket);
      }
    } catch (error) {
      patchMessage(ticketId, messageId, (m) => ({ ...m, reactions: before }) as TicketMessageRow);
      throw error;
    }
  };

  /** Marks a ticket read: opening it on the server is what marks it seen, so
   * the newest message alone is read. */
  const markTicketRead = async (id: string) => {
    const ticket = normalizeTicket(await GetTicketWindow(id, "", "", 1));
    if (!ticket) {
      throw new Error("ticket_read_failed");
    }
    clearLocalUnread(ticket);
    upsertTicket(ticket);
    refreshUnreadFromList();
  };

  /** Closes one of my open tickets. */
  const closeTicket = async (id: string) => {
    const ticket = normalizeTicket(await CloseTicket(id));
    if (!ticket) {
      throw new Error("ticket_close_failed");
    }
    clearLocalUnread(ticket);
    upsertTicket(ticket);
    return ticket;
  };

  /* ----- Typing: support's shows in the chat header; mine goes to support,
   * at most every 3s while typing, and false once cleared, sent or left. */
  const staffTyping = ref<Record<string, string>>({});
  const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const stopStaffTyping = (ticketId: string) => {
    clearTimeout(typingTimers.get(ticketId));
    typingTimers.delete(ticketId);
    if (ticketId in staffTyping.value) {
      const { [ticketId]: _gone, ...rest } = staffTyping.value;
      staffTyping.value = rest;
    }
  };
  const onTicketTyping = (payload: unknown) => {
    const unwrapped =
      payload && typeof payload === "object" && "data" in payload
        ? (payload as { data: unknown }).data
        : payload;
    const raw = (Array.isArray(unwrapped) ? unwrapped[0] : unwrapped) as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") {
      return;
    }
    const ticketId = pickString(raw, "ticket_id", "ticketId", "TicketId");
    if (!ticketId) {
      return;
    }
    if (!pickBool(raw, "typing", "Typing")) {
      stopStaffTyping(ticketId);
      return;
    }
    staffTyping.value = {
      ...staffTyping.value,
      [ticketId]: pickString(raw, "display_name", "displayName", "DisplayName"),
    };
    // Dropped after 6s without a refresh.
    clearTimeout(typingTimers.get(ticketId));
    typingTimers.set(ticketId, setTimeout(() => stopStaffTyping(ticketId), 6000));
  };

  let typingSentAt = 0;
  let typingTicket = "";
  const setMyTyping = (ticketId: string, typing: boolean) => {
    const now = Date.now();
    if (typing) {
      if (typingTicket === ticketId && now - typingSentAt < 3000) {
        return;
      }
      typingTicket = ticketId;
      typingSentAt = now;
    } else {
      if (typingTicket !== ticketId) {
        return;
      }
      typingTicket = "";
      typingSentAt = 0;
    }
    void SetTicketTyping(ticketId, typing).catch(() => undefined);
  };

  const clearActive = () => {
    activeTicket.value = null;
  };

  const openTicketsPopup = () => {
    popupActive.value = true;
    popupMinimized.value = false;
    popupTicketId.value = null;
    clearActive();
    ensureListeners();
  };

  const openTicketPopup = (id: string) => {
    if (!id) {
      return;
    }
    popupActive.value = true;
    popupMinimized.value = false;
    popupTicketId.value = id;
    ensureListeners();
    const cached = isDraftId(id) && drafts.value[id] ? draftAsTicket(id, drafts.value[id]) : cachedTicket(id);
    if (cached) {
      activeTicket.value = cached;
    }
  };

  const backToTicketList = () => {
    popupTicketId.value = null;
    clearActive();
  };

  const minimizeTicketPopup = () => {
    if (!popupActive.value) {
      return;
    }
    popupMinimized.value = true;
  };

  const expandTicketPopup = () => {
    if (!popupActive.value) {
      return;
    }
    popupMinimized.value = false;
  };

  const closeTicketPopup = () => {
    popupActive.value = false;
    popupMinimized.value = false;
    popupTicketId.value = null;
    clearActive();
  };

  /** The chat on screen, if any (popup or help page). */
  const viewingId = () =>
    popupOpen.value && popupTicketId.value
      ? popupTicketId.value
      : activeTicket.value?.id ?? null;

  // Re-read the ticket on screen from the server: a push may be a summary
  // without the new message, and reading it marks it seen for the staff.
  let reloadTimer: ReturnType<typeof setTimeout> | undefined;
  const reloadViewed = (id: string) => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      if (viewingId() === id) {
        void openTicket(id).catch(() => undefined);
      }
    }, 150);
  };

  const onTicketUpdated = (payload: unknown) => {
    const ticket = normalizeTicket(payload);
    if (!ticket) {
      return;
    }
    // A message from support ends their typing.
    if (ticket.messages?.some((m) => m?.is_staff)) {
      stopStaffTyping(ticket.id);
    }
    // Viewing this ticket: keep messages, do not bump unread badge.
    if (viewingId() === ticket.id) {
      clearLocalUnread(ticket);
      upsertTicket(ticket);
      refreshUnreadFromList();
      reloadViewed(ticket.id);
      return;
    }
    upsertTicket(ticket);
    refreshUnreadFromList();
  };

  /** "ticket-receipts": the other side received or read messages. */
  const onTicketReceipts = (payload: unknown) => {
    const unwrapped =
      payload && typeof payload === "object" && "data" in payload
        ? (payload as { data: unknown }).data
        : payload;
    const raw = (Array.isArray(unwrapped) ? unwrapped[0] : unwrapped) as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") {
      return;
    }
    const ticketId = pickString(raw, "ticket_id", "ticketId", "TicketId");
    if (!ticketId) {
      return;
    }
    const receipts = new Map<string, { seen: string; received: string }>();
    for (const item of (raw.receipts as Record<string, unknown>[] | undefined) ?? []) {
      const id = pickString(item, "id", "Id");
      if (id) {
        receipts.set(id, {
          seen: pickString(item, "seen_at", "seenAt", "SeenAt"),
          received: pickString(item, "received_at", "receivedAt", "ReceivedAt"),
        });
      }
    }
    const apply = (ticket: Ticket): Ticket => {
      const messages = (ticket.messages ?? []).map((message) => {
        const r = message?.id ? receipts.get(message.id) : undefined;
        if (!r) return message;
        return {
          ...message,
          seen_at: r.seen || message.seen_at,
          received_at: r.received || message.received_at,
        };
      });
      const next = { ...ticket, messages } as Ticket;
      if (viewingId() !== ticketId) {
        next.unread = pickBool(raw, "unread", "Unread");
        (next as Ticket & { unread_messages?: number }).unread_messages = pickNumber(
          raw,
          "unread_messages",
          "unreadMessages",
          "UnreadMessages",
        );
      }
      return next;
    };
    const known = ticketById.value[ticketId] ?? tickets.value.find((t) => t.id === ticketId);
    if (!known) {
      return;
    }
    upsertTicket(apply(known));
    refreshUnreadFromList();
  };

  // Without live pushes (HTTP sync, or the link down) Go asks the server for
  // ticket changes, faster the closer the user is to the conversation; it
  // also catches up after a reconnect. It learns where the user is here.
  const helpCenterView = () =>
    popupOpen.value ? (popupTicketId.value ? "chat" : "list") : "closed";
  const tellHelpCenterView = () => {
    void SetHelpCenterView(helpCenterView()).catch(() => undefined);
  };

  const ensureListeners = () => {
    if (listening) {
      return;
    }
    listening = true;
    Events.On("ticket-updated", ({ data }) => onTicketUpdated(data));
    Events.On("ticket-receipts", ({ data }) => onTicketReceipts(data));
    Events.On("ticket-typing", ({ data }) => onTicketTyping(data));
    watch([popupOpen, popupTicketId], tellHelpCenterView, { immediate: true });
  };

  const navBadgeCount = computed(() => {
    if (unreadMessagesTotal.value > 0) {
      return unreadMessagesTotal.value;
    }
    return unreadCount.value;
  });

  return {
    tickets,
    ticketById,
    unreadCount,
    unreadMessagesTotal,
    navBadgeCount,
    loading,
    refreshing,
    loaded,
    activeTicket,
    activeLoading,
    hasOlder,
    loadingOlder,
    loadOlder,
    popupTicketId,
    popupMinimized,
    popupActive,
    popupOpen,
    popupVisible,
    popupShowingChat,
    cachedTicket,
    fetchTickets,
    createTicket,
    drafts,
    isDraftId,
    draftTickets,
    openDraftTicket,
    retryDraft,
    dropDraft,
    openTicket,
    replyTicket,
    reactTicketMessage,
    closeTicket,
    markTicketRead,
    staffTyping,
    setMyTyping,
    clearActive,
    openTicketsPopup,
    openTicketPopup,
    backToTicketList,
    minimizeTicketPopup,
    expandTicketPopup,
    closeTicketPopup,
    upsertTicket,
    ensureListeners,
    onTicketUpdated,
    onTicketReceipts,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useTicketsStore, import.meta.hot));
}
