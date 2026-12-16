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
});
