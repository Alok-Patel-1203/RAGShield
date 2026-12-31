import { z } from "zod";
import { DOCUMENT_CLASSIFICATIONS } from "../models/Document.js";
import { USER_DEPARTMENTS, USER_ROLES } from "../models/User.js";

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

export const objectIdParamSchema = z
  .object({
    id: z.string().regex(objectIdRegex, "Invalid identifier format"),
  })
  .strict();

// Public registration schema:
// .strict() REJECTS extra fields like role, department, or isActive.
export const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
    email: z.string().trim().toLowerCase().email("Valid email is required").max(254),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password is too long"),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Valid email is required").max(254),
    password: z.string().min(1, "Password is required").max(128),
  })
  .strict();

export const adminUpdateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    role: z.enum(USER_ROLES).optional(),
    department: z.enum(USER_DEPARTMENTS).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one updatable field is required"
  );

export const documentUploadMetadataSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(200),
    classification: z.enum(DOCUMENT_CLASSIFICATIONS).default("private"),
  })
  .strict();

export const documentPermissionsUpdateSchema = z
  .object({
    classification: z.enum(DOCUMENT_CLASSIFICATIONS).optional(),
    allowedUsers: z
      .array(z.string().regex(objectIdRegex, "Invalid user ID in allowedUsers"))
      .max(100)
      .optional(),
  })
  .strict()
  .refine(
    (data) => data.classification !== undefined || data.allowedUsers !== undefined,
    "At least one permission field is required"
  );

export const chatRequestSchema = z
  .object({
    question: z.string().trim().min(1, "Question is required").max(4000),
    conversationId: z.string().regex(objectIdRegex, "Invalid conversation ID").optional(),
    topK: z.coerce.number().int().min(1).max(20).optional(),
  })
  .strict();

export const adminDocumentReviewSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "Review reason must be at least 3 characters")
      .max(500, "Review reason is too long"),
  })
  .strict();

export const APPROVED_EVALUATION_DATASETS = ["ragshield_core_v1"];

export const evaluationRunRequestSchema = z
  .object({
    datasetName: z.enum(APPROVED_EVALUATION_DATASETS),
    categories: z
      .array(z.string().trim().min(1).max(60))
      .min(1, "Select at least one category")
      .max(20)
      .default(["all"]),
  })
  .strict();
