# Avaz — Architecture & Flow Document

---

## 1. Executive Summary

**What this app does:**
Avaz is a cloud-synced voice diary for Android and iOS. Users record audio entries on-device, which are persisted locally the instant recording stops. When the user is authenticated and connected to the internet, the app automatically uploads all unsynced recordings to a private AWS S3 bucket scoped to that user's Cognito identity. Playback works both locally (before sync, from the device file) and via signed streaming URLs from S3 (after sync). The design is strictly offline-first: no internet connection is required to record, and recordings are never lost — they queue for upload until connectivity is restored and sync automatically when it is.

**Tech Stack:**

| Layer | Technology |
|---|---|
| **Framework** | React Native 0.84.0, React 19.2.3 |
| **Language** | TypeScript 5.8.3 |
| **State Management** | Zustand 5.0.11 |
| **Navigation** | React Navigation 7 (Native Stack) |
| **Authentication** | AWS Cognito (via AWS Amplify 6.16.2) |
| **Cloud Storage** | AWS S3 (via `@aws-sdk/client-s3` 3.1005.0) |
| **Local Metadata** | react-native-mmkv 3.3.3 |
| **Local Files** | react-native-fs 2.18.0 |
| **Audio Engine** | react-native-nitro-sound 0.2.9 (via Nitro Modules) |
| **Animations** | React Native Reanimated 4.2.0 |
| **Network State** | @react-native-community/netinfo 12.0.1 |
| **Env Config** | react-native-config 1.6.1 |
| **Gestures** | React Native Gesture Handler 2.29.1 |

---

## 2. High-Level Data Flow

```
┌──────────────────────────────────────────────────────────────┐
│                        USER ACTION                           │
└──────────────────────────┬───────────────────────────────────┘
                           │
                           ▼
┌──────────────────────────────────────────────────────────────┐
│              REACT NATIVE UI (Screens)                       │
│  Login · Signup · Home · Record · Preview                    │
└──────────────────────────┬───────────────────────────────────┘
                           │ subscribe / dispatch
                           ▼
┌──────────────────────────────────────────────────────────────┐
│                   ZUSTAND STORES                             │
│  authStore · entryStore · syncStore                          │
│  recordingStore · playerStore                                │
└────┬─────────────────────┬────────────────────────┬──────────┘
     │                     │                        │
     ▼                     ▼                        ▼
┌─────────┐     ┌──────────────────┐     ┌──────────────────────┐
│  Auth   │     │ Local Persistence│     │    Cloud Sync        │
│ Service │     │ MMKV (metadata)  │     │  syncService         │
│(Cognito)│     │ RNFS (audio files│     │  s3Service           │
└────┬────┘     └──────────────────┘     └──────────┬───────────┘
     │                                              │
     ▼                                              ▼
┌──────────┐                             ┌──────────────────────┐
│  AWS     │                             │     AWS S3 Bucket    │
│ Cognito  │                             │ users/{identityId}/  │
│User Pool │                             │   {entryId}.m4a      │
│Identity  │                             │ Metadata: title      │
│  Pool    │                             └──────────────────────┘
└──────────┘
```

**Step-by-step request lifecycle (Record → Save → Sync → Play):**

1. User taps the FAB (+) on `HomeScreen` → navigates to `RecordScreen`.
2. `RecordScreen` calls `recordingStore.startRecording()`.
3. `recordingStore` checks for an orphaned previous recording file (`audioPath`), deletes it if found, requests `RECORD_AUDIO` permission, then calls `audioService.startRecording(filePath)`.
4. `audioService` invokes the native `react-native-nitro-sound` recorder; progress events fire back to the store updating `recordingTime`. Auto-stop fires if `currentPosition >= 180000` ms (3 minutes).
5. User stops → `recordingStore.stopRecording()` → returns the local `.m4a` path.
6. App navigates to `PreviewScreen`. User previews via `playerStore.startPlayback(localPath)`.
7. User saves → `entryStore.addEntry({ synced: false, audioPath, title: "Voice Memo N" })`.
8. `storageService.addEntry()` prepends the entry to MMKV's `"entries"` JSON array.
9. On the next app launch, login, or network reconnect, `syncService.syncEntries()` fires.
10. `syncService` checks `syncStore.status` — if `'syncing'`, aborts immediately (concurrency guard). Otherwise: reads MMKV entries, filters `synced === false`, calls `waitForCredentials()` (retry loop, max 10 attempts × 1s), then for each entry: reads file via RNFS, converts to Buffer, uploads via `PutObjectCommand` with `Metadata: { title }`, marks entry `synced: true`, deletes local file.
11. After the loop, MMKV is saved and `useEntryStore.getState().loadEntries()` rehydrates the Zustand entry store — the UI reflects the updated sync state without any navigation.
12. `syncStore.complete(failedCount)` transitions the state machine and updates `lastSyncedAt`. `SyncStatusBar` in `HomeScreen` renders the result.
13. Playback of a synced entry calls `s3Service.getS3Url(entry.audioUrl)` → Amplify Storage generates a short-lived signed URL → native player streams from S3.

---

## 3. Core Modules

---

### Module: Authentication

**Responsibility:** Manages user identity lifecycle — sign-up, login, session restoration, and logout. Wires Amplify/Cognito APIs to the Zustand auth state and triggers cloud sync on successful login.

**Key Files:**
- `src/services/amplify.ts` — `Amplify.configure()` with values from `react-native-config`
- `src/services/authService.ts` — raw Cognito operations (`signUp`, `signIn`, `signOut`)
- `src/store/authStore.ts` — `user: AuthUser | null`, `login()`, `logout()`, `checkUser()`
- `src/screens/LoginScreen.tsx` — login form with inline Cognito error messages
- `src/screens/SignupScreen.tsx` — signup form with inline Cognito error messages

**Error handling in auth screens:**
Cognito error names (`NotAuthorizedException`, `UsernameExistsException`, `InvalidPasswordException`, etc.) are mapped to plain-English messages displayed inline below the form. The button shows an `ActivityIndicator` while the request is in flight and is disabled to prevent double-submit. Errors clear as soon as the user begins typing.

**Logout cross-store reset:**
`authStore.logout()` resets `entryStore`, `playerStore`, `recordingStore`, and `syncStore` using `require()` to avoid circular import chains. No entry or playback state leaks between user sessions.

---

### Module: State Management

**Responsibility:** All reactive, in-memory state. UI components subscribe to store slices; all async operations are initiated from store actions.

**Key Files:**
- `src/store/authStore.ts`
- `src/store/entryStore.ts`
- `src/store/syncStore.ts`
- `src/store/recordingStore.ts`
- `src/store/playerStore.ts`

**Store responsibilities:**

| Store | Key State | Key Actions |
|---|---|---|
| `authStore` | `user: AuthUser \| null`, `loading` | `checkUser()`, `login()`, `logout()` |
| `entryStore` | `entries: Entry[]` | `loadEntries()`, `addEntry()`, `deleteEntry()`, `renameEntry()` |
| `syncStore` | `status`, `pendingCount`, `failedCount`, `lastSyncedAt` | `begin()`, `complete()`, `reset()` |
| `recordingStore` | `isRecording`, `isPaused`, `recordingTime`, `audioPath` | `startRecording()`, `stopRecording()`, `pauseRecording()`, `resumeRecording()` |
| `playerStore` | `isPlaying`, `currentPosition`, `duration` | `startPlayback()`, `stopPlayback()`, `seekTo()` |

**`syncStore` state machine:**
```
         begin(n)               complete(0)
  idle ──────────► syncing ──────────────► idle
                      │
                      │ complete(n > 0)
                      ▼
                    error
                      │
                      │ begin(n) on next sync
                      ▼
                   syncing
```
`lastSyncedAt` is set when at least one entry successfully uploaded (`failedCount < pendingCount || pendingCount === 0`).

**`renameEntry` with S3 sync:**
`entryStore.renameEntry(id, title)` updates MMKV immediately, then — if `entry.synced && entry.audioUrl` — calls `s3Service.updateAudioTitle(key, title)` in the background (fire-and-forget). For unsynced entries the new title is written to MMKV and will be included in the S3 `Metadata` on next upload.

---

### Module: Navigation

**Responsibility:** Renders the correct screen stack based on authentication state.

**Key Files:**
- `src/navigation/AppNavigator.tsx`
- `App.tsx`

**Route map:**
```
Auth Stack (user === null):
  Login ──► Signup

App Stack (user !== null):
  Home ──► Record ──► Preview ──► (back to Home on save)
```

**App.tsx init sequence:**
```
mount
  └─ checkUser()          — restore Cognito session from cache
       └─ if user: syncEntries()   — upload any queued entries

NetInfo.addEventListener
  └─ offline → online: syncEntries()   — auto-sync on reconnect
```

---

### Module: Voice / Audio Engine

**Responsibility:** Abstracts all native audio operations behind a clean TypeScript API.

**Key Files:**
- `src/services/audioService.ts`
- Native bridge: `react-native-nitro-sound` (Nitro Modules)

**Recording:**
- Files written to `{DocumentDirectoryPath}/avaz_{timestamp}.m4a`
- `startRecording(path, onProgress)` — fires `{ currentPosition }` events
- Auto-stop guard at 180 seconds in `recordingStore`
- Orphaned file cleanup: if `recordingStore.audioPath` exists when `startRecording` is called again, the old file is deleted before the new session starts

**Playback:**
- Accepts both local file paths and HTTPS signed URLs (S3 streaming)
- `startPlayback(path)` — fires `{ currentPosition, duration }` events
- `pausePlayback()`, `stopPlayback()`, `seekTo(ms)`

---

### Module: Local Persistence

**Responsibility:** Store all entry metadata and audio files locally for full offline operation.

**Key Files:**
- `src/services/storageService.ts` — MMKV abstraction
- `src/models/Entry.ts` — canonical data model

**MMKV:**
Stores a single JSON-serialised `Entry[]` under the key `"entries"`. Reads happen synchronously on the JS thread — no async overhead. Writes happen on every `addEntry`, `saveEntries`, and `renameEntry` call.

**RNFS:**
Raw audio file I/O. Files are read as base64 for S3 upload and deleted after successful upload. `deleteEntry` also deletes the local file for unsynced entries to prevent orphaned disk usage.

**Entry data model:**
```typescript
type Entry = {
  id: string;         // "entry_{timestamp}"
  userId: string;     // Cognito getCurrentUser().userId
  audioPath: string;  // Local fs path — cleared to '' after sync
  audioUrl?: string;  // S3 key — set after successful upload
  duration: number;   // Recording length in ms
  createdAt: number;  // Unix ms timestamp
  synced: boolean;    // false = queued; true = on S3
  title?: string;     // User-defined name; stored in S3 metadata
}
```

---

### Module: Cloud Sync Engine

**Responsibility:** Upload queued entries to S3, update metadata, clean up local files, and report sync state to the UI.

**Key Files:**
- `src/services/syncService.ts`
- `src/services/s3Service.ts`
- `src/store/syncStore.ts`

**`syncEntries()` flow:**
```
1. Check syncStore.status — abort if 'syncing' (concurrency guard)
2. Read MMKV entries, filter synced === false
3. If none: complete(0) → lastSyncedAt = now → return
4. begin(unsynced.length) → status = 'syncing'
5. waitForCredentials() — fetchAuthSession() retry loop (10 × 1s)
6. For each unsynced entry:
     a. Check file exists (RNFS.exists)
     b. Read as base64 → Buffer
     c. PutObjectCommand → S3, with Metadata: { title }
     d. entry.synced = true, entry.audioUrl = key, entry.audioPath = ''
     e. RNFS.unlink(localFile)
     f. On failure: failedCount++, entry unchanged (will retry next sync)
7. storageService.saveEntries(entries)
8. useEntryStore.getState().loadEntries()   ← rehydrate UI
9. complete(failedCount) → status = 'idle' | 'error'
```

**`updateAudioTitle(key, title)`:**
Issues a `CopyObjectCommand` copying the S3 object to itself with `MetadataDirective: 'REPLACE'` and a new `Metadata: { title }`. The S3 key (and therefore the URL) is unchanged. Called from `entryStore.renameEntry()` for already-synced entries.

**`getS3Url(key)`:**
Uses Amplify `Storage.getUrl()` to generate a short-lived signed HTTPS URL for streaming playback.

---

### Module: UI & Screens

**Responsibility:** All visual presentation, design tokens, animations, and user-facing feedback.

**Design tokens:**
```
Background:   #09090f
Surface:      #111118
Border:       rgba(255,255,255,0.07)
Text:         #ededf0
Muted:        #4a4a62
Accent:       #6366f1
Synced:       #10b981  (green)
Unsynced:     #f59e0b  (amber)
Danger:       #f43f5e
```

**Screen summary:**

| Screen | Responsibility |
|---|---|
| `LoginScreen` | Email/password login; inline Cognito error messages; loading state |
| `SignupScreen` | Account creation; same error/loading pattern as Login |
| `HomeScreen` | Entry list; play/stop toggle; rename inline; LOCAL/CLOUD badge; `SyncStatusBar` |
| `RecordScreen` | Waveform animation; record/pause/stop; 3-min auto-stop |
| `PreviewScreen` | Playback with progress bar; save or discard |

**`SyncStatusBar` (HomeScreen):**
Renders directly from `useSyncStore()` between the header and the entry list:
- `syncing` → accent dot + "Uploading N entries…"
- `error` → danger dot + "N entries failed to upload"
- `idle + lastSyncedAt` → green dot + "All synced · 4:37 PM"
- `idle + no history` → renders nothing

**Animation patterns (Reanimated 4):**
- FAB press: `withSpring()` scale 0.9 → 1
- List item entrance: `FadeInDown.delay(index * 55).springify()`
- Waveform bars: `withRepeat(withSequence(withTiming...))` on deterministic `Math.sin()` heights — extracted as `WaveBar` component to keep `useAnimatedStyle` out of `.map()`
- Playback progress: `withTiming(position / duration, { duration: 100 })`
- Recording button: `Animated.View` driven by `withTiming` for color transitions

---

## 4. User Flows

---

### Flow: New User Registration

1. `authStore.checkUser()` finds no session → Auth Stack → `LoginScreen`.
2. User taps "Create one" → `SignupScreen`.
3. Client validates: non-empty fields, password ≥ 8 chars.
4. `authService.signup(email, password)` → Amplify `signUp()` → Cognito creates the user and sends confirmation email.
5. App navigates back to `LoginScreen`.

**Error cases (shown inline, not as alerts):**
- Empty fields → "Please enter your email and password."
- Short password → "Password must be at least 8 characters."
- `UsernameExistsException` → "An account with this email already exists."
- `InvalidPasswordException` → "Password must be 8+ characters with uppercase, lowercase, number, and symbol."
- Network error → "No internet connection. Please try again."

---

### Flow: Login & Session Restoration

**Login:**
1. `authStore.login(email, password)` → `authService.login()` → `signIn()`.
2. `getCurrentUser()` populates `user: AuthUser`.
3. App Stack renders. `syncEntries()` fires in background (non-blocking).

**Session restoration (app re-launch):**
1. `App.tsx useEffect` → `checkUser()` → Amplify reads cached Cognito tokens.
2. If valid: App Stack renders, `syncEntries()` fires.
3. If expired and refresh fails: `user = null` → Auth Stack.

**Error cases (shown inline):**
- `NotAuthorizedException` → "Incorrect email or password."
- `UserNotFoundException` → "No account found with this email."
- `UserNotConfirmedException` → "Please confirm your email before signing in."

---

### Flow: Recording a Voice Entry

1. FAB tap → `RecordScreen`.
2. `recordingStore.startRecording()`:
   - Deletes previous orphaned recording file if `audioPath` is set
   - Requests `RECORD_AUDIO` permission
   - Writes to `avaz_{Date.now()}.m4a`
3. Waveform animates; timer counts up.
4. Stop tap → `stopRecording()` → navigate to `PreviewScreen`.
5. User previews, optionally plays back.
6. Save → `entryStore.addEntry({ title: "Voice Memo N", synced: false, ... })` → MMKV.

---

### Flow: Cloud Sync

**Triggered by:** App launch (after session restore), login, or network reconnect (NetInfo).

**Concurrency:** Only one sync run can be active at a time — `syncStore.status === 'syncing'` short-circuits additional calls.

**Per-entry isolation:** An upload failure for one entry is caught individually; other entries in the same run are not affected.

**After sync:**
- Succeeded entries: `synced = true`, `audioPath = ''`, local file deleted
- Failed entries: unchanged — will retry on next sync trigger
- `syncStore.complete(failedCount)` → `SyncStatusBar` updates
- `entryStore.loadEntries()` → cards update from LOCAL to CLOUD badge without user action

---

### Flow: Rename an Entry

1. User taps the entry title (or `✎` icon) on `HomeScreen` → inline `TextInput` with accent underline.
2. User types new name, submits (blur or Return).
3. `entryStore.renameEntry(id, title)`:
   - Updates `entries` in MMKV immediately
   - If `entry.synced && entry.audioUrl`: calls `s3Service.updateAudioTitle(key, title)` in background
4. For unsynced entries: the updated title will be included in `Metadata` when the entry eventually uploads.

No duplication occurs — S3 key is `{entryId}.m4a` (immutable). Only the metadata changes.

---

### Flow: Playback

**Local (unsynced):** `playerStore.startPlayback(entry.audioPath)` → native player reads `.m4a` from disk.

**Cloud (synced):** `s3Service.getS3Url(entry.audioUrl)` → signed HTTPS URL → `playerStore.startPlayback(signedUrl)` → native player streams from S3.

Active card in `HomeScreen` highlights with accent border and filled play button. Tapping the active entry stops playback. Natural end-of-playback clears the active state via a `useEffect` watching `isPlaying`.

---

### Flow: Delete an Entry

1. `entryStore.deleteEntry(id)`:
   - If `!entry.synced && entry.audioPath`: deletes the local `.m4a` file via RNFS before removing from the store
   - Filters entry from `entries`, saves to MMKV
2. For synced entries: the S3 object is not deleted (no `DeleteObjectCommand` issued — out of scope).

---

### Flow: Logout

1. `authStore.logout()` → `authService.logout()` → Amplify `signOut()` (clears local Cognito tokens).
2. All stores reset: `entries = []`, playback stopped, recording state cleared, `syncStore` reset.
3. `user = null` → Navigator switches to Auth Stack.

Works offline — Amplify clears tokens client-side regardless of network state.

---

## 5. AWS Resource Map

| Resource | Identifier | Region |
|---|---|---|
| Cognito User Pool | `ap-south-1_NxTkBGyxy` | ap-south-1 |
| Cognito App Client | `tal54r3ffi615814ljt8bae6u` | ap-south-1 |
| Cognito Identity Pool | `ap-south-1:e149f92e-1a33-4341-af6b-768d9105967a` | ap-south-1 |
| S3 Bucket | `audiobucket38b06-dev` | ap-south-1 |
| S3 Path Pattern | `users/{identityId}/{entryId}.m4a` | — |

**IAM access model:**
The Identity Pool's authenticated IAM role grants `s3:PutObject`, `s3:GetObject`, and `s3:CopyObject` scoped to `users/${cognito-identity.amazonaws.com:sub}/*`. Users can only read and write objects under their own `identityId` prefix — enforced at the IAM policy level, not in application code.

**S3 object metadata:**
Each audio object is uploaded with `Metadata: { title: string }`. Renaming an entry issues a `CopyObjectCommand` (copy-to-self) with `MetadataDirective: REPLACE` to update the title without re-uploading the file.
