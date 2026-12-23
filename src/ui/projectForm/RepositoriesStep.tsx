import { Box, Text } from 'ink'
import { repositoryFolderName } from '../../projects/codeSources.ts'
import { KeyHints } from '../components/KeyHints.tsx'
import { Question } from '../components/Question.tsx'
import { TextField } from '../components/TextField.tsx'
import type { StepControls } from '../components/Wizard.tsx'
import { colors, symbols } from '../theme.ts'
import type { ProjectDraft } from './ProjectDraft.ts'
import { evaluateRepositoryEntry } from './repositoryEntry.ts'
import { useListEntry } from './useListEntry.ts'

export function RepositoriesStep({ draft, submit, back }: StepControls<ProjectDraft>) {
  const entry = useListEntry({
    initialItems: draft.repositories,
    evaluate: evaluateRepositoryEntry,
    onFinish: (repositories) => submit({ repositories }),
  })
  const { items: repositories, text: url, problem } = entry

  return (
    <Question
      title="Which repositories?"
      explanation="Paste a URL and press enter to add it. Press enter on an empty line when the list is complete."
    >
      {repositories.map((repository) => (
        <Text key={repository}>
          <Text color={colors.success}>{symbols.success}</Text> {repository}
          <Text color={colors.muted}>
            {'  '}
            {symbols.arrow} ~/work/{repositoryFolderName(repository)}
          </Text>
        </Text>
      ))}
      <Box>
        <Text color={colors.accent}>{symbols.prompt} </Text>
        <TextField
          value={url}
          onChange={entry.change}
          onSubmit={entry.submit}
          onCancel={back}
          onBackspaceWhenEmpty={entry.removeLast}
          placeholder={
            repositories.length === 0
              ? 'git@github.com:you/project.git'
              : 'another URL, or enter to continue'
          }
        />
      </Box>
      {problem && (
        <Text color={colors.danger}>
          {symbols.failure} {problem}
        </Text>
      )}
      <KeyHints
        hints={[
          ['enter', repositories.length > 0 && !url ? 'continue' : 'add'],
          ['backspace', 'remove last'],
          ['esc', 'back'],
        ]}
      />
    </Question>
  )
}

export function describeRepositories(draft: ProjectDraft): string {
  return draft.repositories.map(repositoryFolderName).join(', ')
}
