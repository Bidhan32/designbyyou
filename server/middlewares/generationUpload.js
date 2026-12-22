"use strict";
const multer = require("multer");
const sharp = require("sharp");

const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { mkdtemp, writeFile, readFile, rm } = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const run = promisify(execFile);

async function decodeHeic(bytes) {
  const directory = await mkdtemp(path.join(os.tmpdir(),"dby-heic-"));
  try {
    const input = path.join(directory,"input.heic");
    const output = path.join(directory,"output.png");
    await writeFile(input,bytes);
    await run("heif-convert",[input,output],{timeout:30000,windowsHide:true});
    return await readFile(output);
  } finally {
    await rm(directory,{recursive:true,force:true});
  }
}

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

// Decode the first frame, apply EXIF orientation and keep transparent backgrounds.
// Bound decoded pixels independently of compressed file size.
async function normalizeImage(bytes) {
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error("Choose an image up to 20 MB.");
  const options = { limitInputPixels: 100_000_000, failOn: "error", pages: 1 };
  const convert = input => sharp(input,options).rotate()
    .resize(2048, 2048, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 92 }).toBuffer({ resolveWithObject: true });
  let result;
  try {
    result = await convert(bytes);
  } catch (error) {
    const meta = await sharp(bytes,options).metadata();
    if (meta.format !== "heif" || meta.compression !== "hevc" || (meta.pages || 1) > 1 ||
        meta.width * meta.height > options.limitInputPixels) throw error;
    result = await convert(await decodeHeic(bytes));
  }
  const {data,info} = result;
  if (info.width >= 128 && info.height >= 128) return data;
  return sharp(data).resize(Math.max(128, info.width), Math.max(128, info.height), {
    fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }
  }).webp({ quality: 92 }).toBuffer();
}

function generationUpload(limits, method, ...fields) {
  // Busboy signals LIMIT_FILE_SIZE at equality. Allow the exact advertised limit.
  const { minSourceDimension, ...multerLimits } = limits;
  const storage = require("./imageStorage")(async file => {
    try {
      if (minSourceDimension) {
        const metadata = await sharp(file.buffer, { limitInputPixels: 100_000_000, failOn: "error", pages: 1 }).metadata();
        if (!metadata.width || !metadata.height || metadata.width < minSourceDimension || metadata.height < minSourceDimension) {
          throw Object.assign(new Error(`Choose an image at least ${minSourceDimension} x ${minSourceDimension} pixels.`), {code:"IMAGE_TOO_SMALL"});
        }
      }
      const buffer = await normalizeImage(file.buffer);
      return {buffer, size:buffer.length, mimetype:"image/webp", originalname:"image.webp"};
    } catch (err) {
      if (err.code === "IMAGE_TOO_SMALL") throw err;
      throw Object.assign(new Error("This image could not be decoded. Try exporting it as JPG or PNG."), {code:"INVALID_IMAGE_TYPE"});
    }
  });
  const parse = multer({storage, limits: {...multerLimits, fileSize: MAX_IMAGE_BYTES + 1}})[method](...fields);
  return (req, res, next) => parse(req, res, error => {
    if (error?.code === "LIMIT_FILE_SIZE") return res.status(413).json({code:"IMAGE_TOO_LARGE",message:"Choose an image up to 20 MB."});
    if (["IMAGE_TOO_SMALL","INVALID_IMAGE_TYPE","IMAGE_BUSY"].includes(error?.code)) {
      return res.status(error.code === "IMAGE_BUSY" ? 503 : 400).json({code:error.code,message:error.message});
    }
    if (error) return next(error);
    next();
  });
}
module.exports = { MAX_IMAGE_BYTES, normalizeImage, generationUpload };
