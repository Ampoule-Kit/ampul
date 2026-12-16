# Modules

Every tool ampul can put in a container is a module: a folder here with a `module.json`. ampul itself knows nothing about any one tool. It reads these folders and handles them all the same way, so adding or changing a tool only ever touches this folder.

## The catalog

This folder and [`image/base-image.json`](../image/base-image.json) make up the module catalog. It is not built into the `ampul` binary. Each push to `main` that changes it publishes a new catalog, signed in the release workflow, and installed `ampul` binaries get it with `ampul update`. Run from source with `npm run dev`, ampul reads this folder directly, so a change can be tried before it is pushed.

A catalog is built from a commit and named after the time of that commit in UTC, such as `20261216T203000Z`. `src/catalog/catalogFormat.ts` sets the catalog format that ampul reads. Raise it when a change here needs a newer ampul, such as a new field in `module.json` or a script that calls a new helper in `image/`. Older ampul versions then keep the newest catalog in their format.

## Add a module

```sh
npm run modules:add
```

This asks for everything below, pins the download checksums, tests the install in a container, and writes `modules/<id>/module.json` and its place in [`catalog.json`](catalog.json). To do it by hand, create the folder and add its id to a section of `catalog.json`; ampul refuses to start with a folder the catalog does not list.

## Update a module

```sh
npm run modules:outdated                                  # each module's version and the latest one
npm run modules:update-version -- lazygit                 # pin the latest version
npm run modules:update-version -- lazygit 0.67.0          # pin a given version
npm run modules:update-version -- container-engine:compose  # pin one named download
npm run modules:update-version -- node@24                 # pin one version of a module with versions
npm run modules:update-version -- --all                   # pin every outdated module to its latest
```

Each update downloads the files for both architectures, records their sha256, compares them with the checksums GitHub publishes where it can, and tests the install in a container before it changes `module.json`. Set `GITHUB_TOKEN` to avoid GitHub's rate limit.

The latest version comes from the module's `latestVersion` when it has one, and otherwise from the latest GitHub release of its download.

## The folder

| File          | When it runs                                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `module.json` | Required. What the module is and how it installs, described below.                                                                                                                         |
| `install.sh`  | At image build, as root, after the packages and downloads are in place. Install `.deb` files with `/opt/ampul/apt-install.sh`, so their dependencies come from the pinned Ubuntu snapshot. |
| `setup.sh`    | In the container after your dotfiles are linked, as the user. `step` and `warn` are available.                                                                                             |
| `start.sh`    | Each time the container starts, as the user, for services the tool needs. `$LOG_DIR` is set.                                                                                               |

A module carries no dotfiles or tool config: those belong to the user, in `~/.config/ampul/dotfiles`. A `setup.sh` that works on the user's config should skip its steps when that config is not there.

## module.json

| Field                   | Meaning                                                                                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `label`                 | Required. The name shown by `ampul new` and `ampul config`.                                                                                                 |
| `description`           | Required. One or two sentences shown with it.                                                                                                               |
| `check`                 | Required. A command that proves the tool works once installed.                                                                                              |
| `version`               | The version its downloads use, unless a download has its own.                                                                                               |
| `latestVersion`         | Where updates find the latest `version`: `{ "url": ..., "match": ... }`, see below.                                                                         |
| `selectedByDefault`     | Whether new projects get it.                                                                                                                                |
| `requires`              | Ids of the modules it needs. They are selected with it and installed before it. `<module>@<version>` needs one version of a module with `multipleVersions`. |
| `mutuallyExclusiveWith` | Ids of modules it can never be selected with. It works both ways, so only one of the two needs to list the other. Selecting one unselects the other.        |
| `packages`              | Ubuntu packages to install with apt, from the Ubuntu snapshot in `image/base-image.json`.                                                                   |
| `downloads`             | Release files to download, verify and unpack, described below.                                                                                              |
| `environment`           | Environment variables for the container. `{home}` becomes the user's home folder.                                                                           |
| `path`                  | Folders to put at the front of `PATH`. `{home}` works here too.                                                                                             |
| `container`             | What the container needs at run time: `privileged: true`, and `volumes` that keep data across rebuilds, described below.                                    |
| `versions`              | The versions to pick from, newest first, described below.                                                                                                   |
| `multipleVersions`      | Lets a project install several of its `versions` side by side, such as .NET SDKs. Otherwise a project picks exactly one.                                    |

### versions

A module with `versions` offers a choice of releases, such as the LTS lines of Node.js. After picking the tools, `ampul new` and `ampul config` ask for the version of each; the first in the list is picked to start with, so keep the newest first. A project records the version ids it picked, so a rebuild keeps them.

```json
"versions": [
  {
    "id": "24",
    "label": "24 LTS",
    "version": "24.22.3",
    "latestVersion": { "url": "https://nodejs.org/dist/index.json", "match": "\"version\":\"v(24\\.[0-9]+\\.[0-9]+)\"" },
    "downloads": [ ... ]
  }
]
```

| Field                                       | Meaning                                                                                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                        | Required. What projects record, and what `<module>@<id>` pins. Name the release line, such as `24`, so a pin to a newer patch keeps it. |
| `label`                                     | What the version picker shows. The `id` when left out.                                                                                  |
| `version`                                   | The version its downloads use, pinned with `<module>@<id>`.                                                                             |
| `latestVersion`                             | Where updates find the latest `version` of this line. Without it, the latest GitHub release is used.                                    |
| `requires`, `packages`, `downloads`, `path` | Added to the module's own.                                                                                                              |
| `environment`                               | Added to the module's own; a variable set in both takes the version's value.                                                            |

A module with `versions` has no `version` or `latestVersion` of its own, and its own `downloads` are shared by every version, so each needs a `name` and `version`.

### downloads

| Field             | Meaning                                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `url`             | Required. An https URL with `{version}` and `{arch}`. `{version:major}`, `{version:url}` and `{version:underscored}` help with versions such as `25.0.5+2`. |
| `architectures`   | Required. What `{arch}` is for `arm64` and `amd64`.                                                                                                         |
| `sha256`          | The checksum for each architecture. The update and add commands fill it in. `sha512` works instead.                                                         |
| `installTo`       | Required. The folder it is unpacked into. It is emptied first, unless `sharedFolder` is true.                                                               |
| `sharedFolder`    | Set it on every download that installs into the same folder, such as several SDK versions side by side.                                                     |
| `fileName`        | For a single file, the name to save it as.                                                                                                                  |
| `commands`        | Files to link into `/usr/local/bin`: a path in `installTo`, or `{ "path": ..., "as": ... }` to give it another name.                                        |
| `name`, `version` | Give a download its own version, pinned with `<module>:<name>`.                                                                                             |
| `latestVersion`   | Where updates find the latest version of a named download.                                                                                                  |

### latestVersion

```json
"latestVersion": {
  "url": "https://nodejs.org/dist/index.json",
  "match": "\"version\":\"v(26\\.[0-9]+\\.[0-9]+)\""
}
```

The page at `url` is read, and the highest version captured by the regular expression `match` is the latest. Leave `latestVersion` out for a download from GitHub releases: the latest release is used, and its tag is matched against the tag in the download's URL.

### container

```json
"container": {
  "privileged": true,
  "memoryGigabytes": 8,
  "volumes": [
    {
      "name": "engine",
      "path": "/var/lib/containers",
      "contents": "Images and data of the containers run inside the project"
    }
  ]
}
```

A privileged module makes the whole container privileged, and ampul warns about it before creating the project. Each volume is created for the project as `ampul-<project>-<name>`, mounted at `path`, kept across rebuilds and removed with `ampul rm`. `contents` is how `ampul rebuild` and `ampul rm` describe what it holds. Volume names must be unique across all modules. `memoryGigabytes` is the memory a project with the module should get where the container engine gives each container its own memory, as Apple's `container` does; ampul uses the highest of the project's modules, and at least 4 GB.

## Checks

ampul checks the modules when it loads them, and `npm test` does too. It refuses:

- a folder that `catalog.json` does not list, or lists twice
- a requirement that does not exist, or modules that require each other in a circle
- a requirement of a version that does not exist, or of one version of a module without `multipleVersions`
- a module that is mutually exclusive with a module that does not exist
- a module that needs, directly or through its requirements, two mutually exclusive modules
- two modules, or two versions of a module with `multipleVersions`, that install to the same folder and could be selected together
- two modules with a volume of the same name
- a download without a checksum for both architectures
