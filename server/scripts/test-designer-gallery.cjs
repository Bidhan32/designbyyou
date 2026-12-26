const {test} = require("node:test");
const assert = require("node:assert/strict");
const {Readable, Writable} = require("node:stream");
const {randomUUID} = require("node:crypto");
const cloud = require("cloudinary").v2;
const {uploadDesignerGallery} = require("../middlewares/upload");

test("designer gallery storage uses the specified delivery type and rolls back private files", async t => {
  const storage = uploadDesignerGallery.storage;
  const owner = randomUUID();
  const uploads = [];
  t.mock.method(cloud.uploader,"upload_stream",(options,callback)=>{
    uploads.push(options);
    return new Writable({
      write(chunk,encoding,done){done();},
      final(done){
        callback(null,{public_id:options.public_id || "public",bytes:100,secure_url:"https://example.invalid/preview"});
        done();
      },
    });
  });
  const upload = visibility => new Promise((resolve,reject)=>{
    storage._handleFile({user:{id:owner},body:{visibility}}, {stream:Readable.from(["image"])},
      (err,info)=>err ? reject(err) : resolve(info));
  });
  await assert.rejects(upload(undefined),{code:"LIMIT_UNEXPECTED_FILE"});
  assert.equal(uploads.length,0);
  const files = await Promise.all(Array.from({length:6},()=>upload("private")));
  assert.equal(new Set(files.map(file=>file.path)).size,6);
  files.forEach((file,i)=>{
    assert.equal(uploads[i].type,"authenticated");
    assert.equal(uploads[i].format,"webp");
    assert.ok(file.path.startsWith("/api/v1/designer/gallery-images/"));
    assert.equal(file.filename,"designbyyou_private_gallery/"+owner+"/"+file.path.split("/").pop());
  });
  t.mock.method(cloud.uploader,"destroy",(name,opts,done)=>{
    assert.equal(name,files[0].filename);
    assert.equal(opts.type,"authenticated");
    done(null,{result:"ok"});
  });
  await new Promise((resolve,reject)=>storage._removeFile({},files[0],err=>err?reject(err):resolve()));
  const published = await upload("public");
  assert.equal(published.path,"https://example.invalid/preview");
  assert.equal(published.privateGallery,false);
});
