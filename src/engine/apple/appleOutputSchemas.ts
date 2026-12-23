import { z } from 'zod'

// What Apple's `container` command prints with --format json. The shapes come from container
// 1.7.1; every field ampul does not need is left out, and unknown fields are kept, so a newer
// version that adds fields still parses.

const labelsSchema = z.record(z.string(), z.string()).default({})

export const containerSchema = z.looseObject({
  id: z.string(),
  configuration: z.looseObject({
    labels: labelsSchema,
    image: z.looseObject({ reference: z.string() }),
    initProcess: z.looseObject({ environment: z.array(z.string()).default([]) }),
    mounts: z
      .array(
        z.looseObject({
          destination: z.string(),
          source: z.string(),
          type: z.record(z.string(), z.unknown()),
        }),
      )
      .default([]),
    resources: z.looseObject({ cpus: z.number(), memoryInBytes: z.number() }),
    creationDate: z.string().optional(),
  }),
  status: z.looseObject({
    state: z.string(),
    networks: z.array(z.looseObject({ ipv4Address: z.string().optional() })).default([]),
    startedDate: z.string().optional(),
  }),
})

export const statsSchema = z.looseObject({
  id: z.string(),
  cpuUtilization: z.number().optional(),
  memoryUsageBytes: z.number(),
  memoryLimitBytes: z.number(),
  numProcesses: z.number().optional(),
})

export const imageSchema = z.looseObject({
  id: z.string(),
  configuration: z.looseObject({ name: z.string() }),
  variants: z
    .array(
      z.looseObject({
        size: z.number().default(0),
        config: z
          .looseObject({
            config: z.looseObject({ Labels: z.record(z.string(), z.string()).nullish() }).nullish(),
          })
          .nullish(),
      }),
    )
    .default([]),
})

export const volumeSchema = z.looseObject({
  id: z.string(),
  configuration: z.looseObject({
    name: z.string(),
    labels: labelsSchema,
    source: z.string().default(''),
    sizeInBytes: z.number().optional(),
  }),
})

export const systemStatusSchema = z.looseObject({
  status: z.string(),
  client: z.looseObject({ version: z.string() }).optional(),
  server: z.looseObject({ version: z.string() }).optional(),
  host: z.looseObject({ cpus: z.number(), architecture: z.string() }).optional(),
  paths: z.looseObject({ appRoot: z.string() }).optional(),
})

export const diskUsageEntrySchema = z.looseObject({
  total: z.number(),
  active: z.number(),
  sizeInBytes: z.number(),
  reclaimable: z.number(),
})

export const diskUsageSchema = z.looseObject({
  containers: diskUsageEntrySchema,
  images: diskUsageEntrySchema,
  volumes: diskUsageEntrySchema,
})
