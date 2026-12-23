import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import type { Task } from './TaskRunner.ts'

// The log folder is read when the modules load, so it moves first: the logs of ampul on this
// machine stay untouched.
const stateFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'ampul-test-'))
process.env['XDG_STATE_HOME'] = stateFolder
process.env['LOCALAPPDATA'] = stateFolder
const { LogFile } = await import('./LogFile.ts')
const { TaskRunner } = await import('./TaskRunner.ts')

function runnerOf(tasks: Task[]) {
  const logFile = new LogFile('engine', 'task-runner-test')
  return { runner: new TaskRunner(tasks, logFile), logPath: logFile.path }
}

describe('the task runner', () => {
  after(() => {
    // Windows does not remove a folder while a log in it is open.
    if (process.platform !== 'win32') fs.rmSync(stateFolder, { recursive: true, force: true })
  })

  it('tells listeners about every change, and keeps a snapshot as it was', async () => {
    const { runner } = runnerOf([
      {
        title: 'Print',
        run: (context) => {
          context.outputLine('first')
          const earlier = runner.snapshot()
          context.outputLine('second')
          assert.deepEqual(earlier.tasks[0]?.recentOutput, ['first'])
          assert.equal(runner.isTaskRunning, true)
        },
      },
    ])
    let changes = 0
    const unsubscribe = runner.subscribe(() => {
      changes++
    })
    const result = await runner.run()
    unsubscribe()
    assert.equal(result.succeeded, true)
    assert.equal(runner.isTaskRunning, false)
    assert.deepEqual(runner.snapshot().tasks[0]?.recentOutput, ['first', 'second'])
    assert.equal(changes, 4)
  })

  it('stops at a task that fails, and logs its output and the failure', async () => {
    let ranNext = false
    const { runner, logPath } = runnerOf([
      {
        title: 'Break',
        run: (context) => {
          context.output('raw output\n')
          context.outputLine('last words')
          throw new Error('It broke')
        },
      },
      {
        title: 'Next',
        run: () => {
          ranNext = true
        },
      },
    ])
    const result = await runner.run()
    assert.equal(result.succeeded, false)
    assert.deepEqual(result.problem.outputTail, ['last words'])
    assert.equal(ranNext, false)
    const log = fs.readFileSync(logPath, 'utf8')
    assert.match(log, /Break[^]*raw output\n[^]*FAILED: /)
  })
})
