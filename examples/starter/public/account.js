// Sends each form as JSON. A link from an e-mail brings its token after the `#`.
const token = new URLSearchParams(location.hash.slice(1)).get("token");
const status = document.querySelector("[role=status]");

for (const form of document.querySelectorAll("form[data-post]")) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (token) body.token = token;
    // A box is sent as true or false, not as the "on" a form would send.
    for (const box of form.querySelectorAll("input[type=checkbox][name]")) body[box.name] = box.checked;
    const answer = await fetch(form.dataset.post, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const said = await answer.json();
    // 202 where a session was expected: a second factor is on, and its page asks for the code.
    if (answer.status === 202 && form.dataset.then) location.assign("/second-step");
    else if (answer.ok && form.dataset.then) location.assign(form.dataset.then);
    else status.textContent = said.message ?? said.errors.map((e) => `${fieldName(e.field)} ${e.message}`.trim()).join(". ");
  });
}
