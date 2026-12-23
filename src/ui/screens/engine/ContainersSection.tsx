import { useState } from 'react'
import type { EngineManagement } from '../../../engine/management/EngineManagement.ts'
import { type ContainerRow, formatOptionalBytes } from '../../../engine/management/inventory.ts'
import { colors, symbols } from '../../theme.ts'
import { ContainerLogs } from './ContainerLogs.tsx'
import type { ScreenAction } from './engineActions.tsx'
import { InventorySection, type SectionProps } from './InventorySection.tsx'
import type { TableColumn, TableRow } from './Table.tsx'

const logsKey = 'l'

function kindText(row: ContainerRow): string {
  if (row.isBuilder) return 'image builder'
  if (row.projectName) return `ampul project ${row.projectName}`
  return ''
}

function stateCell(row: ContainerRow) {
  return {
    text: `${row.isRunning ? symbols.running : symbols.stopped} ${row.state}`,
    color: row.isRunning ? colors.success : colors.muted,
  }
}

function kindCell(row: ContainerRow) {
  return { text: kindText(row), color: row.projectName ? colors.accent : colors.muted }
}

const sizedColumns: TableColumn[] = [
  { title: 'NAME', width: 26 },
  { title: 'STATE', width: 11 },
  { title: 'IP', width: 15 },
  { title: 'CPUS', width: 6 },
  { title: 'MEMORY', width: 9 },
  { title: 'USAGE', width: 20 },
  { title: 'WHAT', width: 30 },
]

const sharedColumns: TableColumn[] = [
  { title: 'NAME', width: 26 },
  { title: 'STATE', width: 11 },
  { title: 'IMAGE', width: 30 },
  { title: 'USAGE', width: 24 },
  { title: 'WHAT', width: 26 },
]

function tableRow(row: ContainerRow, sizesEachContainer: boolean): TableRow {
  if (sizesEachContainer) {
    return {
      key: row.id,
      cells: [
        row.id,
        stateCell(row),
        row.address ?? '–',
        row.cpus === undefined ? '–' : String(row.cpus),
        formatOptionalBytes(row.memoryLimitBytes),
        row.usage ?? '–',
        kindCell(row),
      ],
    }
  }
  return {
    key: row.id,
    cells: [row.id, stateCell(row), row.image, row.usage ?? '–', kindCell(row)],
  }
}

function containerActions(row: ContainerRow, management: EngineManagement): ScreenAction[] {
  const { id, isRunning, projectName: project } = row
  const { commands } = management
  const actions: ScreenAction[] = [
    isRunning
      ? {
          key: 's',
          label: 'stop',
          commands: [commands.stopContainer(id)],
          done: `Stopped ${id}.`,
        }
      : {
          key: 's',
          label: 'start',
          commands: [commands.startContainer(id)],
          done: project
            ? `Started ${id}. Run ampul start ${project} to connect and forward its ports.`
            : `Started ${id}.`,
        },
    {
      key: 'd',
      label: 'delete',
      commands: [commands.deleteContainer(id)],
      refusal: row.isBuilder
        ? 'This is the image builder. Stop or delete it in the Builder section.'
        : undefined,
      confirmation: {
        title: `Delete the container ${id}?`,
        removes: [
          project
            ? `The container of the ampul project ${project}, with everything changed inside it, such as cloned repositories and isolated files. ampul rebuild ${project} creates it again.`
            : `The container ${id}, with everything changed inside it`,
        ],
        yesLabel: 'Delete',
      },
      done: `Deleted ${id}.`,
    },
    { key: logsKey, label: 'logs', commands: [commands.containerLogs(id, false)], done: '' },
  ]
  if (isRunning && commands.reclaimDisk) {
    actions.splice(1, 0, {
      key: 'c',
      label: 'reclaim disk',
      commands: [commands.reclaimDisk(id)],
      done: `Gave the disk space ${id} freed back to ${management.place}.`,
    })
  }
  return actions
}

export function ContainersSection(props: SectionProps) {
  const { management } = props
  const { place, sizesEachContainer } = management
  const [logsOf, setLogsOf] = useState<string>()
  if (logsOf) {
    return <ContainerLogs management={management} id={logsOf} onBack={() => setLogsOf(undefined)} />
  }
  const explanation = sizesEachContainer
    ? `Every container on ${place}, each in its own virtual machine. Memory is the most it may use; usage is what it uses now.`
    : `Every container on ${place}, ampul’s and others. Usage is the memory and CPU it uses now.`
  return (
    <InventorySection
      {...props}
      title="Containers"
      explanation={() => explanation}
      columns={sizesEachContainer ? sizedColumns : sharedColumns}
      empty="There are no containers."
      load={() => management.loadContainers()}
      tableRow={(row) => tableRow(row, sizesEachContainer)}
      actionsFor={(_rows, focused) => (focused ? containerActions(focused, management) : [])}
      interceptAction={(action, focused) => {
        if (action.key !== logsKey || !focused) return false
        setLogsOf(focused.id)
        return true
      }}
    />
  )
}
