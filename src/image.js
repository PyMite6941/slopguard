// Check whether an image looks AI-made by reading the data hidden inside the file.
// No libraries: we read the bytes of PNG, JPEG and WebP files ourselves.
//
// What we look for (strongest first):
//   1. An "AI-generated" label from the IPTC standard (DigitalSourceType = trainedAlgorithmicMedia).
//   2. Content Credentials (C2PA): a signed record of how the image was made. Many AI tools add one.
//   3. Generator settings left in the file (Stable Diffusion "parameters", ComfyUI workflows).
//   4. AI tool names in the Software / description fields (Midjourney, DALL-E, Firefly, ...).
//   5. Weak hints: a picture size that AI tools commonly output, or no metadata at all.
//
// What this can't do: read hidden pixel watermarks (Google's SynthID, Stable Diffusion's
// invisible watermark) or judge how the picture looks (extra fingers, melted text).
// Those need image decoding and a trained model.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

// ---------- 1. Reading the file ----------

/** Work out the file type from its first bytes ("magic numbers"). */
export function detectType(buf) {
  if (buf.length >= 8 && buf.readUInt32BE(0) === 0x89504e47) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 12 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "webp";
  return "unknown";
}

/**
 * @typedef {Object} ImageMeta
 * @property {string} type
 * @property {number|null} width
 * @property {number|null} height
 * @property {Record<string,string>} text   text fields found (keyword -> value)
 * @property {string} xmp                    XMP metadata (an XML string), "" if none
 * @property {Record<string,string>} exif   a few EXIF fields (Software, Make, Model, ...)
 * @property {boolean} c2pa                  Content Credentials found
 * @property {string} c2paText               readable strings pulled out of the C2PA data
 */

function emptyMeta(type) {
  return { type, width: null, height: null, text: {}, xmp: "", exif: {}, c2pa: false, c2paText: "" };
}

/** Pull readable runs of 4+ printable characters out of binary data (like the `strings` tool). */
export function printableStrings(buf, min = 4) {
  return (buf.toString("latin1").match(new RegExp(`[\\x20-\\x7e]{${min},}`, "g")) ?? []).join(" ");
}

// PNG: an 8-byte signature, then chunks of [length][type][data][crc].
function readPng(buf) {
  const meta = emptyMeta("png");
  let pos = 8;
  while (pos + 8 <= buf.length) {
    const length = buf.readUInt32BE(pos);
    const type = buf.toString("latin1", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, Math.min(pos + 8 + length, buf.length));
    if (type === "IHDR") {
      meta.width = data.readUInt32BE(0);
      meta.height = data.readUInt32BE(4);
    } else if (type === "tEXt") {
      const zero = data.indexOf(0);
      meta.text[data.toString("latin1", 0, zero)] = data.toString("latin1", zero + 1);
    } else if (type === "zTXt") {
      const zero = data.indexOf(0);
      try { meta.text[data.toString("latin1", 0, zero)] = inflateSync(data.subarray(zero + 2)).toString("latin1"); } catch { /* bad data: skip */ }
    } else if (type === "iTXt") {
      addPngItxt(meta, data);
    } else if (type === "eXIf") {
      Object.assign(meta.exif, readTiff(data));
    } else if (type === "caBX") {
      meta.c2pa = true;                       // C2PA stores its record in a "caBX" chunk in PNGs
      meta.c2paText += printableStrings(data) + " ";
    } else if (type === "IEND") {
      break;
    }
    pos += 12 + length;
  }
  return meta;
}

// iTXt = keyword \0 compressedFlag method languageTag \0 translatedKeyword \0 text
function addPngItxt(meta, data) {
  const zero1 = data.indexOf(0);
  const keyword = data.toString("latin1", 0, zero1);
  const compressed = data[zero1 + 1] === 1;
  const zero2 = data.indexOf(0, zero1 + 3);
  const zero3 = data.indexOf(0, zero2 + 1);
  let body = data.subarray(zero3 + 1);
  if (compressed) {
    try { body = inflateSync(body); } catch { return; }
  }
  const value = body.toString("utf8");
  if (keyword === "XML:com.adobe.xmp") meta.xmp += value;
  else meta.text[keyword] = value;
}

// JPEG: markers FF xx, most followed by a 2-byte length. Metadata sits in APP segments.
function readJpeg(buf) {
  const meta = emptyMeta("jpeg");
  let pos = 2;
  while (pos + 4 <= buf.length) {
    if (buf[pos] !== 0xff) { pos++; continue; }
    const marker = buf[pos + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { pos += 2; continue; }
    if (marker === 0xd9 || marker === 0xda) break;            // end of image / start of pixel data
    const length = buf.readUInt16BE(pos + 2);
    const data = buf.subarray(pos + 4, Math.min(pos + 2 + length, buf.length));
    if (marker === 0xe1 && data.toString("latin1", 0, 6) === "Exif\0\0") {
      Object.assign(meta.exif, readTiff(data.subarray(6)));
    } else if (marker === 0xe1 && data.toString("latin1", 0, 29) === "http://ns.adobe.com/xap/1.0/\0") {
      meta.xmp += data.toString("utf8", 29);
    } else if (marker === 0xeb && data.includes("c2pa")) {   // APP11 holds JUMBF boxes; C2PA uses them
      meta.c2pa = true;
      meta.c2paText += printableStrings(data) + " ";
    } else if (marker === 0xfe) {
      meta.text.Comment = data.toString("latin1");
    } else if (marker >= 0xc0 && marker <= 0xc3) {           // start of frame: picture size
      meta.height = data.readUInt16BE(1);
      meta.width = data.readUInt16BE(3);
    }
    pos += 2 + length;
  }
  return meta;
}

// WebP: RIFF container with chunks; EXIF and "XMP " chunks hold metadata.
function readWebp(buf) {
  const meta = emptyMeta("webp");
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const type = buf.toString("latin1", pos, pos + 4);
    const length = buf.readUInt32LE(pos + 4);
    const data = buf.subarray(pos + 8, Math.min(pos + 8 + length, buf.length));
    if (type === "EXIF") Object.assign(meta.exif, readTiff(data.toString("latin1", 0, 6) === "Exif\0\0" ? data.subarray(6) : data));
    else if (type === "XMP ") meta.xmp += data.toString("utf8");
    else if (type === "C2PA") { meta.c2pa = true; meta.c2paText += printableStrings(data) + " "; }
    else if (type === "VP8X" && data.length >= 10) {
      meta.width = 1 + data.readUIntLE(4, 3);
      meta.height = 1 + data.readUIntLE(7, 3);
    }
    pos += 8 + length + (length % 2);                         // chunks are padded to an even size
  }
  return meta;
}

// EXIF is a small TIFF file: a header saying byte order, then lists ("IFDs") of tagged values.
const EXIF_TAGS = { 0x010e: "ImageDescription", 0x010f: "Make", 0x0110: "Model", 0x0131: "Software", 0x013b: "Artist", 0x8298: "Copyright" };

export function readTiff(tiff) {
  const out = {};
  if (tiff.length < 8) return out;
  const little = tiff.toString("latin1", 0, 2) === "II";
  const u16 = (o) => (little ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o) => (little ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return out;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) break;
    const name = EXIF_TAGS[u16(entry)];
    if (!name || u16(entry + 2) !== 2) continue;              // type 2 = ASCII text
    const length = u32(entry + 4);
    const start = length <= 4 ? entry + 8 : u32(entry + 8);    // short text is stored inside the entry
    if (start + length > tiff.length) continue;
    out[name] = tiff.toString("latin1", start, start + length).replace(/\0+$/, "");
  }
  return out;
}

/** Read the metadata of an image held in memory. */
export function readImageMeta(buf) {
  const type = detectType(buf);
  if (type === "png") return readPng(buf);
  if (type === "jpeg") return readJpeg(buf);
  if (type === "webp") return readWebp(buf);
  return emptyMeta("unknown");
}

// ---------- 2. Rules ----------

// Names that AI image tools write into files. Matched case-insensitively.
export const AI_TOOL_NAMES = [
  "midjourney", "dall-e", "dall·e", "dalle", "openai", "chatgpt", "gpt-4o", "gpt-image",
  "stable diffusion", "stablediffusion", "sdxl", "automatic1111", "comfyui", "invokeai", "fooocus",
  "novelai", "adobe firefly", "google imagen", "google gemini", "made with google ai", "synthid", "ideogram",
  "leonardo.ai", "flux.1", "black forest labs", "bing image creator", "image creator from designer",
  "xai grok", "runwayml", "playground ai", "nightcafe", "dreamstudio", "craiyon", "recraft",
];
// Extra names checked only inside Content Credentials, where they name the tool that signed the
// record (not ordinary words in a caption).
export const C2PA_AI_NAMES = ["anthropic", "claude", "firefly", "gemini", "imagen", "sora", "grok", "trainedalgorithmicmedia"];

// Short names like "Firefly", "Gemini" or "Aurora" are left out on purpose: they are ordinary words
// too ("aurora borealis"), and a false alarm is worse than a missed hint.

// Picture sizes AI tools often output. A real camera rarely makes these. Weak on its own.
const AI_SIZES = new Set([
  "512x512", "768x768", "1024x1024", "1536x1536", "2048x2048",
  "1024x1792", "1792x1024", "1024x1536", "1536x1024",
  "896x1152", "1152x896", "832x1216", "1216x832", "768x1344", "1344x768", "640x1536", "1536x640",
]);

const finding = (level, rule, message) => ({ level, rule, message });

function allText(meta) {
  return [Object.values(meta.text).join(" "), meta.xmp, Object.values(meta.exif).join(" "), meta.c2paText].join(" ");
}

export function ruleIptcLabel(meta) {
  const hit = /(?:compositeWith)?trainedAlgorithmicMedia/i.exec(meta.xmp + " " + meta.c2paText);
  if (!hit) return null;
  return finding("HIGH", "ai_label",
    `The file is labelled as AI-generated (IPTC digital source type "${hit[0]}"). This is the standard tag AI tools add.`);
}

export function ruleContentCredentials(meta) {
  if (!meta.c2pa) return null;
  const text = meta.c2paText.toLowerCase();
  const tool = [...AI_TOOL_NAMES, ...C2PA_AI_NAMES].find((name) => text.includes(name));
  if (tool) {
    return finding("HIGH", "c2pa_ai",
      `Content Credentials (C2PA) are attached and mention "${tool}". The signature was not verified here; check it at contentcredentials.org/verify.`);
  }
  return finding("INFO", "c2pa",
    "Content Credentials (C2PA) are attached. They record how the image was made; open it at contentcredentials.org/verify to read them.");
}

export function ruleGeneratorSettings(meta) {
  const params = meta.text.parameters ?? "";
  if (/Steps:\s*\d+/.test(params) && /(Sampler|CFG scale|Seed):/.test(params)) {
    return finding("HIGH", "sd_parameters", "Stable Diffusion settings are saved in the file (steps, sampler, seed). This image came out of an AI generator.");
  }
  if (meta.text.prompt || meta.text.workflow) {
    return finding("HIGH", "comfyui_workflow", "A ComfyUI prompt or workflow is saved in the file. This image came out of an AI generator.");
  }
  if (meta.text.Dream || meta.text["sd-metadata"] || meta.text.invokeai_metadata) {
    return finding("HIGH", "generator_metadata", "AI generator settings are saved in the file (InvokeAI or a similar tool).");
  }
  return null;
}

export function ruleToolName(meta) {
  const fields = { ...meta.text, ...meta.exif, XMP: meta.xmp };
  for (const [field, value] of Object.entries(fields)) {
    const lower = String(value).toLowerCase();
    const tool = AI_TOOL_NAMES.find((name) => lower.includes(name));
    if (tool) return finding("HIGH", "ai_tool_name", `The ${field} field mentions "${tool}", an AI image tool.`);
  }
  return null;
}

export function ruleAiSize(meta) {
  if (!meta.width || !meta.height) return null;
  const size = `${meta.width}x${meta.height}`;
  if (!AI_SIZES.has(size)) return null;
  return finding("LOW", "ai_size", `The picture is ${size}, a size AI tools often output. Weak sign on its own.`);
}

export function ruleCamera(meta) {
  if (!meta.exif.Make && !meta.exif.Model) return null;
  return finding("INFO", "camera", `Camera details are present (${[meta.exif.Make, meta.exif.Model].filter(Boolean).join(" ")}). These can be faked, but AI tools rarely add them.`);
}

export function ruleNoMetadata(meta) {
  const hasAny = Object.keys(meta.text).length || meta.xmp || Object.keys(meta.exif).length || meta.c2pa;
  if (hasAny) return null;
  return finding("INFO", "no_metadata", "No metadata at all. Social apps and screenshots strip it, so this proves nothing either way.");
}

export const IMAGE_RULES = [ruleIptcLabel, ruleContentCredentials, ruleGeneratorSettings, ruleToolName, ruleAiSize, ruleCamera, ruleNoMetadata];

/** Turn findings into one verdict. */
export function verdict(findings) {
  if (findings.some((f) => f.level === "HIGH")) return "Likely AI-made";
  if (findings.some((f) => f.level === "MEDIUM" || f.level === "LOW")) return "Some signs of AI";
  return "No AI signs found (this does not prove it is real)";
}

/** Check one image held in memory. */
export function checkImageBuffer(buf) {
  const meta = readImageMeta(buf);
  if (meta.type === "unknown") {
    return { meta, findings: [finding("INFO", "unsupported", "Not a PNG, JPEG or WebP file, so it was not checked.")], verdict: "Not checked" };
  }
  const findings = IMAGE_RULES.map((rule) => rule(meta)).filter(Boolean);
  return { meta, findings, verdict: verdict(findings) };
}

export function checkImageFile(path) {
  return checkImageBuffer(readFileSync(path));
}
