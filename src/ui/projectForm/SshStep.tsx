import { sshHostName } from '../../ssh/hostSshConfig.ts'
import { Question } from '../components/Question.tsx'
import { SelectList, type SelectOption } from '../components/SelectList.tsx'
import type { StepControls } from '../components/Wizard.tsx'
import type { ProjectDraft } from './ProjectDraft.ts'

const withoutSshLabel = 'No'
const withSshLabel = 'Yes, set up SSH'

function hostName(draft: ProjectDraft): string {
  return sshHostName(draft.name || '<name>')
}

function sshOptions(draft: ProjectDraft): SelectOption<boolean>[] {
  return [
    {
      value: false,
      label: withoutSshLabel,
      description: 'Open a shell with ampul start. Nothing is added to your SSH config.',
    },
    {
      value: true,
      label: withSshLabel,
      description: `For editors that work over SSH, such as Zed and VS Code. The container gets an SSH server that accepts the public keys in your ~/.ssh, and your SSH config gets the host ${hostName(draft)}. No port is opened: each connection goes through the container engine, while the project runs.`,
    },
  ]
}

export function SshStep({ draft, submit, back }: StepControls<ProjectDraft>) {
  return (
    <Question
      title="Connect to this project over SSH?"
      explanation="Change it any time with ampul config; a change applies when the container is rebuilt."
    >
      <SelectList<boolean>
        initialValue={draft.sshAccess}
        options={sshOptions(draft)}
        onSelect={(sshAccess) => submit({ sshAccess })}
        onCancel={back}
      />
    </Question>
  )
}

export function describeSsh(draft: ProjectDraft): string {
  return draft.sshAccess ? `Yes, as ssh ${hostName(draft)}` : withoutSshLabel
}
