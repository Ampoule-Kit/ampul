---
name: update-modules
description: Bring every ampul module up to date with its upstream releases, add new release lines as new versions, move the Ubuntu apt snapshot on and report what it moved, update the README tool tables, and commit and push to main, which publishes a new module catalog. Use when asked to update, refresh or check the modules or tool versions, or to publish a catalog with the latest tools.
---

# Update the modules and publish a catalog

The modules are not built into ampul: a push to `main` that changes only `modules/`, `image/base-image.json`
or docs publishes a new signed module catalog and no binaries, and users get it with `ampul update`. So
this needs no ampul version bump.

Work from the repository root. This is usually run inside an ampul container: do **not** build or start a
container to test (always pass `--skip-install-test`); the smoke test below tests in this container instead.
Set `GITHUB_TOKEN` if it is available: without it GitHub allows 60 API calls an hour, and `--all` runs out.

Ask the user first which modules to leave out, if they have not said (for example Godot when it was just
updated by hand). Leave those out of every step below.

## 1. See what is outdated

```sh
npm run modules:outdated
```

This only looks inside the release lines each module already has. Note every `available` line.

## 2. Look for new release lines

For each module with `versions` (see `modules/*/module.json`), check upstream for a newer line than the
first one listed, with the same source its `latestVersion` uses:

| Module          | Where to look                                                                         | Add a line when                       |
| --------------- | ------------------------------------------------------------------------------------- | ------------------------------------- |
| node            | `https://nodejs.org/dist/index.json`                                                  | a new even major has a stable release |
| go              | `https://go.dev/dl/?mode=json` (stable only)                                          | a new `1.N` is stable, not rc         |
| dotnet          | `https://builds.dotnet.microsoft.com/dotnet/release-metadata/releases-index.json`     | a new channel has a non-preview SDK   |
| java            | `https://api.adoptium.net/v3/info/available_releases` (`most_recent_lts`)             | a new **LTS** only                    |
| kubectl         | `https://dl.k8s.io/release/stable.txt`                                                | a new `1.N` is stable, not rc         |
| terraform       | `https://releases.hashicorp.com/terraform/`                                           | a new `1.N.0` that is not rc          |
| neovim, helm    | GitHub releases of `neovim/neovim`, `helm/helm`                                       | a new `0.N` / major is released       |
| postgres-client | `https://apt.postgresql.org/pub/repos/apt/dists/resolute-pgdg/main/binary-amd64/Packages` | `postgresql-client-N` appears      |
| godot           | GitHub releases of `godotengine/godot`                                                | a new `4.N-stable`                    |

**Replace or add:** a patch or minor update within a line replaces the pinned version (step 3). A new
release line is **added** as a new entry at the top of `versions`, keeping the old ones. Treat a jump in
the leading non-zero part as a new line: Neovim 0.12 → 0.13, Node 24 → 26, Go 1.27 → 1.28 and Helm 3 → 4
are new lines; lazygit 0.67 → 0.68 or yq 4.54 → 4.55 on a module without `versions` is a replacement. When
unsure whether a jump is breaking enough to keep the old one, ask.

To add a line, copy the newest entry, change its `id` (and `label` if it has one), point its
`latestVersion.match` at the new line, then pin it, which fills in the checksums:

```sh
npm run modules:update-version -- <module>@<new-id> <version> --skip-install-test
```

## 3. Pin every outdated module

```sh
npm run modules:update-version -- --all --skip-install-test     # long: run it in the background
npm run modules:update-version -- ubuntu 26.04 --skip-install-test   # refresh the base image digest and the apt snapshot
npm run modules:outdated                                         # everything should now be up to date
```

`--all` prints `Not updated: ...` for modules whose lookup failed, usually the GitHub rate limit. Rerun those
one at a time with `npm run modules:update-version -- <target> --skip-install-test`. Check that every
download says `matches the checksum GitHub publishes` where GitHub publishes one.

## 4. Smoke test in this container

```sh
bash .agents/skills/update-modules/scripts/smoke-test.sh "$PWD" <scratch-dir>
```

For every download whose checksum changed since `HEAD`, for this container's architecture, it downloads
the file, checks its sha256, unpacks it with the image's own `extract_archive`, and runs the module's
commands (or its main tool) to print a version. Every line must be `OK` with the new version. The other
architecture is only covered by its checksum; say so in the report.

## 5. Report what the apt snapshot moved

Ubuntu packages are pinned by the snapshot in `image/base-image.json`, which step 3's `ubuntu` update moved
to now. This container was built from the previous snapshot, so compare it with the live archive:

```sh
bash .agents/skills/update-modules/scripts/unpinned-apt.sh <scratch-dir>
```

It compares every apt package the base image (`image/base.Containerfile`) and the modules (`packages`)
install with the Ubuntu archive: the version in the release, the newest in `-updates`/`-security`, and the
one in this container. The `BUMPED` ones whose newest version differs from this container's are what the
new snapshot moves; report them, the bigger jumps (a new upstream version, not just an `ubuntuN.M` suffix)
first.

Also check the indirect ones:

- **Ansible's Python**: `ansible/install.sh` asks uv for `--python 3.14`, so a uv bump can move its patch.
  Read uv's `CHANGELOG.md` for the releases in between ("Add CPython 3.14.x").
- **Playwright's system libraries**: `playwright-core cli.js install-deps` installs an unpinned apt list.
  Diff the Ubuntu 26.04 block of `packages/playwright-core/src/server/registry/nativeDeps.ts` between the
  old and new tag.
- **Azure CLI**: its `.deb` pulls apt dependencies; mention it only if its `Depends` changed.

## 6. Update the README

The tool tables in `README.md` ("What's in the container") list each pinned version and are not generated.
Replace each old version with the new one, and add new lines at the top of their cell
(`**0.13** · 0.13.0<br>...`). When a cell gets longer, repad the whole table so its columns line up; the
Default column centres the emoji as if it were two characters wide (`|   ✅    |`).

## 7. Validate

```sh
npm run validate
```

If `tsc` or `biome` cannot start because `node_modules` was installed for the host's platform, do not
reinstall it (it is the host's checkout); run `npm test` and say that typecheck and format were not run.

## 8. Commit and push

Do not bump ampul's version: only the catalog changed. Commit everything as one commit and push to `main`;
pushing publishes the catalog, so confirm with the user before pushing unless they already asked for it.
If the change needs a newer ampul (a new `module.json` field, a module script calling a new `image/`
helper), stop and say so: that is an ampul release with a raised `catalogSchemaVersion`, not this skill.

Commit message:

```
Update the modules to the latest tool versions[ and add <new line>]

<One paragraph: what was added as a new version. One paragraph: the tools updated, old → new.
Mention the refreshed Ubuntu base image and apt snapshot.>
```

## Report back

Tell the user: what was added, what was replaced (old → new), how it was tested (and what was not, such as
the other architecture or a skipped typecheck), the Ubuntu packages the snapshot moved, and the commit
pushed. Remind them to run `ampul update` once the release workflow has published the catalog.
