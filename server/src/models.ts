import mongoose, { Schema, model, Types } from "mongoose";
import { entry } from "./config";
import { connectionString } from "./atlas";
const owner = {
  type: Schema.Types.ObjectId,
  ref: "User",
  required: true,
  immutable: true,
} as const;
const opts = { timestamps: true, strict: "throw" as const };
export const User = model(
  "User",
  new Schema(
    {
      googleSubject: { type: String, required: true, unique: true },
      email: { type: String, required: true },
      name: String,
      picture: String,
      deleting: Boolean,
    },
    opts,
  ),
);
const workspace = new Schema(
  {
    userId: owner,
    title: { type: String, required: true },
    space: { type: Number, required: true, min: 4, max: 8 },
  },
  opts,
);
workspace.index({ userId: 1, space: 1 }, { unique: true });
export const Workspace = model("Workspace", workspace);
const record = new Schema(
  {
    userId: owner,
    key: { type: Number, required: true, min: 0 },
    workspace: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    links: [{ type: Schema.Types.ObjectId, ref: "Entry" }],
    attachment: { type: Schema.Types.ObjectId, ref: "Attachment" },
    payload: {
      type: Schema.Types.Mixed,
      required: true,
      validate: (v: unknown) => entry.safeParse(v).success,
    },
    vector: { type: [Number], default: undefined },
  },
  { ...opts, discriminatorKey: "kind" },
);
record.index({ userId: 1, key: 1 }, { unique: true });
record.index({ userId: 1, updatedAt: -1 });
record.index(
  { userId: 1, "payload.title": "text", "payload.body": "text" },
  { default_language: "none" },
);
record.index(
  { userId: 1, "payload.source": 1 },
  {
    unique: true,
    partialFilterExpression: { "payload.source": { $type: "string" } },
  },
);
record.index(
  { userId: 1, attachment: 1 },
  {
    unique: true,
    partialFilterExpression: { attachment: { $type: "objectId" } },
  },
);
record.index(
  { userId: 1, "payload.page": 1 },
  { unique: true, partialFilterExpression: { "payload.page": 13 } },
);
export const Entry = model("Entry", record);
export const kinds = [
  "",
  "InboxItem",
  "Task",
  "CalendarEvent",
  "LearningItem",
  "Opportunity",
  "Hackathon",
  "Project",
  "PersonalGoal",
  "Recording",
  "Note",
  "AIConversation",
  "Notification",
  "UserPreference",
];
for (const name of [...kinds.slice(1), "Habit", "JournalEntry"])
  Entry.discriminator(name, new Schema({}, { _id: false }));
const attachment = new Schema(
  {
    userId: owner,
    file: { type: String, required: true },
    gridId: { type: Schema.Types.ObjectId, required: true },
    mime: { type: String, required: true },
    size: { type: Number, min: 1, max: 52428800, required: true },
  },
  opts,
);
attachment.index({ userId: 1, file: 1 }, { unique: true });
export const Attachment = model("Attachment", attachment);
const job = new Schema(
  {
    userId: owner,
    recording: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
    },
    entry_id: { type: Number, required: true },
    state: {
      type: String,
      enum: [
        "Queued",
        "Transcribing",
        "Generating notes",
        "Ready",
        "Failed",
        "Cancelled",
      ],
      required: true,
    },
    run: { type: String, required: true },
    progress: Number,
    failure: String,
    localDue: Date,
    localAttempts: Number,
    result: Schema.Types.Mixed,
  },
  opts,
);
job.index({ userId: 1, entry_id: 1 }, { unique: true });
export const ProcessingJob = model("ProcessingJob", job);
const transcript = new Schema(
  {
    userId: owner,
    recording: {
      type: Schema.Types.ObjectId,
      ref: "Recording",
      required: true,
    },
    part: { type: Number, min: 0, required: true },
    segments: [
      {
        _id: false,
        start: { type: Number, min: 0 },
        end: Number,
        text: String,
      },
    ],
  },
  opts,
);
transcript.index({ userId: 1, recording: 1, part: 1 }, { unique: true });
export const TranscriptSegment = model("TranscriptSegment", transcript);
const suggestion = new Schema(
  {
    userId: owner,
    entry: { type: Schema.Types.ObjectId, ref: "Entry", required: true },
    title: { type: String, required: true },
    position: { type: Number, required: true },
  },
  opts,
);
suggestion.index({ userId: 1, entry: 1, position: 1 }, { unique: true });
export const AISuggestion = model("AISuggestion", suggestion);
const usage = new Schema(
  {
    userId: owner,
    date: { type: String, required: true },
    count: { type: Number, default: 0 },
    expires: { type: Date, expires: 0 },
  },
  opts,
);
usage.index({ userId: 1, date: 1 }, { unique: true });
export const Usage = model("Usage", usage);

const connectionSchema=new Schema({userId:owner,workspace:{type:String,required:true},label:String,bot:String,cipher:{type:String,required:true,select:false},invalid:Boolean},opts);
connectionSchema.index({userId:1},{unique:true});
export const NotionConnection=model("NotionConnection",connectionSchema);
const exportSchema=new Schema({userId:owner,entry:{type:Schema.Types.ObjectId,required:true},workspace:{type:String,required:true},destination:{type:String,required:true},state:{type:String,required:true},url:String,pageId:String,offset:Number,hash:String,exportedAt:Date,transcript:Boolean,attachment:Boolean},opts);
exportSchema.index({userId:1,entry:1,workspace:1,destination:1},{unique:true});
export const NotionExport=model("NotionExport",exportSchema);
export const Academic = model("Academic", new Schema({
  userId: { ...owner, unique: true },
  version: { type: Number, required: true },
  data: { type: Schema.Types.Mixed, required: true },
}, opts));
export type Owner = Types.ObjectId;
export async function connect(uri: string) {
  mongoose.connection.on("disconnected", onDisconnected);
  mongoose.connection.on("error", onError);
  mongoose.connection.on("reconnected", onReconnected);
  await mongoose.connect(await connectionString(uri), {
    serverSelectionTimeoutMS: 12000,
    autoCreate: false,
  });
  await mongoose.connection.db!.command({ ping: 1 });
  await Promise.all(
    [
      User,
      Workspace,
      Academic,
      Entry,
      ProcessingJob,
      Attachment,
      TranscriptSegment,
      AISuggestion,
      Usage,NotionConnection,NotionExport,
    ].map((m) => m.init()),
  );
  console.info("Mongoose connected. Ping and model initialization succeeded.");
}
function onDisconnected() {
  console.warn("MongoDB disconnected.");
}
function onError() {
  console.error("MongoDB connection error.");
}
function onReconnected() {
  console.info("MongoDB reconnected.");
}
