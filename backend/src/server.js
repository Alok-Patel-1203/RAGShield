import { env } from "./config/env.js";
import { connectDatabase } from "./config/db.js";
import { app } from "./app.js";
import { logger } from "./utils/logger.js";

async function startServer() {
  try {
    await connectDatabase(env.MONGODB_URI);

    app.listen(env.PORT, () => {
      logger.info("RAGShield backend started", {
        port: env.PORT,
        env: env.NODE_ENV,
      });
    });
  } catch (err) {
    logger.error("Failed to start server", { reason: err.message });
    process.exit(1);
  }
}

startServer();
