import type { CommandDefinition } from '../cli/CommandDefinition.ts'
import { findCommand, unknownCommandProblem } from '../cli/commandLookup.ts'
import type { Problem } from '../problems/Problem.ts'
import { configCommand } from './config.tsx'
import { doctorCommand } from './doctor/doctor.tsx'
import { engineCommand } from './engine.tsx'
import { createHelpCommand } from './help.ts'
import { listCommand } from './list.tsx'
import { newProjectCommand } from './newProject.tsx'
import { portsCommand } from './ports.tsx'
import { purgeCommand } from './purge.tsx'
import { rebuildCommand } from './rebuild.tsx'
import { removeCommand } from './remove.tsx'
import { setupCommand } from './setup.tsx'
import { startCommand } from './start.tsx'
import { stopCommand } from './stop.tsx'
import { updateCommand } from './update.tsx'

const helpCommand = createHelpCommand(allCommands)

export function allCommands(): CommandDefinition[] {
  return [
    newProjectCommand,
    startCommand,
    stopCommand,
    listCommand,
    portsCommand,
    configCommand,
    rebuildCommand,
    setupCommand,
    removeCommand,
    purgeCommand,
    updateCommand,
    engineCommand,
    doctorCommand,
    helpCommand,
  ]
}

export function commandNamed(name: string): CommandDefinition | undefined {
  return findCommand(allCommands(), name)
}

export function unknownCommand(name: string): Problem {
  return unknownCommandProblem(allCommands(), name)
}
