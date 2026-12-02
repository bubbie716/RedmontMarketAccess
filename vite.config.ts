// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";

const isVercelBuild = process.env.NITRO_PRESET === "vercel";

// Nitro's Cloudflare preset wraps ordinary `.wasm` imports as JS glue. Prisma's
// worker loader expects Cloudflare to provide the compiled WebAssembly.Module,
// so mark this one import as a module before Nitro's `unwasm` plugin processes it.
const cloudflarePrismaWasmLoader: Plugin = {
  name: "rma-cloudflare-prisma-wasm-loader",
  enforce: "pre",
  transform(code, id) {
    if (!id.endsWith("wasm-worker-loader.mjs")) return null;
    const workerWasmImport = "import('./query_compiler_bg.wasm')";
    if (!code.includes(workerWasmImport)) return null;

    return {
      code: code.replace(workerWasmImport, "import('./query_compiler_bg.wasm?module')"),
      map: null,
    };
  },
};

export default defineConfig({
  // Keep Vercel available during the migration; regular builds target Cloudflare Workers.
  nitro: isVercelBuild
    ? { preset: "vercel" }
    : { preset: "cloudflare_module", cloudflare: { nodeCompat: true, deployConfig: false } },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: isVercelBuild ? [] : [cloudflarePrismaWasmLoader],
    server: {
      port: 3000,
      strictPort: true,
      host: true,
      allowedHosts: [".localhost", "localhost", "127.0.0.1"],
    },
  },
});
