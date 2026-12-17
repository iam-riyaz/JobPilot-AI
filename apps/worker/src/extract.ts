import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { z } from "zod";
export async function extract(bytes: Uint8Array, ext: string) {
  if (
    !bytes.length ||
    bytes.length > 5242880 ||
    !["txt", "docx", "pdf"].includes(ext)
  )
    throw Error("limit");
  const script = fileURLToPath(new URL("./parse.js", import.meta.url));
  const child = spawn(
    process.execPath,
    [
      "--permission",
      ...[".", "../node_modules", "../../../node_modules"].map(
        (d) => "--allow-fs-read=" + fileURLToPath(new URL(d, import.meta.url)),
      ),
      "--max-old-space-size=160",
      script,
      ext,
    ],
    {
      env: {},
      stdio: ["pipe", "pipe", "ignore"],
      timeout: 15000,
      killSignal: "SIGKILL",
    },
  );
  child.stdin.on("error", () => {});
  child.stdin.end(bytes);
  let text = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    text += chunk;
    if (text.length > 160000) child.kill("SIGKILL");
  });
  await new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", () => resolve());
  });
  const parsed = z
    .object({
      error: z.string().optional(),
      lines: z.array(z.string()).optional(),
    })
    .parse(JSON.parse(text.trim().split("\n").at(-1) ?? "{}"));
  if (!parsed.lines) throw Error(parsed.error ?? "malformed");
  return parsed.lines;
}
