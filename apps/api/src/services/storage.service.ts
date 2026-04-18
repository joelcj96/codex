/**
 * Storage Service
 * ===============
 * Handles file uploads for lesson content (video, audio, quiz assets).
 *
 * Strategy (mirrors email.service.ts pattern):
 *   - In development/test: logs the upload details to the console instead of
 *     actually uploading. This avoids needing real AWS/R2 credentials during
 *     development and keeps tests fast.
 *   - In production: uploads the file to AWS S3 or Cloudflare R2 using the
 *     AWS SDK v3. The bucket and region are read from environment variables.
 *
 * File size limit:
 *   Individual lesson files may be up to 500 MB (LESSON_FILE_MAX_BYTES, Req 2.5).
 *   This limit is enforced at the multer layer in the route handler, not here.
 *
 * Returned URL format:
 *   In production: `https://<bucket>.<endpoint>/<key>`
 *   In development: a placeholder URL that includes the original filename.
 *
 * Environment variables required in production (Req 11.6):
 *   AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY — S3 credentials
 *   AWS_REGION                               — AWS region (defaults to us-east-1)
 *   S3_BUCKET_NAME                           — Target bucket name
 *   S3_ENDPOINT                              — Optional custom endpoint (for R2)
 *
 * Compatibility aliases supported for deployment convenience:
 *   AWS_S3_BUCKET                            — Legacy alias for S3_BUCKET_NAME
 *   R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET
 */

import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Describes a file to be uploaded to object storage.
 * Populated from the multer file object in the route handler.
 */
export interface UploadInput {
  /** Original filename from the client (used to derive the storage key) */
  originalName: string;
  /** MIME type of the file (e.g. "video/mp4", "audio/mpeg") */
  mimeType: string;
  /** Raw file buffer — the full file content in memory */
  buffer: Buffer;
  /** File size in bytes */
  size: number;
}

/**
 * Result returned after a successful upload.
 */
export interface UploadResult {
  /** Public URL to access the uploaded file */
  url: string;
  /** Storage key / path within the bucket */
  key: string;
}

interface StorageConfig {
  region: string;
  bucket: string | undefined;
  endpoint: string | undefined;
  accessKeyId: string | undefined;
  secretAccessKey: string | undefined;
}

// ---------------------------------------------------------------------------
// Key generation helper
// ---------------------------------------------------------------------------

/**
 * Generates a unique storage key for a lesson file.
 * Format: `lessons/<courseId>/<timestamp>-<sanitizedFilename>`
 *
 * The timestamp prefix ensures keys are unique even if the same filename is
 * uploaded multiple times. The filename is sanitized to remove characters
 * that are invalid in S3 keys.
 *
 * @param courseId     - The course this lesson belongs to
 * @param originalName - The original filename from the client
 * @returns A unique S3/R2 object key
 */
function generateStorageKey(courseId: string, originalName: string): string {
  // Sanitize filename: replace spaces and special chars with hyphens
  const sanitized = originalName
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]/g, '-')
    .replace(/-+/g, '-'); // Collapse multiple hyphens

  const timestamp = Date.now();
  return `lessons/${courseId}/${timestamp}-${sanitized}`;
}

function getStorageConfig(): StorageConfig {
  const endpoint =
    process.env['S3_ENDPOINT'] ??
    (process.env['R2_ACCOUNT_ID']
      ? `https://${process.env['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com`
      : undefined);

  return {
    region: process.env['AWS_REGION'] ?? (endpoint ? 'auto' : 'us-east-1'),
    bucket:
      process.env['S3_BUCKET_NAME'] ??
      process.env['AWS_S3_BUCKET'] ??
      process.env['R2_BUCKET'],
    endpoint,
    accessKeyId: process.env['AWS_ACCESS_KEY_ID'] ?? process.env['R2_ACCESS_KEY_ID'],
    secretAccessKey:
      process.env['AWS_SECRET_ACCESS_KEY'] ?? process.env['R2_SECRET_ACCESS_KEY'],
  };
}

function buildStorageClientConfig(config: StorageConfig): Record<string, unknown> {
  const clientConfig: Record<string, unknown> = { region: config.region };

  if (config.endpoint) {
    clientConfig['endpoint'] = config.endpoint;
    clientConfig['forcePathStyle'] = true;
  }

  if (config.accessKeyId && config.secretAccessKey) {
    clientConfig['credentials'] = {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    };
  }

  return clientConfig;
}

// ---------------------------------------------------------------------------
// Core upload function
// ---------------------------------------------------------------------------

/**
 * Uploads a lesson file to object storage (S3 or Cloudflare R2).
 *
 * In development/test: logs the upload and returns a placeholder URL.
 * In production: uploads via AWS SDK PutObjectCommand and returns the public URL.
 *
 * @param courseId - The course ID (used to namespace the storage key)
 * @param file     - The file to upload
 * @returns UploadResult with the public URL and storage key
 */
export async function uploadLessonFile(
  courseId: string,
  file: UploadInput,
): Promise<UploadResult> {
  const env = process.env['NODE_ENV'] ?? 'development';
  const key = generateStorageKey(courseId, file.originalName);

  if (env !== 'production') {
    // Development/test: log the upload details instead of actually uploading.
    // This allows the full lesson creation flow to be tested without real S3/R2.
    logger.info('📦 [STORAGE STUB] Would upload file to S3/R2:', {
      courseId,
      key,
      originalName: file.originalName,
      mimeType: file.mimeType,
      sizeBytes: file.size,
      sizeMB: (file.size / (1024 * 1024)).toFixed(2),
    });

    // Return a placeholder URL that includes the key for traceability
    const placeholderUrl = `https://storage.example.com/${key}`;
    return { url: placeholderUrl, key };
  }

  // Production: upload via AWS SDK v3.
  // We dynamically import the SDK to avoid loading it in dev/test environments
  // (mirrors the nodemailer pattern in email.service.ts).
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3' as any) as any;

    const config = getStorageConfig();

    if (!config.bucket) {
      throw new Error('S3_BUCKET_NAME environment variable is not set');
    }

    const s3 = new S3Client(buildStorageClientConfig(config));

    // Upload the file buffer to S3/R2
    await s3.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimeType,
        ContentLength: file.size,
      }),
    );

    // Build the public URL
    const baseUrl = config.endpoint
      ? `${config.endpoint}/${config.bucket}`
      : `https://${config.bucket}.s3.${config.region}.amazonaws.com`;

    const url = `${baseUrl}/${key}`;

    logger.info('File uploaded to object storage', {
      courseId,
      key,
      url,
      sizeBytes: file.size,
    });

    return { url, key };
  } catch (err) {
    // Log the error with full context for debugging
    logger.error('Failed to upload file to object storage', {
      courseId,
      key,
      originalName: file.originalName,
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

/**
 * Deletes a file from object storage by its key.
 *
 * In development/test: logs the deletion and returns immediately.
 * In production: sends a DeleteObjectCommand to S3/R2.
 *
 * Used when a lesson is deleted to clean up orphaned files.
 *
 * @param key - The storage key returned by uploadLessonFile
 */
export async function deleteLessonFile(key: string): Promise<void> {
  const env = process.env['NODE_ENV'] ?? 'development';

  if (env !== 'production') {
    logger.info('📦 [STORAGE STUB] Would delete file from S3/R2:', { key });
    return;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { S3Client, DeleteObjectCommand } = await import('@aws-sdk/client-s3' as any) as any;

    const config = getStorageConfig();

    if (!config.bucket) {
      throw new Error('S3_BUCKET_NAME environment variable is not set');
    }

    const s3 = new S3Client(buildStorageClientConfig(config));

    await s3.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));

    logger.info('File deleted from object storage', { key });
  } catch (err) {
    // Log but don't throw — a failed delete should not block the lesson deletion
    logger.error('Failed to delete file from object storage', {
      key,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
