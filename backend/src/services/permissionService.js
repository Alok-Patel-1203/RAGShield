import { Document } from "../models/Document.js";

// ============================================================
// Express Authorization Service (Source of Truth)
// ============================================================
// Supports three primary classifications:
//   - public:     any authenticated user in the application
//   - department: owner, explicitly allowedUsers, OR members of doc.department
//   - private:    owner OR explicitly allowedUsers ONLY
//
// Legacy aliases ("internal" -> department, "confidential"/"restricted" -> private)
// are handled conservatively so older records never accidentally become public.
//
// CRITICAL SECURITY RULE:
// Administrator role does NOT automatically grant access to private or
// confidential document content. Least privilege applies to admins too.

const SCOPE_TTL_MS = 30_000; // 30-second short-lived authorization scope

export function normalizeClassification(classification) {
  if (classification === "public") return "public";
  if (classification === "department" || classification === "internal") return "department";
  return "private";
}

export function canUserAccessDocument(doc, user) {
  if (!doc || !user || doc.isDeleted) return false;

  const userId = user._id.toString();
  const isOwner = doc.ownerId.toString() === userId;
  if (isOwner) return true;

  const isExplicitlyAllowed = (doc.allowedUsers || []).some(
    (allowedId) => allowedId.toString() === userId
  );
  if (isExplicitlyAllowed) return true;

  const effectiveClass = normalizeClassification(doc.classification);
  if (effectiveClass === "public") {
    return true;
  }
  if (effectiveClass === "department") {
    return Boolean(user.department) && doc.department === user.department;
  }

  // Private / confidential / restricted: NEVER grant automatic admin bypass.
  return false;
}

/**
 * MongoDB query filter for listing documents visible to a user.
 * Note: Admins can review quarantine metadata via /api/admin/documents/quarantine,
 * not automatically read everyone's private document content.
 */
export function buildListDocumentsFilter(user) {
  return {
    isDeleted: false,
    $or: [
      { ownerId: user._id },
      { allowedUsers: user._id },
      { classification: "public" },
      {
        classification: { $in: ["department", "internal"] },
        department: user.department,
      },
    ],
  };
}

/**
 * MongoDB query filter for searchable, approved documents only.
 * Excludes deleted, pending, quarantined, review_required, and rejected docs.
 */
export function buildSearchableDocumentsFilter(user) {
  const accessFilter = buildListDocumentsFilter(user);
  return {
    isDeleted: false,
    processingStatus: "completed",
    securityStatus: "approved",
    $or: accessFilter.$or,
  };
}

/**
 * Computes a short-lived authorization scope from trusted MongoDB records.
 */
export async function getAuthorizedSearchableScope(user) {
  const docs = await Document.find(buildSearchableDocumentsFilter(user))
    .select("_id title version classification department ownerId allowedUsers updatedAt")
    .lean();

  const authorizedDocMap = new Map(docs.map((d) => [d._id.toString(), d]));
  const authorizedDocumentIds = Array.from(authorizedDocMap.keys());
  const authorizedDocumentVersions = {};
  for (const doc of docs) {
    authorizedDocumentVersions[doc._id.toString()] = doc.version;
  }

  const issuedAt = Date.now();
  return {
    authorizedDocs: docs,
    authorizedDocMap,
    authorizedDocumentIds,
    authorizedDocumentVersions,
    issuedAt,
    expiresAt: issuedAt + SCOPE_TTL_MS,
  };
}

/**
 * Re-validates permissions against LIVE MongoDB records right before returning
 * RAG results or citations to the user. Protects against concurrent revocation,
 * deletion, status change, or version bumps.
 */
export async function revalidateAuthorizedCitations(user, citations, scope) {
  if (!citations || citations.length === 0) {
    return { safeCitations: [], strippedCount: 0, scopeExpired: false };
  }

  if (scope?.expiresAt && Date.now() > scope.expiresAt) {
    return { safeCitations: [], strippedCount: citations.length, scopeExpired: true };
  }

  const candidateIds = Array.from(
    new Set(citations.map((c) => String(c.document_id || c.documentId || "")).filter(Boolean))
  );
  if (candidateIds.length === 0) {
    return { safeCitations: [], strippedCount: citations.length, scopeExpired: false };
  }

  const liveDocs = await Document.find({
    _id: { $in: candidateIds },
    isDeleted: false,
    processingStatus: "completed",
    securityStatus: "approved",
  })
    .select("_id title version classification department ownerId allowedUsers")
    .lean();

  const liveMap = new Map(liveDocs.map((d) => [d._id.toString(), d]));
  const safeCitations = [];
  let strippedCount = 0;

  for (const cit of citations) {
    const docId = String(cit.document_id || cit.documentId || "");
    const liveDoc = liveMap.get(docId);

    if (!liveDoc || !canUserAccessDocument(liveDoc, user)) {
      strippedCount += 1;
      continue;
    }

    const expectedVersion = scope?.authorizedDocumentVersions?.[docId];
    const returnedVersion = cit.document_version ?? cit.documentVersion;
    if (
      (expectedVersion !== undefined && liveDoc.version !== expectedVersion) ||
      (returnedVersion !== undefined && Number(returnedVersion) !== liveDoc.version)
    ) {
      strippedCount += 1;
      continue;
    }

    safeCitations.push({
      documentId: liveDoc._id,
      documentTitle: liveDoc.title,
      pageNumber: cit.page_number ?? cit.pageNumber ?? 1,
      snippet: String(cit.snippet || "").slice(0, 500),
    });
  }

  return { safeCitations, strippedCount, scopeExpired: false };
}
