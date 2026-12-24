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
        return f.ratioItems.map((x) => ({ no: x.no, key: x.key, name: x.name, contract: x.amount, note: x.manual ? "目前為 0，有實際費用才請" : "" }))
            .concat([
                { no: f.vehicle.no, key: "vehicle", name: f.vehicle.name, contract: f.vehicle.unit * f.vehicle.contractCount },
                { no: f.award.no, key: "award", name: f.award.name, contract: f.award.unit * f.award.contractCount, note: "有得獎才請" }
            ]).sort((x, y) => x.no - y.no);
    }

    // 逐項四捨五入，尾數放在第 5 項（圖說報告費），讓 7 項加總剛好等於 total；Excel 用同一條規則
    const restKey = "drawings";
    function splitRounded(keys, raws, total) {
        const out = raws.map((v) => Math.round(v)), k = keys.indexOf(restKey);
        out[k] = total - out.reduce((t, v, n) => (n === k ? t : t + v), 0);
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
                // manual 項目不按比例，只加設定檔列出的實際費用
                const manualSum = (key) => (cfg.manualFees || []).filter((w) => w.period === p.n && w.caseKey === c.key && w.key === key).reduce((s, w) => s + w.amount, 0);
                const ratioItems = f.ratioItems.map((it) => ({ key: it.key, name: it.name, contract: it.amount, value: it.manual ? manualSum(it.key) : a_raw / cfg.pieceContractSubtotal * it.amount }));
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
                const parts = splitRounded(itemKeys, itemKeys.map((k) => rawOf[k]), b);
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

    function overlayHtml(cfg, model, year, periodNs) {
        const OVL = leftPad(model, year);
        const total = OVL + 12 * MW + OVR;
        const rel = (ymStr) => { const p = parseYm(ymStr); return ymIndex(p.y, p.m) - ymIndex(year, 1); };
        let bands = "", lines = "", labels = "";
        model.periods.forEach((p, i) => {
            const dim = periodNs.indexOf(p.n) < 0 ? " dim" : "";
            const s = rel(p.firstMonth), e = rel(p.lastMonth) + 1;
            const cs = Math.max(0, s), ce = Math.min(12, e);
            if (cs < ce) {
                bands += `<div class="tb-band tb-band${i % 2}${dim}" style="left:${OVL + cs * MW}px;width:${(ce - cs) * MW}px" title="第${p.n}次請款涵蓋 ${esc(p.firstMonth.replace("-", "/"))}～${esc(p.lastMonth.replace("-", "/"))}"></div>`;
            }
            const bd = parseDate(p.billDate);
            const idx = (bd.y - year) * 12 + (bd.m - 1) + (bd.d - 1) / daysInMonth(bd.y, bd.m);
            if (idx < 0 || idx > 12) return;
            const x = OVL + idx * MW;
            const prepW = cfg.prepDays / daysInMonth(bd.y, bd.m) * MW;
            bands += `<div class="tb-prep${dim}" style="left:${x}px;width:${prepW}px" title="備料期：請款日起 ${cfg.prepDays} 天"></div>`;
            lines += `<div class="tb-line${dim}" style="left:${x - 2}px" title="第${p.n}次請款（預估）${fmtDate(p.billDate)}"></div>`;
            labels += `<div class="tb-line-label${dim}" style="left:${x - 84}px"><b>第${p.n}次請款</b><span>（預估）${fmtMD(p.billDate)}</span></div>`;
        });
        const t = parseDate(model.today);
        let today = "";
        if (t.y === year) {
            const x = OVL + (t.m - 1 + (t.d - 0.5) / daysInMonth(t.y, t.m)) * MW;
            today = `<div class="tb-today" style="left:${x}px" title="今天 ${fmtDate(model.today)}"><span>今天 ${fmtMD(model.today)}</span></div>`;
        }
        return `<div class="tb-ov tb-ov-back" style="width:${total}px" aria-hidden="true">${bands}</div>` +
            `<div class="tb-ov tb-ov-front" style="width:${total}px" aria-hidden="true">${lines}${labels}${today}</div>`;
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

    function billingTableHtml(cfg, model, periodNs) {
        const nameOf = (c) => esc(c.name);
        let h = `<div class="tb-scroll-x" tabindex="0" role="region" aria-label="累計請款表（可左右捲動）"><table class="tb-table"><caption>單位：元。四案全部列出，勾選的次別標亮。各案各期的壹、貳、參各自四捨五入到元後加總。</caption><thead><tr><th rowspan="2" scope="col">期</th><th rowspan="2" scope="col">預估請款日</th><th rowspan="2" scope="col">涵蓋月份</th>`;
        model.cases.forEach((c) => { h += `<th colspan="3" scope="colgroup">${nameOf(c)}</th>`; });
        h += `<th rowspan="2" scope="col">該期合計</th><th rowspan="2" scope="col">累計請款</th><th rowspan="2" scope="col">占 2.5 億 %</th></tr><tr>`;
        model.cases.forEach(() => { h += `<th scope="col">壹</th><th scope="col">貳</th><th scope="col">參</th>`; });
        h += `</tr></thead><tbody>`;
        model.periods.forEach((p) => {
            h += `<tr${periodNs.indexOf(p.n) >= 0 ? ' class="is-on"' : ""}><th scope="row">第${p.n}次（預估）</th><td>${fmtDate(p.billDate)}</td><td>${esc(p.firstMonth.replace("-", "/"))}～${esc(p.lastMonth.replace("-", "/"))}</td>`;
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

    function contractTableHtml(model) {
        const real = model.cases.filter((c) => !c.blank);
        let h = `<div class="tb-scroll-x" tabindex="0" role="region" aria-label="契約數量表（可左右捲動）"><table class="tb-table"><caption>單位：人月（南港暫用數量＝契約人月 − 三案全期預估）</caption><thead><tr><th scope="col">職類</th><th scope="col">契約人月</th>`;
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

    /* ---------------- 勾選範圍的文字 ---------------- */
    // 涵蓋月份：同一年只寫一次年份
    function coverText(p) {
        const a = parseYm(p.firstMonth), b = parseYm(p.lastMonth);
        return a.y === b.y ? `${a.y}年${a.m}～${b.m}月` : `${a.y}年${a.m}月～${b.y}年${b.m}月`;
    }
    function billMonthText(p) { const d = parseDate(p.billDate); return `${d.y}年${d.m}月`; }
    function daysBetween(from, to) {
        const a = parseDate(from), b = parseDate(to);
        return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
    }
    function fmtWan(n) { return `${(n / 10000).toFixed(1).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} 萬`; }
    function periodText(ns) {
        if (!ns.length) return "還沒勾選請款次別";
        const run = ns.every((n, i) => i === 0 || n === ns[i - 1] + 1);
        return ns.length > 2 && run ? `第${ns[0]}～${ns[ns.length - 1]}次` : `第${ns.join("、")}次`;
    }
    const ZH_NUM = ["", "一", "兩", "三", "四", "五", "六", "七", "八", "九"];
    function caseText(model, keys) {
        if (keys.length === model.cases.length) return `${ZH_NUM[keys.length] || keys.length}案`;
        return keys.length ? model.cases.filter((c) => keys.indexOf(c.key) >= 0).map((c) => c.name).join("、") : "還沒勾選案別";
    }

    /* ---------------- 頂部：固定顯示下次請款 ---------------- */
    function heroHtml(cfg, model) {
        const nb = nextBilling(cfg, model.today, model);
        const todayLine = `今天 ${fmtDate(model.today)}`;
        if (!nb) {
            return `<header class="tb-hero"><div class="tb-wrap"><h1>台電4合1請款預估</h1><p class="tb-none">已無排定的請款</p><p class="tb-hero-sub">${todayLine}｜${model.periods.length} 次請款日都已過</p></div></header>`;
        }
        const left = daysBetween(model.today, nb.billDate);
        return `<header class="tb-hero"><div class="tb-wrap"><h1>台電4合1請款預估</h1>` +
            `<div class="tb-hero-row"><div><p class="tb-next-label">下次請款金額（預估）</p>` +
            `<p class="tb-next"><span class="tb-next-amt">NT$${formatMoney(nb.amount)}</span> <span class="tb-next-when">${billMonthText(nb.period)}請款</span></p>` +
            `<p class="tb-hero-sub">第${nb.n}次請款｜預估請款日 ${fmtDate(nb.billDate)}｜涵蓋 ${coverText(nb.period)}</p></div>` +
            `<p class="tb-count"><b>${left === 0 ? "今天" : left}</b>${left === 0 ? "是預估請款日" : "天後是預估請款日"}<small>${todayLine}</small></p></div></div></header>`;
    }

    /* ---------------- 勾選區 ---------------- */
    const CASE_COLOR = ["#0e3b34", "#3f9a86", "#e39b3b", "#a9b4ae"];
    function caseColor(model, key) { return CASE_COLOR[model.cases.findIndex((c) => c.key === key) % CASE_COLOR.length]; }

    function pickHtml(cfg, model, st) {
        const nb = nextBilling(cfg, model.today, model);
        const cards = model.periods.map((p) => {
            const tag = nb && p.n === nb.n ? `<em class="is-next">下次</em>` : !nb || p.n < nb.n ? "<em>請款日已過</em>" : "";
            return `<label class="tb-pick"><input type="checkbox" name="tb-p" id="tb-p${p.n}" value="${p.n}"${st.periodNs.indexOf(p.n) >= 0 ? " checked" : ""}>` +
                `<span class="tb-pick-in"><i class="tb-tick" aria-hidden="true"></i><span class="tb-pick-n">第${p.n}次${tag}</span>` +
                `<b class="tb-pick-amt" data-pamt="${p.n}">NT$${formatMoney(summarize(cfg, model, [p.n], st.caseKeys).total)}</b>` +
                `<span class="tb-pick-when">${billMonthText(p)}請款</span><span class="tb-pick-cover">涵蓋 ${coverText(p)}</span></span></label>`;
        }).join("");
        const chips = model.cases.map((c) => `<label class="tb-chip"><input type="checkbox" name="tb-c" id="tb-c-${esc(c.key)}" value="${esc(c.key)}"${st.caseKeys.indexOf(c.key) >= 0 ? " checked" : ""}>` +
            `<span><i style="background:${caseColor(model, c.key)}" aria-hidden="true"></i>${esc(c.name)}</span></label>`).join("");
        return `<section class="tb-panel" aria-label="勾選請款次別和案別"><div class="tb-pick-head"><h2>勾選請款次別，看合計</h2>` +
            `<div class="tb-quick"><button type="button" class="tb-btn" data-act="all">全選</button>${nb ? `<button type="button" class="tb-btn" data-act="next">只看下次</button>` : ""}<button type="button" class="tb-btn" data-act="none">清除</button></div></div>` +
            `<div class="tb-picks">${cards}</div><div class="tb-chips" role="group" aria-label="案別"><span>案別</span>${chips}</div>` +
            `<div class="tb-result"><p class="tb-res-scope" data-out="scope"></p><p class="tb-res-total" data-out="total">NT$0</p><p class="tb-res-pct" data-out="pct"></p>` +
            `<div class="tb-out"><button type="button" class="tb-btn tb-excel" data-act="excel" aria-label="下載 Excel"><span>下載&nbsp;</span>Excel</button><button type="button" class="tb-btn tb-copy" data-act="copy">複製摘要</button></div></div>` +
            `<p class="tb-sr" aria-live="polite" data-out="live"></p><textarea class="tb-copybox" aria-label="請款摘要（可選取複製）" readonly hidden></textarea></section>`;
    }

    /* ---------------- 組成圖 ---------------- */
    function chartsHtml(cfg, model, st) {
        const s = summarize(cfg, model, st.periodNs, st.caseKeys);
        const cols = model.periods.map((p) => ({ p, sum: summarize(cfg, model, [p.n], st.caseKeys) }));
        const max = Math.max(1, ...cols.map((x) => x.sum.total));
        const bars = cols.map(({ p, sum }) => {
            const on = st.periodNs.indexOf(p.n) >= 0;
            const segs = sum.byCase.filter((c) => c.total > 0).reverse().map((c) =>
                `<i style="height:${(c.total / sum.total * 100).toFixed(3)}%;background:${caseColor(model, c.key)}" title="${esc(c.name)} NT$${formatMoney(c.total)}"></i>`).join("");
            const label = `第${p.n}次請款，${billMonthText(p)}，NT$${formatMoney(sum.total)}${sum.byCase.filter((c) => c.total > 0).map((c) => `，${c.name} ${formatMoney(c.total)}`).join("")}`;
            return `<button type="button" class="tb-bar" data-act="bar" data-n="${p.n}" data-k="bar${p.n}" aria-pressed="${on}" aria-label="${esc(label)}">` +
                `<span class="tb-bar-area"><span class="tb-bar-top">${fmtWan(sum.total)}</span><span class="tb-bar-col" style="--h:${(sum.total / max).toFixed(4)}">${segs}</span></span>` +
                `<span class="tb-bar-n">第${p.n}次</span><span class="tb-bar-m">${billMonthText(p)}</span></button>`;
        }).join("");
        const pct = (v) => (s.total ? v / s.total * 100 : 0);
        const parts = [["壹　監造人事費", s.a, "p1"], ["貳　設施（備）及其他費用", s.b, "p2"], ["參　稅雜費", s.c, "p3"]];
        const legend = model.cases.filter((c) => st.caseKeys.indexOf(c.key) >= 0).map((c) => `<span><i style="background:${caseColor(model, c.key)}"></i>${esc(c.name)}</span>`).join("");
        const cmax = Math.max(1, ...s.byCase.map((c) => c.total));
        return `<div class="tb-card"><h2>每次請款金額</h2><p class="tb-hint">點直條可以勾選或取消那一次</p><div class="tb-bars">${bars}</div><p class="tb-keys">${legend}</p></div>` +
            `<div class="tb-card"><h2>勾選金額的組成</h2><p class="tb-hint">${esc(periodText(s.periodNs))}｜${esc(caseText(model, s.caseKeys))}</p>` +
            `<div class="tb-split" aria-hidden="true">${parts.map((x) => `<i class="${x[2]}" style="width:${pct(x[1]).toFixed(3)}%"></i>`).join("")}</div>` +
            `<ul class="tb-parts">${parts.map((x) => `<li><i class="${x[2]}"></i><span>${x[0]}</span><b>${formatMoney(x[1])}</b><small>${pct(x[1]).toFixed(1)}%</small></li>`).join("")}</ul>` +
            `<ul class="tb-cases">${s.byCase.map((c) => `<li><span>${esc(c.name)}</span><span class="tb-track"><i style="width:${(c.total / cmax * 100).toFixed(2)}%;background:${caseColor(model, c.key)}"></i></span><b>${formatMoney(c.total)}</b></li>`).join("")}</ul></div>`;
    }

    /* ---------------- 請款明細：跟著勾選變動 ---------------- */
    function detailTableHtml(cfg, model, periodNs, caseKeys, feesOpen) {
        const ps = model.periods.filter((p) => periodNs.indexOf(p.n) >= 0);
        const all = caseKeys.length === model.cases.length;
        const vals = (pick) => ps.map((p) => caseKeys.reduce((s, k) => s + pick(p.cases[k]), 0));
        const row = (cls, label, contract, nums) => `<tr${cls ? ` class="${cls}"` : ""}><th scope="row" class="tb-item">${label}</th>` +
            (all ? `<td class="n">${formatMoney(contract)}</td>` : "") +
            nums.map((v) => `<td class="n">${formatMoney(v)}</td>`).join("") +
            `<td class="n tb-sumcol">${formatMoney(nums.reduce((s, v) => s + v, 0))}</td></tr>`;
        const items = feeItems(cfg);
        const bContract = items.reduce((s, it) => s + it.contract, 0);
        let h = `<div class="tb-scroll-x" tabindex="0" role="region" aria-label="請款明細（可左右捲動）"><table class="tb-table tb-detail"><thead><tr><th scope="col">項目</th>`;
        if (all) h += `<th scope="col">契約金額</th>`;
        ps.forEach((p) => { h += `<th scope="col">第${p.n}次<br>${billMonthText(p)}</th>`; });
        h += `<th scope="col" class="tb-sumcol">勾選合計</th></tr></thead><tbody>`;
        h += row("tb-subrow", "壹　監造人事費", cfg.pieceContractSubtotal, vals((x) => x.a));
        h += row("tb-subrow", `<button type="button" class="tb-fold" data-act="fees" data-k="fees" aria-expanded="${!!feesOpen}">貳　設施（備）及其他費用<small>${feesOpen ? "收合 7 項" : "展開 7 項"}</small></button>`, bContract, vals((x) => x.b));
        if (feesOpen) {
            items.forEach((it) => {
                h += row("", `<span class="tb-no">${it.no}.</span>${esc(it.name)}${it.note ? `<small>${esc(it.note)}</small>` : ""}`, it.contract, vals((x) => x.items[it.key]));
            });
        }
        h += row("tb-subrow", `參　${esc(cfg.taxName)}`, cfg.taxContract, vals((x) => x.c));
        h += row("tb-sumrow", "請款合計（壹＋貳＋參）", cfg.contractTotal, vals((x) => x.total));
        return h + `</tbody></table></div>`;
    }

    /* ---------------- 派駐熱力圖 ---------------- */
    function heatmapHtml(cfg, model, st) {
        const year = st.year;
        const OVL = leftPad(model, year);
        const cols = `var(--tb-lw) ${OVL}px repeat(12, ${MW}px) ${OVR}px ${STAT_W.map((w) => w + "px").join(" ")}`;
        const minW = OVL + 12 * MW + OVR + STAT_W.reduce((a, b) => a + b, 0);
        const periodOf = (m) => { const k = ymKey(year, m); const p = model.periods.find((x) => x.monthKeys.indexOf(k) >= 0); return p ? p.n : 0; };
        const months = [];
        for (let m = 1; m <= 12; m++) { const n = periodOf(m); months.push({ m, n, dim: n > 0 && st.periodNs.indexOf(n) < 0 }); }
        const t = parseDate(model.today), tk = dateKey(t);
        let h = `<div class="tb-grid" style="grid-template-columns:${cols};min-width:calc(var(--tb-lw) + ${minW}px)" role="table" aria-label="${year - 1911}年各案派駐月份熱力圖">`;
        h += overlayHtml(cfg, model, year, st.periodNs);
        h += `<div class="tb-row" role="row"><div class="tb-label tb-h1" role="columnheader">請款節點</div><div class="tb-h1sp" style="grid-column:2 / -1" role="presentation"></div></div>`;
        h += `<div class="tb-row" role="row"><div class="tb-label tb-h2" role="columnheader">職位／人員</div><div class="tb-h2sp" role="presentation"></div>`;
        months.forEach((x) => {
            const base = year * 10000 + x.m * 100;
            const ms = base + daysInMonth(year, x.m) < tk ? "past" : base + 1 > tk ? "future" : "current";
            h += `<div class="tb-mh ${ms}${x.dim ? " dim" : ""}" role="columnheader"><b>${MONTH_ZH[x.m - 1]}</b><small>${x.n ? "第" + x.n + "期" : "—"}</small><small>${STATUS_ZH[ms]}</small></div>`;
        });
        h += `<div class="tb-h2sp" role="presentation"></div><div class="tb-sh" role="columnheader">累計人月<small>至今／全期</small></div>` +
            `<div class="tb-sh" role="columnheader">累計金額（只計壹）<small>至今／全期</small></div><div class="tb-sh" role="columnheader">契約剩餘人月<small>同職類合計</small></div></div>`;
        model.cases.forEach((c) => {
            const picked = st.caseKeys.indexOf(c.key) >= 0;
            const open = picked && !st.closed[c.key];
            h += `<div class="tb-row" role="row"><div class="tb-case-title" role="rowheader" style="grid-column:1 / -1"><button type="button" class="tb-case-in" data-act="case" data-c="${esc(c.key)}" data-k="case-${esc(c.key)}" aria-expanded="${open}"${picked ? "" : " disabled"}>` +
                `<b>${esc(c.name)}</b> <span>${esc(c.code)}${c.fullName ? "｜" + esc(c.fullName) : ""}</span>${c.estimated ? ` <span class="tb-tagx">預估</span>` : ""}<em>${picked ? esc(c.note) : "未勾選"}${picked && c.blank ? "，只列職位" : ""}</em></button></div></div>`;
            if (!open) return;
            c.rows.forEach((r) => {
                const who = r.person ? esc(r.person) : (c.blank ? "（未定）" : "");
                h += `<div class="tb-row" role="row"><div class="tb-label tb-rowlabel" role="rowheader"><span class="tb-role">${esc(r.roleName)}</span><span class="tb-who">${who}${r.hint ? `<small>${esc(r.hint)}</small>` : ""}</span></div><div class="tb-sp" role="presentation"></div>`;
                months.forEach((x) => { h += cellHtml(r, c, r.months[ymKey(year, x.m)], model.today).replace('class="tb-cw"', `class="tb-cw${x.dim ? " dim" : ""}"`); });
                h += `<div class="tb-sp" role="presentation"></div>` +
                    `<div class="tb-st" role="cell"><span>至今 <b>${fmtPm2(r.cumActualPm)}</b></span><span>全期 <b>${fmtPm2(r.cumTotalPm)}</b></span></div>` +
                    `<div class="tb-st" role="cell"><span>至今 <b>NT$${formatMoney(r.cumActualAmt)}</b></span><span>全期 <b>NT$${formatMoney(r.cumTotalAmt)}</b></span></div>` +
                    `<div class="tb-st" role="cell"><span><b>${fmtPm2(r.remaining)}</b> 月${c.blank ? "（暫用）" : ""}</span></div></div>`;
            });
        });
        return h + `</div>`;
    }

    /* ---------------- 整頁 ---------------- */
    function defaultState(cfg, todayStr) {
        return { periodNs: cfg.periods.map((p) => p.n), caseKeys: cfg.cases.map((c) => c.key), year: defaultYear(cfg, todayStr), feesOpen: true, closed: {} };
    }

    function renderHtml(cfg, todayStr, state, model) {
        cfg = cfg || getConfig();
        todayStr = todayStr || resolveToday();
        model = model || compute(cfg, todayStr);
        const st = Object.assign(defaultState(cfg, todayStr), state || {});
        const y116 = model.year116;
        const skipped = model.periods.map((p) => p.n).filter((n) => y116.periodNs.indexOf(n) < 0).join("、");
        const years = model.years.map((y) => `<label><input type="radio" name="tb-y" id="tb-y${y}" value="${y}"${y === st.year ? " checked" : ""}><span>${y - 1911}年</span></label>`).join("");
        return `<div class="tb-root">` + heroHtml(cfg, model) + `<div class="tb-wrap">` + pickHtml(cfg, model, st) +
            `<section class="tb-two" data-area="charts">${chartsHtml(cfg, model, st)}</section>` +
            `<section class="tb-sec"><h2>請款明細（逐項）</h2><p class="tb-hint">單位：元。欄位跟著上面的勾選變動。</p><div data-area="detail">${detailTableHtml(cfg, model, st.periodNs, st.caseKeys, st.feesOpen)}</div></section>` +
            `<section class="tb-sec"><div class="tb-sec-head"><h2>派駐熱力圖</h2><div class="tb-seg-ctl" role="radiogroup" aria-label="年度">${years}</div></div>` +
            `<p class="tb-hint">滑到或點一下格子，看天數、人月、金額。點案名可以收合。</p><details class="tb-legend-box"><summary>圖例說明</summary>${legendHtml(cfg)}</details>` +
            `<div class="tb-scroll-x tb-heat" data-area="heat" tabindex="0" role="region" aria-label="派駐熱力圖（可左右捲動）">${heatmapHtml(cfg, model, st)}</div></section>` +
            `<details class="tb-sec" open><summary><h2>累計請款表</h2></summary><div data-area="cum">${billingTableHtml(cfg, model, st.periodNs)}</div></details>` +
            `<details class="tb-sec" open><summary><h2>契約數量表</h2></summary>${contractTableHtml(model)}</details>` +
            (y116.periodNs.length ? `<section class="tb-total116"><h2>${y116.rocYear} 年度預計總額（${esc(y116.label)}）</h2><p class="tb-116">NT$${formatMoney(y116.total)}</p>` +
            `<p>${y116.periodNs.map((n) => `第${n}次 ${formatMoney(model.periods[n - 1].total)}`).join(" ＋ ")}${skipped ? `（第${skipped}次不是 ${y116.rocYear} 年的，不列入）` : ""}</p></section>` : "") +
            `<p class="tb-note">說明：全部是預估。貳的第 1、4、5、6 項按壹的請款比例；第 3 項每案 1 輛車，從派駐日起按月，不足整月 ÷ 30；第 2、7 項目前為 0。南港數量暫用剩餘數。熱力圖右側的累計金額只計壹（人事費）；貳、參在請款明細和累計請款表。</p>` +
            `</div><div class="tb-tip" role="tooltip" hidden></div></div>`;
    }

    function summarize(cfg, model, periodNs, caseKeys) {
        cfg = cfg || getConfig();
        const ns = Array.from(new Set((periodNs || []).map(Number).filter((n) => model.periods.some((p) => p.n === n)))).sort((a,b)=>a-b);
        const keys = Array.from(new Set((caseKeys || []).filter((k) => model.cases.some((c) => c.key === k)))).sort((a,b)=>model.cases.findIndex(c=>c.key===a)-model.cases.findIndex(c=>c.key===b));
        const itemKeys = feeItems(cfg).map((x) => x.key), items = {}; itemKeys.forEach((k) => { items[k] = 0; });
        const byPeriod = ns.map((n) => ({n,total:keys.reduce((v,k)=>v+model.periods.find(p=>p.n===n).cases[k].total,0)}));
        const byCase = keys.map((key) => ({key,name:model.cases.find(c=>c.key===key).name,total:ns.reduce((v,n)=>v+model.periods.find(p=>p.n===n).cases[key].total,0)}));
        const out={a:0,b:0,c:0,total:0};
        ns.forEach(n=>keys.forEach(k=>{const x=model.periods.find(p=>p.n===n).cases[k];out.a+=x.a;out.b+=x.b;out.c+=x.c;out.total+=x.total;itemKeys.forEach(q=>items[q]+=x.items[q]);}));
        return {periodNs:ns,caseKeys:keys,a:out.a,b:out.b,c:out.c,total:out.total,items,pctOfContract:out.total/cfg.contractTotal*100,byPeriod,byCase};
    }
    function parseState(hash, cfg, defaultYr) {
        const fullP=cfg.periods.map(p=>p.n), fullC=cfg.cases.map(c=>c.key), raw=String(hash||"").replace(/^#/,"");
        if(!raw)return {periodNs:fullP,caseKeys:fullC,year:defaultYr,feesOpen:true};
        const q=new URLSearchParams(raw);
        // 不合法的值忽略；整串都不合法就當作全勾，空字串才是「都沒勾」
        const list=(v,valid,num)=>{const got=Array.from(new Set(v.split(",").map(x=>num?Number(x):x).filter(x=>valid.includes(x))));return got.length||v===""?valid.filter(x=>got.includes(x)):valid;};
        const years=yearsOf(cfg), yr=Number(q.get("y"));
        return {periodNs:q.has("p")?list(q.get("p"),fullP,true):fullP,caseKeys:q.has("c")?list(q.get("c"),fullC,false):fullC,year:years.includes(yr)?yr:defaultYr,feesOpen:q.get("f")!=="0"};
    }
    function stateToHash(state,cfg,defaultYr) {
        const p=Array.from(new Set((state.periodNs||[]).filter(n=>cfg.periods.some(x=>x.n===n)))).sort((a,b)=>a-b), c=Array.from(new Set((state.caseKeys||[]).filter(k=>cfg.cases.some(x=>x.key===k))));
        if(p.length===cfg.periods.length&&c.length===cfg.cases.length&&(state.year==null||state.year===defaultYr)&&state.feesOpen!==false)return "";
        const q=[];if(p.length!==cfg.periods.length)q.push("p="+p.join(","));if(c.length!==cfg.cases.length)q.push("c="+c.join(","));if(state.year!=null&&state.year!==defaultYr)q.push("y="+state.year);if(state.feesOpen===false)q.push("f=0");return q.length?"#"+q.join("&"):"";
    }
    function summaryText(cfg,model,periodNs,caseKeys) {
        const s=summarize(cfg,model,periodNs,caseKeys), money=n=>"NT$"+formatMoney(n);
        return ["勾選範圍："+(s.periodNs.length?s.periodNs.map(n=>"第"+n+"次").join("、"):"無請款次別"),"案別："+(s.byCase.length?s.byCase.map(x=>x.name).join("、"):"無"),"合計："+money(s.total),"壹："+money(s.a),"貳："+money(s.b),"參："+money(s.c),"各次金額："+s.byPeriod.map(x=>"第"+x.n+"次 "+money(x.total)).join("；"),"各案金額："+s.byCase.map(x=>x.name+" "+money(x.total)).join("；"),"以上為預估"].join("\n");
    }

    /* ---------------- 樣式（只在瀏覽器注入一次） ---------------- */
    const CSS = `
.tb-root{--pine:#0e3b34;--teal:#1f766e;--mint:#dff0e7;--gold:#ffc845;--ink:#14201c;--mute:#55635d;--line:#dbe3dd;--bg:#f4f6f3;--tb-lw:${LABEL_W}px;color:var(--ink);min-width:0;padding-bottom:56px}
.tb-root *{box-sizing:border-box;min-width:0}
.tb-root h1,.tb-root h2,.tb-root p,.tb-root ul{margin:0;padding:0}
.tb-root ul{list-style:none}
.tb-root h2{font-size:1.3rem;font-weight:900;line-height:1.3;letter-spacing:.01em}
:where(.tb-root) button{font-family:inherit;font-size:inherit;color:inherit;cursor:pointer}
.tb-root :focus-visible{outline:3px solid var(--gold);outline-offset:2px;box-shadow:0 0 0 5px var(--pine)}
.tb-wrap{max-width:1240px;margin:0 auto;padding:0 max(20px,3vw)}
.tb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.tb-hint{font-size:.85rem;color:var(--mute)}

.tb-hero{color:#fff;background:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px) 0 0/100% 32px,linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px) 0 0/32px 100%,linear-gradient(160deg,#165048,#0e3b34 46%,#092a25);padding:36px 0 104px}
.tb-hero h1{font-size:1.15rem;font-weight:700;color:#cfe6dc}
.tb-hero-row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:20px 40px;margin-top:26px}
.tb-next-label{font-size:1.05rem;font-weight:700;color:#cfe6dc}
.tb-root .tb-next{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 20px;margin-top:4px;line-height:1.1}
.tb-next-amt{font-size:clamp(2.6rem,9vw,5rem);font-weight:900;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.tb-next-when{font-size:clamp(1.35rem,3.4vw,2.1rem);font-weight:900;color:var(--gold)}
.tb-root .tb-hero-sub{margin-top:10px;color:#cfe6dc;font-size:.98rem}
.tb-count{display:grid;grid-template-columns:auto auto;align-items:baseline;gap:0 10px;padding-bottom:4px;font-weight:700}
.tb-count b{font-size:2.6rem;line-height:1;font-weight:900;font-variant-numeric:tabular-nums}
.tb-count small{grid-column:1 / -1;font-size:.9rem;font-weight:500;color:#cfe6dc;margin-top:6px}
.tb-root .tb-none{font-size:clamp(1.8rem,6vw,3rem);font-weight:900;margin-top:20px}

.tb-panel{position:relative;margin-top:-68px;background:#fff;border-radius:20px;padding:26px 28px 0;box-shadow:0 1px 2px rgba(14,59,52,.08),0 18px 44px rgba(14,59,52,.16)}
.tb-pick-head,.tb-sec-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px 20px}
.tb-quick{display:flex;flex-wrap:wrap;gap:8px}
.tb-root .tb-btn{min-height:44px;padding:0 16px;border:1px solid var(--line);border-radius:10px;background:#fff;font-weight:700;font-size:.95rem;transition:background .15s,border-color .15s,transform .15s}
.tb-root .tb-btn:hover{background:var(--mint);border-color:var(--teal)}
.tb-root .tb-btn:active{transform:translateY(1px)}
.tb-picks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:18px}
.tb-pick{position:relative;display:block;cursor:pointer}
.tb-pick input,.tb-chip input,.tb-seg-ctl input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.tb-pick-in{position:relative;display:flex;flex-direction:column;height:100%;padding:14px 16px;border-radius:14px;background:#f1f4f1;box-shadow:inset 0 0 0 1px var(--line);color:var(--mute);transition:background .16s,color .16s,box-shadow .16s,transform .16s}
.tb-pick:hover .tb-pick-in{transform:translateY(-2px);box-shadow:inset 0 0 0 1px var(--teal),0 8px 18px rgba(14,59,52,.12)}
.tb-pick:active .tb-pick-in{transform:none}
.tb-pick input:checked + .tb-pick-in{background:var(--mint);box-shadow:inset 0 0 0 2px var(--teal);color:var(--ink)}
.tb-tick{position:absolute;top:13px;right:13px;width:24px;height:24px;border-radius:7px;background:#fff;box-shadow:inset 0 0 0 2px #a9b8b1;transition:background .16s}
input:checked + .tb-pick-in .tb-tick{background:var(--teal);box-shadow:none}
input:checked + .tb-pick-in .tb-tick::after{content:"";position:absolute;left:8px;top:4px;width:6px;height:11px;border:solid #fff;border-width:0 3px 3px 0;transform:rotate(43deg)}
.tb-pick input:focus-visible + .tb-pick-in,.tb-chip input:focus-visible + span,.tb-seg-ctl input:focus-visible + span{outline:3px solid var(--gold);outline-offset:2px;box-shadow:0 0 0 5px var(--pine)}
.tb-pick-n{font-weight:700;font-size:.95rem;padding-right:30px}
.tb-pick-n em{display:inline-block;margin-left:8px;padding:1px 9px;border-radius:99px;font-style:normal;font-size:.8rem;background:#dfe5e1;color:var(--mute)}
.tb-pick-n em.is-next{background:var(--gold);color:var(--ink)}
.tb-pick-amt{font-size:1.45rem;font-weight:900;line-height:1.35;font-variant-numeric:tabular-nums;margin-top:4px}
.tb-pick-when{font-weight:700}
.tb-pick-cover{font-size:.85rem;color:var(--mute)}
.tb-chips{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:16px}
.tb-chips>span{font-weight:700;margin-right:4px}
.tb-chip{position:relative;display:inline-flex;cursor:pointer}
.tb-chip span{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:99px;background:#f1f4f1;box-shadow:inset 0 0 0 1px var(--line);color:var(--mute);font-weight:700;font-size:.95rem;transition:background .15s,color .15s}
.tb-chip i{width:12px;height:12px;border-radius:4px;opacity:.35}
.tb-chip:hover span{box-shadow:inset 0 0 0 1px var(--teal)}
.tb-chip input:checked + span{background:var(--mint);box-shadow:inset 0 0 0 2px var(--teal);color:var(--ink)}
.tb-chip input:checked + span i{opacity:1}
.tb-chip span::after{content:"";width:6px;height:11px;margin:-3px 2px 0 4px;border:solid transparent;border-width:0 3px 3px 0;transform:rotate(43deg)}
.tb-chip input:checked + span::after{border-color:var(--teal)}
.tb-result{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center;gap:6px 22px;margin:22px -28px 0;padding:16px 28px;background:var(--pine);color:#fff;border-radius:0 0 20px 20px}
.tb-res-scope{font-weight:700;color:#cfe6dc}
.tb-res-total{font-size:clamp(1.8rem,3.6vw,2.5rem);font-weight:900;line-height:1.15;font-variant-numeric:tabular-nums}
.tb-res-pct{font-weight:700;color:var(--gold)}
.tb-out{display:flex;gap:8px}
.tb-root .tb-copy{background:#fff;color:var(--pine);border-color:#fff;min-width:108px}
.tb-root .tb-excel{background:var(--gold);color:var(--ink);border-color:var(--gold);min-width:108px}
.tb-root .tb-excel:hover{background:#ffd878;border-color:#ffd878}
.tb-root .tb-excel:disabled{opacity:.45;cursor:not-allowed}
.tb-copybox{display:block;width:100%;height:170px;margin:12px 0 18px;padding:12px;border:1px solid var(--line);border-radius:10px;font:inherit;font-size:16px}
.tb-copybox[hidden]{display:none}

.tb-two{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:48px;margin-top:44px}
.tb-bars{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:14px}
.tb-root .tb-bar{display:flex;flex-direction:column;align-items:center;border:0;border-radius:14px;background:none;padding:8px 4px 10px;color:var(--mute);transition:background .15s}
.tb-root .tb-bar[aria-pressed=true]{color:var(--ink)}
.tb-bar .tb-bar-col{opacity:.3;transition:opacity .15s}
.tb-bar[aria-pressed=true] .tb-bar-col{opacity:1}
.tb-root .tb-bar:hover{background:var(--mint)}
.tb-bar-area{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;width:100%;height:230px}
.tb-bar-top{font-weight:900;font-size:1.02rem;margin-bottom:6px;font-variant-numeric:tabular-nums}
.tb-bar-col{display:flex;flex-direction:column;gap:2px;width:min(76px,72%);height:calc(var(--h) * 190px);border-radius:9px 9px 3px 3px;overflow:hidden}
.tb-bar-col i{display:block;flex:none}
.tb-bar-n{margin-top:10px;font-weight:700}
.tb-bar-m{font-size:.85rem;color:var(--mute)}
.tb-root .tb-keys{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:10px;font-size:.88rem;font-weight:700}
.tb-keys span{display:inline-flex;align-items:center;gap:7px}
.tb-keys i,.tb-parts i{width:12px;height:12px;border-radius:4px;flex:none}
.tb-split{display:flex;gap:2px;height:34px;margin-top:18px;border-radius:9px;overflow:hidden;background:var(--line)}
.p1{background:#0e3b34}.p2{background:#1f8a7d}.p3{background:#9ccfbd}
.tb-split i{transition:width .2s}
.tb-root .tb-parts{margin-top:8px}
.tb-parts li{display:grid;grid-template-columns:auto minmax(0,1fr) auto 3.6em;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--line)}
.tb-parts b,.tb-cases b{font-variant-numeric:tabular-nums;font-weight:900}
.tb-parts small{text-align:right;font-size:.88rem;color:var(--mute);font-variant-numeric:tabular-nums}
.tb-root .tb-cases{margin-top:18px;display:grid;gap:9px}
.tb-cases li{display:grid;grid-template-columns:6.6em minmax(0,1fr) 6.6em;align-items:center;gap:10px;font-size:.95rem}
.tb-cases b{text-align:right}
.tb-track{height:12px;border-radius:6px;background:#e6ebe7;overflow:hidden}
.tb-track i{display:block;height:100%;border-radius:6px;transition:width .2s}

.tb-sec{margin-top:52px}
.tb-sec .tb-hint{margin:4px 0 12px}
.tb-sec>summary{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer;list-style:none;margin-bottom:8px}
.tb-sec>summary::-webkit-details-marker{display:none}
.tb-sec>summary::before{content:"";width:9px;height:9px;border:solid var(--teal);border-width:0 3px 3px 0;transform:rotate(-45deg);transition:transform .15s}
.tb-sec[open]>summary::before{transform:rotate(45deg)}
.tb-sec>summary:hover h2{color:var(--teal)}
.tb-seg-ctl{display:inline-flex;padding:4px;border-radius:12px;background:#e3e9e5}
.tb-seg-ctl label{position:relative}
.tb-seg-ctl span{display:flex;align-items:center;min-height:40px;padding:0 20px;border-radius:9px;font-weight:700;color:var(--mute);transition:background .15s,color .15s}
.tb-seg-ctl label:hover span{color:var(--ink)}
.tb-seg-ctl input:checked + span{background:#fff;color:var(--pine);box-shadow:0 1px 4px rgba(14,59,52,.22)}
.tb-legend-box{margin-bottom:12px}
.tb-legend-box summary{display:inline-flex;align-items:center;min-height:44px;font-weight:700;color:var(--teal);cursor:pointer}
.tb-legend{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:.82rem}
.tb-scroll-x{overflow-x:auto;max-width:100%;border-radius:14px;background:#fff;box-shadow:inset 0 0 0 1px var(--line)}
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
.tb-grid{display:grid;position:relative;font-size:.78rem}
.tb-row{display:contents}
.tb-grid>*,.tb-row>*{min-width:0}
.tb-label{position:sticky;left:0;z-index:4;background:#fff;display:flex;align-items:center;padding:0 8px;border-right:1px solid #dbe3dd}
.tb-h1{height:72px;font-weight:700;color:#3d4a45}
.tb-h2{font-weight:700;color:#3d4a45;height:54px}
.tb-mh{display:flex;flex-direction:column;align-items:center;justify-content:center;height:54px;line-height:1.25;position:relative;z-index:1}
.tb-mh small{font-size:11px;color:#55635d}
.tb-mh.current{background:rgba(31,118,110,.1);border-radius:6px}
.tb-mh.current small:last-child{color:#0f766e;font-weight:700}
.tb-sh{display:flex;flex-direction:column;justify-content:center;font-weight:700;color:#3d4a45;font-size:.72rem;padding:0 6px;height:54px}
.tb-sh small{font-weight:400;color:#55635d}
.tb-case-title{position:relative;z-index:4;background:#fff;padding:12px 0 4px;border-top:1px solid #dbe3dd;font-size:.9rem}
.tb-case-in{position:sticky;left:0;display:inline-block;background:#fff;padding:2px 10px 2px 8px;border-radius:0 8px 8px 0;max-width:calc(100vw - 80px)}
.tb-case-in b{font-size:1rem}
.tb-case-in em{display:inline-block;font-style:normal;color:#55635d;font-size:.74rem;margin-left:10px}
.tb-tagx{display:inline-block;background:#fef3c7;color:#92400e;border-radius:999px;padding:0 8px;font-size:.7rem;font-weight:700}
.tb-rowlabel{height:42px;flex-direction:column;align-items:flex-start;justify-content:center;line-height:1.25;overflow:hidden}
.tb-role{font-size:.75rem;color:#55635d}
.tb-who{font-weight:700}
.tb-who small{font-weight:400;color:#55635d;margin-left:4px}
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
.tb-st{display:flex;flex-direction:column;justify-content:center;height:42px;padding:0 6px;font-size:.76rem;line-height:1.3;white-space:nowrap;position:relative;z-index:1}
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
.tb-today{position:absolute;top:68px;bottom:0;width:0;border-left:2px dashed #be123c;z-index:3}
.tb-today span{position:absolute;bottom:100%;left:-1px;transform:translateX(-50%);padding:2px 9px;border-radius:99px;background:#be123c;color:#fff;font-size:12.5px;font-weight:700;line-height:1.4;white-space:nowrap}
.tb-today span::after{content:"";position:absolute;top:100%;left:50%;margin-left:-4px;border:4px solid transparent;border-bottom:0;border-top-color:#be123c}
.tb-cw.dim,.tb-mh.dim{opacity:.3}
.tb-ov .dim{opacity:.28}
.tb-root button.tb-case-in{border:0;text-align:left;min-height:36px}
.tb-root button.tb-case-in:hover b{color:var(--teal)}
button.tb-case-in::before{content:"";display:inline-block;width:7px;height:7px;margin:0 10px 3px 2px;border:solid var(--teal);border-width:0 2.5px 2.5px 0;transform:rotate(-45deg);transition:transform .15s}
button.tb-case-in[aria-expanded=true]::before{transform:rotate(45deg)}
.tb-root button.tb-case-in:disabled{color:#84908a;cursor:default}
.tb-root button.tb-case-in:disabled::before{border-color:#b9c3be}
.tb-root button.tb-cell:hover{filter:brightness(1.08);box-shadow:0 0 0 2px var(--pine)}
.tb-table{border-collapse:collapse;font-size:.9rem;min-width:100%;white-space:nowrap}
.tb-table caption{text-align:left;font-size:.84rem;color:var(--mute);padding:10px 14px}
.tb-table th,.tb-table td{border-bottom:1px solid var(--line);padding:9px 12px;text-align:center}
.tb-table tbody tr:last-child>*{border-bottom:0}
.tb-table thead th{background:#eaf0ec;font-weight:700;line-height:1.35}
.tb-table tbody th{text-align:left;background:#fff}
.tb-table td.n{text-align:right;font-variant-numeric:tabular-nums}
.tb-table td:last-child{text-align:left}
.tb-table td.n:last-child{text-align:right}
.tb-table tbody tr:hover>*{background:#eef6f1}
.tb-table .tb-sumrow>*,.tb-table .tb-sumrow:hover>*{background:var(--pine);color:#fff;font-weight:700}
.tb-table .is-on>*{background:var(--mint)}
.tb-detail .tb-item{position:sticky;left:0;z-index:1;white-space:normal;width:42%;min-width:270px;font-weight:500;line-height:1.5}
.tb-detail thead th:first-child{position:sticky;left:0;z-index:2;text-align:left}
.tb-detail .tb-no{display:inline-block;min-width:1.5em}
.tb-detail .tb-item small{display:inline-block;margin-left:8px;color:var(--mute);font-size:.84rem;font-weight:500}
.tb-detail .tb-subrow>*{background:#f3f7f4;font-weight:700}
.tb-detail td.tb-sumcol{font-weight:900}
.tb-root .tb-fold{display:flex;flex-wrap:wrap;align-items:center;width:100%;min-height:44px;margin:-9px 0;padding:0;border:0;background:none;text-align:left;font-weight:700}
.tb-root .tb-fold small{color:var(--teal);font-weight:700;text-decoration:underline;text-underline-offset:3px}
.tb-total116{margin-top:52px;padding:26px 28px;border-radius:20px;background:var(--mint)}
.tb-root .tb-116{font-size:clamp(1.9rem,5vw,3rem);font-weight:900;line-height:1.25;color:var(--pine);font-variant-numeric:tabular-nums}
.tb-root .tb-note{margin-top:24px;font-size:.88rem;color:var(--mute)}
.tb-tip{position:fixed;z-index:50;max-width:min(300px,calc(100vw - 16px));background:var(--ink);color:#fff;font-size:.85rem;line-height:1.5;border-radius:10px;padding:9px 12px;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,.25)}
.tb-tip[hidden]{display:none}
@media (max-width:900px){.tb-picks{grid-template-columns:repeat(2,minmax(0,1fr))}.tb-two{grid-template-columns:minmax(0,1fr);gap:40px}.tb-result{grid-template-columns:minmax(0,1fr) auto}.tb-res-pct{grid-column:1}}
@media (max-width:640px){.tb-root{--tb-lw:100px;padding-bottom:calc(132px + env(safe-area-inset-bottom))}.tb-wrap{padding:0 16px}.tb-hero{padding:24px 0 92px}.tb-hero-row{margin-top:16px}.tb-count b{font-size:2rem}
.tb-panel{padding:20px 16px 18px;margin-top:-64px}.tb-picks{grid-template-columns:minmax(0,1fr);gap:8px}.tb-pick-in{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;padding:11px 14px}.tb-pick-n{grid-area:1 / 1}.tb-pick-amt{grid-area:2 / 1;margin:0;font-size:1.35rem}.tb-pick-when{grid-area:3 / 1}.tb-pick-cover{grid-area:3 / 2}
.tb-result{position:fixed;left:0;right:0;bottom:0;z-index:20;margin:0;border-radius:16px 16px 0 0;padding:10px 16px calc(10px + env(safe-area-inset-bottom));gap:0 12px;box-shadow:0 -8px 24px rgba(14,59,52,.28)}.tb-res-scope{grid-column:1 / -1;font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tb-res-total{font-size:1.6rem}.tb-res-pct{grid-area:3 / 1;font-size:.86rem}.tb-out{grid-area:2 / 2 / 4 / 3;gap:6px}.tb-root .tb-out .tb-btn{min-width:0;padding:0 9px;font-size:.86rem}.tb-excel span{display:none}.tb-root .tb-res-total{font-size:1.32rem}
.tb-bar-area{height:200px}.tb-bar-col{height:calc(var(--h) * 160px)}.tb-bar-top{font-size:.84rem}.tb-bar-n{font-size:.92rem}.tb-bar-m{font-size:.76rem;white-space:nowrap}.tb-cases li{grid-template-columns:5.8em minmax(0,1fr) 6em;font-size:.9rem}
.tb-label{padding:0 6px}.tb-who small{display:block;margin-left:0;font-size:9px}.tb-table{font-size:.84rem}.tb-table th,.tb-table td{padding:8px 9px}.tb-detail .tb-item{min-width:150px;width:150px;font-size:.82rem}.tb-detail .tb-item small{margin-left:0}.tb-total116{padding:20px 16px}}
@media (prefers-reduced-motion:reduce){.tb-root *,.tb-root *::before,.tb-root *::after{transition:none!important}}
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
        const defYear = defaultYear(cfg, today);
        const st = Object.assign(defaultState(cfg, today), parseState(win.location.hash, cfg, defYear));
        const calm = win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.innerHTML = renderHtml(cfg, today, st, model);

        const $ = (q) => el.querySelector(q);
        const out = (name) => $(`[data-out="${name}"]`);
        const area = (name) => $(`[data-area="${name}"]`);
        const tip = $(".tb-tip");
        const box = $(".tb-copybox");
        const copyBtn = $(".tb-copy");
        let shown = 0, raf = 0, pinned = null, copyTimer = 0;

        // 重畫一塊時，保留焦點和捲動位置
        function paint(name, html) {
            const node = area(name);
            const inner = node.classList.contains("tb-scroll-x") ? node : node.querySelector(".tb-scroll-x");
            const left = inner ? inner.scrollLeft : 0;
            const act = document.activeElement;
            const key = act && node.contains(act) ? act.getAttribute("data-k") : null;
            node.innerHTML = html;
            const again = node.classList.contains("tb-scroll-x") ? node : node.querySelector(".tb-scroll-x");
            if (again) again.scrollLeft = left;
            if (key) { const f = Array.from(node.querySelectorAll("[data-k]")).find((x) => x.getAttribute("data-k") === key); if (f) f.focus({ preventScroll: true }); }
        }

        function rollTo(target) {
            const node = out("total");
            win.cancelAnimationFrame(raf);
            const from = shown, t0 = win.performance.now();
            if (calm || from === target) { shown = target; node.textContent = "NT$" + formatMoney(target); return; }
            const step = (now) => {
                const k = Math.min(1, (now - t0) / 260);
                shown = k < 1 ? from + (target - from) * (1 - Math.pow(1 - k, 3)) : target;
                node.textContent = "NT$" + formatMoney(shown);
                if (k < 1) raf = win.requestAnimationFrame(step);
            };
            raf = win.requestAnimationFrame(step);
        }

        function refreshTotals(first) {
            const s = summarize(cfg, model, st.periodNs, st.caseKeys);
            const none = !s.periodNs.length ? "請勾選至少一次請款" : !s.caseKeys.length ? "請勾選至少一案" : "";
            out("scope").textContent = none || `已勾選 ${periodText(s.periodNs)}｜${caseText(model, s.caseKeys)}`;
            out("pct").textContent = `占契約 ${s.pctOfContract.toFixed(2)}%`;
            if (first) { shown = s.total; out("total").textContent = "NT$" + formatMoney(s.total); } else {
                rollTo(s.total);
                out("live").textContent = none || `合計 NT$${formatMoney(s.total)}`;
            }
            model.periods.forEach((p) => { $(`[data-pamt="${p.n}"]`).textContent = "NT$" + formatMoney(summarize(cfg, model, [p.n], st.caseKeys).total); });
            box.hidden = true;
            $(".tb-excel").disabled = !s.periodNs.length || !s.caseKeys.length || !win.TaipowerExcel;
        }

        // 下載 Excel：範圍跟著勾選
        function downloadExcel() {
            const X = win.TaipowerExcel;
            const o = X.webOptions(cfg, model, st.periodNs, st.caseKeys, `${periodText(st.periodNs)}｜${caseText(model, st.caseKeys)}`);
            const url = win.URL.createObjectURL(new win.Blob([X.workbook(cfg, model, o).bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
            const a = document.createElement("a");
            a.href = url; a.download = o.fileName;
            document.body.appendChild(a); a.click(); a.remove();
            win.setTimeout(() => win.URL.revokeObjectURL(url), 10000);
            out("live").textContent = `已下載 ${o.fileName}`;
        }

        function saveHash() {
            const h = stateToHash(st, cfg, defYear);
            try { win.history.replaceState(null, "", win.location.pathname + win.location.search + h); } catch (e) { /* 本機檔案開啟時不寫網址 */ }
        }

        const inputs = (name) => Array.from(el.querySelectorAll(`input[name="${name}"]`));
        function syncInputs() {
            inputs("tb-p").forEach((x) => { x.checked = st.periodNs.indexOf(+x.value) >= 0; });
            inputs("tb-c").forEach((x) => { x.checked = st.caseKeys.indexOf(x.value) >= 0; });
        }

        function refresh() {
            hideTip();
            syncInputs();
            refreshTotals(false);
            paint("charts", chartsHtml(cfg, model, st));
            paint("detail", detailTableHtml(cfg, model, st.periodNs, st.caseKeys, st.feesOpen));
            paint("heat", heatmapHtml(cfg, model, st));
            paint("cum", billingTableHtml(cfg, model, st.periodNs));
            saveHash();
        }

        function togglePeriod(n) {
            st.periodNs = st.periodNs.indexOf(n) >= 0 ? st.periodNs.filter((x) => x !== n) : st.periodNs.concat(n).sort((a, b) => a - b);
            refresh();
        }

        function copied(ok, text) {
            win.clearTimeout(copyTimer);
            copyBtn.textContent = ok ? "已複製" : "請手動複製";
            out("live").textContent = ok ? "已複製請款摘要" : "無法自動複製，請在文字框手動複製";
            if (!ok) { box.value = text; box.hidden = false; box.focus(); box.select(); }
            copyTimer = win.setTimeout(() => { copyBtn.textContent = "複製摘要"; }, 2000);
        }
        function copySummary() {
            const text = summaryText(cfg, model, st.periodNs, st.caseKeys);
            const cb = win.navigator && win.navigator.clipboard;
            if (!cb || !cb.writeText) { copied(false, text); return; }
            try { cb.writeText(text).then(() => copied(true, text), () => copied(false, text)); } catch (e) { copied(false, text); }
        }

        // 窄畫面看不到本月時，先捲到本月
        function scrollToToday() {
            const heat = area("heat"), cur = $(".tb-mh.current");
            if (!cur) { heat.scrollLeft = 0; return; }
            const over = cur.offsetLeft + cur.offsetWidth - heat.clientWidth;
            heat.scrollLeft = over > 0 ? over + 40 : 0;
        }

        /* 提示框 */
        const near = (e) => e.target.closest && e.target.closest("[data-tip]");
        function hideTip() { tip.hidden = true; pinned = null; }
        function showTip(target) {
            tip.textContent = target.getAttribute("data-tip");
            tip.hidden = false;
            const r = target.getBoundingClientRect(), b = tip.getBoundingClientRect();
            const y = r.top - b.height - 8;
            tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - b.width / 2, win.innerWidth - b.width - 8)) + "px";
            tip.style.top = (y < 8 ? r.bottom + 8 : y) + "px";
        }
        el.addEventListener("mouseover", (e) => { const t = near(e); if (t && !pinned) showTip(t); });
        el.addEventListener("mouseout", (e) => { if (near(e) && !pinned) hideTip(); });
        el.addEventListener("focusin", (e) => { const t = near(e); if (t && !pinned) showTip(t); });
        el.addEventListener("focusout", hideTip);
        el.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
        area("heat").addEventListener("scroll", hideTip, { passive: true });
        win.addEventListener("scroll", hideTip, { passive: true });

        el.addEventListener("change", (e) => {
            const t = e.target;
            if (t.name === "tb-p") { togglePeriod(+t.value); } else if (t.name === "tb-c") {
                st.caseKeys = inputs("tb-c").filter((x) => x.checked).map((x) => x.value);
                refresh();
            } else if (t.name === "tb-y") {
                st.year = +t.value;
                paint("heat", heatmapHtml(cfg, model, st));
                scrollToToday();
                saveHash();
            }
        });
        el.addEventListener("click", (e) => {
            const b = e.target.closest && e.target.closest("[data-act]");
            const c = near(e);
            if (c && pinned !== c) { pinned = c; showTip(c); } else hideTip();
            if (!b) return;
            const act = b.getAttribute("data-act");
            if (act === "all") { st.periodNs = model.periods.map((p) => p.n); st.caseKeys = model.cases.map((x) => x.key); refresh(); }
            if (act === "next") { st.periodNs = [nextBilling(cfg, today, model).n]; refresh(); }
            if (act === "none") { st.periodNs = []; refresh(); }
            if (act === "bar") togglePeriod(+b.getAttribute("data-n"));
            if (act === "copy") copySummary();
            if (act === "excel") downloadExcel();
            if (act === "fees") { st.feesOpen = !st.feesOpen; paint("detail", detailTableHtml(cfg, model, st.periodNs, st.caseKeys, st.feesOpen)); saveHash(); }
            if (act === "case") { const k = b.getAttribute("data-c"); st.closed[k] = !st.closed[k]; paint("heat", heatmapHtml(cfg, model, st)); }
        });

        $(".tb-legend-box").open = win.innerWidth > 640;
        refreshTotals(true);
        scrollToToday();
    }

    return {
        parseDate, dateKey, daysInMonth, todayTaipei, parseTodayParam, resolveToday,
        monthPersonMonths, heatLevel, formatMoney, compute, nextBilling,
        summarize, parseState, stateToHash, summaryText, periodText, esc,
        renderHtml, detailTableHtml, heatmapHtml, chartsHtml, mount
    };
});
