/* The parts of the TURRRBO site you can play with. Every picture was made by the app beforehand. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const press = (all, on) => all.forEach((b) => b.setAttribute("aria-pressed", b === on));
// Load first, then swap, so the old picture stays up instead of flashing empty.
const show = (img, src, alt) => { const p = new Image(); img.dataset.want = src; p.onload = () => { if (img.dataset.want === src) { img.src = src; img.alt = alt; } }; p.src = src; };

/** Deals out real results in a random order, without repeats until they run out. */
function hallucinate(button, img, line, then) {
  let deck = [];
  button.addEventListener("click", () => {
    if (!deck.length) deck = window.HAL.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const x = deck.pop();
    show(img, `assets/demo/hal-${x.i}.webp`, `${x.n}: ${x.s}`); line.textContent = `${x.n}: ${x.s}`;
    if (then) then(x);
  });
}
$$("[data-hal]").forEach((box) => hallucinate($(".panic", box), $(".stage", box), $(".plate", box)));

const toy = $("#toy");
if (toy) {
  const heads = $$(".head", toy), bends = $$(".bend", toy), img = $("#toy-image"), go = $("#toy-go"), line = $("#toy-line");
  const faces = [0, 1, 2, 3, 4, 5].map((i) => `assets/gui/go${i}.jpg`);
  // Hallucinate also moves the head and bend buttons, so they match the picture.
  hallucinate($("#toy-panic"), img, line, (x) => {
    head = heads.find((b) => b.dataset.id === x.h) || head; press(heads, head);
    bend = x.b; press(bends, bends.find((b) => b.dataset.bend === bend));
  });
  let head = heads[0], bend = "mirror", at = 0, melting;
  const draw = () => {
    const seeds = head.dataset.seeds.split(","), seed = seeds[at % seeds.length];
    show(img, `assets/demo/${head.dataset.id}-${seed}-${bend}.webp`, `${head.dataset.name}, seed ${seed}${bend === "none" ? "" : ", bend: " + bend}`);
    line.textContent = `${head.dataset.name}, seed ${seed}${bend === "none" ? "" : ", " + bend}`;
  };
  heads.forEach((b) => b.addEventListener("click", () => { head = b; press(heads, b); draw(); }));
  bends.forEach((b) => b.addEventListener("click", () => { bend = b.dataset.bend; press(bends, b); draw(); }));
  go.addEventListener("click", () => {
    at++; draw(); clearInterval(melting);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let i = 0;
    const step = () => { i++; go.style.backgroundImage = `url(${faces[i > 5 ? 0 : i]})`; if (i > 5) clearInterval(melting); };
    step(); melting = setInterval(step, 130);
  });
}

// A slider that walks through a row of pictures, with pills that choose which row.
$$("[data-strip]").forEach((box) => {
  const input = $("input", box), img = $(".stage", box), out = $("output", box), pills = $$("[data-row]", box);
  const stops = input.dataset.stops.split(","), from = Number(input.dataset.from || 0);
  let row = pills[0].dataset.row;
  const draw = () => {
    const i = Number(input.value), pc = (v) => (v / (stops.length - 1)) * 100;
    input.style.setProperty("--a", pc(Math.min(i, from)) + "%"); input.style.setProperty("--b", pc(Math.max(i, from)) + "%");
    out.textContent = stops[i]; input.setAttribute("aria-valuetext", stops[i]);
    show(img, `assets/demo/${box.dataset.strip}-${row}-${i}.webp`, `${$(`[data-row="${row}"]`, box).textContent}, ${$(".slider__name", box).textContent} ${stops[i]}`);
  };
  input.addEventListener("input", draw);
  pills.forEach((b) => b.addEventListener("click", () => { row = b.dataset.row; press(pills, b); draw(); }));
  draw();
});

const big = $("#big");
if (big) {
  $$(".wall button").forEach((b) => b.addEventListener("click", () => {
    const i = $("img", b); $("img", big).src = i.src.replace("/wall-", "/"); $("img", big).alt = i.alt; $("p", big).textContent = i.alt; big.showModal();
  }));
  big.addEventListener("click", (e) => { if (e.target === big || e.target.closest("button")) big.close(); });
}

// Docs: mark where you are, and close the menu after a choice on small screens.
const links = $$(".docs__nav a");
if (links.length) {
  const menu = $(".docs__nav details"), small = matchMedia("(max-width: 980px)");
  const fit = () => { menu.open = !small.matches; }; fit(); small.addEventListener("change", fit);
  links.forEach((a) => a.addEventListener("click", () => { if (small.matches) menu.open = false; }));
  const parts = links.map((a) => $(a.getAttribute("href")));
  const mark = () => {
    let n = 0; parts.forEach((p, i) => { if (p.getBoundingClientRect().top < innerHeight * .35) n = i; });
    if (links[n].hasAttribute("aria-current")) return;
    links.forEach((a, i) => i === n ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
    // Keep the current item visible in the menu, without moving the page.
    const box = links[n].closest("nav"), y = links[n].offsetTop - box.offsetTop;
    if (y < box.scrollTop + 30 || y > box.scrollTop + box.clientHeight - 60) box.scrollTop = y - box.clientHeight / 2;
  };
  addEventListener("scroll", mark, { passive: true }); mark();
}
