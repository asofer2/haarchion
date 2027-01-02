/**
 * One-time import: write the current published catalog (seed + cloud merge)
 * into Firestore people / productions / credits.
 *
 * Default is dry-run. Pass --write to commit. Existing overlay docs with a
 * newer updatedAt are left unchanged.
 *
 *   npx --yes tsx -r ./scripts/stub-server-only.cjs scripts/import-published-catalog.ts
 *   npx --yes tsx -r ./scripts/stub-server-only.cjs scripts/import-published-catalog.ts --write
 */
import { inspectServiceAccountJson } from "../src/lib/service-account-status";
import { runPublishedCatalogImport } from "../src/lib/import-published-catalog";

const WRITE = process.argv.includes("--write");

async function main() {
  const credential = inspectServiceAccountJson();
  if (!credential.present || !credential.valid) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_JSON is missing or is not service-account JSON"
    );
  }

  const report = await runPublishedCatalogImport({ write: WRITE });
  console.log(JSON.stringify(report, null, 2));
  if (!WRITE) {
    console.log("Dry-run only. Re-run with --write after approval to commit.");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "catalog import failed");
  process.exit(1);
});
