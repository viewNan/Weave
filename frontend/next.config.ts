import type { NextConfig } from "next";
import { existsSync } from 'node:fs';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

if (process.env.NODE_ENV === 'development') {
  // wrangler.local.jsonc (ignored by git) can hold bindings that only this computer has yet.
  initOpenNextCloudflareForDev({ ...(existsSync('wrangler.local.jsonc') ? { configPath: 'wrangler.local.jsonc' } : {}), persist: { path: '.wrangler/state/v3' } });
}

const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  async headers() {
    return [{ source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] }];
  },
};
export default nextConfig;
