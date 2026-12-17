import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Connection, ClientSession } from "mongoose";
export const storageSettings = z.object({
  R2_ACCOUNT_ID: z.string().regex(/^[a-f0-9]{32}$/),
  R2_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
});
export type Blobs = {
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
};
export function r2(env: unknown): Blobs {
  const cfg = storageSettings.safeParse(env);
  if (!cfg.success) throw Error("Invalid private storage configuration");
  const c = cfg.data;
  const client = new S3Client({
    region: "auto",
    endpoint: "https://" + c.R2_ACCOUNT_ID + ".r2.cloudflarestorage.com",
    forcePathStyle: true,
    maxAttempts: 2,
    credentials: {
      accessKeyId: c.R2_ACCESS_KEY_ID,
      secretAccessKey: c.R2_SECRET_ACCESS_KEY,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  const options = () => ({ abortSignal: AbortSignal.timeout(7000) });
  const params = (Key: string) => ({ Bucket: c.R2_BUCKET, Key });
  return {
    async put(key, bytes) {
      await client.send(
        new PutObjectCommand({
          ...params(key),
          Body: bytes,
          ContentType: "application/octet-stream",
        }),
        options(),
      );
    },
    async get(key) {
      const result = await client.send(
        new GetObjectCommand(params(key)),
        options(),
      );
      if (
        !result.Body ||
        !result.ContentLength ||
        result.ContentLength > 5242880
      ) {
        if (result.Body && "destroy" in result.Body) result.Body.destroy();
        throw Error("Invalid object size");
      }
      return Buffer.from(await result.Body.transformToByteArray());
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand(params(key)), options());
    },
  };
}
// A delayed cleanup record precedes PUT. Committing the resume removes it atomically.
export function originals(mongo: Connection, blobs: Blobs | undefined) {
  const pending = () =>
    mongo.db!.collection<{ _id: string; due: Date }>("originalCleanup");
  const key = (id: string) => "originals/" + z.uuid().parse(id);
  return {
    enabled: !!blobs,
    async prepare(id: string, bytes: Buffer) {
      if (!blobs) return;
      await pending().insertOne({
        _id: id,
        due: new Date(Date.now() + 3600000),
      });
      await blobs.put(key(id), bytes);
    },
    async commit(id: string, session: ClientSession) {
      if (
        blobs &&
        !(
          await pending().deleteOne(
            { _id: id, due: { $gt: new Date() } },
            { session },
          )
        ).deletedCount
      )
        throw Error("Upload expired");
    },
    async read(row: {
      _id: string;
      bytes?: Uint8Array;
      hash?: string;
      external?: boolean;
    }) {
      if (row.bytes) return Buffer.from(row.bytes);
      if (!blobs || !row.external) throw Error("UNAVAILABLE");
      const data = await blobs.get(key(row._id));
      if (createHash("sha256").update(data).digest("hex") !== row.hash)
        throw Error("Invalid original");
      return data;
    },
    async retire(ownerId: string, session: ClientSession, id?: string) {
      const rows = await mongo
        .db!.collection<{
          _id: string;
          ownerId: string;
          kind: string;
          external: boolean;
        }>("privateResources")
        .find(
          {
            ownerId,
            kind: "resumes",
            external: true,
            ...(id ? { _id: id } : {}),
          },
          { session, projection: { _id: 1 } },
        )
        .limit(100)
        .toArray();
      if (rows.length)
        await pending().insertMany(
          rows.map(({ _id }) => ({ _id, due: new Date() })),
          { session },
        );
    },
    async sweep() {
      if (!blobs) return;
      const job = await pending().findOneAndUpdate(
        { due: { $lte: new Date() } },
        { $set: { due: new Date(Date.now() + 60000) } },
        { sort: { due: 1 } },
      );
      if (job) {
        await blobs.remove(key(job._id));
        await pending().deleteOne({ _id: job._id });
      }
    },
  };
}
