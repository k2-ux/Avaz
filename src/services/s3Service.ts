import { S3Client, PutObjectCommand, CopyObjectCommand } from '@aws-sdk/client-s3';
import { fetchAuthSession } from 'aws-amplify/auth';
import { Buffer } from 'buffer';
import { getUrl } from 'aws-amplify/storage';
import Config from 'react-native-config';

export async function uploadAudio(buffer: Buffer, filename: string, title = '') {
  console.log('Getting AWS session...');

  const session = await fetchAuthSession();

  if (!session.credentials || !session.identityId) {
    throw new Error('No AWS credentials');
  }

  const { accessKeyId, secretAccessKey, sessionToken } = session.credentials;

  const identityId = session.identityId;

  console.log('Identity ID:', identityId);

  const s3 = new S3Client({
    region: Config.AWS_REGION,
    credentials: {
      accessKeyId,
      secretAccessKey,
      sessionToken,
    },
  });

  const key = `users/${identityId}/${filename}`;

  console.log('Uploading to S3 key:', key);

  const command = new PutObjectCommand({
    Bucket: Config.S3_BUCKET,
    Key: key,
    Body: buffer,
    ContentType: 'audio/m4a',
    Metadata: { title },
  });

  await s3.send(command);

  console.log('Upload success');

  return key;
}

async function makeS3Client() {
  const session = await fetchAuthSession();
  if (!session.credentials) throw new Error('No AWS credentials');
  const { accessKeyId, secretAccessKey, sessionToken } = session.credentials;
  return new S3Client({
    region: Config.AWS_REGION,
    credentials: { accessKeyId, secretAccessKey, sessionToken },
  });
}

export async function updateAudioTitle(key: string, title: string) {
  const s3 = await makeS3Client();
  const command = new CopyObjectCommand({
    Bucket: Config.S3_BUCKET,
    Key: key,
    CopySource: `${Config.S3_BUCKET}/${key}`,
    Metadata: { title },
    MetadataDirective: 'REPLACE',
    ContentType: 'audio/m4a',
  });
  await s3.send(command);
  console.log('S3 metadata updated for key:', key);
}

export async function getS3Url(key: string) {
  const result = await getUrl({
    path: key,
  });

  return result.url.toString();
}
