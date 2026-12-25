// A remembered device finishes the sign in without a code. Otherwise the box is offered, off.
fetch("/auth/second/remembered", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })
  .then(async (answer) => {
    if (!answer.ok) return;
    const { signed_in, days } = await answer.json();
    if (signed_in) return location.assign("/account");
    if (!days) return;
    const label = document.querySelector("#remember");
    label.querySelector("input").name = "remember";
    label.hidden = false;
    label.closest("form").dataset.post = "/auth/second/device";
  });
