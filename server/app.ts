import { randomUUID } from "node:crypto";
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import multer from "multer";
import { z } from "zod";
import { OrderSchema } from "../shared/schemas.js";
import type { CatalogRepository } from "./catalog/repository.js";
import { canConfirm } from "./orders/gate.js";
import {
  applyEdit,
  OrderMutationError,
  removeLine,
} from "./orders/mutations.js";
import { OrderStore } from "./orders/store.js";
import { runOrderPipeline } from "./pipeline/buildOrder.js";
import {
  DEFAULT_PIPELINE_CONFIG,
  type PipelineConfig,
} from "./pipeline/config.js";
import type { ExtractionService } from "./pipeline/extract.js";

export interface AppDependencies {
  catalogRepo: CatalogRepository;
  extractor: ExtractionService;
  config?: PipelineConfig;
  orderStore?: OrderStore;
}

const LineEditBodySchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1),
  qty: z.number().finite().positive(),
});

export function createApp(deps: AppDependencies): Express {
  const app = express();
  const orderStore = deps.orderStore ?? new OrderStore();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
  });

  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/catalog", (_req, res) => {
    res.json(deps.catalogRepo.all());
  });

  app.post(
    "/api/orders",
    upload.single("image"),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: "Image file is required (field: image)" });
          return;
        }

        const order = await runOrderPipeline({
          orderId: randomUUID(),
          imageRef: req.file.originalname || "upload",
          imageBuffer: req.file.buffer,
          mimeType: req.file.mimetype || "image/jpeg",
          extractor: deps.extractor,
          catalog: deps.catalogRepo.all(),
          config: deps.config ?? DEFAULT_PIPELINE_CONFIG,
        });

        orderStore.set(order);
        res.status(201).json(order);
      } catch (err) {
        next(err);
      }
    },
  );

  app.get("/api/orders/:id", (req: Request, res: Response) => {
    const order = orderStore.get(String(req.params.id));
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    res.json({
      order,
      gate: canConfirm(order, deps.catalogRepo),
    });
  });

  app.patch(
    "/api/orders/:id/lines/:lineId",
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const order = orderStore.get(String(req.params.id));
        if (!order) {
          res.status(404).json({ error: "Order not found" });
          return;
        }

        const parsed = LineEditBodySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: "Invalid edit payload",
            details: parsed.error.flatten(),
          });
          return;
        }

        const updated = applyEdit(
          order,
          String(req.params.lineId),
          parsed.data,
          deps.catalogRepo,
        );
        orderStore.set(updated);

        res.json({
          order: updated,
          gate: canConfirm(updated, deps.catalogRepo),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.delete(
    "/api/orders/:id/lines/:lineId",
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const order = orderStore.get(String(req.params.id));
        if (!order) {
          res.status(404).json({ error: "Order not found" });
          return;
        }

        const updated = removeLine(order, String(req.params.lineId));
        orderStore.set(updated);

        res.json({
          order: updated,
          gate: canConfirm(updated, deps.catalogRepo),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  app.post("/api/orders/:id/confirm", (req: Request, res: Response) => {
    const order = orderStore.get(String(req.params.id));
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    const gate = canConfirm(order, deps.catalogRepo);
    if (!gate.ok) {
      res.status(409).json({
        error: "Order has unresolved lines and cannot be confirmed",
        ok: false,
        blockingLineIds: gate.blockingLineIds,
      });
      return;
    }

    const confirmed = OrderSchema.parse({
      ...order,
      state: "CONFIRMED",
    });
    orderStore.set(confirmed);

    res.json({
      order: confirmed,
      gate,
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof OrderMutationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const message =
      err instanceof Error ? err.message : "Internal server error";
    res.status(500).json({ error: message });
  });

  return app;
}
