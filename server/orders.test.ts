import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { OrderSchema } from "../shared/schemas.js";
import { createApp } from "./app.js";
import { JsonCatalogRepository } from "./catalog/repository.js";
import { FakeExtractionService } from "./pipeline/extract.js";

describe("POST /api/orders", () => {
  const servers: Array<{ close: () => void }> = [];

  afterEach(() => {
    for (const s of servers.splice(0)) {
      s.close();
    }
  });

  async function startTestServer(extractor: FakeExtractionService) {
    const app = createApp({
      catalogRepo: new JsonCatalogRepository(),
      extractor,
    });
    const server = app.listen(0);
    servers.push(server);
    const { port } = server.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  it("accepts multipart image and returns a DRAFT Order", async () => {
    const baseUrl = await startTestServer(
      new FakeExtractionService({
        rawLines: [
          { text: "Surf 1kg 2", legibility: 0.95 },
          { text: "atta 5kg", legibility: 0.9 },
          { text: "iPhone charger 1", legibility: 0.95 },
        ],
      }),
    );

    const form = new FormData();
    form.append(
      "image",
      new Blob([Buffer.from("fake-jpeg")], { type: "image/jpeg" }),
      "list.jpg",
    );

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      body: form,
    });

    expect(res.status).toBe(201);
    const body = OrderSchema.parse(await res.json());
    expect(body.state).toBe("DRAFT");
    expect(body.imageRef).toBe("list.jpg");
    expect(body.summary).toEqual({
      matched: 1,
      needsClarification: 1,
      notOnList: 1,
      edited: 0,
      totalLines: 3,
    });
    expect(body.total).toBe(270);
  });

  it("returns 400 when image file is missing", async () => {
    const baseUrl = await startTestServer(
      new FakeExtractionService({ rawLines: [] }),
    );

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/image/i);
  });

  it("blocks confirm with 409 until unresolved lines are edited or removed, then confirms with 200", async () => {
    const catalogRepo = new JsonCatalogRepository();
    const firstProduct = catalogRepo.all()[0];
    const baseUrl = await startTestServer(
      new FakeExtractionService({
        rawLines: [
          { text: "Surf 1kg 2", legibility: 0.95 },
          { text: "atta 5kg", legibility: 0.9 },
          { text: "iPhone charger 1", legibility: 0.95 },
        ],
      }),
    );

    const form = new FormData();
    form.append(
      "image",
      new Blob([Buffer.from("fake-jpeg")], { type: "image/jpeg" }),
      "list.jpg",
    );

    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      body: form,
    });
    expect(createRes.status).toBe(201);
    const created = OrderSchema.parse(await createRes.json());

    // Confirm must fail with 409
    const blockedRes = await fetch(
      `${baseUrl}/api/orders/${created.orderId}/confirm`,
      { method: "POST" },
    );
    expect(blockedRes.status).toBe(409);
    const blockedBody = (await blockedRes.json()) as {
      ok: boolean;
      blockingLineIds: string[];
    };
    expect(blockedBody.ok).toBe(false);
    expect(blockedBody.blockingLineIds).toEqual(["line-2", "line-3"]);

    // Invalid variant edit must fail with 400
    const badPatchRes = await fetch(
      `${baseUrl}/api/orders/${created.orderId}/lines/line-2`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: firstProduct.id,
          variantId: "bad-variant",
          qty: 1,
        }),
      },
    );
    expect(badPatchRes.status).toBe(400);

    // Valid edit on line-2
    const patchRes = await fetch(
      `${baseUrl}/api/orders/${created.orderId}/lines/line-2`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: firstProduct.id,
          variantId: firstProduct.variants[0].id,
          qty: 1,
        }),
      },
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      order: unknown;
      gate: { ok: boolean; blockingLineIds: string[] };
    };
    const patchedOrder = OrderSchema.parse(patchBody.order);
    expect(patchedOrder.summary.edited).toBe(1);
    expect(patchedOrder.summary.needsClarification).toBe(0);
    expect(patchBody.gate).toEqual({
      ok: false,
      blockingLineIds: ["line-3"],
    });

    // Delete line-3 (NOT_ON_LIST)
    const delRes = await fetch(
      `${baseUrl}/api/orders/${created.orderId}/lines/line-3`,
      { method: "DELETE" },
    );
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as {
      order: unknown;
      gate: { ok: boolean; blockingLineIds: string[] };
    };
    const afterDelOrder = OrderSchema.parse(delBody.order);
    expect(afterDelOrder.lines).toHaveLength(2);
    expect(delBody.gate).toEqual({
      ok: true,
      blockingLineIds: [],
    });

    // Now confirm succeeds with 200
    const confirmRes = await fetch(
      `${baseUrl}/api/orders/${created.orderId}/confirm`,
      { method: "POST" },
    );
    expect(confirmRes.status).toBe(200);
    const confirmBody = (await confirmRes.json()) as { order: unknown };
    const confirmed = OrderSchema.parse(confirmBody.order);
    expect(confirmed.state).toBe("CONFIRMED");
  });

  it("GET /api/catalog returns catalog products", async () => {
    const baseUrl = await startTestServer(
      new FakeExtractionService({ rawLines: [] }),
    );
    const res = await fetch(`${baseUrl}/api/catalog`);
    expect(res.status).toBe(200);
    const products = (await res.json()) as Array<{ id: string }>;
    expect(products.length).toBeGreaterThan(0);
  });
});
