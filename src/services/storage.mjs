import { randomBytes } from 'node:crypto'
import { config } from '../config.mjs'
import { ensure } from '../lib/http.mjs'
import { supabaseAdmin } from './supabase.mjs'

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024

/** Identify an image by its magic bytes (never trust the file name or declared content type). */
export function sniffImage(bytes) {
  if (bytes.length > 12 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' }
  if (bytes.length > 12 && bytes.toString('hex', 0, 8) === '89504e470d0a1a0a') return { ext: 'png', type: 'image/png' }
  if (bytes.length > 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', type: 'image/webp' }
  return null
}

/** Upload to the public Supabase Storage bucket. Returns the object path and its public URL. */
export async function uploadProductImage(bytes) {
  ensure(bytes.length > 0 && bytes.length <= MAX_IMAGE_BYTES, 'Use a JPEG, PNG or WebP image up to 4 MB')
  const kind = sniffImage(bytes)
  ensure(kind, 'Use a JPEG, PNG or WebP image up to 4 MB')
  const now = new Date()
  const path = `products/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomBytes(12).toString('hex')}.${kind.ext}`
  const bucket = supabaseAdmin().storage.from(config.supabase.bucket)
  const { error } = await bucket.upload(path, bytes, { contentType: kind.type, cacheControl: '31536000', upsert: false })
  if (error) throw new Error('Storage upload failed: ' + error.message)
  return { path, url: bucket.getPublicUrl(path).data.publicUrl }
}

export async function removeObject(path) {
  if (!path) return
  const { error } = await supabaseAdmin().storage.from(config.supabase.bucket).remove([path])
  if (error) throw new Error('Storage delete failed: ' + error.message)
}

/** Create the public bucket if the SQL setup has not been run yet (used by the seed script). */
export async function ensureBucket() {
  const storage = supabaseAdmin().storage
  const { data } = await storage.getBucket(config.supabase.bucket)
  if (data) return false
  const { error } = await storage.createBucket(config.supabase.bucket, {
    public: true,
    fileSizeLimit: MAX_IMAGE_BYTES,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp']
  })
  if (error) throw new Error('Could not create bucket: ' + error.message)
  return true
}

/** Only images from our own storage bucket or the bundled /assets folder may be used on products. */
export function isAllowedImageUrl(url) {
  if (typeof url !== 'string') return false
  if (/^\/assets\/[\w-]+\.(png|jpe?g|webp)$/.test(url)) return true
  if (!config.supabase.url) return false
  return url.startsWith(`${config.supabase.url}/storage/v1/object/public/${config.supabase.bucket}/`)
}
