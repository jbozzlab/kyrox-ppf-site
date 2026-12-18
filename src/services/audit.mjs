import { db } from '../db/client.mjs'
import { auditLog } from '../db/schema.mjs'
import { log } from '../lib/logger.mjs'

/** Record who did what. Best effort: an audit failure is logged but never blocks the user's action. */
export async function audit(actor, action, entity, entityId = '', meta = {}, ip = '') {
  try {
    await db.insert(auditLog).values({
      actorId: actor?.id ?? null,
      actorName: actor?.username ?? 'system',
      action,
      entity,
      entityId: String(entityId ?? ''),
      meta,
      ip
    })
  } catch (e) {
    log.error('audit write failed', { err: e, action, entity })
  }
}
