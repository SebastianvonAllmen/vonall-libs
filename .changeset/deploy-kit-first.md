---
"@vonall/deploy-kit": minor
---

First release: a server that deploys the newest reviewed release tag by itself, a nightly database dump with rotation,
an encrypted backup, `restore.sh`, and a test that really restores. `vonall-deploy-kit sync` copies the scripts into a
repository, `check` keeps them equal.
