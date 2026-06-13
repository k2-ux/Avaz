# Avaz — Voice Diary

A cloud-synced voice diary for Android and iOS. Built to demonstrate production-grade mobile architecture: offline-first local persistence, AWS Cognito authentication, S3 file upload with per-user IAM scoping, real-time sync state, and a fully typed Zustand state layer.

---

## Technical Highlights

- **Offline-first** — recordings are saved locally the moment you stop speaking, with no network dependency. Entries queue for upload and sync automatically when connectivity is restored.
- **AWS Amplify + Cognito** — full auth lifecycle (sign-up, login, session restore, logout) via Cognito User Pool. Temporary IAM credentials from the Identity Pool scope each user's S3 access to their own prefix.
- **S3 audio upload with metadata** — audio files upload as binary via `@aws-sdk/client-s3` `PutObjectCommand`. Entry titles are stored as S3 object metadata (`x-amz-meta-title`) and updated in-place via `CopyObjectCommand` when renamed — no re-upload needed.
- **MMKV local persistence** — entry metadata is serialised to a single MMKV key (`"entries"`) for sub-millisecond reads on the JS thread. Audio files live in `DocumentDirectoryPath` as `.m4a` files, cleaned up after successful sync.
- **Sync state machine** — a dedicated `syncStore` drives the UI: `idle → syncing → idle | error`. Includes a concurrency guard (skips if already syncing), per-entry failure isolation, and a `lastSyncedAt` timestamp.
- **Network-aware auto-sync** — `@react-native-community/netinfo` watches connectivity. When the device transitions from offline to online, `syncEntries()` fires automatically.
- **Typed throughout** — zero `any` in store or service layers. Auth state uses `AuthUser` from `aws-amplify/auth`. Cognito error codes are mapped to user-readable messages in the auth screens.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         SCREENS                             │
│  Login  Signup  Home  Record  Preview                       │
└────────────────────┬────────────────────────────────────────┘
                     │ subscribe / dispatch
                     ▼
┌─────────────────────────────────────────────────────────────┐
│                    ZUSTAND STORES                           │
│  authStore · entryStore · syncStore · recordingStore        │
│                                      · playerStore          │
└────┬──────────────┬──────────────────┬──────────────────────┘
     │              │                  │
     ▼              ▼                  ▼
┌─────────┐  ┌───────────┐  ┌───────────────────────────────┐
│  Auth   │  │   Local   │  │          Cloud Sync            │
│ Service │  │ Persist.  │  │  syncService · s3Service       │
│Cognito  │  │MMKV + RNFS│  │  AWS S3 · Amplify Auth        │
└─────────┘  └───────────┘  └───────────────────────────────┘
```

**Data lifecycle:**
1. Record → `.m4a` file written to `DocumentDirectoryPath` via RNFS
2. Save → entry metadata (`synced: false`) persisted to MMKV
3. Sync → file read as base64, uploaded to `s3://{bucket}/users/{identityId}/{entryId}.m4a`, local file deleted, MMKV updated (`synced: true`, `audioUrl: s3Key`)
4. Play (synced) → Amplify generates a signed URL → native player streams from S3
5. Rename → MMKV updated immediately; if synced, `CopyObjectCommand` updates `x-amz-meta-title` in the background

---

## Key Architectural Decisions

### 1. Offline-first with optimistic local writes
Entries are written to MMKV and rendered in the UI before any network activity begins. The sync layer is fully decoupled — it reads from MMKV independently and never blocks user interactions.

### 2. Sync state machine (`syncStore`)
Rather than inferring sync status from entry fields, a dedicated store owns the sync lifecycle. `begin(pendingCount)` → per-entry upload → `complete(failedCount)`. The UI subscribes to a single source of truth for sync status, pending count, failure count, and last-synced timestamp.

### 3. Concurrency guard
`syncEntries()` checks `syncStore.status === 'syncing'` before doing any work. Multiple callers (App.tsx on startup, authStore on login, NetInfo on reconnect) can call `syncEntries()` without triggering parallel uploads or MMKV race conditions.

### 4. Per-user S3 isolation via Identity Pool
The Cognito Identity Pool issues temporary AWS credentials scoped to the caller's `identityId`. S3 objects are written to `users/{identityId}/` — no additional server-side logic needed to enforce data isolation between users.

### 5. S3 object metadata for titles
Audio file identity is the immutable `entryId`. The human-readable title is stored as S3 object metadata (`x-amz-meta-title`). Renaming issues a `CopyObjectCommand` with `MetadataDirective: REPLACE` — same S3 key, no file re-upload, no duplication.

### 6. Cross-store reset on logout
`authStore.logout()` resets `entryStore`, `playerStore`, `recordingStore`, and `syncStore` via `require()` to avoid circular import chains. No entry or playback state leaks between user sessions.

### 7. Entry store rehydration after sync
After `syncService` writes updated entries to MMKV, it immediately calls `useEntryStore.getState().loadEntries()`. The HomeScreen reflects `synced: true` without requiring a navigation event or manual refresh.

---

## Tech Stack

| Concern | Library | Version |
|---|---|---|
| Framework | React Native | 0.84.0 |
| Language | TypeScript | 5.8.3 |
| State | Zustand | 5.0.11 |
| Navigation | React Navigation Native Stack | 7 |
| Authentication | AWS Amplify + Cognito | 6.16.2 |
| Cloud Storage | AWS SDK S3 Client | 3.1005.0 |
| Local Metadata | react-native-mmkv | 3.3.3 |
| Local Files | react-native-fs | 2.18.0 |
| Audio | react-native-nitro-sound (Nitro Modules) | 0.2.9 |
| Animations | React Native Reanimated | 4.2.0 |
| Network State | @react-native-community/netinfo | 12.0.1 |
| Env Config | react-native-config | 1.6.1 |
| Gestures | React Native Gesture Handler | 2.29.1 |

---

## AWS Resources

| Resource | Purpose |
|---|---|
| Cognito User Pool | User identity — email/password auth |
| Cognito Identity Pool | Issues temporary IAM credentials post-login |
| S3 Bucket | Stores audio files at `users/{identityId}/{entryId}.m4a` |

IAM policy on the Identity Pool's authenticated role allows `s3:PutObject`, `s3:GetObject`, and `s3:CopyObject` scoped to `users/${cognito-identity.amazonaws.com:sub}/*` only.

---

## Setup

1. **Clone and install**
   ```bash
   npm install
   ```

2. **Create your `.env` file** (see `.env.example` for all required keys)
   ```bash
   cp .env.example .env
   ```

3. **Run on Android**
   ```bash
   npx react-native run-android
   ```

Environment variables are injected at build time via `react-native-config` and the `dotenv.gradle` plugin — never committed to source control.

---

## Project Structure

```
src/
├── models/          Entry type definition
├── navigation/      AppNavigator — auth vs app stack switching
├── screens/         Login · Signup · Home · Record · Preview
├── services/        amplify · authService · audioService
│                    storageService · syncService · s3Service
├── store/           authStore · entryStore · syncStore
│                    recordingStore · playerStore
├── types/           react-native-config type declarations
└── utils/           time formatting helpers
```
