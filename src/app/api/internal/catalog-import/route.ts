import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { isSiteAdmin } from "@/lib/admin";
import { getFirebaseAdminApp } from "@/lib/firebase-admin";
import { runPublishedCatalogImport } from "@/lib/import-published-catalog";
import { inspectServiceAccountJson } from "@/lib/service-account-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

function hasAutomationBypass(request: NextRequest): boolean {
  const expected =
    process.env.CATALOG_IMPORT_BYPASS?.trim() ||
    process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim() ||
    "";
  if (!expected) return false;
  const provided =
    request.headers.get("x-vercel-protection-bypass")?.trim() ||
    request.headers.get("x-catalog-import-bypass")?.trim() ||
    "";
  return Boolean(provided) && timingSafeEqual(provided, expected);
}

async function adminFromRequest(request: NextRequest) {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;

  const app = getFirebaseAdminApp();
  if (!app) return null;

  try {
    const decoded = await getAuth(app).verifyIdToken(token);
    const admin = isSiteAdmin({
      uid: decoded.uid,
      displayName: typeof decoded.name === "string" ? decoded.name : undefined,
      email: decoded.email,
    });
    return admin ? decoded : null;
  } catch {
    return null;
  }
}

async function authorized(request: NextRequest): Promise<boolean> {
  if (hasAutomationBypass(request)) return true;
  return Boolean(await adminFromRequest(request));
}

function unauthorized() {
  return NextResponse.json(
    { ok: false, error: "unauthorized" },
    { status: 401, headers: { "Cache-Control": "private, no-store" } }
  );
}

/**
 * One-time published-catalog import. Public visitors cannot trigger this.
 *
 * POST { "write": false } dry-runs. POST { "write": true } commits.
 * Callers must present a site-admin Firebase ID token or the deployment
 * automation bypass header. A public visitor cannot trigger the import.
 */
export async function POST(request: NextRequest) {
  if (!(await authorized(request))) return unauthorized();

  const credential = inspectServiceAccountJson();
  if (!credential.present || !credential.valid) {
    return NextResponse.json(
      {
        ok: false,
        error: "service_account_unusable",
        credential: {
          present: credential.present,
          valid: credential.valid,
          reason: credential.reason,
        },
      },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  let write = false;
  try {
    const body = (await request.json()) as { write?: unknown };
    write = body?.write === true;
  } catch {
    write = false;
  }

  try {
    const report = await runPublishedCatalogImport({ write });
    return NextResponse.json(
      { ok: true, report },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "import_failed";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}

export async function GET(request: NextRequest) {
  if (!(await authorized(request))) return unauthorized();
  return NextResponse.json(
    { ok: false, error: "use_post" },
    { status: 405, headers: { "Cache-Control": "private, no-store" } }
  );
}
