// Clue storage in S3: buckets maps "queue" and "site" to bucket names.

import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { PREFIX } from "./schedule.mjs";

/**
 * @typedef {object} Store
 * @property {(bucket: "queue"|"site") => Promise<string[]>} list  keys
 * @property {(bucket, key: string) => Promise<string|null>} get
 * @property {(bucket, key: string, body: string) => Promise<void>} put
 * @property {(bucket, key: string) => Promise<void>} remove
 */

/** @returns {Store} */
export const createS3Store = (s3, buckets) => ({
  async list(bucket) {
    const keys = [];
    let ContinuationToken;
    do {
      const page = await s3.send(
        new ListObjectsV2Command({
          Bucket: buckets[bucket],
          Prefix: PREFIX,
          ContinuationToken,
        }),
      );
      keys.push(...(page.Contents ?? []).map((object) => object.Key));
      ContinuationToken = page.NextContinuationToken;
    } while (ContinuationToken);
    return keys;
  },
  async get(bucket, key) {
    try {
      const object = await s3.send(
        new GetObjectCommand({ Bucket: buckets[bucket], Key: key }),
      );
      return await object.Body.transformToString();
    } catch (err) {
      if (err.name === "NoSuchKey") return null;
      throw err;
    }
  },
  async put(bucket, key, body) {
    await s3.send(
      new PutObjectCommand({
        Bucket: buckets[bucket],
        Key: key,
        Body: body,
        ContentType: "application/json",
        // Short enough that CloudFront needn't be told about changes.
        CacheControl: "public, max-age=60",
      }),
    );
  },
  async remove(bucket, key) {
    await s3.send(
      new DeleteObjectCommand({ Bucket: buckets[bucket], Key: key }),
    );
  },
});
