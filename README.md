# ampul

[![Release](https://img.shields.io/github/v/release/Ampoule-Kit/ampul?sort=semver&label=release)](https://github.com/Ampoule-Kit/ampul/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/Ampoule-Kit/ampul/release.yml?branch=main&label=build)](https://github.com/Ampoule-Kit/ampul/actions/workflows/release.yml)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey)
![Node.js 26+](https://img.shields.io/badge/node-%3E%3D26-5FA04E?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Apple container](https://img.shields.io/badge/Apple%20container-000000?logo=apple&logoColor=white)
![Podman](https://img.shields.io/badge/Podman-892CA0?logo=podman&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)
![Container: Ubuntu 26.04](https://img.shields.io/badge/container-Ubuntu%2026.04-E95420?logo=ubuntu&logoColor=white)

Portable, containerized developer environments, one command away.

ampul gives every project its own container with the tools it needs, your dotfiles, and your git and SSH setup already in place. Run `ampul new`, answer a few questions, and `ampul start` drops you into a ready-to-use shell. Nothing is installed on your machine and nothing is added to your projects, so you can rebuild, share or throw away an environment without a second thought.

> **ampul** _(noun)_: a variant spelling of _ampoule_, a small sealed vessel that holds exactly one dose, clean and kept apart from everything around it.

That is the idea behind the name: each project lives in its own sealed container, with exactly what it needs and nothing it doesn't.

## Why ampul

- **Your machine stays clean.** Every tool, SDK and setting lives in the container. On your machine, ampul keeps only its [settings](#configuration), your dotfiles and the settings of each project.
- **Rebuilds are repeatable.** Every tool is pinned to a version and checked against its checksum, so a rebuild months from now gives you the same environment.
- **It feels like home.** Your dotfiles, git config, SSH keys and time zone come with you into every container.
- **It guides you.** A terminal UI walks you through each step, shows progress as it builds, and tells you how to fix anything that goes wrong.

## Requirements

- git.
- A container engine. ampul uses [Podman](https://podman.io) by default on every system. To use another, see [choose a container runtime](#choose-a-container-runtime).
  - On macOS: Podman, Docker or [Apple container](https://github.com/apple/container). Apple container needs a Mac with Apple silicon and macOS 26 or newer.
  - On Linux and Windows: Podman or Docker.
- To [build ampul from source](#from-source): [Node.js](https://nodejs.org) 26 or newer, with npm 11 or newer. The installed binary carries its own runtime.

ampul runs on macOS, Linux and Windows. See [platform notes](#platform-notes) for how to set up the container engine on yours and where ampul keeps its files.

## Install

On macOS and Linux, install ampul with [Homebrew](#homebrew). On Windows, or to work on ampul itself, build it [from source](#from-source).

The first time ampul runs, it asks which container runtime to use, with Podman chosen, and what to call your user in the containers, and saves the answers in [`settings.json`](#settingsjson).

### Homebrew

```sh
brew install ampoule-kit/tap/ampul
```

This installs the binary of the latest release from ampul's own [tap](https://github.com/Ampoule-Kit/homebrew-tap). On Linux it needs `libatomic`: on Debian and Ubuntu, install it with `sudo apt install libatomic1`.

Then download the [module catalog](#tool-versions-and-the-module-catalog), and check that your machine is ready:

```sh
ampul update
ampul doctor
```

To update ampul, run `brew update`, then `brew upgrade ampul`. The tap looks for new releases every hour. To get new tool versions, run `ampul update`.

If you built ampul from source before, [uninstall that copy](#uninstall) first, or it may start instead of this one. You can keep your projects.

### From source

```sh
git clone https://github.com/Ampoule-Kit/ampul.git
cd ampul
npm run cli:install
```

This builds a single `ampul` binary and installs it to your user's program folder (see [platform notes](#platform-notes)). To install it somewhere else, set the `AMPUL_BIN_DIR` environment variable to that folder before running the install.

When it finishes, it downloads the [module catalog](#tool-versions-and-the-module-catalog) with `ampul update` and runs `ampul doctor` to check that your machine is ready. To update ampul, pull the repo and run `npm run cli:install` again. To get new tool versions, run `ampul update`.

## Quick start

```sh
ampul new          # create a project, step by step
ampul start api    # open a shell in the api project
ampul              # see all your projects and manage them with single keys
```

`ampul new` asks for:

1. **Your code.** Clone git repositories, use folders already on your machine, bring your whole home folder along, or start with an empty, isolated work folder. See [your code](#your-code) for how each one works.
2. **A name**, suggested from your code.
3. **Extra tools**, such as Go, Rust, .NET SDKs, Java, cloud command lines, database clients or a container engine.
4. **Who can reach its apps**: only your machine, or [devices on your network](#devices-on-your-network) too.
5. **SSH access**, for editors that [connect over SSH](#connect-over-ssh), such as Zed and VS Code.

Ports themselves need no answer: every port an app listens on in the container is [forwarded to your machine](#ports) on its own. You can review everything before it builds, and press Esc to go back a step at any time. When it's done, ampul offers to connect you.

## Your code

Your code is in `~/work` inside the container, and every shell starts there. You choose how it gets there:

| Option                 | What you get in the container                                     | Good for                                                      |
| ---------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------- |
| Clone git repositories | A fresh clone of each repository in `~/work/<repository name>`    | A clean start, or code you don't have on your machine yet     |
| Mount folders          | Each folder you pick from your machine, in `~/work/<folder name>` | Repositories and projects you already work on                 |
| Pass-through           | Your whole home folder from your machine, as `~/work`             | Reaching all your own folders, as if you were on your machine |
| Isolated               | An empty `~/work`, with no repository and no mounted folders      | Throwaway containers for testing                              |

**Cloned repositories live only in the container.** Push your work before running `ampul rebuild` or `ampul rm`, as both throw the clones away and clone them again from scratch.

**Mounted folders stay on your machine.** The container works on the real folders, so a change on either side shows up on the other straight away. Rebuilding or removing a project never deletes them.

**Pass-through keeps the container's own setup.** Your home folder appears as `~/work`, not in place of the container's home folder, so the container still uses your [ampul dotfiles](#dotfiles). Your hidden folders, such as `.ssh` and `.config`, are visible inside `~/work` too.

**Isolated files live only in the container.** Nothing in `~/work` is on your machine, and `ampul rebuild` and `ampul rm` delete it. Your dotfiles, git and SSH setup are there as in every project.

## Commands

| Command                | What it does                                                                                                                                                                                                                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ampul`                | Shows every project and its status. Enter connects; `s` stops, `p` shows ports, `e` configures, `d` pushes your latest dotfiles, `r` rebuilds, `x` removes, `n` creates. `c` opens the [container runtime screen](#the-container-runtime-screen), and `S` [stops or starts the runtime](#stop-and-start-the-runtime). |
| `ampul new [name]`     | Creates a project.                                                                                                                                                                                                                                                                                                    |
| `ampul start [name]`   | Starts a project if needed and opens a shell in `~/work`. Use `-d` to only start it.                                                                                                                                                                                                                                  |
| `ampul stop [name]`    | Stops a project. Use `--all` to stop every project.                                                                                                                                                                                                                                                                   |
| `ampul ls`             | Lists your projects, their status, forwarded ports and code. Use `--json` for scripts.                                                                                                                                                                                                                                |
| `ampul ports [name]`   | Shows who can reach each port of a project, and opens or closes ports to your network.                                                                                                                                                                                                                                |
| `ampul config [name]`  | Changes where a project's code comes from, its tools, its CPUs and memory, or its SSH access.                                                                                                                                                                                                                         |
| `ampul rebuild [name]` | Rebuilds a project with fresh config, cloning its repositories again. `--fresh` also installs every tool again.                                                                                                                                                                                                       |
| `ampul setup [name]`   | Reapplies your dotfiles, git and SSH without rebuilding. Use `-c` to only push your latest dotfiles.                                                                                                                                                                                                                  |
| `ampul rm [name]`      | Removes a project and everything that belongs to it. Mounted folders on your machine are kept.                                                                                                                                                                                                                        |
| `ampul purge`          | Removes every ampul project, container, image and volume.                                                                                                                                                                                                                                                             |
| `ampul update`         | Downloads the latest [module catalog](#tool-versions-and-the-module-catalog), which pins every tool's version.                                                                                                                                                                                                        |
| `ampul engine`         | Shows and manages the container runtime's containers, images and volumes, and stops, starts or restarts the runtime. The same screen as `c`.                                                                                                                                                                          |
| `ampul doctor`         | Checks that your machine is ready and explains how to fix anything that isn't.                                                                                                                                                                                                                                        |
| `ampul help [command]` | Shows the manual for ampul or for one command.                                                                                                                                                                                                                                                                        |

Leave out the project name and ampul lets you pick from a list. Before deleting anything, ampul shows what will go and asks first. In scripts, pass `--yes` to skip the question.

### The container runtime screen

Press `c` in `ampul`, or run `ampul engine`, to see everything your container runtime runs, ampul's and otherwise. It works with Apple container, Podman and Docker. The lists follow the runtime live, every two seconds, and the top of the screen shows whether it runs.

| Section    | What it shows                                                                   | What you can do                                                        |
| ---------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Containers | Every container, its state, its image and the memory and CPU it uses now        | Start, stop, delete, read its logs                                     |
| Images     | Each image, its tag, size, and the containers that use it                       | Delete one no container uses, prune dangling images, prune unused ones |
| Volumes    | Each volume, the containers that use it, and whether it is ampul's              | Delete one no container uses, prune unused ones                        |
| Runtime    | Whether the runtime runs, what runs it, its version and the disk space it takes | Start, stop or restart it                                              |

Under each list, ampul shows the command behind each key, so you can run it yourself. Before deleting anything, or stopping the runtime, it lists what goes and asks first. Esc goes back. Go straight to a section with `ampul engine volumes`, for example. [Platform notes](#platform-notes) list what more the screen shows with Apple container.

### Stop and start the runtime

The home screen of `ampul` shows the container runtime at the top right, green while it runs and red when it's stopped. When you're done for the day, press `S` twice: ampul stops port forwarding, every running container and then the runtime itself, which gives its memory back, and quits. A single `S` shows what will stop and waits three seconds for the second; any other key keeps everything running. When the runtime is stopped, a single `S` starts it again.

Stopping the runtime from the Runtime section of the container runtime screen does the same, after asking first, and ampul quits then too: nothing in ampul works without the runtime. When you next run `ampul` and the runtime isn't running, ampul offers to start it. [Platform notes](#platform-notes) list what stops and starts on each system.

## What's in the container

Every container runs Ubuntu 26.04 with git, curl, ssh, sudo, jq and bash completion, whatever system you run ampul on. You choose the rest.

### Tools

✅ is selected for new projects, ➖ is yours to add when you want it. Where a tool lists several versions, you pick one when you create the project, and the newest, listed first, is picked to start with. The .NET SDK installs any mix of its versions side by side.

#### Editor

| Tool                | Default | Versions                                                    | Notes                                                                                                                |
| ------------------- | :-----: | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Nelix**           |   ✅    | 27.01                                                       | Modal editor based on Helix, `nlx`, with a settings menu, file tree and git review.                                  |
| **Helix**           |   ➖    | 25.07.1                                                     | Modal editor, `hx`, with language server support built in.                                                           |
| **Neovim**          |   ➖    | **0.13** · 0.13.0<br>**0.12** · 0.12.7<br>**0.11** · 0.11.7 | Installs the plugins pinned in your Neovim config. Brings Node.js, tree-sitter CLI, ripgrep, fd and build-essential. |
| **tree-sitter CLI** |   ➖    | 0.27.3                                                      | Builds Neovim's syntax parsers. Brings build-essential.                                                              |

#### Terminal tools

| Tool        | Default | Versions       | Notes                                             |
| ----------- | :-----: | -------------- | ------------------------------------------------- |
| **lazygit** |   ✅    | 0.68.0         | Terminal UI for git.                              |
| **Yazi**    |   ✅    | 26.9.1         | Terminal file manager.                            |
| **Zellij**  |   ➖    | 0.46.2         | Terminal multiplexer.                             |
| **tmux**    |   ➖    | Ubuntu package | Terminal multiplexer, if you prefer it to Zellij. |
| **lsd**     |   ✅    | 1.2.0          | `ls` with colours and icons.                      |
| **ripgrep** |   ➖    | Ubuntu package | Fast recursive search, `rg`.                      |
| **fd**      |   ➖    | Ubuntu package | A fast, friendly `find`.                          |
| **fzf**     |   ✅    | Ubuntu package | Fuzzy finder.                                     |
| **yq**      |   ➖    | 4.55.1         | jq for YAML, JSON, TOML and XML.                  |

#### AI

| Tool                | Default | Versions | Notes                                                          |
| ------------------- | :-----: | -------- | -------------------------------------------------------------- |
| **Claude Code**     |   ✅    | 2.1.357  | Coding agent for the terminal. Start it with `claude`.         |
| **Codex CLI**       |   ➖    | 0.180.0  | OpenAI's coding agent. Start it with `codex`.                  |
| **Gemini CLI**      |   ➖    | 0.74.1   | Google's coding agent. Start it with `gemini`. Brings Node.js. |
| **Antigravity CLI** |   ➖    | 1.6.3    | Google's Antigravity coding agent. Start it with `agy`.        |

#### Languages

| Tool                | Default | Versions                                                                        | Notes                                                                     |
| ------------------- | :-----: | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Node.js**         |   ➖    | **26 LTS** · 26.15.1<br>**24 LTS** · 24.24.0<br>**22 LTS** · 22.24.0            | With npm.                                                                 |
| **build-essential** |   ➖    | Ubuntu package                                                                  | gcc, g++ and make, for native npm packages and Python wheels.             |
| **Python**          |   ➖    | Ubuntu package                                                                  | Python 3 with pip, venv and development headers.                          |
| **Java (Temurin)**  |   ➖    | **25 LTS** · 25.0.5.1+2<br>**21 LTS** · 21.0.13.1+2<br>**17 LTS** · 17.0.21.1+2 | Eclipse Temurin JDK with `JAVA_HOME` set.                                 |
| **Go**              |   ➖    | **1.27** · 1.27.5<br>**1.26** · 1.26.12                                         | Module cache kept across rebuilds. `go install` puts tools in `~/go/bin`. |
| **Rust**            |   ➖    | rust 1.100.1<br>rustup 1.29.4                                                   | With clippy, rustfmt and rust-analyzer. Brings build-essential.           |
| **Kotlin**          |   ➖    | 2.5.0                                                                           | The `kotlinc` compiler. Brings Java.                                      |
| **Zig**             |   ➖    | 0.17.1                                                                          | Also a C and C++ compiler, with `zig cc`.                                 |
| **Bun**             |   ➖    | 1.5.0                                                                           | JavaScript runtime and package manager, `bun` and `bunx`.                 |

#### Build tools

| Tool                | Default | Versions                    | Notes                                                                                 |
| ------------------- | :-----: | --------------------------- | ------------------------------------------------------------------------------------- |
| **pnpm**            |   ➖    | 12.30.1                     | Node.js package manager. Brings Node.js.                                              |
| **uv**              |   ➖    | 0.14.0                      | Python package and project manager, `uv` and `uvx`. Installs its own Python versions. |
| **Maven**           |   ➖    | 3.10.3                      | Brings Java.                                                                          |
| **Gradle**          |   ➖    | 9.9.4                       | For projects without a Gradle wrapper, and for `gradle init`. Brings Java.            |
| **CMake and Ninja** |   ➖    | cmake 4.5.2<br>ninja 1.13.2 | For C and C++ projects. Brings build-essential.                                       |

#### .NET

| Tool         | Default | Versions                                                                                                     | Notes                                                                                                                                        |
| ------------ | :-----: | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **.NET SDK** |   ➖    | **11 STS** · 11.0.101<br>**10 LTS** · 10.0.405<br>**8 LTS** · 8.0.428<br>**6 LTS, out of support** · 6.0.428 | Pick every SDK you need. NuGet cache kept across rebuilds. Trusts the ASP.NET Core dev certificate made by `dotnet dev-certs https --trust`. |

#### Cloud and infrastructure

| Tool          | Default | Versions                                                                          | Notes                                                                                 |
| ------------- | :-----: | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **kubectl**   |   ➖    | **1.38** · 1.38.0<br>**1.37** · 1.37.4<br>**1.36** · 1.36.8<br>**1.35** · 1.35.12 | Kubernetes command line. Pick the version of your cluster.                            |
| **Helm**      |   ➖    | **4** · 4.3.3<br>**3** · 3.22.2                                                   | Kubernetes package manager. Pick the major version your charts expect.                |
| **k3d**       |   ➖    | 5.9.0                                                                             | Local k3s Kubernetes clusters in containers. Brings the container engine and kubectl. |
| **Terraform** |   ➖    | **1.17** · 1.17.3<br>**1.16** · 1.16.7<br>**1.15** · 1.15.9                       | Infrastructure as code. Update checks are turned off.                                 |
| **Ansible**   |   ➖    | ansible 15.1.0<br>core 2.22.1                                                     | With the community collections, on its own Python 3.14. Brings uv.                    |
| **Azure CLI** |   ➖    | 2.94.1                                                                            | The `az` command. Telemetry is turned off.                                            |
| **AWS CLI**   |   ➖    | 2.44.7                                                                            | The `aws` command, version 2.                                                         |

#### Databases

| Tool                  | Default | Versions                                                                             | Notes                                                                                                                          |
| --------------------- | :-----: | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| **PostgreSQL client** |   ➖    | **19** · 19.0<br>**18** · 18.7<br>**17** · 17.12<br>**16** · 16.16<br>**15** · 15.20 | `psql`, `pg_dump` and `pg_restore`, from the PostgreSQL project's packages. They work with servers of their version and older. |
| **MongoDB Shell**     |   ➖    | 2.14.4                                                                               | The `mongosh` shell.                                                                                                           |

#### Testing

| Tool                     | Default | Versions | Notes                                                                                                                         |
| ------------------------ | :-----: | -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Playwright libraries** |   ➖    | 1.66.1   | System libraries for Playwright's browsers. Your project's Playwright downloads the browsers into `~/.cache`. Brings Node.js. |

#### Game engines

| Tool      | Default | Versions                                                               | Notes                                                                                                                        |
| --------- | :-----: | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Godot** |   ➖    | **4.8** · 4.8<br>**4.7** · 4.7.2<br>**4.6** · 4.6.3<br>**4.5** · 4.5.2 | GDScript or .NET (C#) builds of each. A .NET build brings the .NET SDK it needs: .NET 10 for 4.8, .NET 8 for older versions. |

#### 3D

| Tool        | Default | Versions       | Notes                                                                                                                                   |
| ----------- | :-----: | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Blender** |   ➖    | Ubuntu package | Headless rendering and Python scripting with `blender -b`. Built without OpenImageDenoise on arm64, so turn off Cycles denoising there. |

#### Containers

| Tool                 | Default | Versions                        | Notes                                                                                   |
| -------------------- | :-----: | ------------------------------- | --------------------------------------------------------------------------------------- |
| **Container engine** |   ➖    | docker 29.10.2<br>compose 5.8.1 | Podman (Ubuntu package) with the docker CLI and compose. The container runs privileged. |

Selecting a tool also selects the tools it brings, so they are installed together.

### Tool versions and the module catalog

The tools ampul offers, and the version each is pinned to, come from the module catalog. It is published apart from ampul, so new tool versions arrive without a new ampul. ampul needs a catalog to create or build a project; until one is installed, it says to run `ampul update`.

`ampul update` downloads the latest catalog for your ampul, checks that it is signed by the ampul project, and installs it. ampul never updates the catalog on its own, and projects only get the new versions when they are rebuilt. When a catalog needs a newer ampul, older ampul versions keep the newest catalog they can read, and `ampul update` says that a newer one exists.

Every download is pinned with its checksum. Ubuntu packages, including the ones the base image installs, come from the [Ubuntu snapshot](https://snapshot.ubuntu.com) the catalog names, so a rebuild installs the same package versions until the catalog moves the snapshot on. Only `ca-certificates` comes from the live archive, since the snapshot server can only be reached over HTTPS. If the snapshot server can't be reached, the build installs the latest packages from the live archive instead and warns about it; run `ampul rebuild <name> --fresh` later to get the pinned ones. As of apt 3.2.1, apt only warns when it can't read a snapshot, so ampul runs `apt-get update --error-on=any` to notice.

You work as the user `dev`, or the `containerUser` in your [settings](#settingsjson), with passwordless `sudo`.

### Git and SSH

Containers use the git and SSH setup from your home folder (`~`):

- **git** uses your `~/.gitconfig` and global ignore file. Stored HTTPS credentials are not shared with the container, so git asks for them inside it and they are kept only there. If your credential helper can't run inside the container, such as one tied to your system's keychain, it is replaced with an in-memory cache that lasts 8 hours.
- **SSH** uses your keys and config from `~/.ssh`, read-only. Each container runs its own `ssh-agent`, so with `AddKeysToAgent yes` you enter a passphrase once per session. With Apple container, the container uses your Mac's SSH agent instead.

### Connect over SSH

Editors that work on a remote machine over SSH, such as Zed's remote projects and VS Code's Remote - SSH, can work in a project too. Choose **Yes, set up SSH** when `ampul new` or `ampul config` asks, and ampul:

- Installs an SSH server in the project's image, which accepts the public keys (`*.pub`) in your `~/.ssh`.
- Adds the host `ampul-<project>` to `~/.ampul/ssh_config`, and includes that file at the top of your `~/.ssh/config`.

Connect with `ssh ampul-<project>`, or add `ampul-<project>` as a server in your editor and open `~/work`. No port is opened and no SSH server runs in the background: each connection starts one through the container engine, so the project must be running. Start it with `ampul start -d <project>`. The session gets the container's environment, so the tools are on the `PATH` as they are in `ampul start`.

Turning SSH access on or off applies when you rebuild the project. ampul rewrites `~/.ampul/ssh_config` when it sets up or removes a project. The `Include` line in `~/.ssh/config` stays, and does nothing once no project has SSH access. As the connection never leaves your machine, ampul turns off host key checks for these hosts, so a rebuild doesn't make ssh warn about a changed key.

### Ports

Every port an app listens on in the container is available on your machine at `localhost`, under the same number, as soon as the app starts listening. When the app stops, so does the forward. There is nothing to choose up front, so tools that pick their ports at random, such as Aspire, work as they are, and links they show, such as those in the Aspire dashboard, open on your machine. Your apps don't need to listen on `0.0.0.0`, so dev servers that bind to localhost by default, such as Angular, Vite and ASP.NET, work as they are too.

Ports are forwarded while the project runs: `ampul start` begins and `ampul stop` ends it. `ampul ls` shows which ports are forwarded right now. Behind it, a small ampul process for each running project watches the ports in the container and reaches them through a single port the container publishes on your machine's loopback address. With Apple container, it reaches that port at the container's own address instead, which your Mac reaches directly.

- Ports below 1024 aren't forwarded, and neither is port 61000, which ampul uses inside the container.
- A port that another program on your machine already uses isn't forwarded. `ampul ls` shows it as in use here, and ampul forwards it as soon as it is free. When two running projects use the same port, the one that listened first keeps it.
- To keep a port inside the container, add it to [`ignoredPorts`](#settingsjson).

### Devices on your network

Turn on LAN access, and devices on your local network, such as IoT devices, scanners or phones, reach the apps in a project at your machine's IP address, over TCP and UDP. It's off for every project until you turn it on: choose **This machine and devices on your network** when `ampul new` or `ampul config` asks who can reach its apps, or press `l` on the project's ports screen. It needs Podman, and isn't available with Apple container or Docker; [platform notes](#platform-notes) list where it is available.

- **Devices keep their own IP address.** Your app sees the real address and port of each device that connects or sends a message, so it can tell devices apart and answer them.
- **Your app decides what is shared.** A port your app listens on at all addresses (`0.0.0.0`, or `::`) opens to your network as soon as the app listens, and closes when it stops. A port your app listens on at `localhost` (`127.0.0.1`) stays private to your machine. To share a port, make your app listen on all addresses, for example:

  | Stack   | TCP                                                                              | UDP                                                  |
  | ------- | -------------------------------------------------------------------------------- | ---------------------------------------------------- |
  | .NET    | `ASPNETCORE_URLS=http://0.0.0.0:5000`, or `new TcpListener(IPAddress.Any, port)` | `new UdpClient(new IPEndPoint(IPAddress.Any, port))` |
  | Node.js | `server.listen(port, '0.0.0.0')`                                                 | `socket.bind(port)`                                  |
  | Python  | `sock.bind(("0.0.0.0", port))`                                                   | `sock.bind(("0.0.0.0", port))`                       |

- **Every port and range, nothing to declare.** Apps that pick their ports as they run, or listen on a range of them, work as they are. Ports below 1024 are shared too.
- **Calls to devices** work in every project, with or without LAN access: an app in the container reaches any device on your network by its IP address.
- **Broadcast and multicast** don't cross into the container, so discovery protocols such as mDNS and SSDP don't find it. Give your app the addresses of its devices, or have devices send to your machine's IP address.

Changes apply to the running container within a second. Nothing is restarted or rebuilt.

#### The ports screen

Press `p` on a project in `ampul`, or run `ampul ports <name>`, to see every port an app listens on in the container and who can reach it. The list follows the container live.

```
 PORT          PROTOCOL  APP LISTENS ON   REACHABLE FROM
  3000          tcp       localhost        ● this machine
❯ 9100          tcp       all addresses    ● this machine and your network
  5683          udp       all addresses    ● this machine and your network
  40000-40005   udp       all addresses    ● this machine · closed to your network
```

| Key   | What it does                                                                                                                |
| ----- | --------------------------------------------------------------------------------------------------------------------------- |
| Space | Closes the port, or range of ports, to your network, or opens it again. Closed ports stay closed when the project restarts. |
| `l`   | Turns LAN access on or off for the project.                                                                                 |
| Esc   | Goes back.                                                                                                                  |

Under the list, ampul explains the port you're on: where devices reach it, why a port isn't shared and what to change in your app, or which other program on your machine holds a port. `ampul ls` shows the ports open to your network after the word `network`.

### Containers inside the container

Select the container engine to run Podman, docker and docker compose inside your project. Databases and services started by tools such as Aspire, docker compose or Testcontainers then run inside the project, just as they would on a normal machine, and the ports they publish are forwarded to your machine like any other. Health checks run too, so tools that wait for a container to be healthy work as they are. Their images and data are kept across rebuilds and removed with `ampul rm`.

### Builds and disk space

`ampul rebuild` only does the work that is needed:

- **Nothing changed in the tools:** the image stays as it is, and only the container is replaced, which takes seconds.
- **You changed a project's tools:** the default tools are reused as they are. Tools after the change are installed again, from the downloads ampul keeps.
- **`ampul update` brought new versions:** the image is built again, but only what is new is downloaded. Downloads, Ubuntu packages and package lists are kept in the container engine's build cache, and shared by all projects. A download no build has used for 30 days is removed.

An image is named after what it holds, `ampul-tools:<hash>`, not after a project. Projects with the same tools and versions share one image, so another one takes no extra space. Projects with different tools share the layers they have in common, with Podman and Docker. The default tools come first in every image, so keep them if you want projects to share the most. With Docker's containerd image store only the default tools are shared, so a tool you add to several projects, such as Neovim, takes its space in each.

After every rebuild and `ampul rm`, ampul removes the images that no project uses any more. With Docker it also removes the layers ampul left in Docker's build cache: right away when Docker uses its containerd image store, which keeps a second copy of them with the image, and otherwise once they are a day old. With Podman it removes what builds that failed left behind, once that is an hour old. The downloads stay. Images and build cache that aren't ampul's are never removed.

To free more space yourself:

| To free                            | Run                                                                              |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| Everything in Docker's build cache | `docker builder prune --all`                                                     |
| Apple container's build cache      | `container builder delete --force`, or delete it on the container runtime screen |
| Package caches, which ampul keeps  | Remove folders in `~/.cache` inside a project                                    |

To install every tool in the image again, for example because one is broken, run `ampul rebuild <name> --fresh`.

### What survives a rebuild

| Kept                                                                    | Replaced                                    |
| ----------------------------------------------------------------------- | ------------------------------------------- |
| Package caches in `~/.cache`, and Neovim's plugins and language servers | Cloned repositories, which are cloned again |
| Mounted folders, which stay on your machine                             | Installed tools, and links to your dotfiles |
| Images and data of containers run inside the project                    | Everything else in the container            |
| Project settings                                                        | Files in `~/work` of an isolated project    |

## Make it yours

### Dotfiles

ampul ships no dotfiles. Yours live in `~/.config/ampul/dotfiles`, laid out exactly like a home folder: each file in it is linked into the home folder of every container, at the same place.

| On your machine                                  | In the container          |
| ------------------------------------------------ | ------------------------- |
| `~/.config/ampul/dotfiles/.bashrc`               | `~/.bashrc`               |
| `~/.config/ampul/dotfiles/.config/nvim/init.lua` | `~/.config/nvim/init.lua` |

Every project gets all of your dotfiles, whichever tools it has. Your file takes the place of the one Ubuntu puts in the home folder, such as `.bashrc`; where you have none, Ubuntu's stays. Tools with a setup step use your config for it: with a Neovim config, setup installs the plugins pinned in its `lazy-lock.json`.

To apply a change to a running project:

```sh
ampul setup api
```

That copies your dotfiles in again, reruns each tool's setup and relinks git and SSH. To push only your latest dotfiles, without the rest:

```sh
ampul setup --config-only api
```

This replaces the container's copy of your dotfiles and links each one into place, overwriting any file, folder or link that is there. Links to dotfiles you deleted are removed.

### Add a tool

```sh
npm run modules:add
```

This asks how the tool installs, checks that the packages or downloads exist and match their checksums, and tests it in a container before adding it. Run from source with `npm run dev`, ampul uses the `modules/` folder of the checkout, so the new tool appears in `ampul new` and `ampul config` straight away. Once it is pushed to `main`, it is published in a new catalog, and the installed `ampul` gets it with `ampul update`.

A tool is a folder in [`modules/`](modules) and nothing else: ampul has no code for any one tool. What it requires, what it can't be selected with, what it installs, and what the container needs to run it are all fields of its `module.json`, described in [`modules/README.md`](modules/README.md).

### Update a tool's version

```sh
npm run modules:outdated                          # every tool, its version and the latest one
npm run modules:update-version -- neovim          # pin the latest version
npm run modules:update-version -- neovim 0.12.7   # pin a given version
npm run modules:update-version -- node@24         # pin one version of a tool with versions
npm run modules:update-version -- --all           # pin every outdated tool to its latest
npm run modules:update-version -- apt-snapshot    # pin Ubuntu packages to today's snapshot
```

The new version is downloaded, its checksums are recorded and verified, and it is tested in a container before anything changes. Try it with `npm run dev -- rebuild <name>`. Once it is pushed to `main`, it is published in a new catalog: run `ampul update`, then `ampul rebuild <name>` to use it.

## Configuration

| Path                            | What it holds                                                   |
| ------------------------------- | --------------------------------------------------------------- |
| `~/.config/ampul/settings.json` | Your settings, described below.                                 |
| `~/.config/ampul/dotfiles/`     | Your [dotfiles](#dotfiles).                                     |
| `~/.ampul/projects/<name>.json` | A project's settings. Change them with `ampul config <name>`.   |
| `~/.ampul/ssh_config`           | The SSH hosts of projects with [SSH access](#connect-over-ssh). |

`~/.config/ampul` holds nothing about any one project, so you can keep it in a git repository and bring the same settings and dotfiles to every machine. Project settings stay apart in `~/.ampul/projects`. [Platform notes](#platform-notes) list where these folders are on each system.

### settings.json

ampul writes every setting into the file, with its current value:

```json
{
  "ampulVersion": "1.0.3",
  "runtime": "podman",
  "containerUser": "dev",
  "ignoredPorts": []
}
```

| Setting         | Meaning                                                                                                                                                                                                 | Default  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `ampulVersion`  | The version of ampul that last wrote the file. ampul keeps it up to date.                                                                                                                               |          |
| `runtime`       | `podman`, `docker` or `apple` always uses that one; see [choose a container runtime](#choose-a-container-runtime). `auto` uses Podman when it is installed, then Docker, then Apple container on macOS. | `podman` |
| `containerUser` | Your user in the containers: lowercase letters, digits, `-` and `_`. Run `ampul rebuild` for a project to use a new name.                                                                               | `dev`    |
| `ignoredPorts`  | Ports that are never [forwarded](#ports) to your machine, such as `[9229]`. Applies to projects started after the change.                                                                               | `[]`     |

ampul checks the file every time it starts. A file that isn't JSON, a setting it doesn't know or a value of the wrong type stops it with a message saying what to fix. A setting you remove comes back with its default.

After an update, ampul reads the file as it is and, when it still fits, records the new version in it. When a setting has changed in a way the file no longer fits, ampul says the file does not work with this version and lists what to fix. Delete the file to answer the first-run questions again.

On macOS, a `settings.json` from an earlier ampul with `"runtime": "auto"` keeps the runtime `auto` chose then: ampul writes `apple`, `podman` or `docker` into it, so your projects stay where they are. Up to ampul 5.0.0, `auto` chose Apple container on macOS when it was installed.

### Choose a container runtime

ampul uses Podman by default. To use Docker, or Apple container on a Mac:

1. Install the runtime and start it:
   - Docker: Docker Desktop, or on macOS Colima, OrbStack or Rancher Desktop. On Linux, [Docker Engine](https://docs.docker.com/engine/install/).
   - Apple container (macOS 26 or newer on Apple silicon): `brew install container`, then `container system start`.
2. In [`settings.json`](#settingsjson), change `"runtime": "podman"` to `"runtime": "docker"` or `"runtime": "apple"`. Or delete the file and answer the first-run questions again.
3. Run `ampul doctor` to check that ampul reaches the runtime.
4. Run `ampul rebuild <project>` for each project you already have. Each runtime keeps its own containers, images and volumes, so a project built with Podman isn't there under Docker or Apple container until you rebuild it. Your code and project settings stay as they are.

To use a runtime for a single command, set the `AMPUL_RUNTIME` environment variable to `podman`, `docker` or `apple`, for example `AMPUL_RUNTIME=docker ampul ls`. `apple` works on macOS only.

What changes with each runtime on your system is in the [platform notes](#platform-notes). LAN access needs Podman.

## Platform notes

Everything above works the same on every system. The differences are in how you set up the container engine, which folders it can mount, how devices on your network reach your projects, and where ampul keeps its files. Logs hold the last ten builds, setups, removals and port forwarding runs for each project.

### macOS

- **Apple container** runs each container in its own small virtual machine. Install it with `brew install container`, then start its service with `container system start`; ampul offers to start the service when it isn't running.
- **Memory with Apple container:** each project gets its own CPUs and memory: 4 CPUs and 4 GB, or 8 GB when it has the container engine. Change them in `ampul config`, from 2 to 16 of each in steps of 2: it warns when a choice leaves macOS fewer than 3 CPUs or 4 GB, and won't offer more than your Mac has. They apply when you rebuild. A virtual machine keeps the memory its apps freed until it stops, so stop projects you aren't using with `ampul stop`, and macOS gets their memory back.
- **Builds with Apple container** run in a separate virtual machine, the builder. ampul starts it for each build with 2 CPUs fewer than your Mac has (at most 8) and half your Mac's memory less 2 GB (4 to 8 GB), and stops it afterwards to give the memory back. It is not started when the image needs no build. It keeps its build cache when it stops, so later builds are quick. A builder started at another size starts without its cache.
- **Package caches with Apple container:** a volume can be used by only one running container at a time, so each project has its own `~/.cache`, kept across rebuilds and removed with `ampul rm`, instead of one shared by every project.
- **Hostname with Apple container:** inside a project it is `ampul-<project>` rather than `<project>`, so your shell prompt shows the longer name. See the known issues below.
- **SSH with Apple container:** the container uses your Mac's SSH agent, so keys you added there work inside, and a passphrase you enter in the container is kept by your Mac's agent.
- **Podman**, the default, runs containers inside a Linux virtual machine, called the Podman machine. Install it with `brew install podman`; ampul offers to create and start the machine for you.
- **Memory with Podman:** builds need it, so give the Podman machine at least 4 GB, or 6 to 8 GB for larger projects. `ampul doctor` checks this and shows the command to change it.
- **Docker:** use Docker Desktop, Colima, OrbStack or Rancher Desktop. ampul tells them apart by the Docker context you use.
- **Stopping and starting the runtime** with `S` stops Apple container's service with `container system stop`, the Podman machine with `podman machine stop`, Docker Desktop with `docker desktop stop` (or by quitting the app on versions before 4.37), Colima with `colima stop`, OrbStack with `orb stop` and Rancher Desktop with `rdctl shutdown`, after stopping every container. Starting runs their start commands and waits until the runtime answers.
- **The container runtime screen with Apple container** also shows each container's IP address, CPUs and memory limit, the space each volume takes, and the kernel. It can give back the disk space a running container freed, shows a container's boot log with `b`, and has a Builder section, which shows whether the image builder runs and its CPUs and memory, and starts it at a size you pick, stops or deletes it.
- **Mounted folders:** Apple container can mount any folder your user can open. Podman and Docker can see the folders in your home folder out of the box. To mount a folder somewhere else with them, such as an external drive under `/Volumes`, add it to the shared folders in their settings first. ampul warns you when you pick such a folder, and tells you how to share it if the container can't see it. Changes you make on your Mac don't send file events into the container, so tools that watch files may need polling turned on.
- **LAN access** works with Podman, and needs the Podman machine to run as root. To switch it, run `podman machine stop && podman machine set --rootful && podman machine start`; ampul shows this command when you turn LAN access on and the machine isn't rootful. ampul gives each project with LAN access its own address inside the Podman machine, on a network called `ampul-lan`, and opens its ports on your Mac through the Podman machine's network. The first time a device connects, macOS may ask whether `gvproxy` may accept incoming connections: allow it. If devices still can't connect, check that your terminal is allowed under System Settings › Privacy & Security › Local Network. With Docker, LAN access isn't available, as Docker Desktop hides the address of the device that connects. With Apple container it isn't available either: each container gets an address only your Mac reaches, and Apple container has no way to share a port with your network that keeps the address of the device that connects. Every port is still forwarded to `localhost`.

#### Known Apple container issues

ampul works around these, or can't, as of Apple container 1.7.1. Check them again after upgrading it.

- **A file made with no read permission for its owner** (mode 0200) can't be created in a mounted folder, and one made on your Mac with that mode can't be opened in the container ([apple/container#1344](https://github.com/apple/container/issues/1344)). ampul can't work around it. Create the file readable, then remove the read permission.
- **Published ports cut long replies short** ([apple/container#2554](https://github.com/apple/container/issues/2554)). ampul publishes no port, and reaches each container at its own address instead.
- **`/dev/fuse` belongs to root** ([apple/container#446](https://github.com/apple/container/issues/446)). The container engine in a project runs as root, so it isn't affected.
- **No file events from your Mac** reach a mounted folder ([apple/container#141](https://github.com/apple/container/issues/141)). Turn on polling in tools that watch files.
- **A volume can be used by only one running container** at a time. Each project gets its own package cache instead of a shared one.
- **`container build --quiet` hangs** before it builds anything. The module update and add commands build their test image without it.
- **A new volume belongs to root.** The container gives your user the package cache when it starts.
- **A volume is formatted without a directory index**, so creating a file in a folder that holds many files gets slower the more it holds. A Postgres database that is cleared before every test can make a test run many times slower. The container engine formats its volume again as a normal ext4 the first time it starts, keeping the images, containers and volumes it holds.
- **There is no `--privileged`.** A project with the container engine gets every capability with `--cap-add ALL --masked-path NONE --read-only-path NONE` instead.
- **`container exec --tty` leaves output processing on** in your terminal, so each line feed a program sends arrives as a carriage return and a line feed. ampul turns it off once the shell has started, as Podman and Docker do themselves.
- **There is no `--hostname`, and a container may not change its own.** With Apple container, the hostname inside a project, which your shell prompt shows, is `ampul-<project>`. With Podman and Docker it is `<project>`. The names of containers and volumes start with `ampul-<project>` with every engine.

| What             | Location                                                       |
| ---------------- | -------------------------------------------------------------- |
| `ampul` binary   | `~/.local/bin`                                                 |
| Config folder    | `~/.config/ampul`, or `$XDG_CONFIG_HOME/ampul`                 |
| Project settings | `~/.ampul/projects`                                            |
| Logs             | `~/.local/state/ampul/logs/<name>`, or under `$XDG_STATE_HOME` |
| Module catalog   | `~/.local/state/ampul/catalog`, or under `$XDG_STATE_HOME`     |

With Homebrew, the binary is in the `bin` folder of `brew --prefix` instead.

### Linux

- **Podman** runs natively, with no virtual machine. Install it from your distribution, for example `sudo apt install podman`.
- **Docker:** install [Docker Engine](https://docs.docker.com/engine/install/). If ampul says Docker refused the connection, add yourself to the `docker` group with `sudo usermod -aG docker $USER`, then log out and back in.
- **Stopping and starting the runtime** with `S`: Podman has no service to stop, so `S` stops every running container. Docker Engine stops and starts with `sudo systemctl stop docker.socket docker.service`, which asks for your password; rootless Docker with `systemctl --user stop docker`, and Docker Desktop with `docker desktop stop`.
- **LAN access** works with Podman and shares your machine's network with the project's container. Every port an app listens on at all addresses is reachable at your machine's IP address, devices keep their own address, and broadcast and multicast reach the apps too. As the ports are your machine's own, the ports screen shows them but can't close one: have the app listen on `localhost`, or block the port in your firewall. Turning LAN access on or off applies when you rebuild the project; until then, the ports screen says so. A project with LAN access can't also have the container engine, which would change your machine's network.

File locations are the same as on macOS.

### Windows

- **Podman:** install [Podman Desktop](https://podman.io). Like on macOS, it runs containers inside a Podman machine, which ampul offers to create and start. The same memory advice applies.
- **Docker:** use Docker Desktop. Version 4.37 or later lets ampul start and stop it; with an earlier one, start it yourself before you use ampul.
- **Stopping and starting the runtime** with `S` stops the Podman machine with `podman machine stop`, or Docker Desktop with `docker desktop stop`, after stopping every container.
- **Mounted folders** can be on any drive that is part of your computer, such as `C:\Users\you\code`. Network drives can't be mounted.
- **LAN access** isn't available on Windows. Every project reaches devices on your network, and ports are forwarded to `localhost`.

| What             | Location                           |
| ---------------- | ---------------------------------- |
| `ampul` binary   | `%LOCALAPPDATA%\Programs\ampul`    |
| Config folder    | `%USERPROFILE%\.config\ampul`      |
| Project settings | `%USERPROFILE%\.ampul\projects`    |
| Logs             | `%LOCALAPPDATA%\ampul\logs\<name>` |
| Module catalog   | `%LOCALAPPDATA%\ampul\catalog`     |

## Troubleshooting

Start with `ampul doctor`. It checks everything ampul depends on and tells you how to fix each problem. When a step fails, ampul shows the end of its output and where to find the full log.

| Problem                               | Fix                                                                                                                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The installer says Node.js is too old | Install Node.js 26 or newer, for example with your Node.js version manager, then run `npm run cli:install` again.                                                                      |
| The container engine is not running   | Let ampul start it when it offers, press `S` on the home screen, or run the command `ampul doctor` shows.                                                                              |
| Builds or containers get killed       | The container engine is out of memory. With Apple container, give the project more memory in `ampul config`. With Podman, `ampul doctor` shows how to give the Podman machine more.    |
| A port shows as in use here           | Another program or project on your machine uses it. Stop that one, and ampul forwards the port within seconds.                                                                         |
| A port isn't forwarded                | Check that your app runs, then read the project's `ports` log and `/tmp/ampul/port-forwards.log` inside.                                                                               |
| A device can't reach a port           | Run `ampul ports <name>`: it says why the port isn't open to your network and what to change. See [platform notes](#platform-notes) for the macOS firewall and Local Network settings. |
| A Neovim tool didn't install          | Read `/tmp/ampul/setup.log` in the container, then run `:Mason` or `:Lazy restore`, or `ampul setup <name>`.                                                                           |
| Your dotfiles could not be linked     | Read `/tmp/ampul/setup.log` in the container. It names the file or folder in the way.                                                                                                  |
| settings.json is not valid            | Fix what the message lists, or delete the file and answer the first-run questions again.                                                                                               |
| The container cannot see a folder     | ampul tells you how to share it with Podman or Docker on your system. See [platform notes](#platform-notes).                                                                           |
| A mounted folder no longer exists     | You moved or deleted it. Point the project at its new place with `ampul config`, then run `ampul rebuild`.                                                                             |
| The inner container engine misbehaves | Read `/tmp/ampul/container-engine.log` in the container.                                                                                                                               |

## Uninstall

If you installed ampul with Homebrew, run `ampul purge` first if you also want to remove all your projects, then:

```sh
brew uninstall ampul
```

If you built it from source, run this in your clone of the repo:

```sh
npm run cli:uninstall
```

This offers to remove all your projects first, then deletes the `ampul` binary. It deletes every `ampul` on your `PATH`, so run it before you install ampul with Homebrew, not after.

Both ways leave your settings and dotfiles in `~/.config/ampul` as they are, and your clone of the repo.

## License

[MIT](LICENSE)
