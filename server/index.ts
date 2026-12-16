import { createApp } from "./app.ts";
import { JsonCatalogRepository } from "./catalog/repository.ts";
import { createExtractor } from "./pipeline/factory.ts";

const port = Number(process.env.PORT ?? 3001);
const catalogRepo = new JsonCatalogRepository();
const { provider, model, service: extractor, checkReady } = createExtractor(
  process.env,
);

await checkReady();
console.log(`[extractor] active provider=${provider} model=${model}`);

const app = createApp({ catalogRepo, extractor });

app.listen(port, () => {
  console.log(`SnapOrder server listening on http://localhost:${port}`);
});
