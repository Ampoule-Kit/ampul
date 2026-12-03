import { spawnSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import tty from 'node:tty'

const pollMilliseconds = 25
const longestWaitMilliseconds = 3000

// Runs stty on this process's terminal. stty opens the terminal itself rather than inheriting
// standard input: the attached command reads from that, and must keep it as it is.
function stty(args: string[]): string | undefined {
  const result = spawnSync('sh', ['-c', 'stty "$@" </dev/tty', 'stty', ...args], {
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  return result.status === 0 ? result.stdout.toString() : undefined
}

function isLineEditing(settings: string): boolean {
  return !/(^|\s)-icanon(\s|$)/.test(settings)
}

// Checks the file descriptor itself: reading process.stdin would open a stream on the
// terminal, which then competes with the attached command for what you type.
export function stdinIsTerminal(): boolean {
  return tty.isatty(0)
}

// Apple's `container exec --tty` turns off line editing and echo on this terminal, but leaves
// output processing on, so the terminal turns each line feed the program sends into a carriage
// return and a line feed. Full-screen programs such as Neovim move the cursor down a line with a
// line feed, so their updates land in the wrong column and leave parts of the screen stale until
// the next full redraw. This waits until the command has taken over the terminal, then turns
// output processing off, as Podman and Docker do themselves. The command restores the terminal
// as it found it when it ends.
export async function turnOffOutputProcessingOnceRaw(isRunning: () => boolean): Promise<void> {
  for (let waited = 0; waited < longestWaitMilliseconds; waited += pollMilliseconds) {
    if (!isRunning()) return
    const settings = stty(['-a'])
    if (settings === undefined) return
    if (!isLineEditing(settings)) {
      stty(['-opost'])
      return
    }
    await wait(pollMilliseconds)
  }
}
