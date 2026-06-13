declare module 'react-native-config' {
  interface NativeConfig {
    AWS_REGION: string;
    COGNITO_USER_POOL_ID: string;
    COGNITO_USER_POOL_CLIENT_ID: string;
    COGNITO_IDENTITY_POOL_ID: string;
    S3_BUCKET: string;
    S3_REGION: string;
  }

  const Config: NativeConfig;
  export default Config;
}
