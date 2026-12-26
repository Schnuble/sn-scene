type Write = (event: unknown, ...fields: unknown[]) => boolean
export function createDebug(host: typeof globalThis, fallback: string, enabled?: () => boolean):
  Record<'Trace' | 'Debug' | 'Info' | 'Warn' | 'Error' | 'Fatal', Write>
