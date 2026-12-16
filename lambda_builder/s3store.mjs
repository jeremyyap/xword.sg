// Puzzle storage in S3, for app.mjs and clueindex.mjs: buckets maps
// "queue" and "site" to bucket names.

import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

export const createS3Store = (s3, buckets) => ({
  async list(bucket) {
    const objects = [];
    let ContinuationToken;
    do {
      const page = await s3.send(
        new ListObjectsV2Command({
          Bucket: buckets[bucket],
          Prefix: "crosswords/",
          ContinuationToken,
        }),
      );
      objects.push(
        ...(page.Contents ?? []).map((o) => ({ key: o.Key, etag: o.ETag })),
      );
      ContinuationToken = page.NextContinuationToken;
    } while (ContinuationToken);
    return objects;
  },
  async get(bucket, key) {
    try {
      const object = await s3.send(
        new GetObjectCommand({ Bucket: buckets[bucket], Key: key }),
      );
      return await object.Body.transformToString();
    } catch (err) {
      if (err instanceof NoSuchKey || err.name === "NoSuchKey") return null;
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
      }),
    );
  },
  async remove(bucket, key) {
    await s3.send(
      new DeleteObjectCommand({ Bucket: buckets[bucket], Key: key }),
    );
  },
});
