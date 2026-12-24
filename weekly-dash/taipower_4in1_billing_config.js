/* ====================================================================
 * 台電 4 合 1請款預估頁設定檔（只放資料，不放計算）
 *
 * 日後改派駐日、換人，只改這個檔，不用動 taipower_4in1_billing.js。
 * 日期一律寫 "YYYY-MM-DD"（西元），起訖日都「含」當天。
 *
 * 【換人怎麼改】（例：龍顯聖亭案文書黃雲潔 2027/5/31 離開，2027/6/1 由王小姐接）
 *   1. 找到 cases → longxian → rows 裡 person: "黃雲潔" 那一列，
 *      把 segments 的 to 改成 "2027-05-31"：
 *        { role: "clerk", person: "黃雲潔", segments: [{ from: "2026-10-16", to: "2027-05-31" }] },
 *   2. 在它下面新增一列給接手的人（同一個 role）：
 *        { role: "clerk", person: "王小姐", segments: [{ from: "2027-06-01", to: "2027-09-30" }] },
 *   一個人中途請長假、調去別案，也是同樣做法：切成多段 segments。
 *   某段只是交接、不計費：segment 加上 handover: true（網頁顯示灰色「交接」）。
 *   例：{ from: "2027-02-01", to: "2027-02-28", handover: true }
 *
 * 【改派駐日】改該列 segments 的 from／to 即可。整月都在算 1 個月，
 *   不足整月＝天數 ÷ 30（上限 1）。結束日 2027-09-30 在 endDate。
 *
 * 【得獎／查核優良作業費】預設沒有。有得獎時在 awards 加一筆：
 *      { period: 2, caseKey: "guanyin", count: 1, note: "得獎說明" }
 *   period＝第幾次請款；金額＝count × fees.award.unit（也可直接寫 amount: 元 覆寫）。
 *
 * 【換請款日】改 periods 的 billDate；每期涵蓋月份改 firstMonth／lastMonth。
 *
 * 【單價、契約數量】改 roles（unit＝人月單價、contractPm＝契約人月）與 fees。
 *
 * 來源：Tim 2026-12-24 定案規格＋「台電3案預估金額.xlsx」。全部是預估。
 * ==================================================================== */
(function (root, factory) {
    const cfg = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = cfg;
    if (root) root.TAIPOWER_BILLING_CONFIG = cfg;
})(typeof window !== "undefined" ? window : null, function () {
    "use strict";
    const END = "2027-09-30"; // 三案預估結束日（含）。原表寫 9/31，更正。
    const seg = (from, to) => ({ from, to: to || END });

    return {
        version: "2026-12-24",
        contractTotal: 250000000,   // 契約總額
        taxRate: 0.1299,            // 參 稅雜費 ＝（壹＋貳）× 12.99%
        taxName: "稅雜費（含利潤、管理費、保險費）",
        taxContract: 28734132,      // 參 契約金額
        monthDays: 30,              // 不足整月一律 ÷ 30
        prepDays: 14,               // 請款日右側「備料期」天數
        endDate: END,
        pieceContractSubtotal: 177095070, // 壹 契約小計（式項目按壹的比例請款的分母）

        /* 職類：unit＝人月單價（元）、contractPm＝四案合計契約人月
         * basis＝南港不設這個職位的工作說明書條次（只用在備註） */
        roles: [
            { key: "director",  name: "監造主任",       unit: 210729, contractPm: 183 },
            { key: "civil",     name: "土木主辦",       unit: 186783, contractPm: 121 },
            { key: "arch",      name: "建築主辦",       unit: 186783, contractPm: 85 },
            { key: "mep",       name: "機電主辦",       unit: 186783, contractPm: 77 },
            { key: "civilAsst", name: "土木協辦",       unit: 164752, contractPm: 84, basis: "7.3.1.2.3" },
            { key: "archAsst",  name: "建築協辦",       unit: 164752, contractPm: 67 },
            { key: "mepAsst",   name: "機電協辦",       unit: 164752, contractPm: 30 },
            { key: "asstInsp",  name: "協辦監造工程員", unit: 138890, contractPm: 109, basis: "7.3.1.2.4" },
            { key: "safety",    name: "職安",           unit: 164752, contractPm: 154 },
            { key: "clerk",     name: "文書兼工務助理", unit: 84292,  contractPm: 182 }
        ],

        /* 貳 設施(備)及其他費用
         * no＝契約項次，畫面照項次排列
         * ratioItems：按壹的比例請（該案該期壹 ÷ pieceContractSubtotal × amount）
         * vehicle：車輛費，每案 1 車，人月同 followRole 這個職類的人月
         * award：得獎／查核優良作業費，有得獎才在 awards 列 */
        fees: {
            ratioItems: [
                { no: 1, key: "visa", name: "監造建築師及各類技師簽證及相關服務、出席費", amount: 4079523 },
                { no: 4, key: "office", name: "辦公室設備及維護費（含辦公桌椅、網路、電腦、軟體、事務機、耗材（含紙張）及雜支、場地清潔等）", amount: 3807491 },
                { no: 5, key: "drawings", name: "監造圖說及文件報告製作費、工程竣工/驗收作業費、監造技術服務竣工等作業費（含相關人員費用、文具（書）費用、本工作竣工報告等）及其他", amount: 21532676 },
                { no: 6, key: "safetyGear", name: "勞工安全衛生護具費", amount: 670501 },
                { no: 7, key: "testing", name: "材料設備抽（檢）驗費", amount: 4310367 }
            ],
            vehicle: { no: 3, name: "工地車輛費用", unit: 28736, followRole: "director", contractCount: 300 },
            award: { no: 2, name: "優質獎、金質獎、金安獎、環保（公司級或縣市政府以上）獲獎或工程施工查核成績優良作業費", unit: 57472, contractCount: 20 }
        },

        /* 請款節點（全部是預估）。firstMonth／lastMonth＝該期涵蓋的月份（含） */
        periods: [
            { n: 1, billDate: "2027-01-01", firstMonth: "2026-09", lastMonth: "2026-12" },
            { n: 2, billDate: "2027-04-01", firstMonth: "2027-01", lastMonth: "2027-03" },
            { n: 3, billDate: "2027-07-01", firstMonth: "2027-04", lastMonth: "2027-06" },
            { n: 4, billDate: "2027-10-01", firstMonth: "2027-07", lastMonth: "2027-09" }
        ],

        /* 得獎費清單：預設沒有。格式見檔頭。 */
        awards: [],

        /* 四案。rows 依畫面顯示順序；segments＝派駐起訖（含）。 */
        cases: [
            {
                key: "guanyin", code: "SD116-04S",
                name: "觀音中大案", fullName: "161kV大潭(乙)～觀音",
                note: "2026/9/14 起全員派駐",
                rows: [
                    { role: "director",  person: "張巍耀", segments: [seg("2026-09-14")] },
                    { role: "civil",     person: "梅德鐘", segments: [seg("2026-09-14")] },
                    { role: "civilAsst", person: "徐詩雨", segments: [seg("2026-09-14")] },
                    { role: "asstInsp",  person: "陳品圻", segments: [seg("2026-09-14")] },
                    { role: "safety",    person: "潘國揚", segments: [seg("2026-09-14")] },
                    // 蕭凱馨 2027/2 仍在觀音交接，不計費；2027/3/1 起調廣豐（協辦監造工程員）
                    { role: "clerk",     person: "蕭凱馨", segments: [seg("2026-09-14", "2027-01-31"), { from: "2027-02-01", to: "2027-02-28", handover: true }] },
                    { role: "clerk",     person: "姚小姐", segments: [seg("2027-02-01")] }
                ]
            },
            {
                key: "longxian", code: "SD116-03S",
                name: "龍顯聖亭案", fullName: "161kV龍顯～聖亭",
                note: "2026/10/16～10/31 只派主任、土木協辦、文書 3 人；2026/11/1 起全員",
                rows: [
                    { role: "director",  person: "邱法忠", segments: [seg("2026-10-16")] },
                    { role: "civil",     person: "吳尚東", segments: [seg("2026-11-01")] },
                    { role: "civilAsst", person: "陳宇智", segments: [seg("2026-10-16")] },
                    { role: "asstInsp",  person: "陳宗霆", segments: [seg("2026-11-01")] },
                    { role: "safety",    person: "黃阡維", segments: [seg("2026-11-01")] },
                    { role: "clerk",     person: "黃雲潔", segments: [seg("2026-10-16")] }
                ]
            },
            {
                key: "guangfeng", code: "SD116-02S",
                name: "廣豐D/S案", fullName: "廣豐DS新建工程",
                estimated: true,
                note: "尚未派駐，預估 2027/3/1 起（預估）",
                rows: [
                    { role: "director",  person: "林耀堂", segments: [seg("2027-03-01")] },
                    { role: "arch",      person: "李哲維", segments: [seg("2027-03-01")] },
                    { role: "mep",       person: "管傳鈴", segments: [seg("2027-03-01")] },
                    { role: "archAsst",  person: "吳諾樸", segments: [seg("2027-03-01")] },
                    { role: "asstInsp",  person: "蕭凱馨", segments: [seg("2027-03-01")] },
                    { role: "safety",    person: "黃明秋", segments: [seg("2027-03-01")] },
                    { role: "clerk",     person: "侯品辛", segments: [seg("2027-03-01")] }
                ]
            },
            {
                key: "nangang", code: "SD116-01S",
                name: "南港P/S案", fullName: "",
                blank: true,
                note: "118 年派駐、117 年招募",
                /* 只列職位（依工作說明書 7.3.2.2），沒有人名、沒有日期，格子全空白 */
                rows: [
                    { role: "director", person: "", segments: [] },
                    { role: "civil",    person: "", segments: [] },
                    { role: "arch",     person: "", segments: [] },
                    { role: "mep",      person: "", segments: [] },
                    { role: "clerk",    person: "", segments: [] },
                    { role: "safety",   person: "", segments: [], hint: "開工後加" },
                    { role: "archAsst", person: "", segments: [], hint: "開工 3 個月後加" },
                    { role: "mepAsst",  person: "", segments: [], hint: "開工 3 個月後加" }
                ]
            }
        ]
    };
});
