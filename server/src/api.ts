import { startLocalWorker } from "./localWorker";
import { enabled, speech } from "./providers";
import { makeApp } from "./app";
import { connect } from "./models";
import { port, uri, configured, redis } from "./config";
try {
  if (uri) await connect(uri);
  makeApp().listen(port, (error?: NodeJS.ErrnoException) => {
    if (error) {
      console.error(
        error.code === "EADDRINUSE"
          ? "API port " +
              port +
              " is already in use. Stop the previous API instance before restarting."
          : "API could not bind to port " + port,
      );
      process.exit(1);
    }
    console.log("Clarity API listening on " + port);
    if (configured && enabled && speech && !redis) startLocalWorker();
  });
} catch {
  console.error(
    "Startup failed. Check MongoDB connectivity and configuration.",
  );
  process.exit(1);
}
