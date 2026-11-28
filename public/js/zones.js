/* 館區規則（逛動物園 /map 與 3D 散步 /walk 共用）：
   把動物依「在動物園哪裡看到」（location）分到 14 個館區。
   Zones.assign(animals) 回 { all, zones }：all 是全部館區（照逛的順序），zones 是有動物的館區，每區多了 list（動物）與 cover（封面動物）。
   key 要跟 scripts/build-walk-map.py 的 ZONE_SRC 一樣（3D 地圖資料用 key 對應）。 */
window.Zones = (function () {
  "use strict";
  // 館區照逛的順序排。test 比對 location 切開後的每一段（先比先贏，所以穿山甲館、昆蟲館要放在熱帶雨林區前面）
  const ZONES = [
    { key: "panda", name: "大貓熊館", ico: "🐼", color: "#3a8fd9", test: /大貓熊|新光特展/, say: "大貓熊館在入口附近，先來看看國寶朋友。" },
    { key: "kids", name: "兒童動物區", ico: "🐐", color: "#e8873a", test: /兒童/, say: "兒童動物區的動物最親近人，慢慢走、輕輕看。" },
    { key: "taiwan", name: "臺灣動物區", ico: "🦌", color: "#2f8f5b", test: /臺灣|台灣/, say: "這裡住的都是臺灣自己的動物。" },
    { key: "pangolin", name: "穿山甲館", ico: "🦔", color: "#8a6a3d", test: /穿山甲/, say: "穿山甲館在熱帶雨林室內，要輕聲細語喔。" },
    { key: "rainforest", name: "熱帶雨林區", ico: "🌴", color: "#1f6f43", test: /熱帶雨林/, say: "熱帶雨林區又濕又熱，動物的顏色都很鮮豔。" },
    { key: "bird", name: "鳥園區", ico: "🦜", color: "#d9a21f", test: /鳥園/, say: "鳥園區有好多會飛的朋友，抬頭看看。" },
    { key: "reptile", name: "兩棲爬蟲動物館", ico: "🦎", color: "#6b8e23", test: /兩棲|爬蟲/, say: "兩棲爬蟲動物館裡有青蛙、蜥蜴和蛇。" },
    { key: "insect", name: "昆蟲館", ico: "🦋", color: "#b455a0", test: /昆蟲|室內館/, say: "昆蟲館裡的小動物要靠近看才看得清楚。" },
    { key: "africa", name: "非洲動物區", ico: "🦒", color: "#c9822b", test: /非洲/, say: "非洲動物區有長頸鹿、斑馬，草原好大。" },
    { key: "desert", name: "沙漠動物區", ico: "🐪", color: "#c8a45a", test: /沙漠/, say: "沙漠動物區又乾又熱，動物很會省水。" },
    { key: "australia", name: "澳洲動物區", ico: "🦘", color: "#d9623b", test: /澳洲/, say: "澳洲動物區有會跳的袋鼠。" },
    { key: "temperate", name: "溫帶動物區", ico: "🐻", color: "#5a7d9a", test: /溫帶/, say: "溫帶動物區的動物不怕冷。" },
    { key: "penguin", name: "企鵝館", ico: "🐧", color: "#2a6f9e", test: /企鵝/, say: "企鵝館很涼快，企鵝在水裡游得很快。" },
    { key: "koala", name: "無尾熊館", ico: "🐨", color: "#7a8b99", test: /無尾熊/, say: "無尾熊館的主角每天睡很久，不要吵牠。" },
  ];

  // 動物分到館區：location 用 ; 、 切成好幾段，一種動物可以住在好幾區
  function assign(animals) {
    ZONES.forEach((z) => { z.list = []; });
    animals.forEach((a) => {
      const hit = new Set();
      String(a.location || "").split(/[;；、,，]/).forEach((seg) => {
        const z = ZONES.find((x) => x.test.test(seg));
        if (z) hit.add(z);
      });
      hit.forEach((z) => z.list.push(a));
    });
    const zones = ZONES.filter((z) => z.list.length);
    zones.forEach((z) => { z.cover = z.list.find((a) => a.thumb) || z.list[0]; });
    return { all: ZONES, zones };
  }
  return { ZONES, assign };
})();
