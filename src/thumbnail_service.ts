import { z } from "zod";

const API_BASE_URL = "https://api.infrai.cc/v1";
const apiKey = process.env.INFRAI_API_KEY;
const bucket = process.env.INFRAI_BUCKET ?? "shipment-pod-thumbnails";
const resizeCapability = "image.resize";

export type ShipmentEvent = { type: "received" | "exception_opened"; at: string };
export type ProofOfDelivery = { image: string; status: "received" | "missing" };
export type ShipmentException = { code: string; open: boolean };

export const shipmentRequestSchema = z.object({
  shipmentId: z.string().min(1),
  events: z.array(z.object({ type: z.enum(["received", "exception_opened"]), at: z.string() })),
  proofOfDelivery: z.object({ image: z.string().min(1), status: z.enum(["received", "missing"]) }),
  exceptions: z.array(z.object({ code: z.string(), open: z.boolean() }))
});
export type ShipmentRequest = z.infer<typeof shipmentRequestSchema>;

export class InfraiError extends Error {
  code: string;
  details: unknown;
  constructor(code: string, details: unknown) {
    super(code);
    this.code = code;
    this.details = details;
  }
}

type Envelope<T> = { ok: boolean; data?: T; error?: { code?: string; message?: string }; metadata?: unknown };

async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
  if (!apiKey) throw new Error("INFRAI_API_KEY is required");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const envelope = await response.json() as Envelope<T>;
    if (envelope.ok) return envelope.data as T;
    if (response.status === 429 && attempt < 2) {
      const retryAfter = Number(response.headers.get("retry-after") ?? "0");
      await new Promise((resolve) => setTimeout(resolve, Math.max(retryAfter * 1000, 100 * 2 ** attempt)));
      continue;
    }
    throw new InfraiError(envelope.error?.code ?? "REQUEST_REJECTED", envelope.error ?? envelope.metadata);
  }
  throw new Error("request retry budget exhausted");
}

function eligible(input: ShipmentRequest): boolean {
  return input.proofOfDelivery.status === "received" && input.exceptions.every((item) => !item.open);
}

export async function createThumbnail(raw: unknown) {
  const input = shipmentRequestSchema.parse(raw);
  if (!eligible(input)) return { status: "held" as const, shipmentId: input.shipmentId };
  const uploaded = await request<{ image_id: string }>("/image/upload", "POST", { file: input.proofOfDelivery.image, filename: `${input.shipmentId}-pod.jpg` });
  const resized = await request<{ image_id: string }>(`/${resizeCapability.replace(".", "/")}`, "POST", { image: { image_id: uploaded.image_id }, width: 320, height: 240, fit: "cover", enlarge: false, format: "jpeg", store: true });
  const key = `${input.shipmentId}/thumbnail.jpg`;
  const signed = await request<{ url: string }>(`/storage/object/presign/${encodeURIComponent(bucket)}/${encodeURIComponent(key)}`, "POST", { op: "get", expires_seconds: 900 });
  return { status: "ready" as const, shipmentId: input.shipmentId, thumbnailId: resized.image_id, downloadUrl: signed.url };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sample = { shipmentId: "shipment-2048", events: [{ type: "received", at: "2026-10-28T08:00:00Z" }], proofOfDelivery: { image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", status: "received" }, exceptions: [] };
  createThumbnail(sample).then((result) => console.log(JSON.stringify(result, null, 2))).catch((error: Error) => { console.error(error.message); process.exitCode = 1; });
}
