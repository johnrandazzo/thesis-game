# Working agreement

- A push to `main` triggers production publication.
- You may inspect, edit, test, and commit locally.
- Never push `main` without the user's explicit approval immediately before the push.
- Never modify, push, rewind, merge into, or delete `published`.
- Run `npm run build` before proposing a commit or push.
- Show the user the relevant diff before committing.
- If validation fails, fix `main` and push a new commit; do not alter deployment history.
- Treat Tiled `.tmj` files as visual artifacts. Inspect them in Tiled and verify them visually after material changes.
- Preserve the `/irena/` base path and `noindex` behavior.