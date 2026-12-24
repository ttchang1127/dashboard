/* ====================================================================
 * 台電 4 合 1 共用資料：案別、人員、派駐日期
 *
 * 請款頁（taipower_4in1_billing.html）和稽核頁（taipower_4in1_audit.html）
 * 都讀這個檔。換人、改派駐日只改這裡，兩頁一起變。
 * 這裡不放單價和金額；單價、契約數量、請款日在 taipower_4in1_billing_config.js。
 * 稽核頁的期限、核准狀態、待辦來自提醒清單 V3，不在這裡。
 *
 * 日期一律寫 "YYYY-MM-DD"（西元），起訖日都「含」當天。
 *
 * 【換人怎麼改】（例：龍顯聖亭案文書黃雲潔 2027/5/31 離開，2027/6/1 由王小姐接）
 *   1. 找到 cases → longxian → rows 裡 person: "黃雲潔" 那一列，
 *      把 segments 的 to 改成 "2027-05-31"：
 *        { role: "clerk", person: "黃雲潔", segments: [{ from: "2026-10-16", to: "2027-05-31" }] },
 *   2. 在它下面新增一列給接手的人（同一個 role）：
 *        { role: "clerk", person: "王小姐", segments: [{ from: "2027-06-01", to: LONGXIAN_END }] },
 *   一個人中途請長假、調去別案，也是同樣做法：切成多段 segments。
 *   某段只是交接、不計費：segment 加上 handover: true（網頁顯示灰色「交接」）。
 *   例：{ from: "2027-02-01", to: "2027-02-28", handover: true }
 *
 * 【改派駐日】改該列 segments 的 from／to 即可。整月都在算 1 個月，
 *   不足整月＝天數 ÷ 30（上限 1）。各案結束日在檔案開頭。
 *
 * 稽核頁會自動顯示「今天」在任的人；換人當天就會換，不用再改。
 * ==================================================================== */
(function (root, factory) {
    const data = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = data;
    if (root) root.TAIPOWER_SHARED = data;
})(typeof window !== "undefined" ? window : null, function () {
    "use strict";
    /* 各案起訖（含當天，全部是預估；Tim 2026-12-24 定案）。改期程只改這裡，兩頁的日期、倒數、金額、請款次數一起變 */
    const GUANYIN_END = "2029-09-30";
    const LONGXIAN_END = "2028-12-31";
    const GF = "2027-03-01", GF_END = "2029-02-28";      // 廣豐：派駐起 2 年
    const NG = "2029-01-01", NG_END = "2032-04-24";      // 南港：118/1/1 派駐；開工後第 2～7 期共 1,150 日曆天（工作說明書 5.2.1）
    const NG_WORK = "2029-03-01", NG_FULL = "2029-06-01"; // 南港：開工加職安；開工後 3 個月加建築、機電協辦（7.3.2.2）
    const NG_DONE = "2032-03-24";                         // 假設：第 7 期（竣工圖資與結算 30 天）起只留驗收 2 名（主任、建築主辦）
    const seg = (from, to) => ({ from, to });

    return {
        endDate: [GUANYIN_END, LONGXIAN_END, GF_END, NG_END].sort().pop(), // 最後一案結束日

        /* 四案。rows 依畫面顯示順序；segments＝派駐起訖（含）。 */
        cases: [
            {
                key: "guanyin", code: "SD116-04S",
                name: "觀音中大案", fullName: "161kV大潭（乙）~觀音線改接至中大",
                note: "2026/9/14 起全員派駐，預估到 2029/9/30",
                rows: [
                    { role: "director",  person: "張巍耀", segments: [seg("2026-09-14", GUANYIN_END)] },
                    { role: "civil",     person: "梅德鐘", segments: [seg("2026-09-14", GUANYIN_END)] },
                    { role: "civilAsst", person: "徐詩雨", segments: [seg("2026-09-14", GUANYIN_END)] },
                    { role: "asstInsp",  person: "陳品圻", segments: [seg("2026-09-14", GUANYIN_END)] },
                    { role: "safety",    person: "潘國揚", segments: [seg("2026-09-14", GUANYIN_END)] },
                    // 蕭凱馨 2027/2 仍在觀音交接，不計費；2027/3/1 起調廣豐（協辦監造工程員）
                    { role: "clerk",     person: "蕭凱馨", segments: [seg("2026-09-14", "2027-01-31"), { from: "2027-02-01", to: "2027-02-28", handover: true }] },
                    { role: "clerk",     person: "姚佩吟", segments: [seg("2027-02-01", GUANYIN_END)] }
                ]
            },
            {
                key: "longxian", code: "SD116-03S",
                name: "龍顯聖亭案", fullName: "161kV龍顯~聖亭線（第五工區）",
                note: "2026/10/16～10/31 只派主任、土木協辦、文書 3 人；2026/11/1 起全員，預估到 2028/12/31",
                rows: [
                    { role: "director",  person: "邱法忠", segments: [seg("2026-10-16", LONGXIAN_END)] },
                    { role: "civil",     person: "吳尚東", segments: [seg("2026-11-01", LONGXIAN_END)] },
                    { role: "civilAsst", person: "陳宇智", segments: [seg("2026-10-16", LONGXIAN_END)] },
                    { role: "asstInsp",  person: "陳宗霆", segments: [seg("2026-11-01", LONGXIAN_END)] },
                    { role: "safety",    person: "黃阡維", segments: [seg("2026-11-01", LONGXIAN_END)] },
                    { role: "clerk",     person: "黃雲潔", segments: [seg("2026-10-16", LONGXIAN_END)] }
                ]
            },
            {
                key: "guangfeng", code: "SD116-02S",
                name: "廣豐D/S案", fullName: "廣豐D/S新建工程（土建統包）",
                estimated: true,
                startDate: GF, // 還沒派駐的案才寫；稽核頁的派駐待辦和倒數用這天
                note: `尚未派駐，預估 ${GF.split("-").map(Number).join("/")} 起 2 年，到 ${GF_END.split("-").map(Number).join("/")}`,
                rows: [
                    { role: "director",  person: "林耀堂", segments: [seg(GF, GF_END)] },
                    { role: "arch",      person: "李哲維", segments: [seg(GF, GF_END)] },
                    { role: "mep",       person: "管傳鈴", segments: [seg(GF, GF_END)] },
                    { role: "archAsst",  person: "吳諾樸", segments: [seg(GF, GF_END)] },
                    { role: "asstInsp",  person: "蕭凱馨", segments: [seg(GF, GF_END)] },
                    { role: "safety",    person: "黃明秋", segments: [seg(GF, GF_END)] },
                    { role: "clerk",     person: "侯品辛", segments: [seg(GF, GF_END)] }
                ]
            },
            {
                key: "nangang", code: "SD116-01S",
                name: "南港P/S案", fullName: "南港P/S改建工程（土建統包）",
                estimated: true,
                note: "2029/1/1 起派駐 5 人，3/1 開工加職安，6/1 加建築、機電協辦；最後 1 個月只留驗收 2 人（假設）；預估到 2032/4/24",
                /* 職位依工作說明書 7.3.2.2，還沒有人名 */
                rows: [
                    { role: "director", person: "", segments: [seg(NG, NG_END)] },
                    { role: "civil",    person: "", segments: [seg(NG, NG_DONE)] },
                    { role: "arch",     person: "", segments: [seg(NG, NG_END)] },
                    { role: "mep",      person: "", segments: [seg(NG, NG_DONE)] },
                    { role: "clerk",    person: "", segments: [seg(NG, NG_DONE)] },
                    { role: "safety",   person: "", segments: [seg(NG_WORK, NG_DONE)], hint: "開工後加" },
                    { role: "archAsst", person: "", segments: [seg(NG_FULL, NG_DONE)], hint: "開工 3 個月後加" },
                    { role: "mepAsst",  person: "", segments: [seg(NG_FULL, NG_DONE)], hint: "開工 3 個月後加" }
                ]
            }
        ]
    };
});
