import { Text } from 'ink'
import { isUsingRepositoryCatalog } from '../catalog/catalogDirectory.ts'
import { type CatalogUpdate, updateCatalog } from '../catalog/catalogUpdate.ts'
import type { CommandDefinition } from '../cli/CommandDefinition.ts'
import { printElement } from '../ui/terminal.tsx'
import { colors, symbols } from '../ui/theme.ts'
import { withSpinner } from '../ui/withSpinner.tsx'

function describeUpdate(update: CatalogUpdate) {
  switch (update.outcome) {
    case 'installed':
      return (
        <Text>
          <Text color={colors.success}>{symbols.success}</Text> Installed module catalog {update.id}
          .
          {update.previousId === undefined
            ? ''
            : ' Run ampul rebuild <name> to give a project the new tool versions.'}
        </Text>
      )
    case 'up to date':
      return (
        <Text>
          <Text color={colors.success}>{symbols.success}</Text> Module catalog {update.id} is the
          latest.
        </Text>
      )
    case 'kept newer':
      return (
        <Text color={colors.muted}>
          Kept module catalog {update.id}: the published catalog, {update.publishedId}, is older.
        </Text>
      )
    default:
      return update satisfies never
  }
}

async function run(): Promise<number> {
  const { update, newerFormatPublished } = await withSpinner(
    'Looking for a newer module catalog',
    updateCatalog(),
  )
  printElement(describeUpdate(update))
  if (newerFormatPublished) {
    printElement(
      <Text color={colors.muted}>
        A newer catalog is published for a newer ampul. Update ampul to get its tools.
      </Text>,
    )
  }
  if (isUsingRepositoryCatalog()) {
    printElement(
      <Text color={colors.muted}>
        Run from source, ampul uses the modules/ folder of this checkout, not this catalog.
      </Text>,
    )
  }
  return 0
}

export const updateCommand: CommandDefinition = {
  name: 'update',
  summary: 'Download the latest module catalog',
  arguments: [],
  flags: [],
  description: [
    'The module catalog lists the tools ampul can put in a container and pins each of their versions. It is published apart from ampul, so new tool versions arrive without a new ampul. This downloads the latest catalog for this ampul, checks its signature, and installs it.',
    'ampul never updates the catalog on its own. Projects get the new versions the next time they are rebuilt.',
  ],
  examples: [{ command: 'ampul update', explanation: 'Install the latest module catalog.' }],
  seeAlso: ['rebuild'],
  run,
}
