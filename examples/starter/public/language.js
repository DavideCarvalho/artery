// The words the server put in this page, under "js." in messages/, and the choice of language.
const words = JSON.parse(document.querySelector("#words")?.textContent ?? "{}");
const plurals = new Intl.PluralRules(document.documentElement.lang);

// t("js.link", { label: "GitHub" }). With a `count`, the plural form of it.
function t(key, values = {}) {
  let text = words[key];
  if ("count" in values) {
    const form = values.count === 0 && `${key}#zero` in words ? "zero" : plurals.select(values.count);
    text = words[`${key}#${form}`] ?? words[`${key}#other`] ?? text;
  }
  return (text ?? key).replace(/\{\{|\}\}|\{(\w+)\}/g, (found, name) => {
    if (!name) return found[0];
    const value = values[name];
    if (value === undefined) return found;
    return typeof value === "number" ? value.toLocaleString(document.documentElement.lang) : value;
  });
}

// The name of a field in a refusal, when there is one for it.
const fieldName = (field) => (field ? words[`js.field.${field}`] ?? field : "");

for (const button of document.querySelectorAll("[data-lang]")) {
  button.setAttribute("aria-pressed", button.dataset.lang === document.documentElement.lang);
  button.addEventListener("click", async () => {
    const answer = await fetch("/language", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ locale: button.dataset.lang }),
    });
    if (answer.ok) location.reload();
  });
}
