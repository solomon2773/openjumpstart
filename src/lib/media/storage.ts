import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "@/lib/env";

/**
 * Where picture files are kept.
 *
 * - "local": a folder on the server (MEDIA_DIR). Right for one server or
 *   a Docker volume, and for any cloud that can mount a shared folder.
 * - "s3": a bucket that speaks the S3 protocol. That is Amazon S3 itself,
 *   and also Google Cloud Storage, Cloudflare R2, MinIO and others.
 *
 * Keys are always "<id>/<name>", made by this app and never by a visitor.
 */
export type FileStore = {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  removeAll(id: string): Promise<void>;
};

const KEY = /^[a-f0-9]{16}\/[a-z0-9.]+$/;

function checkKey(key: string) {
  if (!KEY.test(key)) throw new Error("Invalid storage key.");
}

function localStore(directory: string): FileStore {
  const root = path.resolve(directory);
  const fileOf = (key: string) => {
    checkKey(key);
    return path.join(root, key);
  };
  return {
    async put(key, body) {
      const file = fileOf(key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body);
    },
    async get(key) {
      try {
        return await readFile(fileOf(key));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async removeAll(id) {
      if (!/^[a-f0-9]{16}$/.test(id)) throw new Error("Invalid media id.");
      await rm(path.join(root, id), { recursive: true, force: true });
    },
  };
}

function s3Store(options: {
  bucket: string;
  region: string;
  endpoint?: string;
  pathStyle: boolean;
}): FileStore {
  // Loaded only when a bucket is used, so other installs never run this code.
  const loaded = import("@aws-sdk/client-s3").then((sdk) => ({
    sdk,
    // Keys come from the standard places: the server's role in the cloud,
    // or AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in the environment.
    client: new sdk.S3Client({
      region: options.region,
      endpoint: options.endpoint,
      forcePathStyle: options.pathStyle,
    }),
  }));
  return {
    async put(key, body, contentType) {
      checkKey(key);
      const { sdk, client } = await loaded;
      await client.send(
        new sdk.PutObjectCommand({
          Bucket: options.bucket,
          Key: `media/${key}`,
          Body: body,
          ContentType: contentType,
        }),
      );
    },
    async get(key) {
      checkKey(key);
      const { sdk, client } = await loaded;
      try {
        const result = await client.send(
          new sdk.GetObjectCommand({ Bucket: options.bucket, Key: `media/${key}` }),
        );
        if (!result.Body) return null;
        return Buffer.from(await result.Body.transformToByteArray());
      } catch (error) {
        const name = (error as { name?: string }).name;
        if (name === "NoSuchKey" || name === "NotFound") return null;
        throw error;
      }
    },
    async removeAll(id) {
      if (!/^[a-f0-9]{16}$/.test(id)) throw new Error("Invalid media id.");
      const { sdk, client } = await loaded;
      const listed = await client.send(
        new sdk.ListObjectsV2Command({ Bucket: options.bucket, Prefix: `media/${id}/` }),
      );
      const keys = (listed.Contents ?? []).flatMap((entry) => (entry.Key ? [{ Key: entry.Key }] : []));
      if (keys.length === 0) return;
      await client.send(
        new sdk.DeleteObjectsCommand({ Bucket: options.bucket, Delete: { Objects: keys } }),
      );
    },
  };
}

const globalForStore = globalThis as unknown as { openjumpstartFiles?: FileStore };

export function getFileStore(): FileStore {
  if (!globalForStore.openjumpstartFiles) {
    const env = getEnv();
    globalForStore.openjumpstartFiles =
      env.MEDIA_STORAGE === "s3"
        ? s3Store({
            bucket: env.S3_BUCKET!,
            region: env.S3_REGION ?? "us-east-1",
            endpoint: env.S3_ENDPOINT,
            pathStyle: env.S3_FORCE_PATH_STYLE === "true",
          })
        : localStore(env.MEDIA_DIR);
  }
  return globalForStore.openjumpstartFiles;
}
