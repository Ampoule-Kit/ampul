import path from 'node:path'
import { Box, Text } from 'ink'
import { folderSharingWarning } from '../../containers/folderSharing.ts'
import type { RuntimeName } from '../../engine/runtimeNames.ts'
import {
  completeFolderPath,
  isGitRepositoryRoot,
  matchingSubfolders,
  resolveFolder,
} from '../../system/folders.ts'
import { displayPath } from '../../system/platform.ts'
import { KeyHints } from '../components/KeyHints.tsx'
import { Question } from '../components/Question.tsx'
import { TextField } from '../components/TextField.tsx'
import type { StepControls } from '../components/Wizard.tsx'
import { colors, symbols } from '../theme.ts'
import { evaluateFolderEntry } from './folderEntry.ts'
import type { ProjectDraft } from './ProjectDraft.ts'
import { useListEntry } from './useListEntry.ts'

const shownMatches = 6

function MountedFolder({ folder, runtime }: { folder: string; runtime: RuntimeName }) {
  const sharingWarning = folderSharingWarning(folder, runtime)
  return (
    <Box flexDirection="column">
      <Text>
        <Text color={colors.success}>{symbols.success}</Text> {displayPath(folder)}
        <Text color={colors.muted}>
          {isGitRepositoryRoot(folder) ? ' · git repository' : ''}
          {'  '}
          {symbols.arrow} ~/work/{path.basename(folder)}
        </Text>
      </Text>
      {sharingWarning && (
        <Text color={colors.warning}>
          {'  '}
          {symbols.warning} {sharingWarning}
        </Text>
      )}
    </Box>
  )
}

function MatchingFolders({ enteredPath }: { enteredPath: string }) {
  if (!enteredPath.trim() || resolveFolder(enteredPath)) return null
  const matches = matchingSubfolders(enteredPath)
  if (matches.length === 0) return <Text color={colors.muted}>No folder by that name yet</Text>
  const more = matches.length > shownMatches ? `  +${matches.length - shownMatches} more` : ''
  return (
    <Text color={colors.muted}>
      {matches.slice(0, shownMatches).join('/  ')}/{more}
    </Text>
  )
}

export function FoldersStep({
  draft,
  submit,
  back,
  runtime,
}: StepControls<ProjectDraft> & { runtime: RuntimeName }) {
  const entry = useListEntry({
    initialItems: draft.folders,
    initialText: draft.folders.length === 0 ? displayPath(process.cwd()) : '',
    evaluate: evaluateFolderEntry,
    onFinish: (folders) => submit({ folders }),
  })
  const { items: folders, text: enteredPath, problem } = entry

  return (
    <Question
      title="Which folders should be mounted?"
      explanation="Each folder is mounted at ~/work/<folder name>, so changes on either side show up on both. Press enter to add a folder, and enter on an empty line when the list is complete."
    >
      {folders.map((folder) => (
        <MountedFolder key={folder} folder={folder} runtime={runtime} />
      ))}
      <Box>
        <Text color={colors.accent}>{symbols.prompt} </Text>
        <TextField
          value={enteredPath}
          onChange={entry.change}
          onSubmit={entry.submit}
          onCancel={back}
          onTab={completeFolderPath}
          onBackspaceWhenEmpty={entry.removeLast}
          placeholder={folders.length === 0 ? '~/code/api' : 'another folder, or enter to continue'}
        />
      </Box>
      {problem ? (
        <Text color={colors.danger}>
          {symbols.failure} {problem}
        </Text>
      ) : (
        <MatchingFolders enteredPath={enteredPath} />
      )}
      <KeyHints
        hints={[
          ['enter', folders.length > 0 && !enteredPath ? 'continue' : 'add'],
          ['tab', 'complete'],
          ['backspace', 'remove last'],
          ['esc', 'back'],
        ]}
      />
    </Question>
  )
}

export function describeFolders(draft: ProjectDraft): string {
  return draft.folders.map(displayPath).join(', ')
}
