import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";

import {
  FIRMWARE_PROJECTS,
  LATEST_VERSION,
  downloadFirmware,
  FIRMWARE_ORIGIN,
  chipFamily,
  chipNameForId,
  firmwareOrigin,
  firmwareUrl,
  formatBytes,
  imageChipId,
  normalizeVersion,
  resolveFirmware,
} from "../examples/typescript/src/firmware.ts";

const project = FIRMWARE_PROJECTS[0];
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/**
 * Build a minimal ESP image header with the requested chip id.
 * @param {number} chipId Image chip id.
 * @param {number} length Total image size.
 * @returns {Uint8Array} Fake firmware image.
 */
function makeImage(chipId, length = 512) {
  const data = new Uint8Array(length);
  data[0] = 0xe9;
  data[1] = 5;
  data[2] = 0x02;
  data[3] = 0x3f;
  data[12] = chipId & 0xff;
  data[13] = (chipId >> 8) & 0xff;
  for (let i = 24; i < length; i++) data[i] = (i * 7) & 0xff;
  return data;
}

const updateImage = makeImage(9, 1536);
const mergedImage = makeImage(9, 2048);
const c3Image = makeImage(5, 1536);
const notAnImage = new Uint8Array(256).fill(0x42);

const manifest = {
  version: "0.1.8",
  update: {
    url: "https://dl.acenova.tech/metamate/firmware/latest/update.bin",
    versioned_url: "https://dl.acenova.tech/metamate/firmware/0.1.8/update.bin",
    size: updateImage.length,
    sha256: sha256(updateImage),
  },
  merged: {
    url: "https://dl.acenova.tech/metamate/firmware/latest/merged.bin",
    versioned_url: "https://dl.acenova.tech/metamate/firmware/0.1.8/merged.bin",
    size: mergedImage.length,
    sha256: sha256(mergedImage),
  },
};

const routes = new Map([
  ["/metamate/firmware/version.json", manifest],
  ["/metamate/firmware/0.1.8/version.json", manifest],
  [
    "/metamate/firmware/latest/update.bin",
    { body: updateImage, type: "application/octet-stream" },
  ],
  [
    "/metamate/firmware/latest/merged.bin",
    { body: mergedImage, type: "application/octet-stream" },
  ],
  [
    "/metamate/firmware/0.1.8/update.bin",
    { body: updateImage, type: "application/octet-stream" },
  ],
  [
    "/metamate/firmware/0.1.0/update.bin",
    { body: updateImage, type: "application/octet-stream" },
  ],
  ["/fake/c3.bin", { body: c3Image, type: "application/octet-stream" }],
  ["/fake/not-image.bin", { body: notAnImage, type: "application/octet-stream" }],
]);

const server = createServer((request, response) => {
  const entry = routes.get(request.url.split("?")[0]);
  if (!entry) {
    response.writeHead(404, { "content-type": "application/xml" });
    response.end("<Error><Code>NoSuchKey</Code></Error>");
    return;
  }
  if (typeof entry === "function") {
    entry(request, response);
    return;
  }
  if (entry instanceof Uint8Array || entry.body) {
    const body = entry.body ?? entry;
    response.writeHead(200, {
      "content-type": entry.type ?? "application/octet-stream",
      "content-length": body.length,
    });
    response.end(Buffer.from(body));
    return;
  }
  const json = JSON.stringify(entry);
  response.writeHead(200, { "content-type": "application/json", "content-length": Buffer.byteLength(json) });
  response.end(json);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

after(() => server.close());

test("normalizeVersion accepts latest and release versions", () => {
  assert.equal(normalizeVersion("latest"), LATEST_VERSION);
  assert.equal(normalizeVersion("  0.1.8 "), "0.1.8");
  assert.equal(normalizeVersion("1.0.0-rc.1"), "1.0.0-rc.1");
});

test("normalizeVersion rejects unsafe or empty values", () => {
  assert.equal(normalizeVersion(""), null);
  assert.equal(normalizeVersion("   "), null);
  assert.equal(normalizeVersion("../secret"), null);
  assert.equal(normalizeVersion("0.1.8/merged"), null);
  assert.equal(normalizeVersion("v 0.1.8"), null);
});

test("firmwareOrigin maps esptool.acenova.tech to the firmware host", () => {
  assert.equal(
    firmwareOrigin({ hostname: "esptool.acenova.tech", origin: "https://esptool.acenova.tech" }),
    FIRMWARE_ORIGIN,
  );
  // The override still wins for staging/other deployments.
  assert.equal(
    firmwareOrigin({
      hostname: "esptool.acenova.tech",
      origin: "https://esptool.acenova.tech",
      search: "?fwOrigin=https://staging.example.com/",
    }),
    "https://staging.example.com",
  );
});

test("firmwareOrigin keeps same-origin hosts same-origin", () => {
  assert.equal(firmwareOrigin({ hostname: "dl.acenova.tech", origin: "https://dl.acenova.tech" }), "https://dl.acenova.tech");
  assert.equal(firmwareOrigin({ hostname: "foo.acenova.tech", origin: "https://foo.acenova.tech" }), "https://foo.acenova.tech");
  assert.equal(firmwareOrigin({ hostname: "localhost", origin: "http://localhost:1234" }), "http://localhost:1234");
  assert.equal(firmwareOrigin({ hostname: "example.com", origin: "https://example.com" }), FIRMWARE_ORIGIN);
  assert.equal(firmwareOrigin(null), FIRMWARE_ORIGIN);
});

test("firmwareUrl resolves against the firmware origin", () => {
  assert.equal(
    firmwareUrl(project, LATEST_VERSION, "update", "https://dl.acenova.tech"),
    "https://dl.acenova.tech/metamate/firmware/latest/update.bin",
  );
  assert.equal(
    firmwareUrl(project, "0.1.8", "full", "https://dl.acenova.tech/"),
    "https://dl.acenova.tech/metamate/firmware/0.1.8/merged.bin",
  );
});

test("imageChipId reads the chip id from an ESP image", () => {
  assert.equal(imageChipId(updateImage), 9);
  assert.equal(imageChipId(c3Image), 5);
  assert.equal(imageChipId(notAnImage), null);
  assert.equal(imageChipId(new Uint8Array([0xe9])), null);
});

test("chipFamily normalizes chip descriptions", () => {
  assert.equal(chipFamily("ESP32-S3 (QFN56) (revision v0.2)"), "ESP32-S3");
  assert.equal(chipFamily("ESP32-S3"), "ESP32-S3");
  assert.equal(chipFamily("ESP32-D0WDQ6 (revision v3.0)"), "ESP32");
  assert.equal(chipFamily("ESP32 (QFN48)"), "ESP32");
  assert.equal(chipFamily("ESP32-C3 (QFN32)"), "ESP32-C3");
  assert.equal(chipFamily("ESP32-C61 (QFN32)"), "ESP32-C61");
  assert.equal(chipFamily("ESP32-P4 (QFN88)"), "ESP32-P4");
  assert.equal(chipFamily("ESP8266EX"), "ESP8266");
  assert.equal(chipFamily("ESP8285"), "ESP8285");
  assert.equal(chipFamily(""), "");
  assert.equal(chipFamily(null), "");
});

test("downloadFirmware accepts a chip description for the same family", async () => {
  const data = await downloadFirmware({
    project: { ...project, chip: "ESP32-S3 (QFN56) (revision v0.2)" },
    mode: "update",
    requestedVersion: "0.1.0",
    version: "0.1.0",
    url: `${origin}/metamate/firmware/0.1.0/update.bin`,
  });
  assert.equal(data.length, updateImage.length);
});

test("chipNameForId maps known image chip ids", () => {
  assert.equal(chipNameForId(9), "ESP32-S3");
  assert.equal(chipNameForId(5), "ESP32-C3");
  assert.equal(chipNameForId(0xfe), null);
});

test("formatBytes renders human readable sizes", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(1394352), "1.3 MB");
});

test("resolveFirmware resolves latest through version.json", async () => {
  const resolved = await resolveFirmware(project, LATEST_VERSION, "update", { origin });
  assert.equal(resolved.version, "0.1.8");
  assert.equal(resolved.url, `${origin}/metamate/firmware/latest/update.bin`);
  assert.equal(resolved.expectedSize, updateImage.length);
  assert.equal(resolved.expectedSha256, sha256(updateImage));
});

test("resolveFirmware uses the merged entry for full flash", async () => {
  const resolved = await resolveFirmware(project, LATEST_VERSION, "full", { origin });
  assert.equal(resolved.url, `${origin}/metamate/firmware/latest/merged.bin`);
  assert.equal(resolved.expectedSize, mergedImage.length);
  assert.equal(resolved.expectedSha256, sha256(mergedImage));
});

test("resolveFirmware verifies custom versions when a per-version manifest exists", async () => {
  const resolved = await resolveFirmware(project, "0.1.8", "update", { origin });
  assert.equal(resolved.version, "0.1.8");
  assert.equal(resolved.expectedSha256, sha256(updateImage));
});

test("resolveFirmware falls back to a direct URL without a manifest", async () => {
  const resolved = await resolveFirmware(project, "0.1.0", "update", { origin });
  assert.equal(resolved.version, "0.1.0");
  assert.equal(resolved.url, `${origin}/metamate/firmware/0.1.0/update.bin`);
  assert.equal(resolved.expectedSha256, undefined);
});

test("downloadFirmware returns size- and SHA-256-verified bytes", async () => {
  const resolved = await resolveFirmware(project, LATEST_VERSION, "update", { origin });
  const progress = [];
  const data = await downloadFirmware(resolved, {
    onProgress: (loaded, total) => progress.push([loaded, total]),
  });
  assert.equal(data.length, updateImage.length);
  assert.deepEqual(Buffer.from(data), Buffer.from(updateImage));
  assert.ok(progress.length > 0);
  assert.equal(progress.at(-1)[0], updateImage.length);
});

test("downloadFirmware reports size mismatches", async () => {
  const resolved = await resolveFirmware(project, LATEST_VERSION, "update", { origin });
  await assert.rejects(downloadFirmware({ ...resolved, expectedSize: 1 }), (error) => {
    assert.equal(error.name, "FirmwareError");
    assert.equal(error.kind, "size");
    assert.equal(error.details.expected, 1);
    return true;
  });
});

test("downloadFirmware reports checksum mismatches", async () => {
  const resolved = await resolveFirmware(project, LATEST_VERSION, "update", { origin });
  await assert.rejects(downloadFirmware({ ...resolved, expectedSha256: "0".repeat(64) }), (error) => {
    assert.equal(error.kind, "checksum");
    return true;
  });
});

test("downloadFirmware rejects files that are not ESP images", async () => {
  await assert.rejects(
    downloadFirmware({
      project,
      mode: "update",
      requestedVersion: "latest",
      version: "latest",
      url: `${origin}/fake/not-image.bin`,
    }),
    (error) => {
      assert.equal(error.kind, "image");
      return true;
    },
  );
});

test("downloadFirmware rejects images built for another chip", async () => {
  await assert.rejects(
    downloadFirmware({
      project,
      mode: "update",
      requestedVersion: "latest",
      version: "latest",
      url: `${origin}/fake/c3.bin`,
    }),
    (error) => {
      assert.equal(error.kind, "chip");
      assert.equal(error.details.actual, "ESP32-C3");
      assert.equal(error.details.expected, "ESP32-S3");
      return true;
    },
  );
});

test("downloadFirmware reports HTTP errors", async () => {
  await assert.rejects(
    downloadFirmware({
      project,
      mode: "update",
      requestedVersion: "0.9.9",
      version: "0.9.9",
      url: `${origin}/metamate/firmware/0.9.9/update.bin`,
    }),
    (error) => {
      assert.equal(error.kind, "http");
      assert.equal(error.status, 404);
      return true;
    },
  );
});

test("downloadFirmware can be aborted", async () => {
  const resolved = await resolveFirmware(project, LATEST_VERSION, "update", { origin });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(downloadFirmware(resolved, { signal: controller.signal }), (error) => {
    assert.equal(error.name, "AbortError");
    return true;
  });
});

test("downloadFirmware retries once when a cached copy is stale", async () => {
  const correct = makeImage(9, 768);
  const stale = makeImage(9, 768);
  stale[100] ^= 0xff;
  let hits = 0;
  routes.set("/fake/stale.bin", (request, response) => {
    hits++;
    const body = hits === 1 ? stale : correct;
    response.writeHead(200, { "content-type": "application/octet-stream", "content-length": body.length });
    response.end(Buffer.from(body));
  });

  const resolved = {
    project,
    mode: "update",
    requestedVersion: "latest",
    version: "latest",
    url: `${origin}/fake/stale.bin`,
    expectedSize: correct.length,
    expectedSha256: sha256(correct),
  };
  const data = await downloadFirmware(resolved);
  assert.deepEqual(Buffer.from(data), Buffer.from(correct));
  assert.equal(hits, 2, "stale copy must be re-fetched once");
});

test("downloadFirmware reports checksum errors after the cache retry", async () => {
  const stale = makeImage(9, 768);
  stale[100] ^= 0xff;
  const correct = makeImage(9, 768);
  let hits = 0;
  routes.set("/fake/always-stale.bin", (request, response) => {
    hits++;
    response.writeHead(200, { "content-type": "application/octet-stream", "content-length": stale.length });
    response.end(Buffer.from(stale));
  });

  await assert.rejects(
    downloadFirmware({
      project,
      mode: "update",
      requestedVersion: "latest",
      version: "latest",
      url: `${origin}/fake/always-stale.bin`,
      expectedSize: correct.length,
      expectedSha256: sha256(correct),
    }),
    (error) => {
      assert.equal(error.kind, "checksum");
      return true;
    },
  );
  assert.equal(hits, 2, "one normal request plus one cache-bypassing retry");
});
