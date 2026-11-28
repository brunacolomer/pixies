export const invitedRoom = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase() ?? ''

export function invitationLink(code: string) {
  const link = new URL(window.location.origin)
  link.searchParams.set('room', code)
  return link.href
}
