// 匯出 3D 動物卡片會念的文字（低年級與中高年級兩種），給 build-narration.py 產音檔。
// 直接載入網站自己的 data.js、speak.js（用 vm 假裝瀏覽器），文字和瀏覽器算出來的一模一樣。
// 用法：node scripts/export-narration.mjs  → 寫 scripts/narration-texts.json
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const win = { addEventListener() {}, matchMedia: () => ({ matches: false }) };
const ctx = vm.createContext({
  window: win, console, localStorage: { getItem: () => null, setItem() {} }, addEventListener() {},
  document: { createElement: () => ({ setAttribute() {}, appendChild() {}, style: {} }), querySelectorAll: () => [], addEventListener() {} },
  matchMedia: win.matchMedia, setTimeout, fetch: async () => ({ ok: false }),
});
ctx.self = ctx.window;
for (const f of ["data.js", "speak.js"]) vm.runInContext(fs.readFileSync(path.join(root, "public/js", f), "utf8"), ctx, { filename: f });
const { Zoo, Speak } = ctx.window;

const res = await fetch("https://zoo.hunglun.com/api/animals");
const animals = (await res.json()).animals.filter((a) => a.active !== 0).map((a) => Zoo.enrich(a));

// 單一來源的雜湊：speak.js 的 hashText 與 build-narration.py 必須一樣
const seen = new Map();
for (const a of animals) {
  for (const raw of [a.nameClean + "。" + a.simple, a.nameClean + "。" + (a.feature1 || a.simple)]) {
    const cleaned = Speak.clean(raw);
    if (cleaned && !seen.has(cleaned)) seen.set(cleaned, { key: Speak.hashText(cleaned), say: raw.replace(/\s+/g, " ").trim(), id: a.id });
  }
}
const out = [...seen.values()];
fs.writeFileSync(path.join(root, "scripts/narration-texts.json"), JSON.stringify(out, null, 1), "utf8");
console.log("動物", animals.length, "種；不重複的旁白", out.length, "段；總字數", out.reduce((s, x) => s + x.say.length, 0));
