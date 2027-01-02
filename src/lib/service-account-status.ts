/**
 * Inspect FIREBASE_SERVICE_ACCOUNT_JSON without returning or logging the secret.
 */
export type ServiceAccountStatus = {
  present: boolean;
  valid: boolean;
  reason:
    | "ok"
    | "missing"
    | "placeholder"
    | "not_json"
    | "not_service_account_json";
};

export function inspectServiceAccountJson(
  raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
): ServiceAccountStatus {
  const value = raw?.trim() || "";
  if (!value) {
    return { present: false, valid: false, reason: "missing" };
  }
  if (value === "[SENSITIVE]" || value === "SENSITIVE") {
    return { present: true, valid: false, reason: "placeholder" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { present: true, valid: false, reason: "not_json" };
  }

  if (!parsed || typeof parsed !== "object") {
    return { present: true, valid: false, reason: "not_service_account_json" };
  }

  const account = parsed as {
    type?: unknown;
    project_id?: unknown;
    client_email?: unknown;
    private_key?: unknown;
  };
  const valid =
    account.type === "service_account" &&
    typeof account.project_id === "string" &&
    account.project_id.trim().length > 0 &&
    typeof account.client_email === "string" &&
    account.client_email.includes("@") &&
    typeof account.private_key === "string" &&
    account.private_key.includes("BEGIN");

  return {
    present: true,
    valid,
    reason: valid ? "ok" : "not_service_account_json",
  };
}
