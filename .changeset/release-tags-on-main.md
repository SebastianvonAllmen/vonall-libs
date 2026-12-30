---
"@vonall/ci": patch
---

`templates/gitlab-ci.yml`: an image and a release are only built from a protected tag `vX.Y.Z` on the default branch (job `release_tag_on_main`). Protect the tags `v*` in the project, and copy the job and the `.release` rules into a pipeline made from the template.
