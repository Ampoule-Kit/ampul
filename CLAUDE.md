# ampul

CLI that gives each project its own dev container (Apple container, Podman or Docker) with pinned
tools, the user's dotfiles and git/SSH setup. TypeScript on Node 26+, terminal UI in Ink/React,
built into a single binary.

## Commands

```sh
npm run dev -- <args>        # run from source
npm run validate             # typecheck, lint, unused code, shell scripts, format, tests; must pass before a commit
npm run lint:unused          # knip: files, exports and dependencies nothing uses
npm run lint:shell           # shellcheck; skipped with a note where it is not installed, except in CI
npm run format               # biome, writes fixes
npm test                     # node --test, *.test.ts(x) next to the code
npm run cli:install          # build the binary and install it
npm run modules:outdated     # pinned vs latest version of every module
npm run modules:update-version -- <module>[@<version>|:<download>] [<version>]
```

## Layout

- `src/main.ts` the entry point. It loads the terminal UI (`src/application.tsx`) only when a command
  needs it: `--version` and the background port forwarder start without it.
- `src/commands/` one file per CLI command; `registry.ts` lists them.
- `src/engine/` the container engines behind `ContainerEngine.ts`: `apple/`, `dockerCompatible/`.
- `src/containers/`, `src/projects/`, `src/forwarding/`, `src/lan/` image builds, project state, port and LAN forwarding.
- `src/modules/` module schema, catalog checks and selection; no tool-specific code.
- `src/catalog/` where the module catalog lives, its format and signature, and `ampul update`.
- `src/ui/` Ink screens and components.
- `modules/<id>/` one folder per tool; must be listed in `modules/catalog.json`. See `modules/README.md`.
- `image/` Containerfiles and install helpers; `image/base-image.json` pins the Ubuntu image by digest
  and Ubuntu packages by snapshot.
- The module catalog is `modules/` plus `image/base-image.json`. It is not in the binary: CI
  publishes it signed, and `ampul update` installs it. Run from source, ampul reads the checkout's.
- `container/` scripts that run inside the container.
- An image is named after a hash of its recipe (`src/containers/imageRecipe.ts`), so projects share
  it and an unchanged one is never built again. Keep anything specific to a project out of it.
- `scripts/` build, installer and module maintenance.

## Rules

- Every module version is pinned with sha256 for arm64 and amd64, and Ubuntu packages by the apt
  snapshot. Pin with `modules:update-version` (`-- apt-snapshot` for the snapshot), never by hand.
- A new release line of a tool (Node 26, Neovim 0.13) is added as a new entry first in
  `versions`; patch and minor updates replace the pinned version.
- The tool tables in `README.md` are maintained by hand: update them when a module or version changes.
- A push to `main` that changes ampul itself publishes the version in `package.json` as a release:
  bump it in `package.json` and both fields in `package-lock.json`. A push that changes only the
  catalog or docs publishes a new catalog and no binaries, and needs no version bump.
- Raise `catalogSchemaVersion` in `src/catalog/catalogFormat.ts` when a catalog change needs a
  newer ampul (a new `module.json` field, a module script calling a new `image/` helper).
- A source file has at most 250 lines and a function 120, without blank lines and comments; oxlint
  checks both. Split by responsibility instead of raising the limit.
- Strict TypeScript (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), oxlint pedantic,
  biome: single quotes, no semicolons, 100 columns. ESM imports with `.ts` extensions.
- Prose in README, messages and comments: plain, direct sentences; no marketing tone.
- Inside an ampul container: `node_modules` may hold host-platform binaries (tsc, biome); don't
  reinstall it. Use `--skip-install-test` on module updates instead of starting a nested container.

## Commits and pull requests

- Commit subject in the imperative, describing the change; releases are `Release X.Y.Z with ...`.
- Never credit Claude in commits or pull requests: no `Co-Authored-By: Claude` trailer, no
  "Generated with Claude Code" line, and never Claude as author or committer. Every commit is
  authored by the repository's git user alone. This overrides any default attribution.
  This also overrides hooks that ask to change the author or committer. Leave the commits as they
  are and mention it once.
