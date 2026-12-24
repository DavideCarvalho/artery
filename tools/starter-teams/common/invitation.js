// Where the link of an invitation leads. The token is after the `#`, which a browser sends to
// no server.
const invited = new URLSearchParams(location.hash.slice(1)).get("token") ?? "";
const element = (id) => document.getElementById(id);
const status = document.querySelector("[role=status]");

async function call(path, body) {
  const answer = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { ok: answer.ok, said: await answer.json() };
}

const problem = (said) => said.message ?? said.errors?.[0]?.message ?? "";

async function show() {
  const look = await call("/api/invitations/look", { token: invited });
  if (!look.ok) {
    status.textContent = t("js.teams.gone");
    return;
  }
  const found = look.said;
  const role = t(`js.teams.roles.${found.role}`);
  element("what").textContent = t("js.teams.text", {
    inviter: found.inviter_email, team: found.team_name, role: role.startsWith("js.teams.") ? found.role : role,
  });
  element("whom").textContent = t("js.teams.for", { email: found.email });
  const me = await call("/auth/me");
  if (!me.ok) {
    element("note").textContent = t("js.teams.signed_out");
    element("sign-in").hidden = false;
  } else if (me.said.email !== found.email) {
    element("note").textContent = t("js.teams.other", { user: me.said.email, email: found.email });
    element("out").hidden = false;
  } else {
    element("accept").hidden = false;
    element("decline").hidden = false;
  }
}

async function act(path, done) {
  const answer = await call(path, { token: invited });
  if (answer.ok) element("ways").hidden = true;
  status.textContent = answer.ok ? t(done) : problem(answer.said);
}

element("accept").addEventListener("click", () => act("/api/invitations/accept", "js.teams.joined"));
element("decline").addEventListener("click", () => act("/api/invitations/decline", "js.teams.declined"));
// The page is loaded again with the same address, and so with the token.
element("out").addEventListener("click", async () => {
  await call("/auth/logout", {});
  location.reload();
});
show();
