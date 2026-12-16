import { randomUUID } from "node:crypto";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import type { CatalogRepository } from "./catalog/repository.js";
import { runOrderPipeline } from "./pipeline/buildOrder.js";
import { DEFAULT_PIPELINE_CONFIG, type PipelineConfig } from "./pipeline/config.js";
import type { ExtractionService } from "./pipeline/extract.js";

export interface AppDependencies {
  catalogRepo: CatalogRepository;
  extractor: ExtractionService;
  config?: PipelineConfig;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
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

        res.status(201).json(order);
      } catch (err) {
        next(err);
      }
    },
  );

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : "Internal server error";
    res.status(500).json({ error: message });
  });

  return app;
}
