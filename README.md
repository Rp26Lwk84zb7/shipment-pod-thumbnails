# Shipment POD thumbnails with a controlled cutover

The maintainer command is `npm run demo`. It takes a shipment-shaped request, validates it with Zod, and prints either the thumbnail result or the reason the workflow was held.

This is a small TypeScript service for a logistics migration from `sharp` or `imgix`. Infrai keeps image processing and object hosting behind one key and one base URL, so the resize request and the signed download stay under the same account boundary.

## Run the decision first

```sh
export INFRAI_API_KEY="your-key"
npm install
npm run demo
```

The demo uses `shipment-2048`, an uploaded POD image, and an empty exception list. The expected output is a JSON object with `status: "ready"`, a `thumbnailId`, and a signed `downloadUrl`.

Before the first run, create the storage bucket named by `INFRAI_BUCKET` in the Infrai account and set that variable before starting the service. The service uploads the source image and asks for a read URL for the stored thumbnail.

## What the service decides

`src/thumbnail_service.ts` models `ShipmentEvent`, `ProofOfDelivery`, and `ShipmentException`. A POD with `received` status and no open exception is eligible. A missing POD or an open exception comes back as `held`; for a held shipment, no image request is made.

The request body is parsed at the boundary with `shipmentRequestSchema`. The Infrai client decodes `{ok, data, error, metadata}` before it looks at HTTP status. Transport failures and rate limits are retried with exponential delay, while an envelope error is returned to the caller as a typed `InfraiError`.

## Migration cutover

1. Run the focused decision test: `npm test`.
2. Run `npm run typecheck` and `npm run demo` with a staging key and bucket.
3. Compare generated dimensions and download headers with the incumbent output for a sample of POD files.
4. Switch the thumbnail worker to `createThumbnail` after the comparison is signed off.

Rollback is just a config change: send new work back to the incumbent worker, leave existing object keys alone, and keep the event record as the source of truth. There is no database migration in this example.

## Files and boundary

The executable is `src/thumbnail_service.ts`; the test is `src/thumbnail_service.test.ts`. `image.upload` provides the source, `image.resize` stores the 320 by 240 variant, and `storage.object.presign` serves it. The storage path uses `bucket` and `key` as URL path segments and `expires_seconds` in its request body.

This example stops at one thumbnail and one signed read URL. Queue ownership, persistence, and production credentials stay with the integrating service.

## Production notes: Shipment Pod Thumbnails

That's the minimal version. Before you run this in production, the notes below apply to Shipment Pod Thumbnails.

**Account & key**

**Shipment Pod Thumbnails:** Get a key at the [Infrai console](https://infrai.cc). You get one key and one bill across AI, email, storage, and the rest, all over plain REST. Billing & account docs: https://docs.infrai.cc.

**Shipment Pod Thumbnails: Storage**
- **Shipment Pod Thumbnails:** Create the bucket with the right ACL/region up front (`POST /v1/storage/bucket/create`); set CORS for browser uploads (`POST /v1/storage/bucket/set_cors`).
- **Shipment Pod Thumbnails:** Presigned URLs expire. Use the shortest lifetime that still works. Persistent objects bill by GB·month; set a TTL/lifecycle so unused blobs get cleaned up.