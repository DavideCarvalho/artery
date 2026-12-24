// The buttons of the providers that are set up, and why a sign in with one did not work.
const why = new URLSearchParams(location.hash.slice(1)).get("error");
const known = ["cancelled", "expired", "link_first", "unverified", "refused", "wait", "failed"];
if (known.includes(why)) document.querySelector("[role=status]").textContent = t(`js.problem.${why}`);

fetch("/auth/options").then(async (answer) => {
  if (!answer.ok) return;
  const next = new URLSearchParams(location.search).get("next") ?? "/account";
  for (const provider of (await answer.json()).providers) {
    const link = document.createElement("a");
    link.href = `/auth/oauth/${provider.name}?next=${encodeURIComponent(next)}`;
    link.textContent = t("js.sign_in_with", { label: provider.label });
    document.querySelector("#providers").append(link, document.createElement("br"));
  }
});
