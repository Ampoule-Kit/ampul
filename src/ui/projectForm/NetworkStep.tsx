import { Box, Text } from 'ink'
import { useState } from 'react'
import { changesNeedRebuild, type LanSupport, sharedNetworkConflict } from '../../lan/lanSupport.ts'
import { Question } from '../components/Question.tsx'
import { SelectList, type SelectOption } from '../components/SelectList.tsx'
import type { StepControls } from '../components/Wizard.tsx'
import { colors, symbols } from '../theme.ts'
import type { ProjectDraft } from './ProjectDraft.ts'

const machineOnlyLabel = 'Only this machine'
const withNetworkLabel = 'This machine and devices on your network'

function lanOptionDescription(lanSupport: LanSupport): string {
  if (!lanSupport.available) return lanSupport.reason
  const reach =
    'Apps that listen on all addresses (0.0.0.0) can also be reached at this machine’s IP address by any device on your local network, over TCP and UDP, as soon as they listen. Devices keep their own IP address, so your app sees who sent each message. Apps that listen on localhost stay private to this machine.'
  return changesNeedRebuild(lanSupport)
    ? `The container shares this machine’s network. ${reach} Broadcast and multicast reach the apps too.`
    : reach
}

function networkOptions(lanSupport: LanSupport): SelectOption<boolean>[] {
  return [
    {
      value: false,
      label: machineOnlyLabel,
      description:
        'Every port an app listens on in the container is forwarded to localhost on this machine, as soon as the app listens.',
    },
    {
      value: true,
      label: withNetworkLabel,
      hint: lanSupport.available ? undefined : '(not available here)',
      description: lanOptionDescription(lanSupport),
    },
  ]
}

function networkExplanation(lanSupport: LanSupport): string {
  const seeEachPort = 'See who can reach each port: press p in ampul, or run ampul ports.'
  if (lanSupport.available && changesNeedRebuild(lanSupport)) {
    return `Change it any time with ampul config; a change applies when the container is rebuilt. ${seeEachPort}`
  }
  if (lanSupport.available) {
    return 'Change it any time without a rebuild, and open or close single ports: press p in ampul, or run ampul ports.'
  }
  return seeEachPort
}

export function NetworkStep({
  draft,
  submit,
  back,
  lanSupport,
}: StepControls<ProjectDraft> & { lanSupport: LanSupport }) {
  const [refusal, setRefusal] = useState<string>()
  return (
    <Question
      title="Who can reach the apps in this project?"
      explanation={networkExplanation(lanSupport)}
    >
      <SelectList<boolean>
        initialValue={draft.lanAccess}
        options={networkOptions(lanSupport)}
        onSelect={(lanAccess) => {
          if (lanAccess && !lanSupport.available) {
            const fix = lanSupport.fixes[0]
            setRefusal(
              `${lanSupport.reason}${fix?.command ? ` ${fix.description}: ${fix.command}` : ''}`,
            )
            return
          }
          const conflict = lanAccess ? sharedNetworkConflict(lanSupport, draft) : undefined
          if (conflict) {
            setRefusal(conflict)
            return
          }
          submit({ lanAccess })
        }}
        onCancel={back}
      />
      {refusal && (
        <Box marginTop={1}>
          <Text color={colors.danger}>
            {symbols.failure} {refusal}
          </Text>
        </Box>
      )}
    </Question>
  )
}

export function describeNetwork(draft: ProjectDraft): string {
  return draft.lanAccess ? withNetworkLabel : machineOnlyLabel
}
