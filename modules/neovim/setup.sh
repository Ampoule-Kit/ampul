NEOVIM_CONFIG=$HOME/.config/nvim
NEOVIM_DATA=$HOME/.local/share/nvim

# Plugins, language servers and parsers follow from your dotfiles, so they are the same in every
# project. They live in ~/.cache, which a rebuild keeps, and which projects share with Podman and
# Docker: downloading and compiling them takes minutes, and they can take more than a gigabyte.
# Each Neovim version, Ubuntu release and user has its own, as they hold compiled code and paths.
keep_neovim_data() {
  local version store folder
  version=$(nvim --version | sed -n '1s/^NVIM v\([0-9]*\.[0-9]*\).*/\1/p')
  [ -n "$version" ] || return 0
  store=$HOME/.cache/ampul/neovim-$version-$(. /etc/os-release && echo "$VERSION_ID")-$(id -un)
  mkdir -p "$store" "$NEOVIM_DATA"
  for folder in lazy mason site; do
    # A container set up before this keeps the folder it has until it is rebuilt.
    if [ -e "$NEOVIM_DATA/$folder" ] && [ ! -L "$NEOVIM_DATA/$folder" ]; then continue; fi
    mkdir -p "$store/$folder"
    ln -sfn "$store/$folder" "$NEOVIM_DATA/$folder"
  done
  # Another project may be setting up the same folders: wait for it.
  exec {neovim_lock}>"$store/.lock"
  flock "$neovim_lock"
}

if [ -f "$NEOVIM_CONFIG/lazy-lock.json" ] || [ -f "$NEOVIM_CONFIG/lua/language_tools.lua" ]; then
  keep_neovim_data
fi

if [ -f "$NEOVIM_CONFIG/lazy-lock.json" ]; then
  step "Installing the Neovim plugins pinned in lazy-lock.json"
  if ! nvim --headless "+Lazy! restore" "+Lazy! clean" "+Lazy! build base46" +qa >>"$LOG_FILE" 2>&1; then
    warn "Neovim plugins did not install cleanly. See $LOG_FILE, then run :Lazy restore in Neovim."
  fi
fi

if [ -f "$NEOVIM_CONFIG/lua/language_tools.lua" ]; then
  step "Installing language servers, formatters and treesitter parsers"
  if ! nvim --headless "+lua require('language_tools').install_all_then_quit()" 2>>"$LOG_FILE" | tee -a "$LOG_FILE"; then
    warn "Some Neovim tools did not install (listed above). See $LOG_FILE, then run :Mason in Neovim."
  fi
fi

if [ -n "${neovim_lock:-}" ]; then exec {neovim_lock}>&-; fi
