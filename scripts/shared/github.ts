import { environmentVariable } from '../../src/system/environment.ts'

// GITHUB_TOKEN is optional: without it GitHub allows fewer requests an hour.
export function githubHeaders(): Record<string, string> {
  const token = environmentVariable('GITHUB_TOKEN')
  return {
    Accept: 'application/vnd.github+json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}
