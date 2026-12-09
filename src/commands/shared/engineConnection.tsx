import type { ContainerEngine } from '../../engine/ContainerEngine.ts'
import {
  createEngine,
  diagnoseEngine,
  type EngineDiagnosis,
  type EngineRepair,
} from '../../engine/engineReadiness.ts'
import { runtimeControlFor } from '../../engine/runtimeControl.ts'
import { Problem } from '../../problems/Problem.ts'
import { UserCancelled } from '../../problems/UserCancelled.ts'
import { LogFile } from '../../tasks/LogFile.ts'
import { ProblemView } from '../../ui/components/ProblemView.tsx'
import { Question } from '../../ui/components/Question.tsx'
import { SelectList } from '../../ui/components/SelectList.tsx'
import { runTasks } from '../../ui/runTasks.tsx'
import { showInteractiveScreen } from '../../ui/terminal.tsx'
import { withSpinner } from '../../ui/withSpinner.tsx'
import { startRuntime } from './runtimePower.tsx'

const repairAttempts = 2

type RepairChoice = 'repair' | 'quit'

async function offerRepair(problem: Problem, repair: EngineRepair): Promise<boolean> {
  const choice = await showInteractiveScreen<RepairChoice>(
    (finish) => (
      <>
        <ProblemView problem={problem} />
        <Question title="ampul can fix this for you">
          <SelectList<RepairChoice>
            options={[
              { value: 'repair', label: repair.offer, hint: `runs: ${repair.command.join(' ')}` },
              { value: 'quit', label: 'Quit, I will fix it myself' },
            ]}
            onSelect={finish}
            onCancel={() => finish('quit')}
            cancelLabel="quit"
          />
        </Question>
      </>
    ),
    (answer) => (answer === 'quit' ? <ProblemView problem={problem} /> : null),
  )
  return choice === 'repair'
}

async function runRepair(engine: ContainerEngine, repair: EngineRepair): Promise<void> {
  const [, ...args] = repair.command
  const result = await runTasks(
    [
      {
        title: repair.progressTitle,
        run: async (context) => {
          const exitCode = await engine.stream(args, {
            onOutput: context.output,
            onLine: context.outputLine,
            detached: true,
          })
          if (exitCode !== 0) {
            throw new Problem(`${repair.progressTitle} failed`, {
              fixes: [
                {
                  description: 'Run it yourself to see what is wrong',
                  command: repair.command.join(' '),
                },
              ],
            })
          }
        },
      },
    ],
    new LogFile('engine', 'repair'),
  )
  if (!result.succeeded) throw result.problem
}

interface Offer {
  repair: EngineRepair
  run: () => Promise<void>
}

// What ampul offers to do about it: the repair the diagnosis names, or, when the runtime is
// only stopped, starting it the way stopping and starting it from ampul does.
async function offerFor(
  engine: ContainerEngine,
  diagnosis: Extract<EngineDiagnosis, { ready: false }>,
): Promise<Offer | undefined> {
  const { repair } = diagnosis
  if (repair) return { repair, run: () => runRepair(engine, repair) }
  if (!diagnosis.runtimeStopped) return undefined
  const control = await runtimeControlFor(engine)
  const [firstStep] = control.startSteps ?? []
  if (!firstStep || firstStep.needsTerminal) return undefined
  return {
    repair: {
      offer: `Start ${control.name} now`,
      progressTitle: `Starting ${control.name}`,
      command: firstStep.command,
    },
    run: () => startRuntime(engine, control),
  }
}

export async function connectToEngine(interactive: boolean): Promise<ContainerEngine> {
  const engine = createEngine()
  let diagnosis: EngineDiagnosis = await withSpinner(
    `Connecting to ${engine.displayName}`,
    diagnoseEngine(engine),
  )
  for (let attempt = 0; attempt < repairAttempts && !diagnosis.ready; attempt++) {
    if (!interactive) break
    const offer = await offerFor(engine, diagnosis)
    if (!offer) break
    if (!(await offerRepair(diagnosis.problem, offer.repair))) throw new UserCancelled()
    await offer.run()
    diagnosis = await diagnoseEngine(engine)
  }
  if (!diagnosis.ready) throw diagnosis.problem
  return engine
}
