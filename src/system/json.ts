import { z } from 'zod'

// What a program printed as JSON, or undefined when it is not JSON, such as an error message.
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// The entries of a printed JSON list that match the schema; the others are left out.
export function parseJsonList<Entry>(text: string, schema: z.ZodType<Entry>): Entry[] {
  const parsed = z.array(z.unknown()).safeParse(parseJson(text))
  if (!parsed.success) return []
  return parsed.data.flatMap((entry) => {
    const item = schema.safeParse(entry)
    return item.success ? [item.data] : []
  })
}
