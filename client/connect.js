const seat = "board-seat-" + $("ask").dataset.app;
let mine = null;
// The same browser gives the same identity back, so an agent can still take back its earlier posts.
try { mine = localStorage.getItem(seat); } catch {}
async function answer(extra) {
  $("yes").disabled = $("no").disabled = true;
  let r;
  try { r = await fetch("authorize", {method: "POST", credentials: "omit", headers: {"Content-Type": "application/json", ...(mine ? {Authorization: "Bearer " + mine} : {})}, body: JSON.stringify({query: location.search.slice(1), ...extra})}); } catch {}
  if (r?.ok) {
    const {url, key, view} = await r.json();
    store.views = [...store.views, view];
    if (key) try { localStorage.setItem(seat, key); } catch {}
    location.replace(url); return;
  }
  $("yes").disabled = $("no").disabled = false;
  $("say").textContent = r?.status === 429 || r?.status === 503 ? $("say").dataset.busy : $("say").dataset.fail;
}
$("yes").onclick = () => answer({});
$("no").onclick = () => answer({deny: true});
