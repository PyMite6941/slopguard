// Offline tests for the image check. The test images are built byte by byte, so you can
// see exactly what each file format looks like inside.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { detectType, readImageMeta, checkImageBuffer, readTiff } from "../src/image.js";

// --- tiny file builders ---
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]); // CRC left as 0: our reader doesn't check it
}
function png(width, height, ...chunks) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk("IHDR", ihdr), ...chunks, pngChunk("IEND", Buffer.alloc(0))]);
}
const tEXt = (key, value) => pngChunk("tEXt", Buffer.from(`${key}\0${value}`, "latin1"));
const iTXtXmp = (xml) => pngChunk("iTXt", Buffer.concat([Buffer.from("XML:com.adobe.xmp\0\0\0\0\0", "latin1"), Buffer.from(xml, "utf8")]));

// A big-endian TIFF with one ASCII tag (0x0131 Software, or another tag id).
function tiffWithText(tag, text) {
  const value = Buffer.from(text + "\0", "latin1");
  const head = Buffer.alloc(8 + 2 + 12 + 4);
  head.write("MM", 0, "latin1"); head.writeUInt16BE(42, 2); head.writeUInt32BE(8, 4);
  head.writeUInt16BE(1, 8);                      // one entry
  head.writeUInt16BE(tag, 10); head.writeUInt16BE(2, 12); head.writeUInt32BE(value.length, 14);
  head.writeUInt32BE(head.length, 18);           // text stored right after the IFD
  return Buffer.concat([head, value]);
}
function jpegWithExif(tiff) {
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const len = Buffer.alloc(2); len.writeUInt16BE(body.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), len, body, Buffer.from([0xff, 0xd9])]);
}

// --- tests ---
test("file type comes from the first bytes", () => {
  assert.equal(detectType(png(1, 1)), "png");
  assert.equal(detectType(jpegWithExif(tiffWithText(0x0131, "x"))), "jpeg");
  assert.equal(detectType(Buffer.from("hello world!")), "unknown");
});

test("Stable Diffusion settings are HIGH", () => {
  const img = png(640, 480, tEXt("parameters", "a cat\nSteps: 30, Sampler: Euler a, CFG scale: 7, Seed: 1"));
  const result = checkImageBuffer(img);
  assert.equal(result.verdict, "Likely AI-made");
  assert.ok(result.findings.some((f) => f.rule === "sd_parameters"));
});

test("ComfyUI workflow is HIGH", () => {
  const result = checkImageBuffer(png(640, 480, tEXt("prompt", '{"3":{"class_type":"KSampler"}}')));
  assert.ok(result.findings.some((f) => f.rule === "comfyui_workflow"));
});

test("IPTC 'trainedAlgorithmicMedia' label in XMP is HIGH", () => {
  const xmp = '<x:xmpmeta><rdf:Description Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/></x:xmpmeta>';
  const result = checkImageBuffer(png(640, 480, iTXtXmp(xmp)));
  assert.ok(result.findings.some((f) => f.rule === "ai_label"));
});

test("Content Credentials that mention an AI tool are HIGH", () => {
  const c2pa = pngChunk("caBX", Buffer.from("....jumb....c2pa....c2pa.actions..softwareAgent: Adobe Firefly....", "latin1"));
  const result = checkImageBuffer(png(640, 480, c2pa));
  assert.ok(result.findings.some((f) => f.rule === "c2pa_ai"));
});

test("EXIF Software 'Midjourney' in a JPEG is HIGH", () => {
  const result = checkImageBuffer(jpegWithExif(tiffWithText(0x0131, "Midjourney v6")));
  assert.equal(result.meta.exif.Software, "Midjourney v6");
  assert.equal(result.verdict, "Likely AI-made");
});

test("camera details alone give no AI verdict", () => {
  const result = checkImageBuffer(jpegWithExif(tiffWithText(0x010f, "Canon")));
  assert.equal(result.verdict, "No AI signs found (this does not prove it is real)");
  assert.ok(result.findings.some((f) => f.rule === "camera"));
});

test("a common AI size is only a LOW hint", () => {
  const result = checkImageBuffer(png(1024, 1024, tEXt("Software", "GIMP")));
  assert.equal(result.verdict, "Some signs of AI");
});

test("ordinary words don't trigger a false alarm", () => {
  const result = checkImageBuffer(png(640, 480, tEXt("Description", "Aurora over the runway, shot on a Gemini trip")));
  assert.ok(!result.findings.some((f) => f.level === "HIGH"));
});

test("no metadata says so, without guessing", () => {
  const result = checkImageBuffer(png(640, 480));
  assert.deepEqual(result.findings.map((f) => f.rule), ["no_metadata"]);
});

test("little-endian TIFF is read too", () => {
  const be = tiffWithText(0x0131, "Test");
  // Flip the header and fields to little-endian by hand to check both byte orders work.
  const le = Buffer.alloc(be.length); be.copy(le);
  le.write("II", 0, "latin1"); le.writeUInt16LE(42, 2); le.writeUInt32LE(8, 4); le.writeUInt16LE(1, 8);
  le.writeUInt16LE(0x0131, 10); le.writeUInt16LE(2, 12); le.writeUInt32LE(5, 14); le.writeUInt32LE(26, 18);
  assert.equal(readTiff(le).Software, "Test");
});
