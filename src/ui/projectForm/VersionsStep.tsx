import { Box, Text, useInput } from 'ink'
import { Fragment, useState } from 'react'
import { moduleCatalog } from '../../modules/moduleCatalog.ts'
import { selectionOf } from '../../modules/moduleSelection.ts'
import { describeVersionChoices } from '../../modules/selectionDescriptions.ts'
import { Description } from '../components/Description.tsx'
import { type KeyHint, KeyHints } from '../components/KeyHints.tsx'
import { Question } from '../components/Question.tsx'
import { SectionHeading, SelectionRow } from '../components/SelectionRow.tsx'
import { labelColumnWidth, useListHeight } from '../components/useListHeight.ts'
import { useListNavigation } from '../components/useListNavigation.ts'
import { visibleWindow } from '../components/visibleWindow.ts'
import type { StepControls } from '../components/Wizard.tsx'
import { colors, symbols } from '../theme.ts'
import type { ProjectDraft } from './ProjectDraft.ts'
import {
  type ChosenVersions,
  chosenVersions,
  lockedNotice,
  oneVersionSection,
  rowDescription,
  rowHint,
  sameRow,
  toggledVersions,
  versionRows,
  versionsExplanation,
} from './versionRows.ts'

// The question, the answers above it, the description and the key hints around the list.
const reservedListRows = 24
const mostListRows = 30

export function VersionsStep({ draft, submit, back }: StepControls<ProjectDraft>) {
  const catalog = moduleCatalog()
  const [versions, setVersions] = useState<ChosenVersions>(() => chosenVersions(draft, catalog))
  const [notice, setNotice] = useState<string>()
  const selection = selectionOf(draft.modules, versions)
  const rows = versionRows(selection, catalog)
  const navigation = useListNavigation(rows.length)
  const { focusedIndex } = navigation
  const focusedRow = rows[focusedIndex]
  const listHeight = useListHeight(reservedListRows, mostListRows)
  const visible = visibleWindow(rows.length, focusedIndex, listHeight)
  const labelWidth = labelColumnWidth(rows.map((row) => row.label))

  const toggleFocusedRow = () => {
    if (!focusedRow) return
    if (focusedRow.lockedReason) {
      setNotice(lockedNotice(focusedRow))
      return
    }
    const toggled = toggledVersions(versions, focusedRow)
    setNotice(toggled.problem && `${toggled.problem}.`)
    setVersions(toggled.versions)
    // Rows above can come or go, as a version brings or drops a requirement: stay on this one.
    const nextRows = versionRows(selectionOf(draft.modules, toggled.versions), catalog)
    navigation.focus(nextRows.findIndex((row) => sameRow(row, focusedRow)))
  }

  useInput((input, key) => {
    if (navigation.handleNavigationKey(input, key)) setNotice(undefined)
    else if (input === ' ') toggleFocusedRow()
    else if (key.return) submit({ moduleVersions: chosenVersions(selection, catalog) })
    else if (key.escape) back()
  })

  const keyHints: KeyHint[] = [
    ['↑↓', 'move'],
    ['space', 'select'],
    ['enter', 'continue'],
    ['esc', 'back'],
  ]

  return (
    <Question title="Which versions should they have?" explanation={versionsExplanation(catalog)}>
      <Box flexDirection="column">
        {visible.hasAbove && <Text color={colors.muted}> ↑ more</Text>}
        {rows.slice(visible.start, visible.end).map((row, offset) => {
          const index = visible.start + offset
          const startsSection = row.section !== rows[index - 1]?.section
          return (
            <Fragment key={`${row.module.id}@${row.version.id}`}>
              {startsSection && (
                <SectionHeading title={row.section} isFirstVisible={index === visible.start} />
              )}
              <SelectionRow
                label={row.label}
                labelWidth={labelWidth}
                hint={rowHint(row)}
                reason={row.section === oneVersionSection ? undefined : row.lockedReason}
                isFocused={index === focusedIndex}
                isSelected={row.isSelected}
                isExclusive={!row.module.multipleVersions}
                isLocked={row.lockedReason !== undefined}
              />
            </Fragment>
          )
        })}
        {visible.hasBelow && <Text color={colors.muted}> ↓ more</Text>}
        {focusedRow && <Description>{rowDescription(focusedRow)}</Description>}
        {notice && (
          <Text color={colors.warning}>
            {symbols.warning} {notice}
          </Text>
        )}
        <KeyHints hints={keyHints} />
      </Box>
    </Question>
  )
}

export function describeVersionsAnswer(draft: ProjectDraft): string {
  return describeVersionChoices(draft, moduleCatalog()) || 'One version of each tool'
}
