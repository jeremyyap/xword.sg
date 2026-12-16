// The S3 side of the word list, against a fake S3 client that records the
// commands it gets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync, gzipSync } from "node:zlib";
import { createS3WordList, WORDLIST } from "../s3wordlist.mjs";

function fakeS3(handlers) {
  const sent = [];
  return {
    sent,
    async send(command) {
      const name = command.constructor.name;
      sent.push({ name, input: command.input });
      const handler = handlers[name];
      if (!handler) throw new Error(`unexpected ${name}`);
      return handler(command.input);
    },
  };
}

const error = (name, status) =>
  Object.assign(new Error(name), {
    name,
    $metadata: { httpStatusCode: status },
  });

test("reads the gzipped list with its etag and version", async () => {
  const s3 = fakeS3({
    GetObjectCommand: () => ({
      ContentEncoding: "gzip",
      ETag: '"abc"',
      VersionId: "v1",
      Body: { transformToByteArray: async () => gzipSync("LAKSA;55\n") },
    }),
  });
  const list = createS3WordList(s3, "queue");
  assert.deepEqual(await list.read(), {
    text: "LAKSA;55\n",
    etag: '"abc"',
    versionId: "v1",
  });
  assert.deepEqual(s3.sent[0].input, { Bucket: "queue", Key: WORDLIST });
});

test("writes gzipped, only if unchanged since read", async () => {
  const s3 = fakeS3({ PutObjectCommand: () => ({}) });
  await createS3WordList(s3, "queue").write("MAKAN;55\n", '"abc"');
  const { input } = s3.sent[0];
  assert.equal(input.IfMatch, '"abc"');
  assert.equal(input.ContentEncoding, "gzip");
  assert.equal(gunzipSync(input.Body).toString(), "MAKAN;55\n");

  const conflict = fakeS3({
    PutObjectCommand: () => {
      throw error("ConditionalRequestConflict", 409);
    },
  });
  await assert.rejects(
    createS3WordList(conflict, "queue").write("X;50\n", '"abc"'),
    { name: "PreconditionFailed" },
  );
});

test("lists the list's versions newest first, without deletions", async () => {
  const at = (d) => new Date(`2027-01-${d}T00:00:00Z`);
  const s3 = fakeS3({
    ListObjectVersionsCommand: () => ({
      Versions: [
        {
          Key: WORDLIST,
          VersionId: "a",
          LastModified: at("01"),
          IsLatest: false,
        },
        {
          Key: WORDLIST,
          VersionId: "c",
          LastModified: at("03"),
          IsLatest: true,
        },
        { Key: "wordlist/backup.dict", VersionId: "x", LastModified: at("04") },
        {
          Key: WORDLIST,
          VersionId: "b",
          LastModified: at("02"),
          IsLatest: false,
        },
      ],
      DeleteMarkers: [
        { Key: WORDLIST, VersionId: "d", LastModified: at("05") },
      ],
    }),
  });
  const versions = await createS3WordList(s3, "queue").versions();
  assert.deepEqual(
    versions.map((v) => [v.id, v.current]),
    [
      ["c", true],
      ["b", false],
      ["a", false],
    ],
  );
  assert.equal(s3.sent[0].input.Prefix, WORDLIST);
});

test("restores a version by copying it over the current one", async () => {
  const s3 = fakeS3({ CopyObjectCommand: () => ({}) });
  assert.equal(await createS3WordList(s3, "queue").restore("v 1"), true);
  assert.deepEqual(s3.sent[0].input, {
    Bucket: "queue",
    Key: WORDLIST,
    CopySource: `queue/${WORDLIST}?versionId=v%201`,
  });
  const missing = fakeS3({
    CopyObjectCommand: () => {
      throw error("NoSuchVersion", 404);
    },
  });
  assert.equal(await createS3WordList(missing, "queue").restore("v9"), false);
});
