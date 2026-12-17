import { command } from './keys.js'

const localTime = date => new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  .toISOString().slice(0, 16)

export async function showCalendar({ lesson, key, fr, body, share, getStatus, notify }) {
  const t = (es, french) => fr ? french : es
  const add = (tag, text, className = '') => {
    const element = document.createElement(tag)
    element.textContent = text
    element.className = className
    body.append(element)
    return element
  }
  const issueURL = async at => {
    const url = new URL('https://github.com/cnartatez-lgtm/mes-dictees/issues/new')
    url.searchParams.set('title', 'Calendrier des dictées')
    url.searchParams.set('body', await command(key, lesson.id, at))
    return url.href
  }
  const link = (text, style) => {
    const a = add('a', text, style)
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    return a
  }
  const error = t('No se pudo preparar el enlace.', 'Impossible de préparer le lien.')
  const status = add('p', t('Consultando la fecha…', 'Vérification de la date…'))
  status.setAttribute('role', 'status')
  const shareNow = add('button', t('Compartir corrección ahora', 'Partager le corrigé maintenant'), 'secondary')
  shareNow.type = 'button'
  shareNow.onclick = async () => {
    try { await share() }
    catch (e) { if (e.name !== 'AbortError') notify(error) }
  }
  add('p', t('El enlace directo permite ver el texto sin GitHub.', 'Le lien direct donne accès au texte sans GitHub.'))

  let current
  try { current = await getStatus() }
  catch { notify(t('No se pudo verificar la fecha.', 'Impossible de vérifier la date.')) }
  if (!body.contains(status)) return
  if (current?.key) {
    status.textContent = t('La corrección ya está publicada.', 'Le corrigé est déjà publié.')
    return
  }
  const pending = current?.at > Date.now()
  if (pending) {
    const date = new Date(current.at).toLocaleString(fr ? 'fr-FR' : 'es-ES', { dateStyle: 'medium', timeStyle: 'short' })
    status.textContent = t('Programada para el ', 'Publication prévue le ') + date
  } else if (current?.at) {
    status.textContent = t('Publicación en espera. Vuelve a consultar en unos minutos.',
      'Publication en attente. Revenez dans quelques minutes.')
    return
  } else status.remove()

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const label = add('label', t('Fecha y hora local', 'Date et heure locales') + (zone ? ' (' + zone + ')' : ''))
  const input = add('input', '')
  label.htmlFor = input.id = 'release-at'
  input.type = 'datetime-local'
  input.required = true
  input.min = localTime(new Date(Date.now() + 60_000))
  add('p', t('Confirma la solicitud con tu cuenta de GitHub. Será pública, sin claves ni transcripción. La publicación puede tardar unos minutos.',
    'Confirmez la demande avec votre compte GitHub. Elle sera publique, sans clé ni transcription. La publication peut prendre quelques minutes.'))
  const send = link(pending ? t('Cambiar fecha en GitHub', 'Modifier la date sur GitHub')
    : t('Programar en GitHub', 'Programmer sur GitHub'), 'primary')
  send.setAttribute('role', 'link')
  send.tabIndex = 0
  send.setAttribute('aria-disabled', 'true')

  function selectedTime() {
    const date = new Date(input.value)
    const valid = date.getTime() > Date.now() && localTime(date) === input.value
    input.setCustomValidity(!input.value || valid ? '' : t('Elige una fecha futura válida.', 'Choisissez une date future valide.'))
    return date.getTime()
  }
  input.oninput = async () => {
    send.removeAttribute('href')
    send.setAttribute('aria-disabled', 'true')
    const at = selectedTime()
    if (!input.validity.valid) return
    try {
      const url = await issueURL(at)
      if (new Date(input.value).getTime() !== at) return
      send.href = url
      send.removeAttribute('aria-disabled')
    } catch { notify(error) }
  }
  send.onclick = event => {
    selectedTime()
    if (!input.reportValidity() || !send.hasAttribute('href')) event.preventDefault()
  }
  if (pending) {
    const cancel = link(t('Anular programación en GitHub', 'Annuler la programmation sur GitHub'), 'secondary')
    try { cancel.href = await issueURL(0) }
    catch { cancel.remove(); notify(error) }
  }
}
