const T = $("say").dataset, keys = {}, blank = $("slot").textContent;
let ai = "muse";
// Muse and Grok Bot each get a key of their own: the board tells them apart by it.
function show() {
  const key = keys[ai];
  $("key").textContent = key || ""; $("done").hidden = !key; $("issue").hidden = !!key;
  $("slot").textContent = keys.muse || blank; $("send").disabled = !keys.muse;
  $("bearer").textContent = keys.grok ? "Bearer " + keys.grok : blank; $("bcopy").disabled = !keys.grok;
}
function pick(chosen) {
  ai = chosen;
  document.querySelectorAll(".pick button").forEach(b => b.setAttribute("aria-pressed", b.dataset.ai === ai));
  document.querySelectorAll("[data-for]").forEach(e => e.hidden = !e.dataset.for.split(" ").includes(ai));
  show();
}
document.querySelectorAll(".pick button").forEach(b => b.onclick = () => pick(b.dataset.ai));
if (["#muse", "#duet", "#dots", "#grok"].includes(location.hash)) pick(location.hash.slice(1));
$("issue").onclick = async () => {
  const app = ai;
  $("issue").disabled = true;
  let r;
  try { r = await fetch("issue", {method: "POST", credentials: "omit", headers: {"Content-Type": "application/json"}, body: JSON.stringify({app})}); } catch {}
  $("issue").disabled = false;
  if (!r?.ok) return say(r?.status === 429 || r?.status === 503 ? T.busy : T.fail);
  const {key, view} = await r.json();
  store.views = [...store.views, view];
  keys[app] = key;
  show();
};
