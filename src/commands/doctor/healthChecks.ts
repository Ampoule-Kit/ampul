import fs from 'node:fs'
import path from 'node:path'
import sea from 'node:sea'
import { catalogDirectory, isUsingRepositoryCatalog } from '../../catalog/catalogDirectory.ts'
import type { ContainerEngine } from '../../engine/ContainerEngine.ts'
import type { HealthCheck } from '../../engine/engineDiagnosis.ts'
import { createEngine } from '../../engine/engineReadiness.ts'
import { moduleCatalog } from '../../modules/moduleCatalog.ts'
import { asProblem } from '../../problems/Problem.ts'
import { findExecutable } from '../../system/executables.ts'
import { displayPath, homeDirectory, isRunningAsRoot } from '../../system/platform.ts'
import { captureCommand } from '../../system/processes.ts'
import { describeRuntime } from '../shared/runtimeDescription.ts'

function failureFrom(title: string, error: unknown): HealthCheck {
  const problem = asProblem(error)
  return {
    title,
    status: 'fail',
    detail: [problem.title, problem.explanation].filter(Boolean).join('. '),
    fixes: problem.fixes,
  }
}

async function runtimeChecks(): Promise<HealthCheck[]> {
  let engine: ContainerEngine
  try {
    engine = createEngine()
  } catch (error) {
    return [failureFrom('Container runtime', error)]
  }
  const [description, fault, engineChecks] = await Promise.all([
    describeRuntime(engine),
    engine.diagnose(),
    engine.healthChecks(),
  ])
  return [
    { title: 'Container runtime', status: 'pass', detail: description },
    fault
      ? failureFrom('Container engine', fault.problem)
      : { title: 'Container engine', status: 'pass', detail: 'Running and reachable.' },
    ...engineChecks,
  ]
}

async function gitChecks(): Promise<HealthCheck[]> {
  if (!findExecutable('git')) {
    return [
      {
        title: 'git',
        status: 'fail',
        detail:
          'git is not installed, so containers get no git config and folders cannot be copied by git.',
        fixes: [{ description: 'Install git: https://git-scm.com/downloads' }],
      },
    ]
  }
  const { stdout } = await captureCommand('git', ['config', '--global', 'user.name'])
  return [
    stdout.trim()
      ? {
          title: 'git',
          status: 'pass',
          detail: `Commits in containers are made as ${stdout.trim()}.`,
        }
      : {
          title: 'git',
          status: 'warn',
          detail: 'No user.name is set, so commits made in containers have no author.',
          fixes: [
            { description: 'Set your name', command: 'git config --global user.name "Your Name"' },
          ],
        },
  ]
}

function sshCheck(): HealthCheck {
  const sshDirectory = path.join(homeDirectory, '.ssh')
  if (fs.existsSync(sshDirectory)) {
    return {
      title: 'SSH',
      status: 'pass',
      detail: `${displayPath(sshDirectory)} is shared with containers, read-only.`,
    }
  }
  return {
    title: 'SSH',
    status: 'warn',
    detail: 'There is no ~/.ssh, so SSH repository URLs will not clone. HTTPS URLs still work.',
    fixes: [{ description: 'Create a key', command: 'ssh-keygen -t ed25519' }],
  }
}

function installationCheck(): HealthCheck | undefined {
  if (!sea.isSea()) return undefined
  const onPath = findExecutable('ampul')
  if (onPath && fs.realpathSync(onPath) === fs.realpathSync(process.execPath)) {
    return {
      title: 'ampul command',
      status: 'pass',
      detail: `Installed at ${displayPath(onPath)}.`,
    }
  }
  return {
    title: 'ampul command',
    status: 'warn',
    detail: onPath
      ? `Another ampul at ${displayPath(onPath)} comes first on your PATH and hides this one.`
      : `${displayPath(path.dirname(process.execPath))} is not on your PATH.`,
    fixes: [
      {
        description: 'Add it to your shell profile, then open a new terminal',
        command: `export PATH="${path.dirname(process.execPath)}:$PATH"`,
      },
    ],
  }
}

function userCheck(): HealthCheck {
  if (!isRunningAsRoot())
    return { title: 'User', status: 'pass', detail: 'Running as your normal user.' }
  return {
    title: 'User',
    status: 'fail',
    detail:
      'ampul runs as root. Containers would be built for root and your files would end up owned by root.',
    fixes: [{ description: 'Run ampul as your normal user, without sudo' }],
  }
}

function catalogCheck(): HealthCheck {
  const title = 'Module catalog'
  try {
    const { modules } = moduleCatalog()
    const source = isUsingRepositoryCatalog()
      ? `the modules/ folder of ${displayPath(catalogDirectory())}`
      : `catalog ${path.basename(catalogDirectory())}`
    return { title, status: 'pass', detail: `${modules.length} tools, from ${source}.` }
  } catch (error) {
    return failureFrom(title, error)
  }
}

export async function runHealthChecks(): Promise<HealthCheck[]> {
  const installation = installationCheck()
  const [runtime, git] = await Promise.all([runtimeChecks(), gitChecks()])
  return [
    catalogCheck(),
    ...runtime,
    ...git,
    sshCheck(),
    userCheck(),
    ...(installation ? [installation] : []),
  ]
}
