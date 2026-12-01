import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const version = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
).version;
let revision = process.env.VERCEL_GIT_COMMIT_SHA;
if (!/^[a-f0-9]{40}$/i.test(revision || "")) {
  try {
    revision = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: fileURLToPath(new URL(".", import.meta.url)),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    revision = "unknown";
  }
}

const nextConfig = {
  // Publish only release metadata, never broker or authentication environment values.
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
    NEXT_PUBLIC_APP_REVISION: /^[a-f0-9]{40}$/i.test(revision || "")
      ? revision
      : "unknown",
  },
};

export default nextConfig;
