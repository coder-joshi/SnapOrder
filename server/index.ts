import { createApp } from "./app.js";
import { JsonCatalogRepository } from "./catalog/repository.js";
import { GeminiExtractionService } from "./pipeline/extract.js";

const port = Number(process.env.PORT ?? 3001);
const catalogRepo = new JsonCatalogRepository();
const extractor = new GeminiExtractionService();

const app = createApp({ catalogRepo, extractor });

app.listen(port, () => {
  console.log(`SnapOrder server listening on http://localhost:${port}`);
});
