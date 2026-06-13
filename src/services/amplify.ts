import { Amplify } from 'aws-amplify';
import Config from 'react-native-config';

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: Config.COGNITO_USER_POOL_ID,
      userPoolClientId: Config.COGNITO_USER_POOL_CLIENT_ID,
      identityPoolId: Config.COGNITO_IDENTITY_POOL_ID,
      loginWith: {
        email: true,
      },
    },
  },
  Storage: {
    S3: {
      bucket: Config.S3_BUCKET,
      region: Config.S3_REGION,
    },
  },
});
