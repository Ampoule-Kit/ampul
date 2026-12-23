export function networkAccessLabel(lanAccess: boolean): string {
  return lanAccess ? 'This machine and devices on your network' : 'Only this machine'
}
