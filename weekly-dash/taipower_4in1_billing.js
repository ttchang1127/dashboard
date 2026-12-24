/* ====================================================================
 * 台電 4 合 1 請款預估頁：計算（純函式）＋畫面
 *
 * 資料全在 taipower_4in1_billing_config.js；這裡不放人名、日期、單價。
 * 計算部分不碰 DOM，node 可 require；畫面部分只在 mount() 才碰 DOM。
 * 日期一律用年月日整數計算，不受電腦時區影響；「今天」取 Asia/Taipei。
 * 全部金額都是預估。
 * ==================================================================== */
(function (root, factory) {
    const api = factory(root);
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    if (root) root.TaipowerBilling = api;
})(typeof window !== "undefined" ? window : null, function (win) {
    "use strict";

    /* ---------------- 日期（整數） ---------------- */
    function parseDate(str) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str));
        if (!m) throw new Error("日期格式要 YYYY-MM-DD：" + str);
        return { y: +m[1], m: +m[2], d: +m[3] };
    }
    function dateKey(dt) { return dt.y * 10000 + dt.m * 100 + dt.d; }
    function daysInMonth(y, m) {
        if (m === 2) return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
        return [4, 6, 9, 11].indexOf(m) >= 0 ? 30 : 31;
    }
    function pad2(n) { return (n < 10 ? "0" : "") + n; }
    function ymKey(y, m) { return y + "-" + pad2(m); }
    function parseYm(s) { const p = String(s).split("-"); return { y: +p[0], m: +p[1] }; }
    function ymIndex(y, m) { return y * 12 + (m - 1); }
    function fmtDate(str) { const d = parseDate(str); return `${d.y}/${d.m}/${d.d}`; }
    function fmtMD(str) { const d = parseDate(str); return `${d.m}/${d.d}`; }

    /* 台北今天（YYYY-MM-DD）。不用本機時區。 */
    function todayTaipei(now) {
        const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" })
            .formatToParts(now || new Date());
        const get = (t) => parts.find((p) => p.type === t).value;
        return `${get("year")}-${get("month")}-${get("day")}`;
    }
    function parseTodayParam(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
        if (!m) return null;
        const y = +m[1], mo = +m[2], d = +m[3];
        if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
        return String(s);
    }
    function resolveToday() {
        let q = null;
        try { q = new URLSearchParams(win.location.search).get("today"); } catch (e) { /* 非瀏覽器 */ }
        return parseTodayParam(q) || todayTaipei(new Date());
    }

    /* ---------------- 人月與熱力等級 ---------------- */
    // 整月都在 → 1；否則 天數 ÷ 30，上限 1
    function monthPersonMonths(days, dim, monthDays) {
        if (days <= 0) return 0;
        if (days >= dim) return 1;
        return Math.min(1, days / (monthDays || 30));
    }
    function heatLevel(pm) {
        if (!(pm > 0)) return 0;
        if (pm <= 0.25) return 1;
        if (pm <= 0.5) return 2;
        if (pm <= 0.75) return 3;
        return 4;
    }

    /* ---------------- 格式 ---------------- */
    function formatMoney(n) {
        const v = Math.round(Number(n) || 0);
        return (v < 0 ? "-" : "") + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }
    function fmtPm(x) { return String(Math.round(x * 100) / 100); }
    function fmtPm2(x) { return (Math.round(x * 100) / 100).toFixed(2); }
    function esc(v) {
        return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    let nodeCfg = null;
    try { if (typeof module !== "undefined" && module.exports && typeof require === "function") nodeCfg = require("./taipower_4in1_billing_config.js"); } catch (e) { nodeCfg = null; }
    function getConfig() {
        const c = (win && win.TAIPOWER_BILLING_CONFIG) || nodeCfg;
        if (!c) throw new Error("找不到請款設定檔");
        return c;
    }

    /* ---------------- 計算 ---------------- */
    function yearsOf(cfg) {
        let lo = 9999, hi = 0;
        cfg.periods.forEach((p) => { lo = Math.min(lo, parseYm(p.firstMonth).y); hi = Math.max(hi, parseYm(p.lastMonth).y); });
        hi = Math.max(hi, parseDate(cfg.endDate).y);
        const out = [];
        for (let y = lo; y <= hi; y++) out.push(y);
        return out;
    }

    // 某人某月：派駐天數（含交接天數）、人月、金額、已發生／預估
    function rowMonth(segments, unit, y, m, todayKeyInt, monthDays) {
        const dim = daysInMonth(y, m);
        const base = y * 10000 + m * 100;
        const cover = new Array(dim + 1).fill(0); // 1＝計費、2＝交接
        (segments || []).forEach((sg) => {
            const lo = Math.max(dateKey(parseDate(sg.from)), base + 1);
            const hi = Math.min(dateKey(parseDate(sg.to)), base + dim);
            for (let k = lo; k <= hi; k++) {
                const d = k - base;
                if (sg.handover) { if (cover[d] === 0) cover[d] = 2; } else cover[d] = 1;
            }
        });
        let days = 0, handoverDays = 0, actualDays = 0;
        for (let d = 1; d <= dim; d++) {
            if (cover[d] === 1) { days++; if (base + d <= todayKeyInt) actualDays++; }
            else if (cover[d] === 2) handoverDays++;
        }
        const pm = monthPersonMonths(days, dim, monthDays);
        const monthStart = base + 1, monthEnd = base + dim;
        const status = monthEnd < todayKeyInt ? "past" : monthStart > todayKeyInt ? "future" : "current";
        // 至今：不足整月同樣 ÷ 30，不超過當月人月
        const actualPm = actualDays === days ? pm : Math.min(pm, actualDays / monthDays);
        return {
            y, m, dim, days, handoverDays, handover: handoverDays > 0,
            pm, amount: pm * unit, status,
            actualDays, estDays: days - actualDays,
            actualPm, actualAmount: actualPm * unit,
            estPm: pm - actualPm, estAmount: (pm - actualPm) * unit
        };
    }

    function monthKeysBetween(firstYm, lastYm) {
        const a = parseYm(firstYm), b = parseYm(lastYm);
        const out = [];
        for (let i = ymIndex(a.y, a.m); i <= ymIndex(b.y, b.m); i++) out.push(ymKey(Math.floor(i / 12), (i % 12) + 1));
        return out;
    }

    // 貳的 7 項，照契約項次排
    function feeItems(cfg) {
        const f = cfg.fees;
        return f.ratioItems.map((x) => ({ no: x.no, key: x.key, name: x.name, contract: x.amount }))
            .concat([
                { no: f.vehicle.no, key: "vehicle", name: f.vehicle.name, contract: f.vehicle.unit * f.vehicle.contractCount },
                { no: f.award.no, key: "award", name: f.award.name, contract: f.award.unit * f.award.contractCount, note: "有得獎才請" }
            ]).sort((x, y) => x.no - y.no);
    }

    // 逐項取整數（最大餘數法），讓各項加總剛好等於 total
    function splitRounded(raws, total) {
        const out = raws.map((v) => Math.floor(v));
        const order = raws.map((v, i) => ({ i, r: v - Math.floor(v) })).sort((x, y) => y.r - x.r || x.i - y.i);
        const left = total - out.reduce((s, v) => s + v, 0);
        for (let k = 0; k < left; k++) out[order[k % order.length].i]++;
        return out;
    }

    function compute(cfg, todayStr) {
        cfg = cfg || getConfig();
        todayStr = todayStr || resolveToday();
        const tk = dateKey(parseDate(todayStr));
        const years = yearsOf(cfg);
        const roleBy = {};
        cfg.roles.forEach((r) => { roleBy[r.key] = r; });

        const cases = cfg.cases.map((c) => {
            const rows = c.rows.map((r) => {
                const role = roleBy[r.role];
                if (!role) throw new Error("設定檔職類不存在：" + r.role);
                const months = {};
                let cumActualPm = 0, cumTotalPm = 0, cumActualAmt = 0, cumTotalAmt = 0;
                years.forEach((y) => {
                    for (let m = 1; m <= 12; m++) {
                        const info = rowMonth(r.segments, role.unit, y, m, tk, cfg.monthDays);
                        months[ymKey(y, m)] = info;
                        cumActualPm += info.actualPm; cumTotalPm += info.pm;
                        cumActualAmt += info.actualAmount; cumTotalAmt += info.amount;
                    }
                });
                return {
                    roleKey: r.role, roleName: role.name, unit: role.unit, person: r.person || "", hint: r.hint || "",
                    segments: r.segments, months, cumActualPm, cumTotalPm, cumActualAmt, cumTotalAmt, remaining: 0
                };
            });
            return { key: c.key, code: c.code, name: c.name, fullName: c.fullName || "", note: c.note || "", estimated: !!c.estimated, blank: !!c.blank, rows };
        });

        // 職類契約剩餘人月：契約人月 − 三案全期預估（南港暫用數量）
        const roles = cfg.roles.map((r) => {
            const perCase = {};
            cases.forEach((c) => {
                perCase[c.key] = c.rows.filter((x) => x.roleKey === r.key).reduce((s, x) => s + x.cumTotalPm, 0);
            });
            const used = cases.reduce((s, c) => s + perCase[c.key], 0);
            const missingInNangang = !cases.some((c) => c.blank && c.rows.some((x) => x.roleKey === r.key));
            return {
                key: r.key, name: r.name, unit: r.unit, contractPm: r.contractPm, perCase, used,
                remaining: r.contractPm - used, missingInNangang,
                remainingNote: missingInNangang ? "南港不設此職位" + (r.basis ? `（${r.basis}）` : "") : ""
            };
        });
        cases.forEach((c) => c.rows.forEach((x) => { x.remaining = roles.find((r) => r.key === x.roleKey).remaining; }));

        // 每期每案：壹、貳、參
        const f = cfg.fees;
        let cumulative = 0;
        const periods = cfg.periods.map((p) => {
            const keys = monthKeysBetween(p.firstMonth, p.lastMonth);
            const byCase = {};
            let total = 0;
            cases.forEach((c) => {
                let a_raw = 0, directorPm = 0;
                c.rows.forEach((x) => {
                    keys.forEach((k) => {
                        const mi = x.months[k];
                        if (!mi) return;
                        a_raw += mi.amount;
                        if (x.roleKey === f.vehicle.followRole) directorPm += mi.pm;
                    });
                });
                const ratioItems = f.ratioItems.map((it) => ({ key: it.key, name: it.name, contract: it.amount, value: a_raw / cfg.pieceContractSubtotal * it.amount }));
                const ratio = ratioItems.reduce((s, it) => s + it.value, 0);
                const vehicle = directorPm * f.vehicle.unit;
                const award = (cfg.awards || [])
                    .filter((w) => w.period === p.n && w.caseKey === c.key)
                    .reduce((s, w) => s + (w.amount != null ? w.amount : (w.count == null ? 1 : w.count) * f.award.unit), 0);
                const b_raw = ratio + vehicle + award;
                const c_raw = (a_raw + b_raw) * cfg.taxRate;
                const a = Math.round(a_raw), b = Math.round(b_raw), cc = Math.round(c_raw);
                const rawOf = { vehicle, award };
                ratioItems.forEach((it) => { rawOf[it.key] = it.value; });
                const itemKeys = feeItems(cfg).map((it) => it.key);
                const parts = splitRounded(itemKeys.map((k) => rawOf[k]), b);
                const items = {};
                itemKeys.forEach((k, i) => { items[k] = parts[i]; });
                byCase[c.key] = { items, a_raw, b_raw, c_raw, a, b, c: cc, total: a + b + cc, ratio, ratioItems, vehicle, award, directorPm };
                total += a + b + cc;
            });
            cumulative += total;
            return {
                n: p.n, billDate: p.billDate, firstMonth: p.firstMonth, lastMonth: p.lastMonth, monthKeys: keys,
                cases: byCase, total, cumulative, pct: cumulative / cfg.contractTotal * 100
            };
        });

        // 116 年度預計總額：2027 年各期（第 2～4 次）
        const ty = parseDate(cfg.endDate).y;
        const yp = periods.filter((p) => parseYm(p.firstMonth).y === ty);
        const year116 = {
            rocYear: ty - 1911,
            total: yp.reduce((s, p) => s + p.total, 0),
            periodNs: yp.map((p) => p.n),
            label: yp.length ? `${parseYm(yp[0].firstMonth).m}～${parseYm(yp[yp.length - 1].lastMonth).m} 月` : ""
        };

        return { today: todayStr, years, cases, roles, periods, year116, contractTotal: cfg.contractTotal };
    }

    // 請款日當天仍顯示當期，隔天跳下一期；都過了回 null
    function nextBilling(cfg, todayStr, model) {
        cfg = cfg || getConfig();
        todayStr = todayStr || resolveToday();
        const m = model || compute(cfg, todayStr);
        const tk = dateKey(parseDate(todayStr));
        const p = m.periods.find((x) => dateKey(parseDate(x.billDate)) >= tk);
        return p ? { n: p.n, billDate: p.billDate, amount: p.total, period: p } : null;
    }

    /* ---------------- 畫面（字串） ---------------- */
    const MONTH_ZH = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
    const MW = 52, LABEL_W = 160, OVL = 84, OVR = 32;   // 月份格寬、職位欄寬、左右留白
    const STAT_W = [84, 146, 104];
    const STATUS_ZH = { past: "已過", current: "本月", future: "預估" };

    function defaultYear(cfg, todayStr) {
        const ys = yearsOf(cfg);
        const y = parseDate(todayStr).y;
        return Math.min(Math.max(y, ys[0]), ys[ys.length - 1]);
    }

    function cellTip(row, mi, caseObj) {
        const head = `${row.person || row.roleName}（${row.roleName}）｜${mi.y}年${mi.m}月`;
        if (mi.handover && mi.days === 0) return `${head}｜交接（不計費）`;
        let s = `${head}｜派駐 ${mi.days} 天｜折算 ${fmtPm2(mi.pm)} 人月｜當月金額 NT$${formatMoney(mi.amount)}`;
        if (mi.status === "past") s += "｜已發生";
        else if (mi.status === "future") s += "｜預估";
        else s += `｜已發生 ${mi.actualDays} 天（NT$${formatMoney(mi.actualAmount)}）＋預估 ${mi.estDays} 天（NT$${formatMoney(mi.estAmount)}）`;
        if (caseObj && caseObj.estimated) s += "｜本案尚未派駐，日期為預估";
        return s;
    }

    function cellHtml(row, caseObj, mi, todayStr) {
        if (caseObj.blank) return `<div class="tb-cw" role="cell"><div class="tb-cell blank" aria-hidden="true"></div></div>`;
        if (!mi || (mi.days === 0 && !mi.handover)) return `<div class="tb-cw" role="cell"><div class="tb-cell lv0" aria-hidden="true"></div></div>`;
        const tip = cellTip(row, mi, caseObj);
        if (mi.days === 0 && mi.handover) {
            return `<div class="tb-cw" role="cell"><button type="button" class="tb-cell handover ${mi.status}" data-tip="${esc(tip)}" aria-label="${esc(tip)}">交接</button></div>`;
        }
        const lv = heatLevel(mi.pm);
        const txt = fmtPm(mi.pm);
        if (mi.status === "current") {
            const t = parseDate(todayStr);
            const split = Math.round(t.d / mi.dim * 100);
            return `<div class="tb-cw" role="cell"><button type="button" class="tb-cell lv${lv} current" data-tip="${esc(tip)}" aria-label="${esc(tip)}">` +
                `<span class="tb-seg tb-seg-past" style="width:${split}%"></span><span class="tb-seg tb-seg-fut" style="width:${100 - split}%"></span>` +
                `<span class="tb-num">${txt}</span></button></div>`;
        }
        return `<div class="tb-cw" role="cell"><button type="button" class="tb-cell lv${lv} ${mi.status}" data-tip="${esc(tip)}" aria-label="${esc(tip)}"><span class="tb-num">${txt}</span></button></div>`;
    }

    // 左側留白：該年 1/1 有請款線時才要放標籤的寬度
    function leftPad(model, year) {
        return model.periods.some((p) => { const d = parseDate(p.billDate); return d.y === year && d.m === 1 && d.d === 1; }) ? OVL : 6;
    }

    function overlayHtml(cfg, model, year) {
        const OVL = leftPad(model, year);
        const total = OVL + 12 * MW + OVR;
        const rel = (ymStr) => { const p = parseYm(ymStr); return ymIndex(p.y, p.m) - ymIndex(year, 1); };
        let bands = "", lines = "", labels = "";
        model.periods.forEach((p, i) => {
            const s = rel(p.firstMonth), e = rel(p.lastMonth) + 1;
            const cs = Math.max(0, s), ce = Math.min(12, e);
            if (cs < ce) {
                bands += `<div class="tb-band tb-band${i % 2}" style="left:${OVL + cs * MW}px;width:${(ce - cs) * MW}px" title="第${p.n}次請款涵蓋 ${esc(p.firstMonth.replace("-", "/"))}～${esc(p.lastMonth.replace("-", "/"))}"></div>`;
            }
            const bd = parseDate(p.billDate);
            const idx = (bd.y - year) * 12 + (bd.m - 1) + (bd.d - 1) / daysInMonth(bd.y, bd.m);
            if (idx < 0 || idx > 12) return;
            const x = OVL + idx * MW;
            const prepW = cfg.prepDays / daysInMonth(bd.y, bd.m) * MW;
            bands += `<div class="tb-prep" style="left:${x}px;width:${prepW}px" title="備料期：請款日起 ${cfg.prepDays} 天"></div>`;
            lines += `<div class="tb-line" style="left:${x - 2}px" title="第${p.n}次請款（預估）${fmtDate(p.billDate)}"></div>`;
            labels += `<div class="tb-line-label" style="left:${x - 84}px"><b>第${p.n}次請款</b><span>（預估）${fmtMD(p.billDate)}</span></div>`;
        });
        const t = parseDate(model.today);
        let today = "";
        if (t.y === year) {
            const x = OVL + (t.m - 1 + (t.d - 0.5) / daysInMonth(t.y, t.m)) * MW;
            today = `<div class="tb-today" style="left:${x}px" title="今天 ${fmtDate(model.today)}"><span>今天</span></div>`;
        }
        return `<div class="tb-ov tb-ov-back" style="width:${total}px" aria-hidden="true">${bands}</div>` +
            `<div class="tb-ov tb-ov-front" style="width:${total}px" aria-hidden="true">${lines}${labels}${today}</div>`;
    }

    function heatmapHtml(cfg, model, year) {
        const OVL = leftPad(model, year);
        const todayInt = dateKey(parseDate(model.today));
        const cols = `var(--tb-lw) ${OVL}px repeat(12, ${MW}px) ${OVR}px ${STAT_W.map((w) => w + "px").join(" ")}`;
        const minW = OVL + 12 * MW + OVR + STAT_W.reduce((a, b) => a + b, 0);
        const periodOfMonth = (y, m) => { const k = ymKey(y, m); const p = model.periods.find((x) => x.monthKeys.indexOf(k) >= 0); return p ? p.n : 0; };
        let h = `<div class="tb-grid" style="grid-template-columns:${cols};min-width:calc(var(--tb-lw) + ${minW}px)" role="table" aria-label="${year - 1911}年各案派駐月份熱力圖">`;
        h += overlayHtml(cfg, model, year);
        // 第一列：請款節點標題
        h += `<div class="tb-row" role="row"><div class="tb-label tb-h1" role="columnheader">請款節點</div><div class="tb-h1sp" style="grid-column:2 / -1" role="presentation"></div></div>`;
        // 第二列：月份標題
        h += `<div class="tb-row" role="row"><div class="tb-label tb-h2" role="columnheader">職位／人員</div><div class="tb-h2sp" role="presentation"></div>`;
        for (let m = 1; m <= 12; m++) {
            const k = ymKey(year, m);
            const t = parseDate(model.today);
            const base = year * 10000 + m * 100;
            const st = base + daysInMonth(year, m) < dateKey(t) ? "past" : base + 1 > dateKey(t) ? "future" : "current";
            const pn = periodOfMonth(year, m);
            h += `<div class="tb-mh ${st}" role="columnheader"><b>${MONTH_ZH[m - 1]}</b><small>${pn ? "第" + pn + "期" : "—"}</small><small>${STATUS_ZH[st]}</small></div>`;
        }
        h += `<div class="tb-h2sp" role="presentation"></div>`;
        h += `<div class="tb-sh" role="columnheader">累計人月<small>至今／全期</small></div>`;
        h += `<div class="tb-sh" role="columnheader">累計金額（只計壹）<small>至今／全期</small></div>`;
        h += `<div class="tb-sh" role="columnheader">契約剩餘人月<small>同職類合計</small></div></div>`;
        model.cases.forEach((c) => {
            const tag = c.estimated ? `<span class="tb-tagx">預估</span>` : "";
            h += `<div class="tb-row" role="row"><div class="tb-case-title" role="rowheader" style="grid-column:1 / -1"><span class="tb-case-in"><b>${esc(c.name)}</b> <span>${esc(c.code)}${c.fullName ? "｜" + esc(c.fullName) : ""}</span> ${tag}<em>${esc(c.note)}</em>${c.blank ? "<em>格子全部空白，只列職位</em>" : ""}</span></div></div>`;
            c.rows.forEach((r) => {
                const who = r.person ? esc(r.person) : (c.blank ? "（未定）" : "");
                h += `<div class="tb-row" role="row"><div class="tb-label tb-rowlabel" role="rowheader"><span class="tb-role">${esc(r.roleName)}</span><span class="tb-who">${who}${r.hint ? `<small>${esc(r.hint)}</small>` : ""}</span></div><div class="tb-sp" role="presentation"></div>`;
                for (let m = 1; m <= 12; m++) h += cellHtml(r, c, r.months[ymKey(year, m)], model.today);
                h += `<div class="tb-sp" role="presentation"></div>`;
                const rem = fmtPm2(r.remaining);
                h += `<div class="tb-st" role="cell"><span>至今 <b>${fmtPm2(r.cumActualPm)}</b></span><span>全期 <b>${fmtPm2(r.cumTotalPm)}</b></span></div>`;
                h += `<div class="tb-st" role="cell"><span>至今 <b>NT$${formatMoney(r.cumActualAmt)}</b></span><span>全期 <b>NT$${formatMoney(r.cumTotalAmt)}</b></span></div>`;
                h += `<div class="tb-st" role="cell"><span><b>${rem}</b> 月${c.blank ? "（暫用）" : ""}</span></div></div>`;
            });
        });
        h += `</div>`;
        void todayInt;
        return h;
    }

    function legendHtml(cfg) {
        const sw = (cls, txt) => `<span class="tb-lg"><i class="tb-sw ${cls}"></i>${txt}</span>`;
        return `<div class="tb-legend" aria-label="圖例">` +
            sw("lv0", "0 天") + sw("lv1", "≤¼ 月") + sw("lv2", "≤½ 月") + sw("lv3", "≤¾ 月") + sw("lv4", "滿月") +
            `<span class="tb-lg"><i class="tb-sw lv4 past"></i>實色＝已發生</span>` +
            `<span class="tb-lg"><i class="tb-sw lv4 future"></i>淡色虛線框＝預估</span>` +
            `<span class="tb-lg"><i class="tb-sw lv4 split"></i>本月：左實右淡，依今天切開</span>` +
            `<span class="tb-lg"><i class="tb-sw handover">交</i>交接（不計費）</span>` +
            `<span class="tb-lg"><i class="tb-sw line"></i>粗線＝請款日（預估）</span>` +
            `<span class="tb-lg"><i class="tb-sw prep"></i>斜線淡色＝備料期（請款日起 ${cfg.prepDays} 天）</span>` +
            `<span class="tb-lg"><i class="tb-sw band"></i>底色框＝該期涵蓋月份</span>` +
            `<span class="tb-lg"><i class="tb-sw today"></i>虛線＝今天</span>` +
            `</div>`;
    }

    function billingTableHtml(cfg, model) {
        const nameOf = (c) => esc(c.name);
        let h = `<div class="tb-scroll-x" tabindex="0" role="region" aria-label="累計請款表（可左右捲動）"><table class="tb-table"><caption>累計請款表（元，各案各期壹／貳／參各自四捨五入到元後加總）</caption><thead><tr><th rowspan="2" scope="col">期</th><th rowspan="2" scope="col">預估請款日</th><th rowspan="2" scope="col">涵蓋月份</th>`;
        model.cases.forEach((c) => { h += `<th colspan="3" scope="colgroup">${nameOf(c)}</th>`; });
        h += `<th rowspan="2" scope="col">該期合計</th><th rowspan="2" scope="col">累計請款</th><th rowspan="2" scope="col">占 2.5 億 %</th></tr><tr>`;
        model.cases.forEach(() => { h += `<th scope="col">壹</th><th scope="col">貳</th><th scope="col">參</th>`; });
        h += `</tr></thead><tbody>`;
        model.periods.forEach((p) => {
            h += `<tr><th scope="row">第${p.n}次（預估）</th><td>${fmtDate(p.billDate)}</td><td>${esc(p.firstMonth.replace("-", "/"))}～${esc(p.lastMonth.replace("-", "/"))}</td>`;
            model.cases.forEach((c) => { const x = p.cases[c.key]; h += `<td class="n">${formatMoney(x.a)}</td><td class="n">${formatMoney(x.b)}</td><td class="n">${formatMoney(x.c)}</td>`; });
            h += `<td class="n"><b>${formatMoney(p.total)}</b></td><td class="n">${formatMoney(p.cumulative)}</td><td class="n">${p.pct.toFixed(2)}%</td></tr>`;
        });
        // 全期合計列
        const sum = (key, f) => model.periods.reduce((s, p) => s + p.cases[key][f], 0);
        const all = model.periods.reduce((s, p) => s + p.total, 0);
        h += `<tr class="tb-sumrow"><th scope="row">全期合計</th><td></td><td></td>`;
        model.cases.forEach((c) => { h += `<td class="n">${formatMoney(sum(c.key, "a"))}</td><td class="n">${formatMoney(sum(c.key, "b"))}</td><td class="n">${formatMoney(sum(c.key, "c"))}</td>`; });
        h += `<td class="n"><b>${formatMoney(all)}</b></td><td class="n">${formatMoney(all)}</td><td class="n">${(all / cfg.contractTotal * 100).toFixed(2)}%</td></tr>`;
        h += `</tbody></table></div>`;
        return h;
    }

    // 請款明細：壹、貳 7 項、參逐項列出；caseKey 空白＝四案合計
    function detailTableHtml(cfg, model, caseKey) {
        const keys = caseKey ? [caseKey] : model.cases.map((c) => c.key);
        const all = !caseKey;
        const vals = (pick) => model.periods.map((p) => keys.reduce((s, k) => s + pick(p.cases[k]), 0));
        const row = (cls, label, contract, nums) => `<tr${cls ? ` class="${cls}"` : ""}><th scope="row" class="tb-item">${label}</th>` +
            (all ? `<td class="n">${formatMoney(contract)}</td>` : "") +
            nums.map((v) => `<td class="n">${formatMoney(v)}</td>`).join("") +
            `<td class="n"><b>${formatMoney(nums.reduce((s, v) => s + v, 0))}</b></td></tr>`;
        const items = feeItems(cfg);
        const bContract = items.reduce((s, it) => s + it.contract, 0);
        let h = `<div class="tb-scroll-x" tabindex="0" role="region" aria-label="請款明細（可左右捲動）"><table class="tb-table tb-detail"><caption>單位：元，全部是預估</caption><thead><tr><th scope="col">項目</th>`;
        if (all) h += `<th scope="col">契約金額</th>`;
        model.periods.forEach((p) => { h += `<th scope="col">第${p.n}次<br>${billMonthText(p)}</th>`; });
        h += `<th scope="col">累計</th></tr></thead><tbody>`;
        h += row("tb-subrow", "壹　監造人事費", cfg.pieceContractSubtotal, vals((x) => x.a));
        h += row("tb-subrow", "貳　設施（備）及其他費用", bContract, vals((x) => x.b));
        items.forEach((it) => {
            h += row("", `<span class="tb-no">${it.no}.</span>${esc(it.name)}${it.note ? `<small>${esc(it.note)}</small>` : ""}`, it.contract, vals((x) => x.items[it.key]));
        });
        h += row("tb-subrow", `參　${esc(cfg.taxName)}`, cfg.taxContract, vals((x) => x.c));
        h += row("tb-sumrow", "請款合計（壹＋貳＋參）", cfg.contractTotal, vals((x) => x.total));
        return h + `</tbody></table></div>`;
    }

    function contractTableHtml(model) {
        const real = model.cases.filter((c) => !c.blank);
        let h = `<div class="tb-scroll-x" tabindex="0" role="region" aria-label="契約數量表（可左右捲動）"><table class="tb-table"><caption>契約數量表（人月；南港暫用數量＝契約人月 − 三案全期預估）</caption><thead><tr><th scope="col">職類</th><th scope="col">契約人月</th>`;
        real.forEach((c) => { h += `<th scope="col">${esc(c.name)}預估</th>`; });
        h += `<th scope="col">三案預估合計</th><th scope="col">剩餘人月（南港暫用）</th><th scope="col">備註</th></tr></thead><tbody>`;
        model.roles.forEach((r) => {
            h += `<tr><th scope="row">${esc(r.name)}</th><td class="n">${r.contractPm}</td>`;
            real.forEach((c) => { h += `<td class="n">${fmtPm2(r.perCase[c.key])}</td>`; });
            h += `<td class="n">${fmtPm2(r.used)}</td>${r.missingInNangang ? `<td class="n">—</td>` : `<td class="n"><b>${fmtPm2(r.remaining)}</b></td>`}<td>${esc(r.remainingNote)}</td></tr>`;
        });
        const free = model.roles.filter((r) => r.missingInNangang);
        if (free.length) {
            h += `<tr class="tb-sumrow"><th scope="row">契約餘額（未分配）</th><td colspan="${real.length + 4}" style="text-align:left">${free.map((r) => `${esc(r.name)} ${fmtPm2(r.remaining)} 月`).join("；")}</td></tr>`;
        }
        h += `</tbody></table></div>`;
        return h;
    }

    // 涵蓋月份：同一年只寫一次年份
    function coverText(p) {
        const a = parseYm(p.firstMonth), b = parseYm(p.lastMonth);
        return a.y === b.y ? `${a.y}年${a.m}～${b.m}月` : `${a.y}年${a.m}月～${b.y}年${b.m}月`;
    }
    function billMonthText(p) { const d = parseDate(p.billDate); return `${d.y}年${d.m}月`; }

    // 頂部：下次請款金額（大字）＋四次請款金額與月份
    function headlineHtml(cfg, model) {
        const nb = nextBilling(cfg, model.today, model);
        const todayLine = `今天 ${fmtDate(model.today)}（台北時間）`;
        const main = nb
            ? `<p class="tb-next-label">下次請款金額（預估）</p>` +
              `<p class="tb-next"><span class="tb-next-amt">NT$${formatMoney(nb.amount)}</span> <span class="tb-next-when">${billMonthText(nb.period)}請款</span></p>` +
              `<p class="tb-sub">第${nb.n}次請款｜預估請款日 ${fmtDate(nb.billDate)}｜涵蓋 ${coverText(nb.period)}｜${todayLine}</p>`
            : `<p class="tb-big">已無排定的請款</p><p class="tb-sub">${todayLine}｜四期請款日都已過。</p>`;
        const cards = model.periods.map((p) => {
            const isNext = !!nb && p.n === nb.n;
            const isPast = !nb || p.n < nb.n;
            const tag = isNext ? "<em>下次</em>" : isPast ? "<em>請款日已過</em>" : "";
            return `<li class="tb-pay${isNext ? " is-next" : ""}${isPast ? " is-past" : ""}">` +
                `<span class="tb-pay-n">第${p.n}次${tag}</span>` +
                `<b class="tb-pay-amt">NT$${formatMoney(p.total)}</b>` +
                `<span class="tb-pay-when">${billMonthText(p)}請款</span>` +
                `<span class="tb-pay-cover">涵蓋 ${coverText(p)}</span></li>`;
        }).join("");
        return `<div class="tb-headline">${main}<ol class="tb-pays" aria-label="四次請款金額與月份（預估）">${cards}</ol></div>`;
    }

    function renderHtml(cfg, todayStr, year, model, caseKey) {
        cfg = cfg || getConfig();
        todayStr = todayStr || resolveToday();
        model = model || compute(cfg, todayStr);
        const ys = model.years;
        const yr = year == null ? defaultYear(cfg, todayStr) : year;
        const opts = ys.map((y) => `<option value="${y}"${y === yr ? " selected" : ""}>${y - 1911}年</option>`).join("");
        const y116 = model.year116;
        return `<div class="tb-root">` +
            headlineHtml(cfg, model) +
            `<div class="tb-toolbar"><label for="tb-year">年度：</label><select id="tb-year" class="tb-select" aria-label="選擇年度">${opts}</select>` +
            `<span class="tb-hint">滑鼠移到格子上，或點一下格子，看天數、人月、金額。</span></div>` +
            legendHtml(cfg) +
            `<div class="tb-scroll-x tb-heat" tabindex="0" role="region" aria-label="${yr - 1911}年派駐熱力圖（可左右捲動）">${heatmapHtml(cfg, model, yr)}</div>` +
            `<div class="tb-h3row"><h3 class="tb-h3">請款明細（逐項）</h3><label for="tb-case">案別：</label><select id="tb-case" class="tb-select">` +
            `<option value="">四案合計</option>${model.cases.map((c) => `<option value="${esc(c.key)}"${c.key === caseKey ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>` +
            detailTableHtml(cfg, model, caseKey) +
            `<h3 class="tb-h3">累計請款表</h3>` + billingTableHtml(cfg, model) +
            `<h3 class="tb-h3">契約數量表</h3>` + contractTableHtml(model) +
            `<div class="tb-total116"><p class="tb-big2">${y116.rocYear} 年度預計總額（${esc(y116.label)}）：NT$${formatMoney(y116.total)}</p>` +
            `<p class="tb-sub">＝ ${y116.periodNs.map((n) => `第${n}次 NT$${formatMoney(model.periods[n - 1].total)}`).join(" ＋ ")}（${y116.rocYear} 年請款的各期；第1次涵蓋 115 年，不列入）</p></div>` +
            `<p class="tb-note">說明：全部是預估；式項目按壹的累計比例；南港數量暫用剩餘數。列上的累計金額只計壹（人事費）；貳、參在請款明細和累計請款表。得獎費預設沒有，設定檔列了才加。</p>` +
            `<div class="tb-tip" role="tooltip" hidden></div>` +
            `</div>`;
    }

    /* ---------------- 樣式（只在瀏覽器注入一次） ---------------- */
    const CSS = `
.tb-root{--tb-lw:${LABEL_W}px;min-width:0;max-width:100%;color:#1f2937}
.tb-root *{box-sizing:border-box}
.tb-headline{border:1px solid #e7ddcf;border-left:8px solid #1f766e;border-radius:18px;background:#fffdf8;padding:14px 18px}
.tb-big{font-size:clamp(1.25rem,5vw,2.1rem);font-weight:800;line-height:1.3;overflow-wrap:anywhere;margin:0}
.tb-next-label{margin:0;font-size:1rem;font-weight:700;color:#57534e}
.tb-next{margin:2px 0 0;display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 16px;line-height:1.15}
.tb-next-amt{font-size:clamp(2.3rem,9vw,4rem);font-weight:800;color:#155e57;font-variant-numeric:tabular-nums}
.tb-next-when{font-size:clamp(1.2rem,4.5vw,1.9rem);font-weight:800}
.tb-pays{list-style:none;margin:16px 0 2px;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.tb-pay{display:flex;flex-direction:column;gap:2px;border:2px solid #e7ddcf;border-radius:14px;background:#fff;padding:11px 13px}
.tb-pay.is-next{border-color:#1f766e;background:#ecf7f4}
.tb-pay.is-past{color:#57534e;background:#f7f4ee}
.tb-pay-n{font-size:.85rem;font-weight:700}
.tb-pay-n em{display:inline-block;font-style:normal;font-size:.72rem;margin-left:6px;padding:0 8px;border-radius:999px;background:#1f766e;color:#fff}
.tb-pay.is-past .tb-pay-n em{background:#57534e}
.tb-pay-amt{font-size:1.4rem;line-height:1.3;font-variant-numeric:tabular-nums}
.tb-pay-when{font-size:1.05rem;font-weight:700}
.tb-pay-cover{font-size:.8rem;color:#57534e}
@media (max-width:900px){.tb-pays{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){.tb-headline{padding:14px}.tb-pays{grid-template-columns:minmax(0,1fr);gap:8px}.tb-pay{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:0 8px;padding:8px 10px}.tb-pay-n{grid-area:1 / 1}.tb-pay-when{grid-area:1 / 2;font-size:1rem;text-align:right}.tb-pay-amt{grid-area:2 / 1 / 3 / 3}.tb-pay-cover{grid-area:3 / 1 / 4 / 3}}
.tb-big2{font-size:clamp(1.1rem,4vw,1.6rem);font-weight:800;line-height:1.3;overflow-wrap:anywhere;margin:0}
.tb-sub{font-size:.85rem;color:#57534e;margin:.35rem 0 0;overflow-wrap:anywhere}
.tb-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:16px 0 8px}
.tb-select{border:1px solid #d6cbb8;border-radius:10px;padding:.35rem .7rem;background:#fff;font-size:1rem;font-weight:700}
.tb-select:focus-visible,.tb-scroll-x:focus-visible,.tb-cell:focus-visible{outline:3px solid rgba(31,118,110,.5);outline-offset:2px}
.tb-hint{font-size:.78rem;color:#78716c}
.tb-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:.75rem;color:#44403c;margin:4px 0 10px}
.tb-lg{display:inline-flex;align-items:center;gap:5px}
.tb-sw{display:inline-block;width:16px;height:16px;border-radius:3px;font-size:10px;line-height:16px;text-align:center;font-style:normal}
.tb-sw.lv0,.tb-cell.lv0,.tb-cell.blank{background:#ebedf0}
.tb-sw.lv1,.tb-cell.lv1{background:#9be9a8}
.tb-sw.lv2,.tb-cell.lv2{background:#40c463}
.tb-sw.lv3,.tb-cell.lv3{background:#30a14e}
.tb-sw.lv4,.tb-cell.lv4{background:#216e39}
.tb-sw.future,.tb-cell.future{border:1.5px dashed #6b7280}
.tb-sw.lv1.future,.tb-cell.lv1.future{background:#d2f5d8}
.tb-sw.lv2.future,.tb-cell.lv2.future{background:#a9e4b9}
.tb-sw.lv3.future,.tb-cell.lv3.future{background:#a2d5af}
.tb-sw.lv4.future,.tb-cell.lv4.future{background:#9bbea6}
.tb-sw.split{background:linear-gradient(90deg,#216e39 50%,#9bbea6 50%);border:1.5px dashed #6b7280}
.tb-sw.handover,.tb-cell.handover{background:#d6d3d1;color:#44403c}
.tb-sw.line{width:5px;background:#b45309}
.tb-sw.prep,.tb-prep{background:repeating-linear-gradient(135deg,rgba(251,191,36,.55) 0 4px,rgba(254,243,199,.7) 4px 8px)}
.tb-sw.band{background:rgba(125,211,252,.35);border:1.5px solid #7dd3fc}
.tb-sw.today{background:none;border-left:2px dashed #be123c;border-radius:0;width:6px}
.tb-scroll-x{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch;border:1px solid #e7ddcf;border-radius:14px;background:#fffdf8}
.tb-grid{display:grid;position:relative;font-size:.78rem}
.tb-row{display:contents}
.tb-grid>*,.tb-row>*{min-width:0}
.tb-label{position:sticky;left:0;z-index:4;background:#fffdf8;display:flex;align-items:center;padding:0 8px;border-right:1px solid #eee4d4}
.tb-h1{height:46px;font-weight:700;color:#57534e}
.tb-h2{font-weight:700;color:#57534e;height:54px}
.tb-mh{display:flex;flex-direction:column;align-items:center;justify-content:center;height:54px;line-height:1.25;position:relative;z-index:1}
.tb-mh small{font-size:10px;color:#78716c}
.tb-mh.current{background:rgba(31,118,110,.1);border-radius:6px}
.tb-mh.current small:last-child{color:#0f766e;font-weight:700}
.tb-sh{display:flex;flex-direction:column;justify-content:center;font-weight:700;color:#57534e;font-size:.72rem;padding:0 6px;height:54px}
.tb-sh small{font-weight:400;color:#78716c}
.tb-case-title{position:relative;z-index:4;background:#fffdf8;padding:12px 0 4px;border-top:1px solid #eee4d4;font-size:.9rem}
.tb-case-in{position:sticky;left:0;display:inline-block;background:#fffdf8;padding:2px 10px 2px 8px;border-radius:0 8px 8px 0;max-width:calc(100vw - 80px)}
.tb-case-in b{font-size:1rem}
.tb-case-in em{display:inline-block;font-style:normal;color:#78716c;font-size:.74rem;margin-left:10px}
.tb-tagx{display:inline-block;background:#fef3c7;color:#92400e;border-radius:999px;padding:0 8px;font-size:.7rem;font-weight:700}
.tb-rowlabel{height:42px;flex-direction:column;align-items:flex-start;justify-content:center;line-height:1.25;overflow:hidden}
.tb-role{font-size:.7rem;color:#78716c}
.tb-who{font-weight:700}
.tb-who small{font-weight:400;color:#78716c;margin-left:4px}
.tb-sp{height:42px}
.tb-cw{padding:2px;height:42px;position:relative;z-index:1}
.tb-cell{position:relative;display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:5px;border:1.5px solid transparent;font-size:.78rem;font-weight:700;padding:0;overflow:hidden;color:#fff;font-family:inherit}
button.tb-cell{cursor:pointer}
.tb-cell.lv0,.tb-cell.lv1,.tb-cell.lv2{color:#14532d}
.tb-cell.future,.tb-cell.lv0{color:#14532d}
.tb-cell.lv0{color:transparent}
.tb-cell.handover{font-size:.75rem}
.tb-cell.current{border:0}
.tb-seg{position:absolute;top:0;bottom:0}
.tb-seg-past{left:0}.tb-seg-fut{right:0;border-left:1.5px dashed #6b7280}
.tb-cell.lv1.current .tb-seg-past{background:#9be9a8}.tb-cell.lv1.current .tb-seg-fut{background:#d2f5d8}
.tb-cell.lv2.current .tb-seg-past{background:#40c463}.tb-cell.lv2.current .tb-seg-fut{background:#a9e4b9}
.tb-cell.lv3.current .tb-seg-past{background:#30a14e}.tb-cell.lv3.current .tb-seg-fut{background:#a2d5af}
.tb-cell.lv4.current .tb-seg-past{background:#216e39}.tb-cell.lv4.current .tb-seg-fut{background:#9bbea6}
.tb-cell.current .tb-num{position:relative;z-index:1;color:#fff;text-shadow:0 0 3px #14532d,0 0 3px #14532d}
.tb-cell.lv1.current .tb-num,.tb-cell.lv2.current .tb-num{color:#052e16;text-shadow:0 0 3px #fff,0 0 3px #fff}
.tb-st{display:flex;flex-direction:column;justify-content:center;height:42px;padding:0 6px;font-size:.72rem;line-height:1.3;white-space:nowrap;position:relative;z-index:1}
.tb-ov{position:absolute;left:var(--tb-lw);top:0;bottom:0;pointer-events:none}
.tb-ov-back{z-index:0}.tb-ov-front{z-index:3}
.tb-h2sp{height:54px}
.tb-band{position:absolute;top:0;bottom:0;border:1.5px solid rgba(14,116,144,.45);border-top:0;border-bottom:0}
.tb-band0{background:rgba(125,211,252,.28)}.tb-band1{background:rgba(253,186,116,.28);border-color:rgba(194,65,12,.4)}
.tb-prep{position:absolute;top:0;bottom:0}
.tb-line{position:absolute;top:0;bottom:0;width:4px;background:#b45309;z-index:3}
.tb-line-label{position:absolute;top:2px;width:80px;text-align:right;line-height:1.2;z-index:3;padding-right:6px}
.tb-line-label b{display:block;font-size:.95rem;color:#92400e}
.tb-line-label span{display:block;font-size:.72rem;color:#92400e}
.tb-today{position:absolute;top:46px;bottom:0;width:0;border-left:2px dashed #be123c;z-index:3}
.tb-today span{position:absolute;bottom:0;left:3px;font-size:10px;color:#be123c;background:#fffdf8;padding:0 2px;writing-mode:horizontal-tb}
.tb-h3{font-size:1.15rem;font-weight:800;margin:22px 0 8px}
.tb-h3row{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin:22px 0 8px}
.tb-h3row .tb-h3{margin:0 10px 0 0}
.tb-detail .tb-item{position:sticky;left:0;z-index:1;white-space:normal;width:44%;min-width:260px;font-weight:500;line-height:1.45}
.tb-detail thead th:first-child{position:sticky;left:0;z-index:2}
.tb-detail .tb-no{display:inline-block;min-width:1.5em}
.tb-detail .tb-item small{display:inline-block;margin-left:6px;color:#78716c}
.tb-detail .tb-subrow th,.tb-detail .tb-subrow td{background:#faf5ea;font-weight:700}
.tb-detail .tb-sumrow th{font-weight:700}
@media (max-width:640px){.tb-detail .tb-item{min-width:150px;width:150px;font-size:.74rem;padding:6px 8px}}
.tb-table{border-collapse:collapse;font-size:.8rem;min-width:100%;white-space:nowrap}
.tb-table caption{caption-side:top;text-align:left;font-size:.75rem;color:#78716c;padding:8px 10px}
.tb-table th,.tb-table td{border:1px solid #eee4d4;padding:6px 10px;text-align:center}
.tb-table thead th{background:#f5efe3;font-weight:700}
.tb-table tbody th{text-align:left;background:#fffaf0}
.tb-table td.n{text-align:right;font-variant-numeric:tabular-nums}
.tb-table td:last-child{text-align:left}
.tb-table td.n:last-child{text-align:right}
.tb-sumrow th,.tb-sumrow td{background:#f5efe3;font-weight:700}
.tb-total116{margin-top:22px;border:1px solid #e7ddcf;border-left:8px solid #c96f3b;border-radius:18px;background:#fffdf8;padding:14px 18px}
.tb-note{margin-top:14px;font-size:.78rem;color:#57534e;background:#fef9e8;border:1px solid #f3e4b0;border-radius:12px;padding:10px 14px;overflow-wrap:anywhere}
.tb-tip{position:fixed;z-index:50;max-width:min(300px,calc(100vw - 16px));background:#1f2937;color:#fff;font-size:.78rem;line-height:1.5;border-radius:10px;padding:8px 10px;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,.25)}
@media (max-width:640px){.tb-root{--tb-lw:100px}.tb-label{padding:0 6px}.tb-who small{display:block;margin-left:0;font-size:9px}}
.tb-tip[hidden]{display:none}
.tb-err{border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;border-radius:14px;padding:14px;overflow-wrap:anywhere}
`;
    function injectStyle() {
        if (typeof document === "undefined" || document.getElementById("tb-style")) return;
        const el = document.createElement("style");
        el.id = "tb-style";
        el.textContent = CSS;
        document.head.appendChild(el);
    }

    /* ---------------- 掛到頁面 ---------------- */
    function mount(el, opts) {
        opts = opts || {};
        injectStyle();
        const cfg = opts.config || getConfig();
        const today = opts.today || resolveToday();
        const model = compute(cfg, today);
        let year = opts.year || defaultYear(cfg, today);
        let caseKey = "";

        let pinned = null;
        const tipEl = () => el.querySelector(".tb-tip");
        const near = (e) => e.target.closest && e.target.closest("[data-tip]");
        const hide = () => { const tip = tipEl(); if (tip) tip.hidden = true; pinned = null; };
        const show = (target) => {
            const tip = tipEl();
            tip.textContent = target.getAttribute("data-tip");
            tip.hidden = false;
            const r = target.getBoundingClientRect();
            const tr = tip.getBoundingClientRect();
            const x = Math.max(8, Math.min(r.left + r.width / 2 - tr.width / 2, window.innerWidth - tr.width - 8));
            const y = r.top - tr.height - 8;
            tip.style.left = x + "px";
            tip.style.top = (y < 8 ? r.bottom + 8 : y) + "px";
        };
        el.addEventListener("mouseover", (e) => { const t = near(e); if (t && !pinned) show(t); });
        el.addEventListener("mouseout", (e) => { if (near(e) && !pinned) hide(); });
        el.addEventListener("focusin", (e) => { const t = near(e); if (t && !pinned) show(t); });
        el.addEventListener("focusout", hide);
        el.addEventListener("click", (e) => {
            const t = near(e);
            if (!t || pinned === t) { hide(); return; }
            pinned = t; show(t);
        });
        el.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
        el.addEventListener("change", (e) => {
            const id = e.target.id;
            if (id === "tb-year") { year = +e.target.value; draw(); } else if (id === "tb-case") {
                // 只換明細表，不動上面的熱力圖
                caseKey = e.target.value;
                const box = document.createElement("div");
                box.innerHTML = detailTableHtml(cfg, model, caseKey);
                el.querySelector(".tb-detail").parentNode.replaceWith(box.firstChild);
                return;
            } else return;
            const s2 = el.querySelector("#tb-year"); if (s2) s2.focus();
        });

        // 窄畫面看不到本月時，先捲到本月
        function scrollToToday() {
            const box = el.querySelector(".tb-heat");
            const cur = el.querySelector(".tb-mh.current");
            if (!box || !cur) return;
            const over = cur.offsetLeft + cur.offsetWidth - box.clientWidth;
            if (over > 0) box.scrollLeft = over + 40;
        }
        function draw() {
            pinned = null;
            el.innerHTML = renderHtml(cfg, today, year, model, caseKey);
            el.querySelectorAll(".tb-scroll-x").forEach((x) => x.addEventListener("scroll", hide, { passive: true }));
            scrollToToday();
        }
        draw();
    }

    return {
        parseDate, dateKey, daysInMonth, todayTaipei, parseTodayParam, resolveToday,
        monthPersonMonths, heatLevel, formatMoney, compute, nextBilling,
        renderHtml, detailTableHtml, mount
    };
});
