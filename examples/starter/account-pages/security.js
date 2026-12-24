const $ = (selector) => document.querySelector(selector);
const say = (text) => { $("[role=status]").textContent = text; };

async function send(path, body) {
  const answer = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const said = await answer.json();
  if (!answer.ok) {
    say(said.message ?? said.errors.map((e) => `${e.field ?? ""} ${e.message}`).join(". "));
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
    ? `On. ${me.recovery_codes_left} recovery codes left.`
    : "Off.";
  $("#setup").hidden = me.second_factor;
  $("#manage").hidden = !me.second_factor;

  $("#linked").replaceChildren();
  for (const linked of me.linked) {
    item($("#linked"), `${linked.provider} ${linked.email}`, "Remove", async () => {
      if (await send("/auth/unlink", { provider: linked.provider, ...fields($("#link")) })) load();
    });
  }
  $("#link span").replaceChildren();
  for (const provider of providers) {
    if (me.linked.some((one) => one.provider === provider.name)) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `Link ${provider.label}`;
    b.addEventListener("click", async () => {
      const said = await send(`/auth/oauth/${provider.name}/link`, fields($("#link")));
      if (said) location.assign(said.url);
    });
    $("#link span").append(b);
  }

  $("#sessions").replaceChildren();
  for (const s of me.sessions) {
    const text = `Started ${new Date(s.created_ms).toLocaleString()}, last used ${new Date(s.seen_ms).toLocaleString()}`;
    item($("#sessions"), s.current ? `${text} (this one)` : text, s.current ? null : "End", async () => {
      if (await send("/auth/sessions/end", { id: s.id })) load();
    });
  }
}

on("#setup", async (form) => {
  const said = await send("/auth/second/setup", fields(form));
  if (!said) return;
  $("#secret").hidden = false;
  $("#secret code").textContent = said.secret;
  $("#secret a").href = said.uri;
});
on("#enable", async (form) => {
  const said = await send("/auth/second/enable", fields(form));
  if (!said) return;
  $("#secret").hidden = true;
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
on("#email", (form) => send("/auth/email", fields(form)));
on("#delete", async (form) => {
  const { password } = fields(form);
  if (await send("/auth/account/delete", { password })) location.assign("/login");
});
$("#others").addEventListener("click", async () => {
  if (await send("/auth/sessions/end-others", {})) load();
});
$("#out").addEventListener("click", async () => {
  if (await send("/auth/logout", {})) location.assign("/login");
});
if (location.hash === "#linked") say("Linked.");
if (location.hash.startsWith("#error=")) say("Linking did not work. Try again.");
load();
