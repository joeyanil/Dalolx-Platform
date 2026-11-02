// OpenNext-for-Cloudflare adapter config. This adapter's exact shape moves fast —
// verify against Cloudflare's current docs at implementation time
// (01_SYSTEM_ARCHITECTURE.md §2). The *choice* of this adapter is locked; its
// configuration surface is not.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig({});
