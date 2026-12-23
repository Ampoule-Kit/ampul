import { z } from 'zod'
import { aptSnapshotAt, aptSnapshotPattern } from '../../src/catalog/baseImage.ts'
import { supportedArchitectures } from '../../src/modules/moduleSchema.ts'
import { requireRunningEngine } from './containerEngine.ts'
import { buildInstallTestBase } from './installTest.ts'
import { readBaseImage, writeBaseImage } from './moduleSources.ts'

const millisecondsPerDay = 24 * 60 * 60 * 1000
const ubuntuTagInImage = /^.*:([^@]+)@.*$/
const dockerHubRegistry = 'https://registry-1.docker.io/v2/library/ubuntu/manifests'
const dockerHubToken =
  'https://auth.docker.io/token?service=registry.docker.io&scope=repository:library/ubuntu:pull'
const manifestListMediaTypes = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
].join(', ')
const tokenResponseSchema = z.object({ token: z.string() })
const manifestIndexSchema = z.object({
  manifests: z.array(z.object({ platform: z.object({ architecture: z.string() }).optional() })),
})

export function ubuntuTag(image: string): string {
  return image.replace(ubuntuTagInImage, '$1')
}

async function resolveUbuntuImage(tag: string): Promise<string> {
  console.log(`==> Resolving ubuntu:${tag}`)
  const tokenResponse = await fetch(dockerHubToken)
  if (!tokenResponse.ok) throw new Error('Could not reach Docker Hub.')
  const { token } = tokenResponseSchema.parse(await tokenResponse.json())
  const manifest = await fetch(`${dockerHubRegistry}/${tag}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: manifestListMediaTypes },
  })
  if (!manifest.ok) throw new Error(`ubuntu:${tag} does not exist on Docker Hub.`)
  const digest = manifest.headers.get('docker-content-digest')
  if (!digest) throw new Error(`Docker Hub returned no digest for ubuntu:${tag}.`)
  const architectures = new Set(
    manifestIndexSchema
      .parse(await manifest.json())
      .manifests.map((entry) => entry.platform?.architecture),
  )
  for (const required of supportedArchitectures) {
    if (!architectures.has(required)) throw new Error(`ubuntu:${tag} has no ${required} image.`)
  }
  console.log(`    ${digest}, with arm64 and amd64 images`)
  return `docker.io/library/ubuntu:${tag}@${digest}`
}

export function aptSnapshotAge(): string {
  const id = readBaseImage().aptSnapshot
  const taken = Date.parse(
    `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}T${id.slice(9, 11)}:${id.slice(11, 13)}:${id.slice(13, 15)}Z`,
  )
  const days = Math.floor((Date.now() - taken) / millisecondsPerDay)
  return days === 0 ? 'taken today' : `${days} days old`
}

export async function updateAptSnapshot(
  snapshot: string | undefined,
  skipInstallTest: boolean,
): Promise<void> {
  const aptSnapshot = snapshot ?? aptSnapshotAt(new Date())
  if (!aptSnapshotPattern.test(aptSnapshot)) {
    throw new Error(`${aptSnapshot} is not an Ubuntu snapshot id, such as 20261216T000000Z.`)
  }
  const baseImage = { ...readBaseImage(), aptSnapshot }
  if (!skipInstallTest) {
    await buildInstallTestBase(await requireRunningEngine(), baseImage)
    console.log('    passed')
  }
  writeBaseImage(baseImage)
  console.log(`Pinned apt to Ubuntu snapshot ${aptSnapshot}.`)
}

export async function updateUbuntu(tag: string, skipInstallTest: boolean): Promise<void> {
  const currentTag = ubuntuTag(readBaseImage().image)
  const image = await resolveUbuntuImage(tag)
  if (tag.split('.')[0] !== currentTag.split('.')[0]) {
    console.log(
      `Note: this moves from Ubuntu ${currentTag} to ${tag}. Ubuntu package names in the modules' packages may differ; build a project with them to check.`,
    )
  }
  const baseImage = { image, aptSnapshot: aptSnapshotAt(new Date()) }
  if (!skipInstallTest) {
    await buildInstallTestBase(await requireRunningEngine(), baseImage)
    console.log('    passed')
  }
  writeBaseImage(baseImage)
  console.log(`Pinned ubuntu to ${tag}, and apt to Ubuntu snapshot ${baseImage.aptSnapshot}.`)
}
