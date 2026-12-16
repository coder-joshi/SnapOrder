import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OrderSchema } from "../shared/schemas.ts";
import { createApp, type AppDependencies } from "./app.ts";
import { JsonCatalogRepository } from "./catalog/repository.ts";
import { FakeExtractionService } from "./pipeline/extract.ts";
import { JsonlAuditLogger } from "./policy/audit.ts";

describe("POST /api/orders", () => {
  const servers: Array<{ close: () => void }> = [];
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const s of servers.splice(0)) {
      s.close();
    }
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  async function startTestServer(
    extractor: FakeExtractionService,
    overrides: Partial<AppDependencies> = {},
  ) {
    const dir = mkdtempSync(join(tmpdir(), "snaporder-orders-"));
    tempDirs.push(dir);
    const auditLogPath = join(dir, "audit.jsonl");
    const app = createApp({
      catalogRepo: new JsonCatalogRepository(),
      extractor,
      auditLogger: new JsonlAuditLogger(auditLogPath),
      ...overrides,
    });
    const server = app.listen(0);
    servers.push(server);
    const { port } = server.address() as AddressInfo;
    return { baseUrl: `http://127.0.0.1:${port}`, auditLogPath };
  }

  it("accepts multipart image and returns a DRAFT Order", async () => {
    const { baseUrl } = await startTestServer(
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
    const { baseUrl } = await startTestServer(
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
    const { baseUrl } = await startTestServer(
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
    const { baseUrl } = await startTestServer(
      new FakeExtractionService({ rawLines: [] }),
    );
    const res = await fetch(`${baseUrl}/api/catalog`);
    expect(res.status).toBe(200);
    const products = (await res.json()) as Array<{ id: string }>;
    expect(products.length).toBeGreaterThan(0);
  });

  it("shadow mode logs AUTO_CONFIRM decision but keeps order as DRAFT when flag is off", async () => {
    const { baseUrl, auditLogPath } = await startTestServer(
      new FakeExtractionService({
        rawLines: [{ text: "2 Parle G 100g", legibility: 0.95 }],
      }),
      { autoConfirmEnabled: false },
    );

    const form = new FormData();
    form.append(
      "image",
      new Blob([Buffer.from("clean-list")], { type: "image/jpeg" }),
      "clean.jpg",
    );

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(201);
    const order = OrderSchema.parse(await res.json());
    expect(order.state).toBe("DRAFT");
    expect(order.confirmationSource).toBeUndefined();

    const entries = readFileSync(auditLogPath, "utf-8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(entries).toHaveLength(1);
    expect(entries[0].orderId).toBe(order.orderId);
    expect(entries[0].decision).toBe("AUTO_CONFIRM");
    expect(entries[0].shadow).toBe(true);
  });

  it("auto-confirms clean order with source AUTO when flag is enabled", async () => {
    const { baseUrl, auditLogPath } = await startTestServer(
      new FakeExtractionService({
        rawLines: [{ text: "2 Parle G 100g", legibility: 0.95 }],
      }),
      { autoConfirmEnabled: true },
    );

    const form = new FormData();
    form.append(
      "image",
      new Blob([Buffer.from("clean-list-enabled")], { type: "image/jpeg" }),
      "clean.jpg",
    );

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(201);
    const order = OrderSchema.parse(await res.json());
    expect(order.state).toBe("CONFIRMED");
    expect(order.confirmationSource).toBe("AUTO");

    const entries = readFileSync(auditLogPath, "utf-8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(entries).toHaveLength(1);
    expect(entries[0].decision).toBe("AUTO_CONFIRM");
    expect(entries[0].shadow).toBe(false);
  });

  it("never auto-confirms when any line is NEEDS_CLARIFICATION even with flag enabled", async () => {
    const { baseUrl, auditLogPath } = await startTestServer(
      new FakeExtractionService({
        rawLines: [
          { text: "2 Parle G 100g", legibility: 0.95 },
          { text: "atta 5kg", legibility: 0.95 },
        ],
      }),
      { autoConfirmEnabled: true },
    );

    const form = new FormData();
    form.append(
      "image",
      new Blob([Buffer.from("needs-clarification")], { type: "image/jpeg" }),
      "clarify.jpg",
    );

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(201);
    const order = OrderSchema.parse(await res.json());
    expect(order.state).toBe("DRAFT");

    const entries = readFileSync(auditLogPath, "utf-8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(entries).toHaveLength(1);
    expect(entries[0].decision).toBe("REQUIRE_REVIEW");
  });

  it("returns same orderId and avoids double confirmation on duplicate image upload", async () => {
    const { baseUrl, auditLogPath } = await startTestServer(
      new FakeExtractionService({
        rawLines: [{ text: "2 Parle G 100g", legibility: 0.95 }],
      }),
      { autoConfirmEnabled: true },
    );

    const makeForm = () => {
      const f = new FormData();
      f.append(
        "image",
        new Blob([Buffer.from("identical-bytes")], { type: "image/jpeg" }),
        "dup.jpg",
      );
      return f;
    };

    const res1 = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      body: makeForm(),
    });
    expect(res1.status).toBe(201);
    const order1 = OrderSchema.parse(await res1.json());

    const res2 = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      body: makeForm(),
    });
    expect(res2.status).toBe(200);
    const order2 = OrderSchema.parse(await res2.json());

    expect(order2.orderId).toBe(order1.orderId);
    expect(order2.state).toBe("CONFIRMED");

    // Only one audit entry should be logged (no double confirmation)
    const entries = readFileSync(auditLogPath, "utf-8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(entries).toHaveLength(1);
  });
});
