import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * Regression guard for the settings that live in `supabase/config.toml`.
 * The hosted project must mirror these values in the dashboard; this test only
 * proves the repository does not silently lose them.
 */
const config = readFileSync(
  fileURLToPath(new URL("../../../../../supabase/config.toml", import.meta.url)),
  "utf8",
);

describe("Supabase auth hardening config", () => {
  it("enforces provider-level sign-in rate limits", () => {
    expect(config).toContain("[auth.rate_limit]");
    expect(config).toMatch(/^\s*sign_in_sign_ups\s*=\s*\d+/m);
    expect(config).toMatch(/^\s*token_verifications\s*=\s*\d+/m);
  });

  it("enforces a server-side inactivity timeout", () => {
    expect(config).toContain("[auth.sessions]");
    expect(config).toMatch(/^\s*inactivity_timeout\s*=\s*"15m"/m);
  });

  it("keeps access tokens short-lived", () => {
    expect(config).toMatch(/^\s*jwt_expiry\s*=\s*1800\s*$/m);
  });
});
