import type { EngineManagement } from '../../../engine/management/EngineManagement.ts'
import {
  describeImage,
  formatBytes,
  formatOptionalBytes,
  type ImageRow,
  unusedImages,
} from '../../../engine/management/inventory.ts'
import { pluralize } from '../../../text/prose.ts'
import { colors } from '../../theme.ts'
import { inUseRefusal, type ScreenAction } from './engineActions.tsx'
import { InventorySection, type SectionProps } from './InventorySection.tsx'
import type { TableColumn, TableRow } from './Table.tsx'

function tableRow(row: ImageRow): TableRow {
  const inUse = row.usedBy.length > 0
  return {
    key: `${row.reference}:${row.tag}`,
    cells: [
      row.name,
      row.tag,
      formatOptionalBytes(row.sizeBytes),
      {
        text: inUse ? `in use by ${row.usedBy.join(', ')}` : 'not in use',
        color: inUse ? colors.success : colors.muted,
      },
    ],
  }
}

function imageActions(
  rows: ImageRow[],
  focused: ImageRow | undefined,
  management: EngineManagement,
): ScreenAction[] {
  const unused = unusedImages(rows)
  const { commands } = management
  const actions: ScreenAction[] = []
  if (focused) {
    const name = focused.reference
    actions.push({
      key: 'd',
      label: 'delete',
      commands: [commands.deleteImage(name)],
      refusal: inUseRefusal(name, focused.usedBy),
      confirmation: {
        title: `Delete the image ${name}?`,
        removes: [describeImage(focused)],
        yesLabel: 'Delete',
      },
      done: `Deleted ${name}.`,
    })
  }
  actions.push(
    {
      key: 'p',
      label: 'prune dangling',
      commands: [commands.pruneDanglingImages()],
      confirmation: {
        title: 'Remove dangling images?',
        removes: ['Image layers no tag points to any more, such as those left by earlier builds'],
        yesLabel: 'Prune',
      },
      done: 'Removed the dangling images.',
    },
    {
      key: 'a',
      label: 'prune all unused',
      commands: [commands.pruneUnusedImages()],
      refusal: unused.length === 0 ? 'Every image is in use by a container.' : undefined,
      confirmation: {
        title: `Remove the ${unused.length === 1 ? 'image' : `${unused.length} images`} no container uses?`,
        removes: unused.map(describeImage),
        yesLabel: 'Prune',
      },
      done: 'Removed every unused image.',
    },
  )
  return actions
}

const columns: TableColumn[] = [
  { title: 'NAME', width: 44 },
  { title: 'TAG', width: 14 },
  { title: 'SIZE', width: 10 },
  { title: 'IN USE', width: 34 },
]

function explanation(rows: ImageRow[]): string {
  const totalBytes = rows.reduce((total, row) => total + (row.sizeBytes ?? 0), 0)
  return `${pluralize(rows.length, 'image')}, ${formatBytes(totalBytes)}. ampul’s images are called ampul-tools; projects with the same tools share one.`
}

export function ImagesSection(props: SectionProps) {
  const { management } = props
  return (
    <InventorySection
      {...props}
      title="Images"
      explanation={explanation}
      columns={columns}
      empty="There are no images."
      load={() => management.loadImages()}
      tableRow={tableRow}
      actionsFor={(rows, focused) => imageActions(rows, focused, management)}
    />
  )
}
