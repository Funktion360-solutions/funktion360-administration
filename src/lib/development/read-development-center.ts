import "server-only";

import { requirePermission } from "@/lib/auth/require-permission";
import { requireStaffMfa } from "@/lib/auth/require-staff-mfa";
import { createClient } from "@/lib/supabase/server";
import { createReadService } from "./read-service.mjs";
import { createDemoSnapshot, DEMO_MODULE_PERMISSION, resolveDemoAccess } from "./demo-catalog.mjs";
import { toCommandCenterView } from "./command-center-view.mjs";
import { createProviderReadService, type RepositoryView } from "./provider-read-service.mjs";
import { DEMO_INSTALLATION, demoRepositories, repositoryForProduct, readDemoRepositories } from "./demo-repositories.mjs";

function pilotEnabled() {
  return process.env.FUNCTION360_DEVELOPMENT_CENTER_PILOT === "true";
}

// Used only for menu visibility; the page's DAL independently authorizes every read.
export async function canShowDevelopmentCenter() {
  if (!pilotEnabled()) return false;
  try {
    await requirePermission(DEMO_MODULE_PERMISSION);
    return true;
  } catch {
    return false;
  }
}

async function authorizeDemo() {
    const supabase = await createClient();
    return resolveDemoAccess({
      checkModule: async () => {
        await requireStaffMfa();
        await requirePermission(DEMO_MODULE_PERMISSION);
        return true;
      },
      checkResource: async (permission: string) => {
        const { data, error } = await supabase.rpc("current_user_has_permission", {
          required_permission: permission,
        });
        if (error || typeof data !== "boolean") throw new Error("Permission unavailable");
        return data;
      },
    });
}

const read = createReadService({
  authorize: authorizeDemo,
  loadSnapshot: async () => createDemoSnapshot(),
});

export async function readDevelopmentCenter() {
  if (!pilotEnabled()) return toCommandCenterView({status:404});
  // No request parameter, user identity or role is accepted from the browser.
  return toCommandCenterView(await read(undefined));
}

// Deliberately only the synthetic provider is wired. No REST/token callback here.
const explorer = createProviderReadService({
  installationId: DEMO_INSTALLATION,
  allowedRepositories: demoRepositories,
  authorize: async () => {
    if (!pilotEnabled()) return null;
    const access = await authorizeDemo();
    return access ? {authorized:true,installationId:DEMO_INSTALLATION,repositories:access.allowedIds.map(repositoryForProduct)} : null;
  },
  checkSource: async () => pilotEnabled(),
  readProvider: readDemoRepositories,
});

export async function readRepositoryExplorer(): Promise<RepositoryView> {
  if (!pilotEnabled()) return {state:"disabled",reason:null,repositories:[],observedAt:null,cache:"none"};
  return explorer.read(undefined);
}
