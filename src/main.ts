import { forwarderCommandName } from './forwarding/forwarderCommand.ts'
import { ampulVersion } from './version.ts'

// Loading the terminal UI and every command takes most of ampul's start time and tens of
// megabytes of memory. Printing the version and the port forwarder, which runs in the background
// for as long as a container does, go without them.
const versionFlags = new Set(['--version', '-v', 'version'])

const [commandName = '', ...rest] = process.argv.slice(2)
if (versionFlags.has(commandName)) {
  process.stdout.write(`ampul ${ampulVersion}\n`)
} else if (commandName === forwarderCommandName) {
  const { runPortForwarder } = await import('./forwarding/forwarderProcess.ts')
  process.exitCode = await runPortForwarder(rest)
} else {
  const { runApplication } = await import('./application.tsx')
  await runApplication(process.argv.slice(2))
}
