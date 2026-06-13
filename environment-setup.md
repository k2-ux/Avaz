# Environment Variables Setup

This project uses [`react-native-config`](https://github.com/luggit/react-native-config) to manage environment-specific configuration (AWS keys, Cognito IDs, S3 bucket names) without committing secrets to the repository.

---

## How It Works

### 1. The `.env` File (never committed)

All secrets live in a single `.env` file at the root of the project. This file is listed in `.gitignore` and will never appear in version history.

```
AWS_REGION=ap-south-1
COGNITO_USER_POOL_ID=ap-south-1_XXXXXXXXX
COGNITO_USER_POOL_CLIENT_ID=XXXXXXXXXXXXXXXXXXXXXXXXXX
COGNITO_IDENTITY_POOL_ID=ap-south-1:XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX
S3_BUCKET=your-bucket-name
S3_REGION=ap-south-1
```

### 2. The `.env.example` File (committed)

A committed template with all the required keys but no values. New developers copy this and fill in their own credentials.

```bash
cp .env.example .env
# Then fill in the values in .env
```

### 3. TypeScript Types (`src/types/env.d.ts`)

A declaration file gives full type-safety when accessing `Config.*` values anywhere in the codebase. If you add a new key to `.env`, add a matching entry here.

```typescript
declare module 'react-native-config' {
  interface NativeConfig {
    AWS_REGION: string;
    COGNITO_USER_POOL_ID: string;
    // ...
  }
  const Config: NativeConfig;
  export default Config;
}
```

### 4. Android Build (`android/app/build.gradle`)

`react-native-config` ships a Gradle plugin that reads `.env` at build time and injects each key as a build config field, making them accessible natively and in JS via the bridge.

```gradle
apply from: project(':react-native-config').projectDir.getPath() + "/dotenv.gradle"
```

This line runs before the Android build starts. The `.env` file is read from the project root, and every key becomes a `BuildConfig` constant (e.g., `BuildConfig.S3_BUCKET`) on the native side and a `Config.S3_BUCKET` value on the JS side.

### 5. Usage in Code

Import `Config` and use it exactly like any typed object:

```typescript
import Config from 'react-native-config';

// src/services/amplify.ts
Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: Config.COGNITO_USER_POOL_ID,
      userPoolClientId: Config.COGNITO_USER_POOL_CLIENT_ID,
      identityPoolId: Config.COGNITO_IDENTITY_POOL_ID,
    },
  },
  Storage: {
    S3: {
      bucket: Config.S3_BUCKET,
      region: Config.S3_REGION,
    },
  },
});

// src/services/s3Service.ts
const s3 = new S3Client({
  region: Config.AWS_REGION,
  credentials: { ... },
});

const command = new PutObjectCommand({
  Bucket: Config.S3_BUCKET,
  ...
});
```

---

## Files at a Glance

| File | Committed | Purpose |
|---|---|---|
| `.env` | No | Your local secrets — never push this |
| `.env.example` | Yes | Template showing required keys with no values |
| `.env.local` | No | Optional personal overrides (also gitignored) |
| `src/types/env.d.ts` | Yes | TypeScript types for all Config keys |
| `android/app/build.gradle` | Yes | Loads `.env` into the Android build via Gradle |

---

## Getting Started (new developer)

```bash
# 1. Clone the repo
git clone https://github.com/k2-ux/Avaz.git
cd Avaz

# 2. Install dependencies
npm install

# 3. Set up your environment
cp .env.example .env
# Open .env and fill in your AWS Cognito and S3 values

# 4. Run on Android
npm run android
```

> You can get the required values from the AWS Console:
> - **Cognito User Pool ID / Client ID** → AWS Console → Cognito → User Pools
> - **Identity Pool ID** → AWS Console → Cognito → Identity Pools
> - **S3 Bucket / Region** → AWS Console → S3

---

## Adding a New Environment Variable

1. Add the key + value to your local `.env`
2. Add the key (no value) to `.env.example`
3. Add the key to `src/types/env.d.ts` under `NativeConfig`
4. Use `Config.YOUR_KEY` in code — TypeScript will validate it

---

## Important Notes

- **Values are embedded at build time.** If you change `.env`, you must rebuild the app (`npm run android`) — a Metro reload is not enough.
- **These values are not truly secret inside the APK.** Anyone who decompiles the APK can extract them. The goal is to keep secrets out of the git repository, not out of the binary. For truly sensitive keys, use a backend proxy.
- **Never commit `.env`.** The `.gitignore` rule covers it, but double-check with `git status` before pushing.
