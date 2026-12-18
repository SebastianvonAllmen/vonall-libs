---
"@vonall/deploy-kit": minor
---

`deploy.sh` checks the free disk before a deploy (`DEPLOY_MIN_FREE_GB` in `deploy-kit.conf`, default 3): when low it removes the images no container uses, and when still low it does not touch the running stack. After every deploy it removes the images no container uses, so old releases no longer fill the disk. When pulling or starting fails, the log says why and how much is free. Run `npx @vonall/deploy-kit sync`.
