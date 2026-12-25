// Signing in with a passkey: the button, and the list the browser offers in the e-mail field. A
// passkey is added on the account page, which is in account-pages/.

export const supported = () => !!window.PublicKeyCredential

// The server speaks base64url, the browser ArrayBuffers.
const text = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const bytes = (coded: string) => Uint8Array.from(atob(coded.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

async function post(path: string, body: unknown) {
  const answer = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!answer.ok) throw new Error('pages.passkey.failed')
  return answer.json()
}

async function enter(more: CredentialRequestOptions) {
  const options = await post('/auth/passkeys/options/login', {})
  const made = (await navigator.credentials.get({
    ...more,
    publicKey: { challenge: bytes(options.challenge), rpId: options.rp_id, userVerification: 'required', timeout: 300000 },
  })) as PublicKeyCredential
  const response = made.response as AuthenticatorAssertionResponse
  await post('/auth/passkeys/login', {
    id: made.id,
    client_data: text(response.clientDataJSON),
    authenticator_data: text(response.authenticatorData),
    signature: text(response.signature),
    user_handle: response.userHandle ? text(response.userHandle) : '',
  })
  location.assign('/')
}

// What went wrong, as the key of a message.
const problem = (error: Error) => (error.name === 'NotAllowedError' || error.name === 'AbortError' ? 'pages.passkey.cancelled' : 'pages.passkey.failed')

// `failed` is given the key of a message to show. Call `stop` when the page goes away.
export function passkeySignIn(failed: (key: string) => void) {
  // The one request the browser holds open while somebody may pick a passkey in the e-mail field.
  // Only one can be open, so it is ended and waited for before anything else is asked.
  let waiting: { abort: AbortController; done: Promise<void> } | null = null
  let left = false

  async function stop() {
    if (!waiting) return
    waiting.abort.abort()
    await waiting.done
    waiting = null
  }

  async function autofill() {
    if (!supported() || !(await PublicKeyCredential.isConditionalMediationAvailable?.())) return
    await stop()
    if (left) return
    const abort = new AbortController()
    // A challenge lasts five minutes: ask for another before that.
    let again = false
    const timer = setTimeout(() => { again = true; abort.abort() }, 240000)
    const done = enter({ mediation: 'conditional', signal: abort.signal })
      // Not started again after a failure: it could fail for ever without anybody asking.
      .catch((error: Error) => { if (error.name !== 'AbortError' && error.name !== 'NotAllowedError') failed(problem(error)) })
      .finally(() => {
        clearTimeout(timer)
        if (again) setTimeout(autofill, 0)
      })
    waiting = { abort, done }
  }

  async function press() {
    await stop()
    failed('')
    try {
      await enter({})
    } catch (error) {
      failed(problem(error as Error))
      autofill()
    }
  }

  return { autofill, press, stop: () => { left = true; void stop() } }
}
