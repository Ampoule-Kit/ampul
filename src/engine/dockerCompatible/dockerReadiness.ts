import { Problem, type ProblemFix } from '../../problems/Problem.ts'
import { isLinux, isMacOS } from '../../system/platform.ts'
import { outputLines } from '../../text/lines.ts'
import type { EngineFault } from '../engineDiagnosis.ts'

export function diagnoseDocker(errorOutput: string): EngineFault {
  const permissionDenied = /permission denied/i.test(errorOutput)
  const fixes: ProblemFix[] = []
  if (isLinux && permissionDenied) {
    fixes.push({
      description: 'Let your user talk to Docker, then log out and back in',
      command: 'sudo usermod -aG docker $USER',
    })
  } else if (isLinux) {
    fixes.push({ description: 'Start the Docker service', command: 'sudo systemctl start docker' })
  } else if (isMacOS) {
    fixes.push(
      { description: 'Open Docker Desktop and wait until it says it is running' },
      { description: 'Or, if you use Colima', command: 'colima start' },
    )
  } else {
    fixes.push({ description: 'Open Docker Desktop and wait until it says it is running' })
  }
  return {
    runtimeStopped: !permissionDenied,
    problem: new Problem(
      permissionDenied ? 'Docker refused the connection' : 'The Docker engine is not running',
      {
        explanation: permissionDenied
          ? 'Docker is running, but your user is not allowed to use it.'
          : 'Docker is installed, but its engine is not reachable.',
        outputTail: outputLines(errorOutput),
        fixes,
      },
    ),
  }
}
