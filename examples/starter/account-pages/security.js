const $ = (selector) => document.querySelector(selector);
const say = (text) => { $("[role=status]").textContent = text; };

async function send(path, body, method = "POST") {
  const answer = await fetch(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const said = await answer.json();
  if (!answer.ok) {
    say(said.message ?? said.errors.map((e) => `${fieldName(e.field)} ${e.message}`.trim()).join(". "));
    return null;
  }
  say(said.message ?? "");
  return said;
}

function item(list, text, button, act) {
  const li = document.createElement("li");
  li.textContent = text + " ";
  if (button) {
    const b = document.createElement("button");
    b.textContent = button;
    b.addEventListener("click", act);
    li.append(b);
  }
  list.append(li);
}

const day = (ms) => new Date(ms).toLocaleDateString(document.documentElement.lang);

async function loadTokens() {
  const answer = await fetch("/auth/tokens");
  $("#api").hidden = !answer.ok;
  if (!answer.ok) return;
  const { tokens, abilities } = await answer.json();
  $("#tokens").replaceChildren();
  for (const token of tokens) {
    const text = [
      `${token.name} …${token.ends_in}`,
      token.abilities.join(", "),
      t("js.token_made", { day: day(token.created_ms) }),
      token.used_ms ? t("js.token_used", { day: day(token.used_ms) }) : t("js.token_unused"),
      token.expires_ms ? t("js.token_expires", { day: day(token.expires_ms) }) : t("js.token_forever"),
    ].join(" · ");
    item($("#tokens"), text, t("js.revoke"), async () => {
      if (await send(`/auth/tokens/${token.id}`, {}, "DELETE")) loadTokens();
    });
  }
  $("#revoke-all").hidden = !tokens.length;
  // Once: a box already ticked stays ticked.
  if ($("#abilities").children.length) return;
  for (const ability of abilities) {
    const label = document.createElement("label");
    const box = document.createElement("input");
    Object.assign(box, { type: "checkbox", name: "abilities", value: ability });
    label.append(box, " ", ability);
    $("#abilities").append(label);
  }
}

// "Firefox · Linux" from what the browser called itself, or all of it when that says neither.
function browserName(label) {
  const first = (names) => names.find(([, mark]) => mark.test(label))?.[0];
  const browser = first([["Edge", /Edg/], ["Opera", /OPR/], ["Firefox", /Firefox|FxiOS/], ["Chrome", /Chrome|CriOS/], ["Safari", /Safari/]]);
  const system = first([["iPhone", /iPhone/], ["iPad", /iPad/], ["Android", /Android/], ["Windows", /Windows/], ["macOS", /Mac OS/], ["Linux", /Linux/]]);
  return [browser, system].filter(Boolean).join(" · ") || label || t("js.unknown_device");
}

async function loadDevices() {
  const answer = await fetch("/auth/devices");
  const said = answer.ok ? await answer.json() : { devices: [] };
  $("#devices").hidden = !said.devices.length;
  $("#remembered").replaceChildren();
  for (const device of said.devices) {
    const text = [
      browserName(device.label),
      t("js.token_made", { day: day(device.created_ms) }),
      t("js.token_used", { day: day(device.used_ms) }),
      t("js.token_expires", { day: day(device.expires_ms) }),
    ].join(" · ");
    item($("#remembered"), device.current ? `${text} ${t("js.this_device")}` : text, t("js.forget"), async () => {
      if (await send("/auth/devices/forget", { id: device.id })) loadDevices();
    });
  }
}

function showCodes(said) {
  $("#codes").hidden = false;
  $("#codes pre").textContent = said.codes.join("\n");
}

const fields = (form) => Object.fromEntries(new FormData(form));
const on = (selector, act) => $(selector).addEventListener("submit", (event) => {
  event.preventDefault();
  act(event.target, event.submitter);
});

async function load() {
  const answer = await fetch("/auth/security");
  if (answer.status === 401) return location.assign("/login");
  const me = await answer.json();
  const providers = (await (await fetch("/auth/options")).json()).providers;
  $("#who").textContent = me.email;
  $("#factor").textContent = me.second_factor
    ? t("js.factor.on", { count: me.recovery_codes_left })
    : t("js.factor.off");
  $("#setup").hidden = me.second_factor;
  $("#manage").hidden = !me.second_factor;

  $("#ways").hidden = !providers.length && !me.linked.length;
  $("#linked").replaceChildren();
  for (const linked of me.linked) {
    item($("#linked"), `${linked.provider} ${linked.email}`, t("js.remove"), async () => {
      if (await send("/auth/unlink", { provider: linked.provider, ...fields($("#link")) })) load();
    });
  }
  $("#link span").replaceChildren();
  for (const provider of providers) {
    if (me.linked.some((one) => one.provider === provider.name)) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = t("js.link", { label: provider.label });
    b.addEventListener("click", async () => {
      const said = await send(`/auth/oauth/${provider.name}/link`, fields($("#link")));
      if (said) location.assign(said.url);
    });
    $("#link span").append(b);
  }

  $("#sessions").replaceChildren();
  for (const s of me.sessions) {
    const when = (ms) => new Date(ms).toLocaleString(document.documentElement.lang);
    const text = t("js.session", { started: when(s.created_ms), seen: when(s.seen_ms) });
    item($("#sessions"), s.current ? `${text} ${t("js.this_session")}` : text, s.current ? null : t("js.end"), async () => {
      if (await send("/auth/sessions/end", { id: s.id })) load();
    });
  }
  await loadDevices();
  await loadTokens();
}

on("#setup", async (form) => {
  const said = await send("/auth/second/setup", fields(form));
  if (!said) return;
  $("#secret").hidden = false;
  $("#secret code").textContent = said.secret;
  $("#secret a").href = said.uri;
  // Drawn by the app itself, and shown as an image: the secret goes nowhere else.
  $("#secret .qr").alt = t("js.qr");
  $("#secret .qr").src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(said.secret_qr)}`;
});
on("#enable", async (form) => {
  const said = await send("/auth/second/enable", fields(form));
  if (!said) return;
  $("#secret").hidden = true;
  $("#secret .qr").removeAttribute("src");
  showCodes(said);
  load();
});
on("#manage", async (form, button) => {
  const said = await send(button.value, fields(form));
  if (!said) return;
  if (said.codes) showCodes(said);
  form.reset();
  load();
});
on("#token", async (form) => {
  const { name, days, password } = fields(form);
  const body = { name, password, abilities: new FormData(form).getAll("abilities") };
  if (days) body.expires_in_days = Number(days);
  const made = await send("/auth/tokens", body);
  if (!made) return;
  $("#made").hidden = false;
  $("#made pre").textContent = made.token;
  form.reset();
  loadTokens();
});
$("#revoke-all").addEventListener("click", async () => {
  $("#made").hidden = true;
  if (await send("/auth/tokens", {}, "DELETE")) loadTokens();
});
on("#email", (form) => send("/auth/email", fields(form)));
on("#delete", async (form) => {
  const { password } = fields(form);
  if (await send("/auth/account/delete", { password })) location.assign("/login");
});
$("#forget-all").addEventListener("click", async () => {
  if (await send("/auth/devices/forget-all", {})) loadDevices();
});
$("#others").addEventListener("click", async () => {
  if (await send("/auth/sessions/end-others", {})) load();
});
$("#out").addEventListener("click", async () => {
  if (await send("/auth/logout", {})) location.assign("/login");
});
if (location.hash === "#linked") say(t("js.linked"));
if (location.hash.startsWith("#error=")) say(t("js.link_failed"));
load();
