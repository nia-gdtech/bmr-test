import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure Next runs with the app folder as the working directory.
// This avoids monorepo/task-runner cwd quirks (e.g. npm --prefix) that can
// break module resolution for CSS imports like `@import "tailwindcss";`.
const projectRoot = path.resolve(__dirname, "..");
process.chdir(projectRoot);

// Load env files early so our own defaults don't override them.
// We intentionally load `.env.local` first so it wins over `.env` without
// overriding variables already provided by the shell.
dotenv.config({ path: path.join(projectRoot, ".env.local") });
dotenv.config({ path: path.join(projectRoot, ".env") });

const nextCmd = process.platform === "win32" ? "next.cmd" : "next";
const nextBin = path.join(projectRoot, "node_modules", ".bin", nextCmd);

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("Usage: node scripts/run-next.mjs <next args...>");
  process.exit(1);
}

// Default dev to dummy dataset for consistency unless explicitly overridden.
// Keep build/start behavior controlled by the environment.
if (args[0] === "dev" && !process.env.BEMORE_DB_MODE) {
  process.env.BEMORE_DB_MODE = "dummy";
}

const child = spawn(nextBin, args, {
  stdio: "inherit",
  shell: process.platform === "win32",
});
child.on("exit", (code, signal) => {
  if (typeof code === "number") process.exit(code);
  process.exit(signal ? 1 : 0);
});
