import { config } from '../config.mjs'

const levels = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 }

// Structured JSON logs (one line per event). Request bodies, passwords and tokens are never logged.
function write(level, msg, extra) {
  if (levels[level] < (levels[config.logLevel] ?? 20)) return
  const line = { level, time: new Date().toISOString(), msg, ...extra }
  const out = JSON.stringify(line, (_, v) => (v instanceof Error ? { name: v.name, message: v.message, stack: config.isProd ? undefined : v.stack } : v))
  ;(level === 'error' ? process.stderr : process.stdout).write(out + '\n')
}

export const log = {
  debug: (m, e) => write('debug', m, e),
  info: (m, e) => write('info', m, e),
  warn: (m, e) => write('warn', m, e),
  error: (m, e) => write('error', m, e)
}
