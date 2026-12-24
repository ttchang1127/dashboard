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
 *        { role: "clerk", person: "王小姐", segments: [{ from: "2027-06-01", to: "2027-09-30" }] },
 *   一個人中途請長假、調去別案，也是同樣做法：切成多段 segments。
 *   某段只是交接、不計費：segment 加上 handover: true（網頁顯示灰色「交接」）。
 *   例：{ from: "2027-02-01", to: "2027-02-28", handover: true }
 *
 * 【改派駐日】改該列 segments 的 from／to 即可。整月都在算 1 個月，
 *   不足整月＝天數 ÷ 30（上限 1）。結束日 2027-09-30 在 endDate。
 *
 * 稽核頁會自動顯示「今天」在任的人；換人當天就會換，不用再改。
 * ==================================================================== */
(function (root, factory) {
    const data = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = data;
    if (root) root.TAIPOWER_SHARED = data;
})(typeof window !== "undefined" ? window : null, function () {
    "use strict";
    const END = "2027-09-30"; // 三案預估結束日（含）。原表寫 9/31，更正。
    const seg = (from, to) => ({ from, to: to || END });
    const GF = "2027-03-01"; // 廣豐派駐日（預估，Tim 2026-12-24 定案）。改這一行，兩頁的日期、倒數、金額一起變

    return {
        endDate: END,

        /* 四案。rows 依畫面顯示順序；segments＝派駐起訖（含）。 */
        cases: [
            {
                key: "guanyin", code: "SD116-04S",
                name: "觀音中大案", fullName: "161kV大潭（乙）~觀音線改接至中大",
                note: "2026/9/14 起全員派駐",
                rows: [
                    { role: "director",  person: "張巍耀", segments: [seg("2026-09-14")] },
                    { role: "civil",     person: "梅德鐘", segments: [seg("2026-09-14")] },
                    { role: "civilAsst", person: "徐詩雨", segments: [seg("2026-09-14")] },
                    { role: "asstInsp",  person: "陳品圻", segments: [seg("2026-09-14")] },
                    { role: "safety",    person: "潘國揚", segments: [seg("2026-09-14")] },
                    // 蕭凱馨 2027/2 仍在觀音交接，不計費；2027/3/1 起調廣豐（協辦監造工程員）
                    { role: "clerk",     person: "蕭凱馨", segments: [seg("2026-09-14", "2027-01-31"), { from: "2027-02-01", to: "2027-02-28", handover: true }] },
                    { role: "clerk",     person: "姚佩吟", segments: [seg("2027-02-01")] }
                ]
            },
            {
                key: "longxian", code: "SD116-03S",
                name: "龍顯聖亭案", fullName: "161kV龍顯~聖亭線（第五工區）",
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
                name: "廣豐D/S案", fullName: "廣豐D/S新建工程（土建統包）",
                estimated: true,
                startDate: GF, // 還沒派駐的案才寫；稽核頁的派駐待辦和倒數用這天
                note: `尚未派駐，預估 ${GF.split("-").map(Number).join("/")} 起`,
                rows: [
                    { role: "director",  person: "林耀堂", segments: [seg(GF)] },
                    { role: "arch",      person: "李哲維", segments: [seg(GF)] },
                    { role: "mep",       person: "管傳鈴", segments: [seg(GF)] },
                    { role: "archAsst",  person: "吳諾樸", segments: [seg(GF)] },
                    { role: "asstInsp",  person: "蕭凱馨", segments: [seg(GF)] },
                    { role: "safety",    person: "黃明秋", segments: [seg(GF)] },
                    { role: "clerk",     person: "侯品辛", segments: [seg(GF)] }
                ]
            },
            {
                key: "nangang", code: "SD116-01S",
                name: "南港P/S案", fullName: "南港P/S改建工程（土建統包）",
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
