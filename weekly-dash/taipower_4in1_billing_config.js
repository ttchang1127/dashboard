/* ====================================================================
 * 台電 4 合 1請款預估頁設定檔（只放資料，不放計算）
 *
 *
 * 【換人、改派駐日】在共用檔 taipower_4in1_shared.js 改，請款頁和稽核頁一起變。
 *
 * 【得獎／查核優良作業費】預設沒有。有得獎時在 awards 加一筆：
 *      { period: 2, caseKey: "guanyin", count: 1, note: "得獎說明" }
 *   period＝第幾次請款；金額＝count × fees.award.unit（也可直接寫 amount: 元 覆寫）。
 *
 * 【材料設備抽（檢）驗費】目前都是 0（Tim 2026-12-24）。有實際費用時在 manualFees 加一筆：
 *      { period: 2, caseKey: "guanyin", key: "testing", amount: 50000 }
 *
 * 【換請款日】改 periods 的 makePeriods：起始月份、第 1 次請款日、間隔月數。
 *
 * 【單價、契約數量】改 roles（unit＝人月單價、contractPm＝契約人月）與 fees。
 *
 * 來源：Tim 2026-12-24 定案規格＋「台電3案預估金額.xlsx」。全部是預估。
 * ==================================================================== */
(function (root, factory) {
    const shared = root ? root.TAIPOWER_SHARED : require("./taipower_4in1_shared.js");
    const cfg = shared ? factory(shared) : null; // 共用檔沒載入時，請款頁會顯示載入失敗
    if (typeof module !== "undefined" && module.exports) module.exports = cfg;
    if (root) root.TAIPOWER_BILLING_CONFIG = cfg;
})(typeof window !== "undefined" ? window : null, function (shared) {
    "use strict";
    function makePeriods(firstMonth, firstBill, step, endDate) {
        const ym = (n) => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, "0")}`;
        const no = (s) => +s.slice(0, 4) * 12 + +s.slice(5, 7) - 1;
        const list = [], last = no(endDate);
        for (let n = 1, from = no(firstMonth), bill = no(firstBill); from <= last; n++, from = bill, bill += step) {
            list.push({ n, billDate: `${ym(bill)}-01`, firstMonth: ym(from), lastMonth: ym(bill - 1) });
        }
        return list;
    }

    return {
        version: "2026-12-24",
        contractTotal: 250000000,   // 契約總額
        taxName: "稅雜費（含利潤、管理費、保險費）",
        taxContract: 28734132,      // 參 契約金額；參＝（壹＋貳）× 28,734,132 ÷ 221,265,868（約 12.986%，照工作說明書 11.5.1）
        monthDays: 30,              // 不足整月 ÷ 30，比例取兩位小數（第三位四捨五入）
        prepDays: 14,               // 請款日右側「備料期」天數
        endDate: shared.endDate,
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
         * manual: true 的項目不按比例，目前為 0；有實際費用時寫在下面的 manualFees
         * onCompletion: true（貳-5）：待各案竣工驗收後才請，只在各案結束月份所在的那一次；全額依「該案全期壹 ÷ 四案全期壹」分配，
         *   最晚結束的案拿剩下的（四案加起來剛好等於契約金額）
         * ratioItems：其餘按壹的比例請，逐項四捨五入到元（round(該案該期壹 ÷ pieceContractSubtotal × amount)）
         * vehicle：車輛費，每案 1 車，人月同 followRole 這個職類的人月
         * award：得獎／查核優良作業費，有得獎才在 awards 列 */
        fees: {
            ratioItems: [
                { no: 1, key: "visa", name: "監造建築師及各類技師簽證及相關服務、出席費", amount: 4079523 },
                { no: 4, key: "office", name: "辦公室設備及維護費（含辦公桌椅、網路、電腦、軟體、事務機、耗材（含紙張）及雜支、場地清潔等）", amount: 3807491 },
                { no: 5, key: "drawings", name: "監造圖說及文件報告製作費、工程竣工/驗收作業費、監造技術服務竣工等作業費（含相關人員費用、文具（書）費用、本工作竣工報告等）及其他", amount: 21532676, onCompletion: true },
                { no: 6, key: "safetyGear", name: "勞工安全衛生護具費", amount: 670501 },
                { no: 7, key: "testing", name: "材料設備抽（檢）驗費", amount: 4310367, manual: true }
            ],
            vehicle: { no: 3, name: "工地車輛費用", unit: 28736, followRole: "director", contractCount: 300 },
            award: { no: 2, name: "優質獎、金質獎、金安獎、環保（公司級或縣市政府以上）獲獎或工程施工查核成績優良作業費", unit: 57472, contractCount: 20 }
        },

        /* 請款節點（全部是預估）：第 1 次涵蓋 2026/9～12，之後每 3 個月一次，自動排到最後一案結束後那一次 */
        periods: makePeriods("2026-09", "2027-01-01", 3, shared.endDate),

        /* 得獎費清單：預設沒有。格式見檔頭。 */
        awards: [],

        /* 不按比例、照實際費用請的項目（貳-7）。預設沒有。格式見檔頭。 */
        manualFees: [],

        /* 四案、人員、派駐日期：在 taipower_4in1_shared.js，和稽核頁共用 */
        cases: shared.cases
    };
});
