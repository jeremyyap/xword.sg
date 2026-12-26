// Saves API, served through CloudFront at /api/* (Lambda function URL with
// Origin Access Control, so it can only be reached through CloudFront).
//
//   GET  /api/saves/YYYY-MM-DD  -> { state: string | null }
//   POST /api/saves/YYYY-MM-DD  <- { state: string }
//
// The Auth0 access token comes in X-Auth-Token, not Authorization: CloudFront
// uses Authorization to sign the request to the function URL.

import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
} from "@aws-sdk/client-dynamodb";

const { TABLE_NAME, AUDIENCE, TOKEN_ISSUER, JWKS_URI } = process.env;
const MAX_STATE_BYTES = 16 * 1024;

const jwks = createRemoteJWKSet(new URL(JWKS_URI));
// Comma-separated: one tenant, reached through more than one domain.
const issuers = TOKEN_ISSUER.split(",");
const db = new DynamoDBClient({});

const json = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(body),
});

async function userIdFrom(headers) {
  const token = headers["x-auth-token"];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: issuers,
      audience: AUDIENCE,
      algorithms: ["RS256"],
    });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch (err) {
    console.log("token rejected:", err.code ?? err.message);
    return null;
  }
}

function readBody(event) {
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body ?? "", "base64").toString("utf8")
    : (event.body ?? "");
  if (Buffer.byteLength(raw) > MAX_STATE_BYTES) return null;
  try {
    const { state } = JSON.parse(raw);
    return typeof state === "string" ? state : null;
  } catch {
    return null;
  }
}

export const handler = async (event) => {
  const method = event.requestContext?.http?.method;
  const match = /^\/api\/saves\/(\d{4}-\d{2}-\d{2})$/.exec(event.rawPath ?? "");
  if (!match) return json(404, { error: "not found" });
  const date = match[1];

  if (method !== "GET" && method !== "POST") {
    return json(405, { error: "method not allowed" });
  }

  const userId = await userIdFrom(event.headers ?? {});
  if (!userId) return json(401, { error: "unauthorized" });

  const key = { userId: { S: userId }, date: { S: date } };

  try {
    if (method === "GET") {
      const { Item } = await db.send(
        new GetItemCommand({ TableName: TABLE_NAME, Key: key }),
      );
      return json(200, { state: Item?.state?.S ?? null });
    }

    const state = readBody(event);
    if (state === null) {
      return json(400, { error: "expected { state: string }" });
    }
    await db.send(
      new PutItemCommand({
        TableName: TABLE_NAME,
        Item: { ...key, state: { S: state } },
      }),
    );
    return json(200, { ok: true });
  } catch (err) {
    console.error("dynamodb error:", err.name, err.message);
    const throttled = err.name === "ProvisionedThroughputExceededException";
    return json(throttled ? 503 : 500, {
      error: throttled ? "busy, retry" : "server error",
    });
  }
};
