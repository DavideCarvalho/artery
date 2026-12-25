// Passkeys: a fingerprint, a face or a device PIN instead of a password. It signs in on /login,
// also from the list the browser offers in the e-mail field, and adds, renames and removes them on
// /account. Needs language.js before it, for t().
const say = (text) => { document.querySelector("[role=status]").textContent = text; };

// The server speaks base64url, the browser ArrayBuffers.
const text = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const bytes = (coded) => Uint8Array.from(atob(coded.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

async function call(path, body) {
  const answer = await fetch(path, body === undefined ? undefined : {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const said = await answer.json();
  if (!answer.ok) throw new Error(said.message ?? said.errors.map((e) => `${fieldName(e.field)} ${e.message}`.trim()).join(". "));
  return said;
}

// What went wrong, in words: the browser's own errors say little to a person.
function problem(error) {
  if (error.name === "NotAllowedError" || error.name === "AbortError") return t("js.passkey.cancelled");
  if (error.name === "InvalidStateError") return t("js.passkey.already");
  if (error.name === "SecurityError" || error.name === "NotSupportedError") return t("js.passkey.unsupported");
  return error.message;
}

// ── Signing in ───────────────────────────────────────────────────────────────

async function enter(more) {
  const options = await call("/auth/passkeys/options/login", {});
  const made = await navigator.credentials.get({
    ...more,
    publicKey: { challenge: bytes(options.challenge), rpId: options.rp_id, userVerification: "required", timeout: 300000 },
  });
  await call("/auth/passkeys/login", {
    id: made.id,
    client_data: text(made.response.clientDataJSON),
    authenticator_data: text(made.response.authenticatorData),
    signature: text(made.response.signature),
    user_handle: made.response.userHandle ? text(made.response.userHandle) : "",
  });
  location.assign("/account");
}

const offer = document.querySelector("#passkey");
if (offer && window.PublicKeyCredential) {
  // The one request the browser holds open while somebody may pick a passkey in the e-mail field.
  // Only one can be open, so it is ended and waited for before anything else is asked.
  let waiting = null;
  const stop = async () => {
    if (!waiting) return;
    waiting.abort.abort();
    await waiting.done;
    waiting = null;
  };
  const autofill = async () => {
    if (!(await PublicKeyCredential.isConditionalMediationAvailable?.())) return;
    await stop();
    const abort = new AbortController();
    // A challenge lasts five minutes: ask for another before that.
    let again = false;
    const timer = setTimeout(() => { again = true; abort.abort(); }, 240000);
    const done = enter({ mediation: "conditional", signal: abort.signal })
      // Not started again after a failure: it could fail for ever without anybody asking.
      .catch((error) => { if (error.name !== "AbortError" && error.name !== "NotAllowedError") say(problem(error)); })
      .finally(() => {
        clearTimeout(timer);
        if (again) setTimeout(autofill, 0);
      });
    waiting = { abort, done };
  };
  offer.hidden = false;
  offer.querySelector("button").addEventListener("click", async () => {
    await stop();
    say("");
    try {
      await enter({});
    } catch (error) {
      say(problem(error));
      autofill();
    }
  });
  autofill();
}

// ── The account page ─────────────────────────────────────────────────────────

const section = document.querySelector("#passkeys");
if (section) {
  const form = document.querySelector("#add-passkey");
  const list = document.querySelector("#passkey-list");
  const day = (ms) => new Date(ms).toLocaleDateString(document.documentElement.lang);
  const button = (name, act) => {
    const made = document.createElement("button");
    made.type = "button";
    made.textContent = name;
    made.addEventListener("click", async () => {
      try { await act(); } catch (error) { say(problem(error)); }
    });
    return made;
  };

  async function load() {
    const answer = await fetch("/auth/passkeys");
    if (!answer.ok) return;
    const { passkeys } = await answer.json();
    section.hidden = false;
    list.replaceChildren();
    for (const one of passkeys) {
      const item = document.createElement("li");
      const about = [
        one.name,
        t("js.passkey.added", { day: day(one.created_ms) }),
        one.used_ms ? t("js.passkey.used", { day: day(one.used_ms) }) : t("js.passkey.unused"),
        ...(one.synced ? [t("js.passkey.synced")] : []),
      ];
      const actions = document.createElement("span");
      actions.className = "actions";
      actions.append(
        button(t("js.passkey.rename"), async () => {
          const name = prompt(t("js.passkey.new_name"), one.name);
          if (name === null) return;
          say((await call("/auth/passkeys/rename", { id: one.id, name })).message);
          await load();
        }),
        button(t("js.remove"), async () => {
          say((await call("/auth/passkeys/remove", { id: one.id, password: form.elements.password.value })).message);
          await load();
        }),
      );
      item.append(about.join(" · "), actions);
      list.append(item);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    say("");
    const { name, password } = form.elements;
    try {
      const options = await call("/auth/passkeys/options/add", { password: password.value });
      const made = await navigator.credentials.create({
        publicKey: {
          challenge: bytes(options.challenge),
          rp: { id: options.rp_id, name: options.rp_name },
          user: { id: bytes(options.user_id), name: options.user_name, displayName: options.user_name },
          // ES256, then RS256: what the server takes.
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          excludeCredentials: options.exclude.map((id) => ({ type: "public-key", id: bytes(id) })),
          // Kept in the authenticator, so that signing in needs no e-mail, and it checks who holds it.
          authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
          attestation: "none",
          timeout: 300000,
        },
      });
      await call("/auth/passkeys", {
        name: name.value,
        id: made.id,
        client_data: text(made.response.clientDataJSON),
        attestation: text(made.response.attestationObject),
      });
      form.reset();
      await load();
    } catch (error) {
      say(problem(error));
    }
  });
  if (!window.PublicKeyCredential) {
    form.hidden = true;
    say(t("js.passkey.unsupported"));
  }
  load();
}
