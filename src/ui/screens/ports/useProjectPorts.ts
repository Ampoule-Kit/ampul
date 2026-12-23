import { useEffect, useState } from 'react'
import { type PortsReport, readReport } from '../../../forwarding/forwarderFiles.ts'
import type { LanSettings } from '../../../projects/ProjectSettings.ts'
import { loadProject, saveProject } from '../../../projects/projectStore.ts'

const refreshMilliseconds = 700
function currentLanSettings(projectName: string, fallback: LanSettings): LanSettings {
  try {
    return loadProject(projectName).lan
  } catch {
    return fallback
  }
}

function saveLanSettings(projectName: string, change: (lan: LanSettings) => LanSettings): void {
  const project = loadProject(projectName)
  saveProject({ ...project, lan: change(project.lan) })
}

interface ProjectPorts {
  lan: LanSettings
  report: PortsReport | undefined
  // Throws when the project's settings cannot be read or saved.
  changeLan: (change: (lan: LanSettings) => LanSettings) => void
}

// Follows the LAN settings of a project and what its forwarder reports.
export function useProjectPorts(projectName: string): ProjectPorts {
  const [lan, setLan] = useState(() =>
    currentLanSettings(projectName, { enabled: false, closedPorts: [] }),
  )
  const [report, setReport] = useState(() => readReport(projectName))

  useEffect(() => {
    const timer = setInterval(() => {
      setReport(readReport(projectName))
      setLan((previous) => currentLanSettings(projectName, previous))
    }, refreshMilliseconds)
    return () => clearInterval(timer)
  }, [projectName])

  const changeLan = (change: (current: LanSettings) => LanSettings) => {
    saveLanSettings(projectName, change)
    setLan(currentLanSettings(projectName, lan))
  }
  return { lan, report, changeLan }
}
