// The buttons of the providers that are set up, and why a sign in with one did not work.
const why = {
  cancelled: "Signing in was cancelled.",
  expired: "That took too long, or was started in another browser. Try again.",
  link_first: "There is an account with this address. Sign in with its password, then link the provider on your account page.",
  unverified: "The provider did not verify your e-mail address.",
  refused: "That account cannot be used here.",
  wait: "Too many tries. Wait a while.",
  failed: "Signing in did not work. Try again.",
};
const said = why[new URLSearchParams(location.hash.slice(1)).get("error")];
if (said) document.querySelector("[role=status]").textContent = said;

fetch("/auth/options").then(async (answer) => {
  if (!answer.ok) return;
  const next = new URLSearchParams(location.search).get("next") ?? "/account";
  for (const provider of (await answer.json()).providers) {
    const link = document.createElement("a");
    link.href = `/auth/oauth/${provider.name}?next=${encodeURIComponent(next)}`;
    link.textContent = `Sign in with ${provider.label}`;
    document.querySelector("#providers").append(link, document.createElement("br"));
  }
});
