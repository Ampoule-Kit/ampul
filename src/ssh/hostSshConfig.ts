import fs from 'node:fs'
import path from 'node:path'
import { containerName, containerUser } from '../containers/naming.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { listProjectNames, loadProject } from '../projects/projectStore.ts'
import { ampulPaths, homeDirectory } from '../system/platform.ts'

// The SSH hosts of projects with SSH access. ampul rewrites the file, and ~/.ssh/config includes it.
const ampulSshConfigFile = ampulPaths.sshConfig
const userSshDirectory = path.join(homeDirectory, '.ssh')
const userSshConfigFile = path.join(userSshDirectory, 'config')
const sshSessionScript = '/opt/ampul/ssh-session.sh'

export function sshHostName(projectName: string): string {
  return containerName(projectName)
}

function configArgument(value: string): string {
  return /\s/.test(value) ? `"${value}"` : value
}

function proxyCommand(engineExecutable: string, projectName: string): string {
  // ssh reads % in a ProxyCommand as the start of a token.
  const executable = configArgument(engineExecutable).replaceAll('%', '%%')
  return `${executable} exec --interactive --user root ${containerName(projectName)} ${sshSessionScript}`
}

export function sshHostsConfig(
  projectNames: string[],
  engineExecutable: string,
  user: string,
): string {
  const header = [
    '# Written by ampul: one host for each project with SSH access. ampul rewrites this file;',
    '# turn SSH access on or off with ampul config.',
  ].join('\n')
  const hosts = projectNames.map((name) =>
    [
      `Host ${sshHostName(name)}`,
      `  User ${user}`,
      `  ProxyCommand ${proxyCommand(engineExecutable, name)}`,
      // The connection never leaves this machine, and a rebuild can give the container new host
      // keys, so there is nothing to verify.
      '  StrictHostKeyChecking no',
      '  UserKnownHostsFile /dev/null',
      '  LogLevel ERROR',
    ].join('\n'),
  )
  return [header, ...hosts].join('\n\n') + '\n'
}

export function includeLine(file: string): string {
  return `Include ${configArgument(file.split(path.sep).join('/'))}`
}

// The Include goes first: below a Host line, it would only apply to that host.
export function withAmpulInclude(userConfig: string, file: string): string {
  const line = includeLine(file)
  if (userConfig.split(/\r?\n/).some((each) => each.trim() === line)) return userConfig
  const comment = '# Added by ampul: the SSH hosts of ampul projects. Keep it above every Host.'
  return `${comment}\n${line}\n${userConfig ? `\n${userConfig}` : ''}`
}

function projectsWithSsh(): string[] {
  return listProjectNames().filter((name) => {
    try {
      return loadProject(name).ssh
    } catch {
      return false
    }
  })
}

function includeAmpulHosts(): void {
  fs.mkdirSync(userSshDirectory, { recursive: true, mode: 0o700 })
  const current = fs.existsSync(userSshConfigFile) ? fs.readFileSync(userSshConfigFile, 'utf8') : ''
  const updated = withAmpulInclude(current, ampulSshConfigFile)
  if (updated !== current) fs.writeFileSync(userSshConfigFile, updated, { mode: 0o600 })
}

// Writes a host for each project with SSH access. ~/.ssh/config is only touched once a project
// has SSH access, to include the hosts.
export function syncHostSshConfig(engine: ContainerEngine): void {
  const names = projectsWithSsh()
  if (names.length === 0 && !fs.existsSync(ampulSshConfigFile)) return
  fs.mkdirSync(path.dirname(ampulSshConfigFile), { recursive: true })
  fs.writeFileSync(
    ampulSshConfigFile,
    sshHostsConfig(names, engine.selection.executable, containerUser()),
  )
  if (names.length > 0) includeAmpulHosts()
}

export function hasPublicSshKey(): boolean {
  try {
    return fs.readdirSync(userSshDirectory).some((entry) => entry.endsWith('.pub'))
  } catch {
    return false
  }
}
