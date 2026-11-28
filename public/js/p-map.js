/* 逛動物園：把動物依「在動物園哪裡看到」（location）分到各館區，排成一條從大門走到出口的小徑。
   點館區開面板看動物，點動物到小百科看介紹（會在探險護照蓋章）；每區顯示看過幾種。
   網址 #z=館區代號 可直接開某一區（從小百科返回時用）。 */
Zoo.boot(function (animals) {
  const { esc, el, photo } = Zoo;
  // 館區規則在 zones.js（3D 散步共用）
  const { zones } = Zones.assign(animals);

  const trail = document.getElementById("trail");
  const dlg = document.getElementById("zone");
  const body = document.getElementById("zone-body");
  const seenOf = (z) => { const s = Progress.get().seen; return z.list.filter((a) => s[a.id]).length; };

  function draw() {
    const s = Progress.get().seen;
    const done = zones.filter((z) => seenOf(z) === z.list.length).length;
    const total = animals.filter((a) => s[a.id]).length;
    trail.replaceChildren(
      el('<div class="gate"><span aria-hidden="true">🚪</span><b class="zy">動物園大門</b></div>'),
      ...zones.map((z, i) => stop(z, i)),
      el('<div class="gate end"><span aria-hidden="true">🏁</span><b class="zy">出口</b><small class="zy">逛完 ' + done + " / " + zones.length + " 區，看過 " + total + " 種動物</small></div>")
    );
  }
  function stop(z, i) {
    const n = seenOf(z), all = z.list.length, full = n === all;
    const b = el(
      '<button class="stop ' + (i % 2 ? "r" : "l") + (full ? " full" : "") + '" style="--c:' + z.color + '" aria-label="' + esc(z.name + "，看過 " + n + " 種，共 " + all + " 種") + '">' +
      '<span class="cover"></span><span class="txt"><b class="zy">' + z.ico + " " + esc(z.name) + "</b>" +
      '<small class="zy">看過 ' + n + " / " + all + " 種" + (full ? " ✅" : "") + '</small><span class="bar"><i style="width:' + Math.round((n / all) * 100) + '%"></i></span></span></button>'
    );
    b.querySelector(".cover").appendChild(photo(z.cover));
    b.onclick = () => open(z);
    return b;
  }

  function open(z) {
    history.replaceState(null, "", "#z=" + z.key);
    const n = seenOf(z);
    body.innerHTML =
      '<div class="dlg-bar"><button class="btn" id="zx">關閉 ✕</button></div>' +
      '<h2 style="margin-top:0;color:' + z.color + '" id="zname"><span class="zy">' + z.ico + " " + esc(z.name) + "</span></h2>" +
      '<p class="zy" id="zsay">' + esc(z.say) + "　這裡有 " + z.list.length + " 種動物，你看過 " + n + " 種。</p>" +
      '<div class="grid" id="zgrid"></div>';
    body.querySelector("#zname").append(Speak.btn(() => [[z.name + "。" + z.say, body.querySelector("#zsay")]], "念館區介紹"));
    const s = Progress.get().seen;
    body.querySelector("#zgrid").append(...z.list.map((a) => {
      const c = el('<a class="acard' + (s[a.id] ? " seen" : "") + '" href="/animals#' + encodeURIComponent(a.id) + '"><div class="info"><b class="zy">' + esc(a.name) + "</b><small>" + (s[a.id] ? "✅ 看過了" : a.groupInfo.emoji + " " + esc(a.groupInfo.name)) + "</small></div></a>");
      c.prepend(photo(a));
      return c;
    }));
    body.querySelector("#zx").onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
    body.parentElement.scrollTop = 0;
  }
  dlg.addEventListener("close", () => { Speak.stop(); history.replaceState(null, "", location.pathname); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  // 從小百科按上一頁回來時，瀏覽器可能直接拿舊畫面，重畫一次才會更新「看過」
  addEventListener("pageshow", (e) => { if (e.persisted) draw(); });

  draw();
  const want = Zoo.hashParams().z;
  const hit = want && zones.find((z) => z.key === want);
  if (hit) open(hit);
});
