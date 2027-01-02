/**
 * Optional Vercel build hook. Runs only when CATALOG_IMPORT_MODE is dry-run
 * or write. A public site visitor cannot set that build variable.
 *
 * Does not print FIREBASE_SERVICE_ACCOUNT_JSON.
 */
import {
  describeServiceAccountJsonShape,
  inspectServiceAccountJson,
} from "../src/lib/service-account-status";
import { runPublishedCatalogImport } from "../src/lib/import-published-catalog";

async function main() {
  const mode = process.env.CATALOG_IMPORT_MODE?.trim();
  if (!mode) return;
  if (mode !== "dry-run" && mode !== "write") {
    throw new Error("CATALOG_IMPORT_MODE must be dry-run or write");
  }

  const credential = inspectServiceAccountJson();
  console.log(
    JSON.stringify({
      catalogImport: mode,
      credential: {
        present: credential.present,
        valid: credential.valid,
        reason: credential.reason,
        shape: describeServiceAccountJsonShape(),
      },
    })
  );
  if (!credential.present || !credential.valid) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_JSON is missing or is not service-account JSON"
    );
  }

  const report = await runPublishedCatalogImport({ write: mode === "write" });
  console.log(JSON.stringify({ catalogImportReport: report }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "catalog import failed");
  process.exit(1);
});
