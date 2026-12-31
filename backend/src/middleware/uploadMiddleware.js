import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";
import { AppError } from "../utils/appError.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Store uploads OUTSIDE any public/static directory.
export const UPLOAD_ROOT = path.resolve(__dirname, "../../storage/uploads");
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

const ALLOWED_EXTENSIONS = new Set([".pdf", ".txt"]);
const ALLOWED_MIME_TYPES = new Set(["application/pdf", "text/plain"]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
    cb(null, UPLOAD_ROOT);
  },
  filename: (_req, file, cb) => {
    // Always generate a server-controlled UUID filename — NEVER trust file.originalname.
    const ext = path.extname(file.originalname || "").toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : "";
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return cb(new AppError(400, "Only PDF and TXT files are allowed", "INVALID_FILE_TYPE"));
  }
  cb(null, true);
};

export const uploadSingleDocument = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter,
}).single("file");

/**
 * Wraps Multer so size/type errors return clean 400/413 JSON responses.
 */
export function handleDocumentUpload(req, res, next) {
  uploadSingleDocument(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return next(new AppError(413, "File exceeds the 5 MB upload limit", "FILE_TOO_LARGE"));
      }
      return next(new AppError(400, "Invalid file upload request", "UPLOAD_ERROR"));
    }
    return next(err);
  });
}

/**
 * Verifies the uploaded file stays inside UPLOAD_ROOT (prevents path traversal)
 * and checks actual file magic bytes / UTF-8 content.
 */
export function validateStoredFileContent(filePath, mimeType) {
  const resolved = path.resolve(filePath);
  const rootPrefix = `${path.resolve(UPLOAD_ROOT)}${path.sep}`;
  if (!resolved.startsWith(rootPrefix)) {
    throw new AppError(400, "Invalid storage path", "INVALID_PATH");
  }

  const buffer = fs.readFileSync(resolved);
  if (!buffer.length) {
    throw new AppError(400, "Uploaded file is empty", "EMPTY_FILE");
  }

  if (mimeType === "application/pdf") {
    const header = buffer.subarray(0, 5).toString("ascii");
    if (header !== "%PDF-") {
      throw new AppError(400, "File content is not a valid PDF", "INVALID_PDF_CONTENT");
    }
    return { buffer, fileType: "pdf" };
  }

  // Plain text validation: reject binary files containing null bytes.
  if (buffer.includes(0)) {
    throw new AppError(400, "TXT file contains invalid binary data", "INVALID_TXT_CONTENT");
  }
  const text = buffer.toString("utf8").trim();
  if (!text) {
    throw new AppError(400, "TXT file is empty", "EMPTY_FILE");
  }
  return { buffer, fileType: "txt" };
}

export function removeStoredFileSafely(filePath) {
  if (!filePath) return;
  try {
    const resolved = path.resolve(filePath);
    const rootPrefix = `${path.resolve(UPLOAD_ROOT)}${path.sep}`;
    if (resolved.startsWith(rootPrefix) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Best-effort cleanup
  }
}
