// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

const isVercelBuild = process.env.NITRO_PRESET === "vercel";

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
    server: {
      port: 3000,
      strictPort: true,
      host: true,
      allowedHosts: [".localhost", "localhost", "127.0.0.1"],
    },
  },
});
