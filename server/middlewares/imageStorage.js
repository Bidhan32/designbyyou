"use strict";

const { createWriteStream } = require("node:fs");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const { pipeline } = require("node:stream/promises");
const os = require("node:os");
const path = require("node:path");

// Backpressure on disk writes, then one full-resolution conversion per process.
// Multer retains only the prepared result and preserves multipart field order.
let tail = Promise.resolve();
let pending = 0;
const MAX_PENDING = 24;

async function processFile(req, file, prepare) {
  if (pending >= MAX_PENDING) {
    file.stream.resume();
    throw Object.assign(new Error("Image processing is busy. Please retry shortly."), {code:"IMAGE_BUSY"});
  }
  pending++;
  let directory;
  try {
    directory = await mkdtemp(path.join(os.tmpdir(), "dby-raw-"));
    const input = path.join(directory, "image");
    await pipeline(file.stream, createWriteStream(input, {flags:"wx", mode:0o600}));
    if (file.stream.truncated) return {};
    const task = tail.then(async () => {
      if (req.aborted || req.res?.destroyed) throw new Error("Upload interrupted.");
      const bytes = await readFile(input);
      return prepare({originalname:file.originalname, buffer:bytes, size:bytes.length});
    });
    tail = task.then(() => {}, () => {});
    return await task;
  } finally {
    try {
      if (directory) await rm(directory, {recursive:true, force:true, maxRetries:3});
    } finally { pending--; }
  }
}

module.exports = function imageStorage(prepare) {
  return {
    _handleFile(req,file,done) {
      processFile(req,file,prepare).then(info => done(null,info),done);
    },
    _removeFile(_req,file,done) {
      delete file.buffer;
      delete file.image;
      delete file.thumbnail;
      done(null);
    },
  };
};
