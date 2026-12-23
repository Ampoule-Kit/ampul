import type { EngineManagement } from '../../../engine/management/EngineManagement.ts'
import {
  formatOptionalBytes,
  unusedVolumes,
  type VolumeRow,
} from '../../../engine/management/inventory.ts'
import { colors } from '../../theme.ts'
import { inUseRefusal, type ScreenAction } from './engineActions.tsx'
import { InventorySection, type SectionProps } from './InventorySection.tsx'
import type { TableColumn, TableRow } from './Table.tsx'

function tableRow(row: VolumeRow): TableRow {
  const inUse = row.usedBy.length > 0
  return {
    key: row.name,
    cells: [
      row.name,
      formatOptionalBytes(row.sizeBytes),
      {
        text: inUse ? row.usedBy.join(', ') : 'not in use',
        color: inUse ? colors.success : colors.muted,
      },
      { text: row.isAmpul ? 'ampul' : '', color: colors.accent },
    ],
  }
}

function describeVolume(row: VolumeRow): string {
  const size = row.sizeBytes === undefined ? '' : `, ${formatOptionalBytes(row.sizeBytes)}`
  return `${row.name}${size}${row.isAmpul ? ', kept by ampul across rebuilds' : ''}`
}

function volumeActions(
  rows: VolumeRow[],
  focused: VolumeRow | undefined,
  management: EngineManagement,
): ScreenAction[] {
  const unused = unusedVolumes(rows)
  const { commands } = management
  const actions: ScreenAction[] = []
  if (focused) {
    const { name } = focused
    actions.push({
      key: 'd',
      label: 'delete',
      commands: [commands.deleteVolume(name)],
      refusal: inUseRefusal(name, focused.usedBy),
      confirmation: {
        title: `Delete the volume ${name}?`,
        removes: [describeVolume(focused)],
        yesLabel: 'Delete',
      },
      done: `Deleted ${name}.`,
    })
  }
  actions.push({
    key: 'p',
    label: 'prune unused',
    commands: [commands.pruneVolumes()],
    refusal: unused.length === 0 ? 'Every volume is in use by a container.' : undefined,
    confirmation: {
      title: `Delete the ${unused.length === 1 ? 'volume' : `${unused.length} volumes`} no container uses?`,
      removes: unused.map(describeVolume),
      yesLabel: 'Prune',
    },
    done: 'Deleted every unused volume.',
  })
  return actions
}

const columns: TableColumn[] = [
  { title: 'NAME', width: 36 },
  { title: 'SIZE', width: 10 },
  { title: 'USED BY', width: 30 },
  { title: '', width: 6 },
]

export function VolumesSection(props: SectionProps) {
  const { management } = props
  const explanation = management.sizesEachContainer
    ? 'Each volume is a disk image that takes only the space written to it, and only one running container can use it at a time.'
    : 'Volumes keep data across containers. ampul keeps its package caches and the inner container engine’s data in them.'
  return (
    <InventorySection
      {...props}
      title="Volumes"
      explanation={() => explanation}
      columns={columns}
      empty="There are no volumes."
      load={() => management.loadVolumes()}
      tableRow={tableRow}
      actionsFor={(rows, focused) => volumeActions(rows, focused, management)}
    />
  )
}
