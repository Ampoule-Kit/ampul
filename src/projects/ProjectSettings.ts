import { z } from 'zod'

const repositoriesSourceSchema = z.object({
  kind: z.literal('repositories'),
  repositories: z.array(z.string().min(1)),
})

const mountedFoldersSourceSchema = z.object({
  kind: z.literal('folders'),
  folders: z.array(z.string().min(1)),
})

const passThroughSourceSchema = z.object({
  kind: z.literal('pass-through'),
})

export const codeSourceSchema = z.union([
  repositoriesSourceSchema,
  mountedFoldersSourceSchema,
  passThroughSourceSchema,
])

export const portKeyPattern = /^([1-9]\d{0,4})\/(tcp|udp)$/

const lanSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  closedPorts: z
    .array(z.string().regex(portKeyPattern, 'write each port as port/protocol, such as 9100/tcp'))
    .default([]),
})

// The CPUs and memory a project's container gets, where the engine gives each container its own
// (Apple's container). Left out, the project gets what its tools recommend.
const resourcesSchema = z.object({
  cpus: z.int().min(1),
  memoryGigabytes: z.int().min(1),
})

export const projectSettingsSchema = z.object({
  name: z.string().min(1),
  codeSource: codeSourceSchema,
  modules: z.array(z.string()),
  moduleVersions: z.record(z.string(), z.array(z.string())).default({}),
  lan: lanSettingsSchema.default({ enabled: false, closedPorts: [] }),
  // Whether the image gets an SSH server, which ssh ampul-<name> reaches through the container
  // engine, for editors that work over SSH.
  ssh: z.boolean().default(false),
  resources: resourcesSchema.optional(),
})

export type RepositoriesSource = z.infer<typeof repositoriesSourceSchema>
export type MountedFoldersSource = z.infer<typeof mountedFoldersSourceSchema>
export type CodeSource = z.infer<typeof codeSourceSchema>
export type ProjectResources = z.infer<typeof resourcesSchema>
export type LanSettings = z.infer<typeof lanSettingsSchema>
export type ProjectSettings = z.infer<typeof projectSettingsSchema>
