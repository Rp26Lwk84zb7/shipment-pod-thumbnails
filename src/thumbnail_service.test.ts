import { createThumbnail } from "./thumbnail_service.ts";

const held = await createThumbnail({
  shipmentId: "shipment-2049",
  events: [{ type: "exception_opened", at: "2026-10-28T08:00:00Z" }],
  proofOfDelivery: { image: "data:image/jpeg;base64,source", status: "received" },
  exceptions: [{ code: "address-check", open: true }]
});

if (held.status !== "held" || held.shipmentId !== "shipment-2049") throw new Error("open exceptions must hold thumbnail work");
console.log("thumbnail decision test passed");
