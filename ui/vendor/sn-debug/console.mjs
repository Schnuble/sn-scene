// No NUI callbacks. Browser console output is forwarded to F8 by VI:MP.
export function createDebug(host, fallback, enabled = () => false) {
  function writer(level, sink, detailed = false) {
    return (event, ...fields) => {
      if (detailed && !enabled()) return false
      let owner = fallback
      try { owner = host.GetCurrentResourceName?.() || host.GetParentResourceName?.() || fallback } catch {}
      const stamp = new Date().toTimeString().slice(0, 8)
      let message
      try {
        message = [event, ...fields].map(value =>
          value instanceof Error ? value.name : typeof value === 'object' ? '[object]' : String(value)
        ).join(' ').replace(/[\x00-\x1f\x7f]/g, ' ')
      } catch { message = '[invalid message]' }
      const output = host.console ?? console
      const write = output[sink] ?? output.log ?? console.log
      write.call(output, '[' + stamp + '][' + level + '][' + owner + '] ' + message)
      return true
    }
  }
  return {
    Trace: writer('TRACE', 'log', true), Debug: writer('DEBUG', 'log', true),
    Info: writer('INFO', 'log'), Warn: writer('WARN', 'warn'),
    Error: writer('ERROR', 'error'), Fatal: writer('FATAL', 'error')
  }
}
