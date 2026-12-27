const { S3Client } = require('@aws-sdk/client-s3');

function getStorageConfig() {
  const { S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  if (!S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
    throw new Error('Object storage is not configured. Set S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY.');
  }
  if (process.env.NODE_ENV === 'production' && S3_ENDPOINT && !S3_ENDPOINT.startsWith('https://')) {
    throw new Error('S3_ENDPOINT must use HTTPS in production.');
  }
  return { bucket: S3_BUCKET, region: S3_REGION || 'auto', endpoint: S3_ENDPOINT || undefined };
}

function createStorageClient() {
  const config = getStorageConfig();
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY }
  });
}

module.exports = { getStorageConfig, createStorageClient };
