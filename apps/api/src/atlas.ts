import { createConnection } from "mongoose";
import { discoveryIndexes, discoveryIndex, verifyIndex } from "@jobpilot/ai";
import { atlasUrl } from "./preflight.js";
import { setTimeout as delay } from "node:timers/promises";
try {
  const uri = atlasUrl.parse(process.env.MONGO_URL);
  const client = await createConnection(uri, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 15000,
  }).asPromise();
  try {
    const db = client.db!;
    if (process.argv[2] !== "verify") await discoveryIndexes(db, true);
    for (let i = 0; ; i++) {
      const [entry] = (await db
        .collection("discovery")
        .listSearchIndexes(discoveryIndex().name)
        .toArray()) as { status?: string; queryable?: boolean }[];
      if (entry?.status === "FAILED" || i >= 60) throw Error();
      if (entry?.status === "READY" && entry.queryable) {
        verifyIndex(entry);
        console.log("Discovery index matches configuration and is queryable.");
        break;
      }
      await delay(3000);
    }
  } finally {
    await client.close();
  }
} catch {
  console.error(
    "Atlas check failed. Check the named database URI, permissions, index definition and build status.",
  );
  process.exitCode = 1;
}
