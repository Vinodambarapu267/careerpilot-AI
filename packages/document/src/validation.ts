import { createHash } from "node:crypto";
import JSZip from "jszip";

export const ALLOWED_RESUME_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export interface FileValidationResult {
  valid: boolean;
  detectedMime?: string;
  extension?: string;
  checksumSha256: string;
  sizeBytes: number;
  error?: string;
}

function hasPdfMagicBytes(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

function hasZipMagicBytes(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
    (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08)
  );
}

export async function validateUploadedResume(
  buffer: Buffer,
  declaredFilename: string,
  maxSizeMb = 10
): Promise<FileValidationResult> {
  const checksumSha256 = createHash("sha256").update(buffer).digest("hex");
  const sizeBytes = buffer.length;
  const maxBytes = maxSizeMb * 1024 * 1024;

  if (sizeBytes === 0) {
    return { valid: false, checksumSha256, sizeBytes, error: "Uploaded file is empty." };
  }
  if (sizeBytes > maxBytes) {
    return {
      valid: false,
      checksumSha256,
      sizeBytes,
      error: `File exceeds maximum allowed size of ${maxSizeMb} MB.`,
    };
  }

  const lowerName = declaredFilename.toLowerCase();

  if (lowerName.endsWith(".pdf")) {
    if (!hasPdfMagicBytes(buffer)) {
      return {
        valid: false,
        checksumSha256,
        sizeBytes,
        error: "File signature does not match a valid PDF document.",
      };
    }
    return {
      valid: true,
      detectedMime: "application/pdf",
      extension: "pdf",
      checksumSha256,
      sizeBytes,
    };
  }

  if (lowerName.endsWith(".docx")) {
    if (!hasZipMagicBytes(buffer)) {
      return {
        valid: false,
        checksumSha256,
        sizeBytes,
        error: "File signature does not match a valid DOCX (OOXML ZIP) package.",
      };
    }

    try {
      const zip = await JSZip.loadAsync(buffer);
      if (!zip.file("word/document.xml") || !zip.file("[Content_Types].xml")) {
        return {
          valid: false,
          checksumSha256,
          sizeBytes,
          error: "ZIP archive is missing required OOXML parts (word/document.xml).",
        };
      }
      return {
        valid: true,
        detectedMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        extension: "docx",
        checksumSha256,
        sizeBytes,
      };
    } catch {
      return {
        valid: false,
        checksumSha256,
        sizeBytes,
        error: "Corrupted or invalid DOCX archive.",
      };
    }
  }

  return {
    valid: false,
    checksumSha256,
    sizeBytes,
    error: "Unsupported file extension. Only .docx and .pdf are allowed.",
  };
}
