import "server-only";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/require-permission";
import { requireStaffMfa } from "@/lib/auth/require-staff-mfa";
import { demoSnapshot } from "./fixture";
import { summarize } from "./model";

export function serviceCenterEnabled() {
  return process.env.FUNCTION360_SERVICE_CENTER_PILOT === "true";
}

export async function readServiceCenter() {
  if (!serviceCenterEnabled()) notFound();
  await requirePermission("systems.read");
  await requireStaffMfa();
  // Synthetic only. A real repository must have its own reviewed RBAC/RLS contract.
  return { snapshot: demoSnapshot, summary: summarize(demoSnapshot) };
}
