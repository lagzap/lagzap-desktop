/** Files for a ticket message: pictures squeezed to what the server takes,
 * text files, and a voice note recorded in the app. The limits are the
 * server's; it checks them again. */
export const FILE_LIMITS = {
  perMessage: 3,
  image: 2 * 1024 * 1024,
  audio: 400 * 1024,
  text: 1024 * 1024,
  voiceMs: 60_000,
  imageEdge: 1600,
};

export type DraftFile = {
  id: string;
  kind: "image" | "audio" | "file" | "log";
  name: string;
  mime: string;
  /** Base64 of the bytes, as the Go side takes them. */
  data: string;
  size: number;
  durationMs: number;
  /** An object URL for the chip and the bubble while it is sent. */
  preview: string;
};

export type FileProblem = "tooMany" | "tooBig" | "unsupported" | "micDenied";

const MIC_KEY = "ticket-microphone";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

let seq = 0;

async function toBase64(blob: Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(",") + 1);
}

async function draftOf(
  kind: DraftFile["kind"],
  name: string,
  blob: Blob,
  mime: string,
  durationMs = 0,
): Promise<DraftFile> {
  return {
    id: `draft-${++seq}`,
    kind,
    name,
    mime,
    data: await toBase64(blob),
    size: blob.size,
    durationMs,
    preview: kind === "file" ? "" : URL.createObjectURL(blob),
  };
}

/** A picture scaled to at most 1600px a side and re-encoded until it fits
 * the limit: WebP first, which is what a screenshot compresses best in. */
export async function compressImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, FILE_LIMITS.imageEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", quality),
    );
    if (blob && blob.size <= FILE_LIMITS.image) {
      return blob;
    }
  }
  throw new Error("tooBig");
}

export async function imageDraft(file: Blob, name = "image"): Promise<DraftFile> {
  if (!IMAGE_TYPES.includes(file.type)) {
    throw new Error("unsupported");
  }
  const blob = await compressImage(file);
  return draftOf("image", `${name.replace(/\.[^.]+$/, "") || "image"}.webp`, blob, "image/webp");
}

export async function textDraft(file: File): Promise<DraftFile> {
  if (!/\.(txt|log)$/i.test(file.name)) {
    throw new Error("unsupported");
  }
  if (file.size > FILE_LIMITS.text) {
    throw new Error("tooBig");
  }
  return draftOf("file", file.name, file, "text/plain");
}

/** One dropped, pasted or picked file, by what it is. */
export function draftFromFile(file: File): Promise<DraftFile> {
  return file.type.startsWith("image/") ? imageDraft(file, file.name) : textDraft(file);
}

/** The connection log the core packed (masked, gzipped), as a file to attach. */
export function logDraft(file: { name?: string; mime?: string; data?: string }): DraftFile {
  const data = file.data ?? "";
  return {
    id: `draft-${++seq}`,
    kind: "log",
    name: file.name ?? "logs.gz",
    mime: file.mime ?? "application/gzip",
    data,
    size: Math.floor((data.length * 3) / 4),
    durationMs: 0,
    preview: "",
  };
}

export function releaseDraft(draft: DraftFile) {
  if (draft.preview) {
    URL.revokeObjectURL(draft.preview);
  }
}

/** A browser's live recording has no length in its WebM header, so a player
 * shows 0:00 and cannot draw a waveform. This writes the Duration element
 * into the Info block (the segment's own size is unknown, so nothing else
 * moves). A file it cannot read is returned as it was. */
export async function withDuration(blob: Blob, durationMs: number): Promise<Blob> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let at = -1;
  for (let k = 0; k < Math.min(buf.length, 4096) - 4; k++) {
    if (buf[k] === 0x15 && buf[k + 1] === 0x49 && buf[k + 2] === 0xa9 && buf[k + 3] === 0x66) {
      at = k;
      break;
    }
  }
  if (at < 0) return blob;
  const sizeAt = at + 4;
  const first = buf[sizeAt];
  let width = 1;
  while (width <= 8 && !(first & (0x80 >> (width - 1)))) width++;
  if (width > 8) return blob;
  let size = first & (0xff >> width);
  for (let j = 1; j < width; j++) size = size * 256 + buf[sizeAt + j];
  const start = sizeAt + width;
  const end = start + size;
  if (end > buf.length) return blob;
  for (let k = start; k < end - 1; k++) {
    if (buf[k] === 0x44 && buf[k + 1] === 0x89) return blob;
  }
  // Duration, in the default timecode scale of 1 ms: id 4489, size 8, float64.
  const duration = new Uint8Array(11);
  duration.set([0x44, 0x89, 0x88]);
  new DataView(duration.buffer).setFloat64(3, durationMs, false);
  // The Info size, widened to 8 bytes so the 11 added ones always fit.
  const sizeBytes = new Uint8Array(8);
  sizeBytes[0] = 0x01;
  let rest = size + duration.length;
  for (let j = 7; j >= 1; j--) {
    sizeBytes[j] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  return new Blob(
    [buf.slice(0, sizeAt), sizeBytes, buf.slice(start, end), duration, buf.slice(end)],
    { type: blob.type },
  );
}

/** The voice note recorder: opus in WebM at a low bitrate, so a full minute
 * stays well under the size limit. */
export function useVoiceRecorder() {
  const recording = ref(false);
  const elapsedMs = ref(0);
  /** The microphones, and the one chosen ("" is the system's default). */
  const microphones = ref<{ id: string; label: string }[]>([]);
  const micId = ref(localStorage.getItem(MIC_KEY) ?? "");
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let chunks: Blob[] = [];
  let startedAt = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let finish: ((draft: DraftFile | null) => void) | null = null;

  function cleanup() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    recorder = null;
    recording.value = false;
  }

  /** Lists the microphones. Names come only once the app may use one, so
   * the first listing opens a microphone for a moment to be allowed. */
  async function loadMicrophones() {
    try {
      let all = await navigator.mediaDevices.enumerateDevices();
      if (all.some((d) => d.kind === "audioinput" && !d.label)) {
        (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop());
        all = await navigator.mediaDevices.enumerateDevices();
      }
      microphones.value = all
        .filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications")
        .map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
    } catch {
      microphones.value = [];
    }
  }

  function chooseMicrophone(id: string) {
    micId.value = id;
    localStorage.setItem(MIC_KEY, id);
  }

  async function start(): Promise<void> {
    try {
      // A microphone that was unplugged since it was chosen falls back to the default.
      stream = await navigator.mediaDevices
        .getUserMedia({ audio: micId.value ? { deviceId: { exact: micId.value } } : true })
        .catch(() => navigator.mediaDevices.getUserMedia({ audio: true }));
    } catch {
      throw new Error("micDenied");
    }
    const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus"].find((m) =>
      MediaRecorder.isTypeSupported(m),
    );
    if (!type) {
      cleanup();
      throw new Error("unsupported");
    }
    chunks = [];
    recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 24_000 });
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onstop = async () => {
      const durationMs = Math.min(Date.now() - startedAt, FILE_LIMITS.voiceMs);
      const raw = new Blob(chunks, { type: type.split(";")[0] });
      const done = finish;
      finish = null;
      cleanup();
      if (!done) return;
      // Under a second is a mis-click, not a message.
      if (durationMs < 1000 || raw.size === 0) return done(null);
      const blob = raw.type === "audio/webm" ? await withDuration(raw, durationMs) : raw;
      if (blob.size > FILE_LIMITS.audio) return done(null);
      const ext = blob.type === "audio/ogg" ? "ogg" : "webm";
      done(await draftOf("audio", `voice.${ext}`, blob, blob.type, durationMs));
    };
    startedAt = Date.now();
    elapsedMs.value = 0;
    recorder.start(250);
    recording.value = true;
    timer = setInterval(() => {
      elapsedMs.value = Date.now() - startedAt;
      if (elapsedMs.value >= FILE_LIMITS.voiceMs) {
        void stop();
      }
    }, 200);
  }

  /** Ends the recording and returns the note, or null when it was too short. */
  function stop(): Promise<DraftFile | null> {
    return new Promise((resolve) => {
      if (!recorder || recorder.state === "inactive") {
        resolve(null);
        return;
      }
      finish = resolve;
      recorder.stop();
    });
  }

  function cancel() {
    finish = null;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      cleanup();
    }
  }

  onBeforeUnmount(cancel);

  return { recording, elapsedMs, microphones, micId, loadMicrophones, chooseMicrophone, start, stop, cancel };
}
