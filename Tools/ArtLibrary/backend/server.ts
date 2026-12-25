import { app } from "./routes.ts";
import { resolve } from "node:path";
import { execFile } from "node:child_process";
const server = await app(resolve(import.meta.dirname, "../../.."));
const url = await server.listen({ host: "127.0.0.1", port: 3100 });
console.log("Art Library running at " + url + " — Ctrl+C to stop");
if (process.argv.includes("--open")) execFile("explorer.exe", [url]);
