---
"@vonall/storage": minor
---

First release: `createFileStorage`, files on disk encrypted with AES-256-GCM and bound to their id, key rotation by
key id, a content check before anything is written, `encryptPlaintext` for files from before.
