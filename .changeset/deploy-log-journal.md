---
"@vonall/deploy-kit": patch
---

`deploy.sh` also logs every line to the host's journal (`journalctl -t <NAME>-deploy`, errors with priority `err`); run `npx @vonall/deploy-kit sync`.
