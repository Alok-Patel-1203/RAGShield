import argon2 from "argon2";
import { z } from "zod";
import { env } from "../config/env.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { User, USER_DEPARTMENTS } from "../models/User.js";
import { logger } from "../utils/logger.js";

// One-time local CLI script to create the initial administrator account.
// Usage: npm run seed:admin (reads ADMIN_* values from backend/.env)
const adminEnvSchema = z.object({
  ADMIN_NAME: z.string().trim().min(2).max(100),
  ADMIN_EMAIL: z.string().trim().toLowerCase().email().max(254),
  ADMIN_PASSWORD: z.string().min(12, "ADMIN_PASSWORD must be at least 12 characters"),
  ADMIN_DEPARTMENT: z.enum(USER_DEPARTMENTS).default("security"),
});

async function createInitialAdmin() {
  const parsed = adminEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid admin seed configuration:\n${details}`);
  }

  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_DEPARTMENT } = parsed.data;

  await connectDatabase(env.MONGODB_URI);

  const existing = await User.findOne({ email: ADMIN_EMAIL });
  if (existing) {
    logger.info("Admin account already exists; no changes made", {
      email: ADMIN_EMAIL,
    });
    return;
  }

  const passwordHash = await argon2.hash(ADMIN_PASSWORD, {
    type: argon2.argon2id,
  });

  await User.create({
    name: ADMIN_NAME,
    email: ADMIN_EMAIL,
    passwordHash,
    role: "admin",
    department: ADMIN_DEPARTMENT,
    isActive: true,
  });

  logger.info("Initial administrator account created", {
    email: ADMIN_EMAIL,
    role: "admin",
    department: ADMIN_DEPARTMENT,
  });
}

createInitialAdmin()
  .catch((err) => {
    logger.error("Failed to create initial admin", { reason: err.message });
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
