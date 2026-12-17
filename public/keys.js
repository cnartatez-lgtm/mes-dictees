// The class and calendar capabilities are independent children of the teacher key.
const encoder = new TextEncoder()
export const utf8 = text => encoder.encode(text)
export const decode = bytes => new TextDecoder().decode(bytes)
export const toURL = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
export function fromURL(value) {
  if (!/^[\w-]{43}$/.test(value)) throw new Error('Invalid link')
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
}
export async function derive(raw, label) {
  const key = await crypto.subtle.importKey('raw', raw, {name:'HMAC', hash:'SHA-256'}, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8(label)))
}
const aes = (raw, mode) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [mode])
export async function seal(raw, bytes, purpose) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:utf8(purpose)}, await aes(raw,'encrypt'), bytes)
  const output = new Uint8Array(12 + encrypted.byteLength)
  output.set(iv)
  output.set(new Uint8Array(encrypted),12)
  return output
}
export async function open(raw, bytes, purpose) {
  return crypto.subtle.decrypt({name:'AES-GCM', iv:bytes.slice(0,12), additionalData:utf8(purpose)},
    await aes(raw,'decrypt'), bytes.slice(12))
}
export const command = async (key, id, at, now = Date.now()) => {
  const payload = ['dictee-v1',id,now,at].join('.')
  return payload + '.' + toURL(await derive(key, payload))
}
