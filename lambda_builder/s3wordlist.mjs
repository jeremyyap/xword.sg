// The word list in S3: wordlist/current.dict in the queue bucket, gzipped and
// served with Content-Encoding: gzip so browsers unpack it themselves. The
// bucket is versioned, so every save keeps the copy it replaced (the last 30
// are kept; see terraform/main.tf).
//
// Used by the Lambda (index.mjs) and by cli.mjs on your own machine.

import { gunzipSync, gzipSync } from "node:zlib";
import {
  CopyObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  NoSuchKey,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const WORDLIST = "wordlist/current.dict";
export const MAX_VERSIONS = 31; // the current one and 30 before it

const isMissing = (err) =>
  err instanceof NoSuchKey ||
  ["NoSuchKey", "NotFound", "NoSuchVersion"].includes(err.name) ||
  err.$metadata?.httpStatusCode === 404;

export function createS3WordList(s3, bucket) {
  return {
    // { text, etag, versionId } or null if there's no list yet.
    async read() {
      try {
        const object = await s3.send(
          new GetObjectCommand({ Bucket: bucket, Key: WORDLIST }),
        );
        const bytes = await object.Body.transformToByteArray();
        const text =
          object.ContentEncoding === "gzip"
            ? gunzipSync(bytes).toString("utf8")
            : Buffer.from(bytes).toString("utf8");
        return { text, etag: object.ETag, versionId: object.VersionId };
      } catch (err) {
        if (isMissing(err)) return null;
        throw err;
      }
    },

    // Rejects with err.name "PreconditionFailed" if the list changed since
    // it was read (etag).
    async write(text, etag) {
      try {
        await s3.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: WORDLIST,
            Body: gzipSync(text),
            ContentType: "text/plain; charset=utf-8",
            ContentEncoding: "gzip",
            CacheControl: "no-store",
            ...(etag ? { IfMatch: etag } : {}),
          }),
        );
      } catch (err) {
        if (err.name === "ConditionalRequestConflict") {
          err.name = "PreconditionFailed";
        }
        throw err;
      }
    },

    async info() {
      try {
        const head = await s3.send(
          new HeadObjectCommand({ Bucket: bucket, Key: WORDLIST }),
        );
        return { updatedAt: head.LastModified ?? null };
      } catch (err) {
        if (isMissing(err)) return { updatedAt: null };
        throw err;
      }
    },

    // The current version and the ones before it, newest first:
    // [{ id, savedAt: Date, current }]. Deletions aren't versions.
    async versions() {
      const page = await s3.send(
        new ListObjectVersionsCommand({
          Bucket: bucket,
          Prefix: WORDLIST,
          MaxKeys: 100,
        }),
      );
      return (page.Versions ?? [])
        .filter((v) => v.Key === WORDLIST)
        .sort((a, b) => b.LastModified - a.LastModified)
        .slice(0, MAX_VERSIONS)
        .map((v) => ({
          id: v.VersionId,
          savedAt: v.LastModified,
          current: Boolean(v.IsLatest),
        }));
    },

    // Makes an earlier version current again, by saving a copy of it (so
    // restoring can itself be undone). False if there's no such version.
    async restore(versionId) {
      try {
        await s3.send(
          new CopyObjectCommand({
            Bucket: bucket,
            Key: WORDLIST,
            CopySource: `${bucket}/${WORDLIST}?versionId=${encodeURIComponent(versionId)}`,
          }),
        );
        return true;
      } catch (err) {
        if (isMissing(err) || err.$metadata?.httpStatusCode === 400) {
          return false;
        }
        throw err;
      }
    },

    url: () =>
      getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: bucket, Key: WORDLIST }),
        {
          expiresIn: 300,
        },
      ),
  };
}
