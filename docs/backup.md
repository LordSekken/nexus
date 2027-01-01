# Backup and restore

Nexus keeps everything in `data/`:

- `data/store.json` - the database (members, servers, channels, messages, settings, audit log, ...)
- `data/push-keys.json` - the push VAPID key pair
- `data/uploads/` - attached files, avatars and emoji images

## Backup

```
npm run backup
```

This writes **one zip** to `backups/nexus-backup-<date>-<time>.zip` (for example
`backups/nexus-backup-20270101-213015.zip`). Inside the zip every file sits under `data/`, so
`data/store.json`, `data/push-keys.json` and `data/uploads/...` are easy to find. It prints the
path, the file count and the size. `npm run backup -- --out D:\MyBackups\nexus.zip` writes the zip
somewhere else. No cloud, no account: copy the zip wherever you like.

## Restore

1. Close Nexus (stop the server on port 3002) so it does not write while files change.
2. Run:

   ```
   npm run restore
   ```

   With no argument it restores the **newest** zip in `backups/`. To pick one:
   `npm run restore -- backups/nexus-backup-20270101-213015.zip`.
3. Before it writes anything, the current `data/` is saved to
   `backups/pre-restore-<date>-<time>.zip`, so a wrong restore can be undone the same way.
4. It checks the zip first (must contain `data/store.json`, no unsafe paths, checksums must match).
   A broken or non-Nexus zip is refused and `data/` is not touched.
5. Start Nexus again (`npm run check` or `npm start`). It loads the restored database from disk.
   Upload files that were added after the backup stay in `data/uploads/`; they are harmless.

## Test

`tests/backup.test.ts`: takes the seed server, backs it up to one zip, checks the zip contents,
makes more changes plus a damaged upload, restarts (reloads from disk), restores, restarts again and
checks that servers, channels, members, messages and the upload bytes are back. A second test
restores the newest backup with no argument and checks that non-Nexus or missing zips fail safely.
