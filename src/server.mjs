import http from 'node:http'
import { assertProductionConfig, config } from './config.mjs'
import { closeDb, connectDb } from './db/client.mjs'
import { log } from './lib/logger.mjs'
import { handle } from './app.mjs'

export async function start() {
  if (config.isProd) assertProductionConfig()
  await connectDb()

  const server = http.createServer(handle)
  server.requestTimeout = 30_000
  server.headersTimeout = 15_000
  server.keepAliveTimeout = 65_000 // longer than most load balancers' idle timeout
  await new Promise(resolve => server.listen(config.port, config.host, resolve))
  log.info('server listening', { origin: config.origin, port: config.port, env: config.env })

  let closing = false
  const shutdown = async signal => {
    if (closing) return
    closing = true
    log.info('shutting down', { signal })
    const force = setTimeout(() => process.exit(1), 10_000).unref()
    server.close(async () => { await closeDb().catch(() => {}); clearTimeout(force); process.exit(0) })
    server.closeIdleConnections?.()
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('unhandledRejection', err => log.error('unhandled rejection', { err }))
  return server
}

// Run only when executed directly (not when imported by tests or the local demo).
if (process.argv[1]?.endsWith('server.mjs')) {
  start().catch(err => { log.error('failed to start', { err }); process.exit(1) })
}
