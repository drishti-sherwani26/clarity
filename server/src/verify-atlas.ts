import mongoose, { Types } from "mongoose";
import { randomUUID } from "node:crypto";
import { atlasTarget } from "./atlas";
import { uri } from "./config";
import { connect, Workspace } from "./models";

let stage = "local credential validation";
try {
  atlasTarget(uri);
  stage = "Atlas connection, ping and model initialization";
  await connect(uri);
  const db = mongoose.connection.db!;
  if (db.databaseName !== "clarity" || mongoose.connection.readyState !== 1)
    throw Error();
  stage = "database role inspection";
  const status = await db.command({ connectionStatus: 1 });
  const roles = status.authInfo.authenticatedUserRoles;
  const scoped =
    roles.length === 1 &&
    roles[0].role === "readWrite" &&
    roles[0].db === "clarity";
  console.log(
    scoped
      ? "Verified readWrite only on clarity."
      : "Role scope differs from readWrite only on clarity. Review Atlas permissions.",
  );
  stage = "isolated probe insert";
  const marker = {
    _id: new Types.ObjectId(),
    userId: new Types.ObjectId(),
    title: "atlas-check-" + randomUUID(),
    space: 4,
  };
  await Workspace.create(marker);
  try {
    stage = "isolated probe read";
    if (!(await Workspace.exists(marker))) throw Error();
  } finally {
    const previous = stage;
    stage = "isolated probe cleanup";
    if (
      (await Workspace.deleteOne(marker)).deletedCount !== 1 ||
      (await Workspace.exists(marker))
    )
      throw Error();
    stage = previous;
  }
  console.log(
    "Verified isolated workspace insert, read, deletion and absence.",
  );
} catch (error) {
  const code = (error as { code?: number | string })?.code;
  const reason =
    code === 18
      ? "authentication rejected"
      : code === 13
        ? "permission denied"
        : "check configuration and network access";
  console.error("Atlas verification failed at " + stage + " (" + reason + ").");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
