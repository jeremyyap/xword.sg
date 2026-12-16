// The builder API's Lambda entry point: wires app.mjs to S3, CloudFront and
// Auth0. The Auth0 access token comes in X-Auth-Token, because CloudFront
// uses Authorization to sign its request to the function URL.

import { createRemoteJWKSet, jwtVerify } from "jose";
import { gunzipSync, gzipSync } from "node:zlib";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  CloudFrontClient,
  CreateInvalidationCommand,
  paginateListDistributions,
} from "@aws-sdk/client-cloudfront";
import { createHandler } from "./app.mjs";

const {
  QUEUE_BUCKET,
  SITE_BUCKET,
  SITE_DOMAIN,
  AUDIENCE,
  TOKEN_ISSUER,
  JWKS_URI,
  ADMINS = "",
} = process.env;

const s3 = new S3Client({});
const cloudfront = new CloudFrontClient({});
const jwks = createRemoteJWKSet(new URL(JWKS_URI));
const buckets = { queue: QUEUE_BUCKET, site: SITE_BUCKET };

const store = {
  async list(bucket) {
    const keys = [];
    let ContinuationToken;
    do {
      const page = await s3.send(
        new ListObjectsV2Command({
          Bucket: buckets[bucket],
          Prefix: "crosswords/",
          ContinuationToken,
        }),
      );
      keys.push(...(page.Contents ?? []).map((o) => o.Key));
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
};

// The word list lives in the queue bucket, gzipped, and is served with
// Content-Encoding: gzip so browsers unpack it themselves.
const WORDLIST = "wordlist/current.dict";
const BACKUP = "wordlist/backup.dict";
const isMissing = (err) =>
  err instanceof NoSuchKey ||
  ["NoSuchKey", "NotFound"].includes(err.name) ||
  err.$metadata?.httpStatusCode === 404;

async function lastModified(key) {
  try {
    const head = await s3.send(
      new HeadObjectCommand({ Bucket: QUEUE_BUCKET, Key: key }),
    );
    return head.LastModified ?? null;
  } catch (err) {
    if (isMissing(err)) return null;
    throw err;
  }
}

const copy = (from, to) =>
  s3.send(
    new CopyObjectCommand({
      Bucket: QUEUE_BUCKET,
      Key: to,
      CopySource: `${QUEUE_BUCKET}/${from}`,
    }),
  );

const wordlist = {
  async read() {
    try {
      const object = await s3.send(
        new GetObjectCommand({ Bucket: QUEUE_BUCKET, Key: WORDLIST }),
      );
      const bytes = await object.Body.transformToByteArray();
      const text =
        object.ContentEncoding === "gzip"
          ? gunzipSync(bytes).toString("utf8")
          : Buffer.from(bytes).toString("utf8");
      return { text, etag: object.ETag };
    } catch (err) {
      if (isMissing(err)) return null;
      throw err;
    }
  },
  async write(text, etag) {
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: QUEUE_BUCKET,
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
    const [updatedAt, backupAt] = await Promise.all([
      lastModified(WORDLIST),
      lastModified(BACKUP),
    ]);
    return { updatedAt, backupAt };
  },
  backup: () => copy(WORDLIST, BACKUP),
  async restore() {
    try {
      await copy(BACKUP, WORDLIST);
      return true;
    } catch (err) {
      if (isMissing(err)) return false;
      throw err;
    }
  },
  url: () =>
    getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: QUEUE_BUCKET, Key: WORDLIST }),
      { expiresIn: 300 },
    ),
};

async function verify(token) {
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: TOKEN_ISSUER,
      audience: AUDIENCE,
      algorithms: ["RS256"],
    });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch (err) {
    console.log("token rejected:", err.code ?? err.message);
    return null;
  }
}

// The site's distribution, found by its domain: Terraform can't pass its ID
// in, since the distribution itself depends on this function.
let distributionId;
async function findDistribution() {
  for await (const page of paginateListDistributions(
    { client: cloudfront },
    {},
  )) {
    const match = (page.DistributionList?.Items ?? []).find((d) =>
      d.Aliases?.Items?.includes(SITE_DOMAIN),
    );
    if (match) return match.Id;
  }
  throw new Error(`No CloudFront distribution for ${SITE_DOMAIN}`);
}

async function invalidate(paths) {
  distributionId ??= await findDistribution();
  await cloudfront.send(
    new CreateInvalidationCommand({
      DistributionId: distributionId,
      InvalidationBatch: {
        CallerReference: `builder-${Date.now()}`,
        Paths: { Quantity: paths.length, Items: paths },
      },
    }),
  );
}

export const handler = createHandler({
  store,
  verify,
  invalidate,
  wordlist,
  admins: ADMINS.split(",")
    .map((s) => s.trim())
    .filter(Boolean),
});
