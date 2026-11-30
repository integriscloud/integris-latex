import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'node:stream';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ApiConfig } from '../config/api-config.js';

/**
 * Private object storage (MinIO) reached with the API's own access key. Nothing stored here is
 * ever served directly to a browser: user content goes out through the files subdomain later.
 */
@Injectable()
export class StorageService implements OnModuleDestroy {
  private readonly s3: S3Client;

  constructor(config: ApiConfig) {
    const { env } = config;
    this.s3 = new S3Client({
      endpoint: env.MINIO_ENDPOINT,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.MINIO_API_ACCESS_KEY,
        secretAccessKey: env.MINIO_API_SECRET_KEY,
      },
    });
  }

  async put(bucket: string, key: string, body: Uint8Array): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: 'application/octet-stream',
      }),
    );
  }

  /** Copies an object inside the bucket, without going through the API. */
  async copy(bucket: string, from: string, to: string): Promise<void> {
    await this.s3.send(
      new CopyObjectCommand({ Bucket: bucket, Key: to, CopySource: `${bucket}/${from}` }),
    );
  }

  async exists(bucket: string, key: string): Promise<boolean> {
    try {
      await this.s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return true;
    } catch (error) {
      if (error instanceof NotFound || error instanceof NoSuchKey) return false;
      throw error;
    }
  }

  /**
   * Whether an object exists, by listing its exact key: for the buckets the API key may list but
   * not read (compile-cache).
   */
  async listed(bucket: string, key: string): Promise<boolean> {
    const page = await this.s3.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: key, MaxKeys: 1 }),
    );
    return (page.Contents ?? []).some((object) => object.Key === key);
  }

  async get(bucket: string, key: string): Promise<Uint8Array> {
    const result = await this.s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!result.Body) throw new Error(`Empty object ${bucket}/${key}`);
    return result.Body.transformToByteArray();
  }

  /**
   * Presigned GET URL of one object, valid `seconds`: how a compilation worker reads a project
   * file without any right on the bucket (docs/spec.md, "Réseau et pare-feu").
   */
  presignGet(bucket: string, key: string, seconds: number): Promise<string> {
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: bucket, Key: key }), {
      expiresIn: seconds,
    });
  }

  /** An object as a stream with its size and encoding, or null when it does not exist. */
  async open(
    bucket: string,
    key: string,
  ): Promise<{ body: Readable; size: number; encoding: string | undefined } | null> {
    try {
      const result = await this.s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (!result.Body) return null;
      return {
        body: result.Body as Readable,
        size: result.ContentLength ?? 0,
        encoding: result.ContentEncoding,
      };
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  async deleteKeys(bucket: string, keys: string[]): Promise<void> {
    // DeleteObjects accepts at most 1000 keys per call.
    for (let start = 0; start < keys.length; start += 1000) {
      const batch = keys.slice(start, start + 1000);
      await this.s3.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    }
  }

  async deletePrefix(bucket: string, prefix: string): Promise<void> {
    let token: string | undefined;
    do {
      const page = await this.s3.send(
        new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
      );
      const keys = (page.Contents ?? []).flatMap((object) => (object.Key ? [object.Key] : []));
      if (keys.length) await this.deleteKeys(bucket, keys);
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
  }

  /** Keys of the objects under a prefix. */
  async listKeys(bucket: string, prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const page = await this.s3.send(
        new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
      );
      for (const object of page.Contents ?? []) if (object.Key) keys.push(object.Key);
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return keys;
  }

  /** Deletes the objects of a prefix last written before `before`. */
  async deleteOlderThan(bucket: string, prefix: string, before: Date): Promise<number> {
    let token: string | undefined;
    let deleted = 0;
    do {
      const page = await this.s3.send(
        new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
      );
      const keys = (page.Contents ?? []).flatMap((object) =>
        object.Key && object.LastModified && object.LastModified < before ? [object.Key] : [],
      );
      if (keys.length) await this.deleteKeys(bucket, keys);
      deleted += keys.length;
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return deleted;
  }

  onModuleDestroy(): void {
    this.s3.destroy();
  }
}
