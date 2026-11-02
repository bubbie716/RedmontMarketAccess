import { createServerFn } from "@tanstack/react-start";

/** Redmont Market Access-only, read-only operator search. */
export const globalOpsSearch = createServerFn({ method: "GET" })
  .inputValidator((input: string | { q: string }) => ({
    q: (typeof input === "string" ? input : input?.q ?? "").trim(),
  }))
  .handler(async ({ data }) => {
    const { isUiLabMode } = await import("@/lib/auth/ui-lab");
    if (isUiLabMode()) {
      const { searchUiLabTerminalOps } = await import(
        "@/lib/terminal/ui-lab/ui-lab-terminal-ops-fixtures"
      );
      return searchUiLabTerminalOps(data.q, 30);
    }
    const { globalOpsSearch: search } = await import("@/server/ops-global-search.service");
    return search(data.q, 30);
  });
