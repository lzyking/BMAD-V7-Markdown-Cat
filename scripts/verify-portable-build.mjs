#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const MAX_PORTABLE_BYTES = 20 * 1024 * 1024; // 20 MB (20,971,520 bytes)
const repoRoot = path.resolve(import.meta.dirname, "..");
const releaseDir = path.join(repoRoot, "src-tauri", "target", "release");

const args = new Set(process.argv.slice(2));
const isDryRun = args.has("--dry-run");

function getPathSizeBytes(targetPath) {
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    return stat.size;
  }
  if (stat.isDirectory()) {
    let total = 0;
    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
      total += getPathSizeBytes(path.join(targetPath, entry.name));
    }
    return total;
  }
  return 0;
}

function findPortableArtifact() {
  const candidates =
    process.platform === "win32"
      ? [
          path.join(releaseDir, "markdown-cat.exe"),
          path.join(releaseDir, "Markdown Cat.exe"),
        ]
      : [
          path.join(releaseDir, "bundle", "macos", "Markdown Cat.app"),
          path.join(releaseDir, "markdown-cat"),
        ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function formatMb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

const tauriBuildArgs =
  process.platform === "darwin"
    ? ["run", "tauri", "--", "build", "--bundles", "app"]
    : ["run", "tauri", "--", "build", "--no-bundle"];

if (isDryRun) {
  console.log(
    `[dry-run] Would run: npm ${tauriBuildArgs.join(" ")} (limit: ${MAX_PORTABLE_BYTES} bytes / 20.00 MB)`
  );
  const existing = findPortableArtifact();
  if (existing) {
    const actualBytes = getPathSizeBytes(existing);
    console.log(
      `[dry-run] Existing artifact found: ${path.relative(repoRoot, existing)} = ${actualBytes} bytes (${formatMb(actualBytes)} MB)`
    );
    if (actualBytes > MAX_PORTABLE_BYTES) {
      console.error(
        `FAIL: Portable binary exceeds 20 MB limit: actual=${actualBytes} bytes, limit=${MAX_PORTABLE_BYTES} bytes`
      );
      process.exit(1);
    }
  } else {
    console.log("[dry-run] No existing release artifact found; skipping binary size check.");
  }
  process.exit(0);
}

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const buildResult = spawnSync(npmCmd, tauriBuildArgs, {
  cwd: repoRoot,
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (buildResult.error) {
  console.error(`FAIL: Failed to execute ${npmCmd}: ${buildResult.error.message}`);
  process.exit(1);
}

if (buildResult.status !== 0) {
  process.exit(buildResult.status ?? 1);
}

const artifactPath = findPortableArtifact();
if (!artifactPath) {
  console.error(
    `FAIL: Could not locate portable build artifact in ${releaseDir}`
  );
  process.exit(1);
}

const actualBytes = getPathSizeBytes(artifactPath);
const relPath = path.relative(repoRoot, artifactPath);

if (actualBytes > MAX_PORTABLE_BYTES) {
  console.error(
    `FAIL: ${relPath} exceeds 20 MB limit: actual=${actualBytes} bytes (${formatMb(actualBytes)} MB), limit=${MAX_PORTABLE_BYTES} bytes`
  );
  process.exit(1);
}

console.log(
  `OK: ${relPath} = ${actualBytes} bytes (${formatMb(actualBytes)} MB <= ${MAX_PORTABLE_BYTES} bytes / 20.00 MB)`
);
