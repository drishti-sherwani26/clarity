import mongoose from "mongoose";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { Attachment, type Owner } from "./models";
import { mime, fail } from "./config";
function bucket() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db!, {
    bucketName: "private",
  });
}
export interface PrivateStorage {
  write: (userId: Owner, data: Buffer) => Promise<string>;
  read: (userId: Owner, file: string) => Promise<Blob>;
  remove: (userId: Owner, file: string) => Promise<void>;
}
async function owned(userId: Owner, file: string) {
  const row = await Attachment.findOne({ userId, file });
  if (
    !row ||
    !(await bucket()
      .find({ _id: row.gridId, "metadata.userId": userId })
      .hasNext())
  )
    throw fail(404);
  return row;
}
export const storage: PrivateStorage = {
  async write(userId, data) {
    const type = mime(data);
    if (!type || data.length < 12 || data.length > 52428800) throw fail(415);
    const file = crypto.randomUUID(),
      stream = bucket().openUploadStream(file, { metadata: { userId, type } });
    try {
      await pipeline(Readable.from([data]), stream);
      await Attachment.create({
        userId,
        file,
        gridId: stream.id,
        mime: type,
        size: data.length,
      });
      return file;
    } catch (error) {
      await bucket()
        .delete(stream.id)
        .catch(() => {});
      throw error;
    }
  },
  async read(userId, file) {
    const row = await owned(userId, file);
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    for await (const chunk of bucket().openDownloadStream(row.gridId))
      chunks.push(new Uint8Array(chunk));
    return new Blob(chunks, { type: row.mime });
  },
  async remove(userId, file) {
    const row = await owned(userId, file);
    await bucket().delete(row.gridId);
    await Attachment.deleteOne({ userId, _id: row._id });
  },
};
