export interface NameAndTag {
  name: string
  tag: string
}

// A colon after the last slash starts the tag; one before it belongs to the port of a registry.
export function splitTag(reference: string): NameAndTag {
  const colon = reference.lastIndexOf(':')
  if (colon > reference.lastIndexOf('/')) {
    return { name: reference.slice(0, colon), tag: reference.slice(colon + 1) }
  }
  return { name: reference, tag: 'latest' }
}
