// scripts/python.mjs — runs a script with the Python in backend/env, which is in a
// different place on Windows.
import { spawnSync } from "node:child_process";
const python = process.platform === "win32" ? "backend/env/Scripts/python.exe" : "backend/env/bin/python3";
const { status, error } = spawnSync(python, ["-u", ...process.argv.slice(2)], { stdio: "inherit" });
if (error) console.error(`Could not start ${python}. Run:  npm run setup`);
process.exit(status ?? 1);
