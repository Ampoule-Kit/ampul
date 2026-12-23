import { Box, Text } from 'ink'
import { useState } from 'react'
import type { CodeSource } from '../../projects/ProjectSettings.ts'
import { Callout } from '../components/Callout.tsx'
import { Question } from '../components/Question.tsx'
import { SelectList, type SelectOption } from '../components/SelectList.tsx'
import type { StepControls } from '../components/Wizard.tsx'
import { isolatedWarning } from './isolatedWarning.ts'
import type { ProjectDraft } from './ProjectDraft.ts'

const codeSourceOptions: SelectOption<CodeSource['kind']>[] = [
  {
    value: 'repositories',
    label: 'Clone git repositories',
    description:
      'One or more repositories, HTTPS or SSH, cloned side by side into ~/work. The clones live only in the container and are cloned fresh on every rebuild. Your SSH keys are available inside the container. HTTPS repositories that need a password or token are cloned afterwards in the terminal.',
  },
  {
    value: 'folders',
    label: 'Mount folders from this machine',
    description:
      'One or more folders, such as repositories you already have, mounted side by side into ~/work. The container works on the folders themselves, so nothing is lost on a rebuild.',
  },
  {
    value: 'pass-through',
    label: 'Pass through your home folder',
    description:
      'Your home folder on this machine is mounted at ~/work, so all your own folders are there. Your ampul dotfiles are linked into the container’s own home folder, ~.',
  },
  {
    value: 'isolated',
    label: 'Isolated',
    description:
      'No repository and no mounted folders: ~/work starts empty. For throwaway containers to test things in. Your dotfiles, git and SSH setup are there as in every project.',
  },
]

function IsolatedConfirmation({ onAccept, onBack }: { onAccept: () => void; onBack: () => void }) {
  return (
    <Question title="Use an isolated work folder?">
      <Callout tone="warning" title="Nothing in ~/work is kept on this machine">
        <Text>{isolatedWarning}</Text>
      </Callout>
      <Box marginTop={1}>
        <SelectList<'accept' | 'back'>
          options={[
            { value: 'accept', label: 'Continue with Isolated' },
            { value: 'back', label: 'Choose something else' },
          ]}
          onSelect={(choice) => (choice === 'accept' ? onAccept() : onBack())}
          onCancel={onBack}
        />
      </Box>
    </Question>
  )
}

export function CodeSourceStep({ draft, submit, back }: StepControls<ProjectDraft>) {
  const [confirmingIsolated, setConfirmingIsolated] = useState(false)
  if (confirmingIsolated) {
    return (
      <IsolatedConfirmation
        onAccept={() => submit({ codeSourceKind: 'isolated' })}
        onBack={() => setConfirmingIsolated(false)}
      />
    )
  }
  return (
    <Question
      title="Where does the code come from?"
      explanation="The code is in ~/work inside the container, where every shell starts."
    >
      <SelectList<CodeSource['kind']>
        initialValue={draft.codeSourceKind}
        options={codeSourceOptions}
        onSelect={(codeSourceKind) => {
          if (codeSourceKind === 'isolated') setConfirmingIsolated(true)
          else submit({ codeSourceKind })
        }}
        onCancel={back}
        cancelLabel="quit"
      />
    </Question>
  )
}

export function describeCodeSourceKind(draft: ProjectDraft): string {
  return codeSourceOptions.find((option) => option.value === draft.codeSourceKind)?.label ?? ''
}
