# ampul

CLI that gives each project its own dev container (Apple container, Podman or Docker) with pinned
tools, the user's dotfiles and git/SSH setup. TypeScript on Node 26+, terminal UI in Ink/React,
built into a single binary.

## Commands

```sh
npm run dev -- <args>        # run from source
npm run validate             # typecheck + lint + format check + tests; must pass before a commit
npm run format               # biome, writes fixes
npm test                     # node --test, *.test.ts next to the code
npm run cli:install          # build the binary and install it
npm run modules:outdated     # pinned vs latest version of every module
npm run modules:update-version -- <module>[@<version>|:<download>] [<version>]
```

## Layout

- `src/commands/` one file per CLI command; `registry.ts` lists them.
- `src/engine/` the container engines behind `ContainerEngine.ts`: `apple/`, `dockerCompatible/`.
- `src/containers/`, `src/projects/`, `src/forwarding/`, `src/lan/` image builds, project state, port and LAN forwarding.
- `src/modules/` module schema, catalog checks and selection; no tool-specific code.
- `src/ui/` Ink screens and components.
- `modules/<id>/` one folder per tool; must be listed in `modules/catalog.json`. See `modules/README.md`.
- `image/` Containerfiles and install helpers; `image/base-image.json` pins the Ubuntu image by digest.
- `container/` scripts that run inside the container.
- `scripts/` build, installer and module maintenance.

## Rules

- Every module version is pinned with sha256 for arm64 and amd64. Pin with
  `modules:update-version`, never by hand.
- A new release line of a tool (Node 26, Neovim 0.13) is added as a new entry first in
  `versions`; patch and minor updates replace the pinned version.
- The tool tables in `README.md` are maintained by hand: update them when a module or version changes.
- Every push to `main` publishes the version in `package.json` as a release. Bump it in
  `package.json` and both fields in `package-lock.json` for every release.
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
