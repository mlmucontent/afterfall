import { CATALOG, validateCatalog } from "../src/index.ts";
const errors = validateCatalog(CATALOG);
if (errors.length) {
  console.error("Katalóg má chyby:\n" + errors.map((e) => " - " + e).join("\n"));
  process.exit(1);
}
console.log(`Katalóg OK: ${Object.keys(CATALOG.buildings).length} budov.`);
