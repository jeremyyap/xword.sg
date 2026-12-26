// The builder API's Lambda entry point: wires app.mjs to S3, DynamoDB,
// CloudFront and Auth0. The Auth0 access token comes in X-Auth-Token, because CloudFront
// uses Authorization to sign its request to the function URL.

import { createVerifier, list } from "@jeremyyap/shared/lambda/auth";
import { createFeedbackStore } from "@jeremyyap/shared/lambda/feedbackStore";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { S3Client } from "@aws-sdk/client-s3";
import {
  CloudFrontClient,
  CreateInvalidationCommand,
  paginateListDistributions,
} from "@aws-sdk/client-cloudfront";
import { createHandler } from "./app.mjs";
import { createS3Store } from "./s3store.mjs";
import { createS3WordList } from "./s3wordlist.mjs";

const {
  QUEUE_BUCKET,
  SITE_BUCKET,
  SITE_DOMAIN,
  FEEDBACK_TABLE,
  AUDIENCE,
  TOKEN_ISSUER,
  JWKS_URI,
  ADMINS,
} = process.env;

const s3 = new S3Client({});
const cloudfront = new CloudFrontClient({});
const buckets = { queue: QUEUE_BUCKET, site: SITE_BUCKET };

const store = createS3Store(s3, buckets);

const feedbackStore = createFeedbackStore(
  new DynamoDBClient({}),
  FEEDBACK_TABLE,
);

const wordlist = createS3WordList(s3, QUEUE_BUCKET);

const verify = createVerifier({
  issuer: TOKEN_ISSUER,
  audience: AUDIENCE,
  jwksUri: JWKS_URI,
});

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
  feedbackStore,
  verify,
  invalidate,
  wordlist,
  admins: list(ADMINS),
});
