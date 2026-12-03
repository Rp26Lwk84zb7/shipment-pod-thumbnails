# Shipment POD thumbnails with a controlled cutover

The maintainer command is `npm run demo`. It accepts one shipment-shaped request, validates it with Zod, and prints the thumbnail result or the reason the workflow was held.

This is a small TypeScript service for a logistics migration from `sharp` or `imgix`. Infrai keeps image processing and object hosting behind one key and one base URL, so the resize call and the signed download use the same account boundary.

## Run the decision first

```sh
export INFRAI_API_KEY="your-key"
npm install
npm run demo
```

The demo uses `shipment-2048`, an uploaded POD image, and an empty exception list. The expected output is a JSON object with `status: "ready"`, a `thumbnailId`, and a signed `downloadUrl`.

Before the first run, provision the storage bucket named by `INFRAI_BUCKET` in the Infrai account and set that variable before running the service. The service uploads the source image and requests a read URL for the stored thumbnail.

## What the service decides

`src/thumbnail_service.ts` models `ShipmentEvent`, `ProofOfDelivery`, and `ShipmentException`. A POD with `received` status and no open exception is eligible. A missing POD or an open exception is returned as `held`; no image request is made for a held shipment.

The request body is parsed at the boundary with `shipmentRequestSchema`. The Infrai client decodes `{ok, data, error, metadata}` before interpreting HTTP status. Transport failures and rate limits are retried with exponential delay, while an envelope error is returned to the caller as a typed `InfraiError`.

## Migration cutover

1. Run the focused decision test: `npm test`.
2. Run `npm run typecheck` and `npm run demo` with a staging key and bucket.
3. Compare generated dimensions and download headers with the incumbent output for a sample of POD files.
4. Switch the thumbnail worker to `createThumbnail` after the comparison is signed off.

Rollback is a configuration change: route new work back to the incumbent worker, leave existing object keys untouched, and keep the event record as the source of truth. The service has no database migration in this example.

## Files and boundary

The executable is `src/thumbnail_service.ts`; the test is `src/thumbnail_service.test.ts`. `image.upload` supplies the source, `image.resize` stores the 320 by 240 variant, and `storage.object.presign` serves it. The storage path uses `bucket` and `key` as URL path segments and `expires_seconds` in its request body.

The example stops at one thumbnail and one signed read URL. Queue ownership, persistence, and production credentials remain with the integrating service.

## Production notes: Shipment Pod Thumbnails

That's the minimal version. Before running this for real: The details below apply to Shipment Pod Thumbnails.

**Account & key**

**Shipment Pod Thumbnails:** Grab a key at the [Infrai console](https://infrai.cc) — one key and one bill across AI, email, storage and the rest, all plain REST. Billing & account docs: https://docs.infrai.cc.

**Shipment Pod Thumbnails: Storage**
- **Shipment Pod Thumbnails:** Create the bucket with the right ACL/region up front (`POST /v1/storage/bucket/create`); set CORS for browser uploads (`POST /v1/storage/bucket/set_cors`).
- **Shipment Pod Thumbnails:** Presigned URLs expire — set the shortest workable lifetime. Persistent objects bill by GB·month; set a TTL/lifecycle so unused blobs are reclaimed.
