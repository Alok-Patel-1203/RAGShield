import mongoose from "mongoose";
import { logger } from "../utils/logger.js";

// Connects Mongoose to either local MongoDB or MongoDB Atlas.
// Keeps connection logic simple and readable for beginners.
export async function connectDatabase(mongoUri) {
  // Never pass unsafe query objects by default in Mongoose queries.
  mongoose.set("strictQuery", true);

  await mongoose.connect(mongoUri, {
    autoIndex: true,
    serverSelectionTimeoutMS: 10000,
  });

  logger.info("Connected to MongoDB");
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
  logger.info("Disconnected from MongoDB");
}
