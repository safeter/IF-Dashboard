import { useState, useEffect, useMemo, useRef } from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import {
  useCloudSection, useSaveStatus, retryFailedSaves, writeRows, deleteCycleData,
  conflictedSections, forceConflicts, dropConflicts,
} from "./lib/cloud";
import { supabase } from "./lib/supabase";
import { authMessage, passwordProblem, MIN_PASSWORD } from "./lib/auth";
import { T, PALETTE } from "./lib/theme";
import { buildWorkbook, workbookName } from "./lib/exportWorkbook";
import Dashboard from "./Dashboard";
/* Every web font names a fallback. Without one, a blocked or slow Google Fonts
   request drops the stat figures, the wheel and every table header into the
   browser default — Times New Roman. */
const MONO = "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
/* White or ink, whichever reads on a colour someone picked (e.g. the gold of Homecoming). */
const inkOn = (hex) => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(String(hex || ""));
  if (!m) return "#fff";
  const [r, g, b] = m.slice(1).map((h) => { const x = parseInt(h, 16) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (1.05 / (L + 0.05)) >= 4.5 ? "#fff" : T.ink;
};
import { ui, DialogHost, NoteField, DateField, todayISO, fmtDate, safeUrl, linkHost, daysUntil } from "./lib/ui";
import {
  callFor, callGroups, matchCall, legacyCallId, UNASSIGNED,
  deliverableState, isOutstanding, deliverableSummary, profileDeliverableState, SOON_DAYS,
  parseMembers, parseProgramDate, TEAM_STATUS, statusOf, isRunning, isFunded, rosterGaps, lastCheckin, CHECKIN_DAYS, teamHealth,
  JUDGE_MAX, judgeScores, hasBreakdown, totalScore, judgesIn,
  REQUIRED_DOCS, docsSummary, TRACK_STATUS, trackStatus, trackerSummary,
  ledgerTotal, ledgerNote, parseMoney, fmtMoney, cents,
} from "./lib/model";
import {
  LayoutGrid, Megaphone, ListChecks, CalendarDays,
  Check, Clock, X, Sparkles, GraduationCap,
  UploadCloud, RefreshCw, CalendarCheck, Trophy, Pizza,
  CheckCircle2, Circle, Search, Award, Plus, Trash2, Pencil,
  ChevronDown, ChevronUp, Download, Upload, Settings, AlertTriangle, Users, BookOpen, Copy, Wallet,
  PackageCheck, Inbox, ExternalLink, Ban, FileSpreadsheet, Mail, Printer, LogOut, KeyRound,
} from "lucide-react";

/* ============================================================
   GCS Innovation Fund — internal dashboard
   Design system: Wealthsimple warm minimalism × Gina Cody burgundy
   Palette and call accents live in ./lib/theme
   ============================================================ */

const STYLE = `
@import url('https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700;800&family=Inter:wght@400;450;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
.gcs *{box-sizing:border-box;margin:0;padding:0}
.gcs{--accent:${T.burgundy};font-family:'Inter',system-ui,sans-serif;color:${T.ink};
  background:${T.paper};min-height:100vh;display:flex;line-height:1.45;-webkit-font-smoothing:antialiased}
.gcs button{font-family:inherit;cursor:pointer;border:none;background:none;color:inherit}
.gcs :focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:6px}
.disp{font-family:'Schibsted Grotesk', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif;letter-spacing:-.02em}
.mono{font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-variant-numeric:tabular-nums}
.gcs ::selection{background:${T.tint}}
/* A link alone in a table cell is still something to tap. */
.gcs td a.mono{display:inline-block;padding:5px 0}
.eyebrow{font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:11px;letter-spacing:.14em;
  text-transform:uppercase;color:${T.muted}}

/* shell */
.side{width:236px;flex:0 0 236px;background:${T.surface};border-right:1px solid ${T.hairline};
  padding:22px 16px;display:flex;flex-direction:column;gap:4px;position:sticky;top:0;height:100vh}
.brand{display:flex;align-items:center;gap:11px;padding:4px 8px 18px}
.brandmark{width:34px;height:34px;border-radius:10px;background:var(--accent);color:#fff;
  display:grid;place-items:center;font-weight:800;font-size:15px;flex:0 0 34px}
.navitem{display:flex;align-items:center;gap:11px;padding:9px 11px;border-radius:11px;
  font-size:14px;font-weight:500;color:${T.muted};width:100%;text-align:left;transition:.12s}
.navitem:hover{background:${T.paper};color:${T.ink}}
.navitem.on{background:var(--accent);color:#fff}
.navitem.on svg{color:#fff}
.main{flex:1;min-width:0;display:flex;flex-direction:column;position:relative}
/* The top bar carries state, not a title: which cycle is open and whether the
   work is saved. The page's own heading names the page, once. */
.topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:12px 34px;border-bottom:1px solid ${T.hairline};background:${T.paper};
  position:sticky;top:0;z-index:5;min-height:52px}
.content{padding:30px 34px 60px;max-width:1160px;width:100%}
.pagehead{display:flex;justify-content:space-between;align-items:flex-end;gap:12px 20px;flex-wrap:wrap}
.pageactions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.tabrow{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;
  margin-top:18px;padding-bottom:14px;border-bottom:1px solid ${T.hairline}}
.btn.sm{font-size:12px;padding:6px 12px}

/* ---------- dashboard ---------- */
.cardhead{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;min-height:24px}
.dashtop{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:16px;margin-top:20px;align-items:start}
.dashbottom{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:16px;margin-top:16px;align-items:start}
@media(max-width:1100px){.dashtop,.dashbottom{grid-template-columns:minmax(0,1fr)}}
/* what needs me: each line is one button that opens the place to fix it */
.gcs .attn{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:10px 8px;margin:0 -8px;width:calc(100% + 16px);
  border-radius:12px;border-top:1px solid ${T.hairline};transition:background .12s}
.cardhead+.attn{border-top:none}
.gcs .attn:hover{background:${T.paper}}
.attnicon{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;flex:0 0 32px}
.attntext{flex:1;min-width:0}
.attntitle{display:block;font-size:13.5px;font-weight:600;line-height:1.35}
.attndetail{display:block;font-size:12px;color:${T.muted};margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.attncta{display:inline-flex;align-items:center;gap:5px;flex:0 0 auto;white-space:nowrap;font-size:12px;font-weight:600;
  padding:6px 11px;border:1px solid ${T.hairline};border-radius:999px;background:${T.surface};color:${T.ink}}
.attn:hover .attncta{border-color:var(--accent);color:var(--accent)}
.gcs .attnmore{display:block;width:100%;text-align:left;font-size:12.5px;color:${T.muted};padding:11px 0 2px;border-top:1px solid ${T.hairline}}
.gcs .attnmore:hover{color:${T.ink}}
.clearline{display:flex;gap:6px;font-size:12px;color:${T.muted};padding-top:11px;margin-top:2px;border-top:1px solid ${T.hairline}}
.allclear{display:flex;align-items:center;gap:13px;padding:14px 2px 8px}
@media(max-width:560px){
  /* On a phone the sentence gets the width; the arrow alone says "open". */
  .gcs .attn{align-items:flex-start}
  .attndetail{white-space:normal}
  .attncta{border:none;padding:8px 0 0;background:none;color:${T.muted}}
  .attncta .lbl{display:none}
}
/* where we are */
.seasonhead{display:flex;gap:16px;align-items:center}
.gcs .meter{display:block;width:100%;text-align:left;padding:5px 0;border-radius:8px}
.meterhead{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:5px;flex-wrap:wrap}
.meterlabel{font-size:13px;font-weight:600}
.gcs .meter:hover .meterlabel,.gcs .moneyrow:hover .meterlabel{text-decoration:underline;text-underline-offset:3px;text-decoration-color:${T.hairline}}
.gcs .meter .track,.gcs .moneyrow .track{display:block}
.gcs .meter .track>span,.gcs .moneyrow .track>span,.hmoney .track>span{display:block;height:100%;border-radius:999px;transition:width .35s ease}
.track.thin{display:block;height:4px;margin-top:4px;flex:none}
/* what is coming */
.gcs .upnext{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:9px 6px;margin:0 -6px;border-radius:11px;
  border-top:1px solid ${T.hairline}}
.eyebrow+.upnext{border-top:none}
.gcs .upnext:hover,.gcs .hrow:hover,.gcs .linerow:hover{background:${T.paper}}
.dateblock{display:flex;flex-direction:column;align-items:center;justify-content:center;width:44px;height:46px;flex:0 0 44px;
  border:1px solid ${T.hairline};border-radius:11px;background:${T.surface};color:${T.ink};line-height:1}
.dateblock .dm{font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:${T.muted}}
.dateblock .dd{font-size:18px;font-weight:700;margin-top:3px}
.uptitle{display:block;font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.upsub{display:block;font-size:12px;color:${T.muted};margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.upwhen{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:0 0 auto}
.textlink{color:var(--accent);font-weight:600;text-decoration:underline;text-underline-offset:3px}
/* figures that open the screen behind them */
.gcs .figbtn .fig{text-align:left;border-radius:10px;transition:background .12s}
.gcs .figbtn .fig:hover{background:${T.paper}}
/* how is each team: one line per team, the same columns down the page */
.hhead,.gcs .hrow{display:grid;grid-template-columns:minmax(170px,1.7fr) minmax(0,1.25fr) minmax(0,.95fr) minmax(0,.6fr) minmax(0,.9fr) minmax(0,1fr) 16px;
  gap:14px;align-items:center}
.hhead{font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;
  color:${T.muted};padding:4px 8px 8px;border-bottom:1px solid ${T.hairline}}
.hgroup{margin-top:14px}
.hgrouphead{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;padding:0 8px 4px}
.gcs .hrow{width:100%;text-align:left;padding:9px 8px;border-radius:10px;border-top:1px solid ${T.hairline};font-size:12.5px}
.hgrouphead+.hrow{border-top:none}
.hteam{display:flex;align-items:flex-start;gap:9px;min-width:0}
.hdot{width:9px;height:9px;border-radius:999px;flex:0 0 9px;margin-top:5px}
.hname{display:block;font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hsub{display:block;font-size:11px;font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hflags{display:none;font-size:12px;margin-top:3px;line-height:1.4}
.hcell{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.hmoney{font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:11.5px}
.harrow{color:${T.muted};opacity:0;transition:opacity .12s}
.hrow:hover .harrow,.hrow:focus-visible .harrow{opacity:1}
/* Measured on the card itself, not the window: with the sidebar open a laptop
   has less room than its width suggests. Too narrow for six columns, the row
   becomes the team and one line saying what is wrong. */
.hwrap{container-type:inline-size}
@container (max-width:900px){
  .hhead{display:none}
  .gcs .hrow{grid-template-columns:minmax(0,1fr) 16px}
  .hrow .hcell{display:none}
  .hflags{display:block}
  .harrow{opacity:1}
}
/* money and selection */
.gcs .moneyrow{display:block;width:100%;text-align:left;padding:10px 0;border-top:1px solid ${T.hairline}}
.cardhead+.moneyrow{border-top:none;padding-top:2px}
.funnel{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;margin:4px 0 10px}
.fstep{position:relative;padding:2px 10px 2px 14px;border-left:1px solid ${T.hairline};min-width:0}
.fstep:first-child{border-left:none;padding-left:0}
.fstep .fn{font-size:24px;font-weight:800;letter-spacing:-.03em;line-height:1.05}
.fstep .fl{font-size:11.5px;color:${T.muted};margin-top:3px;line-height:1.3}
.gcs .linerow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;width:100%;text-align:left;padding:9px 6px;margin:0 -6px;border-radius:10px;
  border-top:1px solid ${T.hairline}}
/* While the first read is on the wire the screens hold sample data; show a
   calm placeholder instead of someone else's numbers. */
.content.booting>:not(.boot){display:none}
.boot{display:grid;gap:16px}
.bone{border-radius:14px;background:linear-gradient(90deg,${T.hairline} 25%,#F4F0EB 37%,${T.hairline} 63%);background-size:400% 100%;animation:shimmer 1.4s ease infinite}
@keyframes shimmer{0%{background-position:100% 50%}100%{background-position:0 50%}}
@media(prefers-reduced-motion:reduce){.bone{animation:none}.gcs *{transition:none !important}}
/* Headline figures: one quiet strip instead of a row of big tiles. */
.figures{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));padding:14px 4px;margin-top:16px}
.figures .fig{padding:2px 16px;border-left:1px solid ${T.hairline};min-width:0}
.figures .fig:first-child{border-left:none}
.figures .n{font-size:26px;font-weight:800;letter-spacing:-.03em;line-height:1.05}
.figures .l{font-size:12px;color:${T.muted};margin-top:4px}
@media(max-width:600px){.figures{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:12px}
  .figures .fig:nth-child(odd){border-left:none}.figures .n{font-size:22px}}
/* The filter that every tab of a phase page shares. */
.filtersel{display:inline-flex;align-items:center;gap:7px;border:1px solid ${T.hairline};border-radius:999px;
  padding:2px 6px 2px 12px;background:${T.surface};min-height:32px}
.filtersel select{border:none;background:transparent;font-family:inherit;font-size:12.5px;font-weight:600;color:${T.ink};
  max-width:230px;min-height:26px;cursor:pointer}
/* A phase page's Teams tab: the list of teams beside the team in view. */
.workspace{display:grid;grid-template-columns:240px minmax(0,1fr);gap:16px;align-items:start;margin-top:16px}
.teamlist{padding:8px;position:sticky;top:68px;max-height:calc(100vh - 84px);overflow:auto}
.tlgroup+.tlgroup{margin-top:8px;padding-top:8px;border-top:1px solid ${T.hairline}}
/* The list scrolls on its own, so its search box stays put at the top of it. */
.tlsearch{position:sticky;top:-8px;z-index:1;background:${T.surface};padding:2px 2px 8px;margin:-2px -2px 0}
.tlsearch .search{max-width:none;padding:3px 10px}
.tlhit{display:block;font-size:11px;color:var(--accent);margin-top:1px;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
.teamrow{display:flex;align-items:flex-start;gap:9px;width:100%;text-align:left;padding:8px 10px;border-radius:10px;min-height:44px}
.teamrow:hover{background:${T.paper}}
.teamrow.on{background:${T.paper};outline:1px solid ${T.hairline};outline-offset:-1px}
.teamrow.on .tname{color:var(--accent)}
.teamdetail{scroll-margin-top:64px}
.tdot{width:8px;height:8px;border-radius:999px;flex:0 0 8px;margin-top:6px;border:1.5px solid transparent}
.tname{display:block;font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tmeta{display:block;font-size:11px;color:${T.muted};margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace}
.teamdetail{display:flex;flex-direction:column;gap:14px;min-width:0}
.teamname{display:block;width:100%;font-size:23px;font-weight:700;color:${T.ink};background:transparent;
  border:1px solid transparent;border-radius:9px;padding:2px 8px;margin-left:-9px}
.teamname:hover{border-color:${T.hairline}}
.teamname:focus{border-color:var(--accent);outline:none;background:${T.surface}}
.teamsum{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.teamcols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}
.teamcols>div{display:flex;flex-direction:column;gap:14px;min-width:0}
.teamfoot{display:flex;justify-content:flex-end}
/* Check-ins: date and actions on one line, the note full width beneath. */
.checkin{padding:10px 0;border-bottom:1px solid ${T.hairline}}
.checkin:last-child{border-bottom:none}
.checkin-head{display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap}
/* The fold: padding on the frame, the four-line clamp on the text inside, so
   no sliver of a fifth line shows through. */
.gcs .notepreview{display:block;width:100%;text-align:left;padding:8px 11px;border:1px solid ${T.hairline};border-radius:9px;
  background:${T.surface};cursor:pointer}
.gcs .notepreview:hover{border-color:var(--accent)}
.notepreview .clamp{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;
  white-space:pre-wrap;font-size:13px;line-height:1.5;color:${T.ink}}

.mini.danger{color:#B42318;border-color:${T.dangerTint}}
@media(max-width:1279px){.teamcols{grid-template-columns:minmax(0,1fr)}}
@media(max-width:1000px){.workspace{grid-template-columns:minmax(0,1fr)}.teamlist{position:static;max-height:260px}}
@media(max-width:600px){.peoplegrid{grid-template-columns:repeat(2,minmax(0,1fr)) !important}}
/* Tracker grid */
.tracktable th,.tracktable td{white-space:nowrap}
.tracktable th[scope=row]{border-bottom:1px solid ${T.hairline};text-transform:none;letter-spacing:0;font-family:inherit;color:${T.ink}}
.tracksel{font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:11px;font-weight:600;
  padding:4px 8px;border-radius:999px;border:1px solid;min-height:28px;cursor:pointer}
.tlink{font-weight:600;font-size:13px;text-align:left;min-height:28px;text-decoration:underline;
  text-decoration-color:${T.hairline};text-underline-offset:3px}
.tlink:hover{text-decoration-color:currentColor}

/* primitives */
.card{background:${T.surface};border:1px solid ${T.hairline};border-radius:18px;padding:20px}
.h1{font-size:27px;font-weight:700}
.sub{color:${T.muted};font-size:14px;margin-top:3px}
.grid{display:grid;gap:16px}
.pill{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;
  padding:3px 9px;border-radius:999px;font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace}
.btn{display:inline-flex;align-items:center;gap:7px;background:var(--accent);color:#fff;
  font-weight:600;font-size:13px;padding:8px 14px;border-radius:999px;transition:.12s}
.btn:hover{filter:brightness(.93)}
.btn.ghost{background:transparent;color:${T.ink};border:1px solid ${T.hairline}}
.btn.ghost:hover{background:${T.paper};filter:none}
.stat .n{font-family:'Schibsted Grotesk', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif;font-size:38px;font-weight:800;letter-spacing:-.03em;line-height:1}
.stat .l{font-size:12.5px;color:${T.muted};margin-top:7px}
table{width:100%;border-collapse:collapse}
/* Tables whose cells are all full-width inputs: size the columns explicitly. */
.fixedtable{table-layout:fixed;min-width:760px}
.docslot{border:1px solid;border-radius:10px;padding:8px 10px;margin-top:7px}
.fixedtable td{overflow:hidden}
th{font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;
  color:${T.muted};text-align:left;padding:10px 12px;border-bottom:1px solid ${T.hairline};font-weight:500}
td{padding:11px 12px;border-bottom:1px solid ${T.hairline};font-size:13.5px;vertical-align:middle}
tr:last-child td{border-bottom:none}
.scorebox{width:54px;padding:5px 7px;border:1px solid ${T.hairline};border-radius:8px;
  font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:13px;text-align:center;background:${T.paper}}
.mini{font-size:11px;font-weight:600;padding:5px 10px;border-radius:999px;border:1px solid ${T.hairline};
  background:${T.surface};color:${T.muted};min-height:26px}
/* Every icon-only control clears the 24px minimum target. The glyph keeps its
   size; the padding does the work, so nothing gets visually heavier. */
.iconbtn{display:inline-grid;place-items:center;min-width:28px;min-height:28px;
  border-radius:8px;transition:.12s}
.iconbtn:hover:not(:disabled){background:${T.paper};color:${T.ink}}
/* Checklist tick and the stage arrows are hit as often as anything here. */
.chk button[title="Check off"]{min-width:28px;min-height:28px;display:grid;place-items:center;border-radius:8px}
.chk button[title="Check off"]:hover{background:${T.paper}}
/* The app-wide "button { border: none }" reset outranked .mini, so small
   buttons lost the outline that small links and file pickers kept — two looks
   for one control, and state colours (Held, Request sent) set on an invisible
   border. One rule gives every small control the same pill. */
.gcs button.mini{border:1px solid ${T.hairline};transition:border-color .12s,color .12s,background .12s}
.gcs button.mini:hover:not(:disabled){border-color:${T.muted};color:${T.ink}}
.gcs button.mini:disabled{opacity:.5;cursor:default}
.gcs .mini.on{border-color:var(--accent);color:var(--accent);background:${T.surface}}
.col{background:${T.paper};border:1px solid ${T.hairline};border-radius:14px;padding:12px;min-width:0}
.board{display:grid;grid-template-columns:repeat(6,minmax(158px,1fr));gap:10px;overflow-x:auto;padding-bottom:6px}
@media(max-width:860px){.board{grid-template-columns:repeat(6,minmax(150px,1fr))}}
.kchip{background:${T.surface};border:1px solid ${T.hairline};border-radius:11px;padding:11px;margin-top:9px}
.tabs{display:inline-flex;gap:4px;background:${T.surface};border:1px solid ${T.hairline};
  border-radius:11px;padding:3px}
.tabs button{padding:6px 13px;border-radius:8px;font-size:13px;font-weight:600;color:${T.muted}}
.tabs button.on{background:var(--accent);color:#fff}
.track{flex:1;height:9px;border-radius:999px;background:${T.hairline};overflow:hidden}
.track>div{height:100%;border-radius:999px;background:var(--accent);transition:width .35s ease}
.utilbtn{display:none}
.savechip{display:inline-flex;align-items:center;gap:6px;font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size:11px;color:${T.muted};white-space:nowrap}
.utilpanel{position:absolute;right:16px;top:60px;z-index:20;background:${T.surface};
  border:1px solid ${T.hairline};border-radius:14px;padding:12px;min-width:230px;
  box-shadow:0 8px 24px rgba(0,0,0,.08)}
@media(min-width:861px){.utilpanel{display:none}}
/* Summary rows keep their figures on one line where there is room, and wrap
   onto their own line rather than widening the page where there is not. */
.callrow{flex-wrap:wrap}
.callrow .nums{white-space:nowrap}
/* On a phone the figures take their own line under the name, instead of
   squeezing the name to one word per line beside them. */
@media(max-width:520px){
  .callrow .nums{white-space:normal;flex:1 1 100%}
  .callrow.withdot .nums{padding-left:19px}
}

@media(max-width:860px){
  /* The session row's columns are fixed-width and total more than a phone
     screen, so they wrap instead of pushing the page sideways. */
  .sessionrow{flex-wrap:wrap}
}
@media(max-width:1000px){
  /* Inline grid-template-columns is set per screen, so it has to be overridden
     here to let two- and three-column layouts stack on small viewports. */
  .gcs .grid.resp{grid-template-columns:1fr !important}
}
@media(max-width:860px){
  .utilbtn{display:inline-flex}
  .gcs{flex-direction:column}
  .side{width:100%;flex:0 0 auto;height:auto;position:sticky;top:0;flex-direction:row;
    align-items:center;gap:6px;overflow-x:auto;padding:10px 12px;border-right:none;
    border-bottom:1px solid ${T.hairline};z-index:6}
  .side .brandtext{display:none}
  .sidefoot{display:none}
  .navitem{width:auto;white-space:nowrap;flex:0 0 auto;padding:8px 11px}
  .content,.topbar{padding-left:18px;padding-right:18px}
  .topbar{top:var(--side-h,0px)}
}
.drop{border:1.5px dashed ${T.hairline};border-radius:14px;padding:15px 16px;display:flex;
  align-items:center;gap:13px;background:${T.surface};transition:.12s;cursor:pointer;width:100%;text-align:left}
.drop:hover{border-color:var(--accent)}
.drop.drag{border-color:var(--accent);background:${T.paper}}
.drop .ic{width:38px;height:38px;border-radius:11px;background:${T.paper};color:var(--accent);
  display:grid;place-items:center;flex:0 0 38px}
.importbar{display:flex;align-items:center;gap:11px;font-size:13px;flex-wrap:wrap}
.chk{display:flex;align-items:center;gap:10px;padding:9px 2px;border-bottom:1px solid ${T.hairline};
  font-size:13.5px;cursor:pointer;width:100%;text-align:left;background:none}
.chk:last-child{border-bottom:none}
.chk.done .lbl{text-decoration:line-through;color:${T.muted}}
.chk .owner{font-size:10.5px;color:${T.muted};margin-left:auto;font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;white-space:nowrap}
.chip{font-size:12px;font-weight:600;padding:6px 12px;border-radius:999px;border:1px solid ${T.hairline};
  background:${T.surface};color:${T.muted};max-width:230px;overflow:hidden;text-overflow:ellipsis;
  white-space:nowrap;vertical-align:middle}
.chip.on{border-color:var(--accent);color:#fff;background:var(--accent)}
.chipx{display:inline-flex;align-items:center;gap:7px;max-width:300px}
.chipx .lbl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.chipx .n{flex:0 0 auto;font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:10px;opacity:.85}
.chiprow{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
/* Twelve months in a row left each about 66px of text width, and "Homecoming"
   came out as "Homecomin". Below 1200px the year splits into two rows of six —
   Sep-Feb and Mar-Aug, which is also how the programme's two seasons fall. */
.calstrip{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:6px}
@media(max-width:1200px){.calstrip{grid-template-columns:repeat(6,minmax(0,1fr))}}
@media(max-width:560px){.calstrip{grid-template-columns:repeat(3,minmax(0,1fr))}}
.calcell{border:1px solid ${T.hairline};border-radius:10px;padding:8px 5px;min-height:78px;
  background:${T.surface};min-width:0}
.calcell .mo{font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:10px;color:${T.muted};text-transform:uppercase;letter-spacing:.06em}
.calcell.cur{background:${T.paper};border-color:var(--accent);box-shadow:0 0 0 1px var(--accent) inset}
/* A date label stays whole on one line and trims with an ellipsis; the full
   name is in its tooltip. Breaking mid-word ("Homecomin g") read as a bug. */
.evt{display:block;width:100%;text-align:left;font-size:10px;font-weight:700;margin-top:5px;padding:3px 5px;border-radius:6px;
  line-height:1.3;min-height:24px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.search input{min-height:28px}
.search{display:flex;align-items:center;gap:8px;border:1px solid ${T.hairline};border-radius:11px;
  padding:4px 12px;background:${T.surface};max-width:340px}
.search input{border:none;outline:none;font-family:inherit;font-size:13px;width:100%;background:transparent;color:${T.ink}}
.scards{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:13px}
.award{font-size:10px;font-weight:700;padding:3px 8px;border-radius:999px;font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;color:#fff}

/* inline fields — focus styling in CSS rather than by mutating the DOM node */
.einput{padding:6px 8px;border:1px solid transparent;border-radius:8px;font-family:inherit;
  font-size:13px;background:transparent;color:${T.ink};transition:.12s}
.einput::placeholder{color:#A8A29C}
.einput:hover{border-color:${T.hairline}}
.einput:focus{background:${T.paper};border-color:${T.hairline};outline:none;
  box-shadow:0 0 0 2px ${T.hairline}}
.notefield{width:100%;padding:7px 9px;border:1px solid ${T.hairline};border-radius:9px;
  font-family:inherit;font-size:13px;line-height:1.5;background:${T.surface};color:${T.ink};
  resize:vertical;box-sizing:border-box;overflow:hidden;min-height:34px;display:block}
.notefield::placeholder{color:#A8A29C}
.notefield:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 2px ${T.hairline}}
.datefield{padding:5px 8px;border:1px solid ${T.hairline};border-radius:8px;font-size:12px;
  background:${T.surface};color:${T.ink};font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace}
.datefield:focus{outline:none;border-color:var(--accent)}

/* Money input — boxed like the date beside it. Unboxed, a bare number next to
   a roomy bordered note field reads as a label rather than something to type
   in, and amounts end up typed into the note. */
.moneyfield{display:inline-flex;align-items:center;gap:1px;padding:0 7px;
  border:1px solid ${T.hairline};border-radius:8px;background:${T.surface};transition:.12s}
.moneyfield .cur{font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:12px;color:${T.muted}}
.moneyfield .einput{padding:5px 2px}
.moneyfield .einput:hover,.moneyfield .einput:focus{border-color:transparent;background:transparent;box-shadow:none}
.moneyfield:focus-within{border-color:var(--accent)}
/* A payment with no amount contributes nothing to the disbursed total, so the
   row says so rather than looking complete. */
/* .empty is also the app's empty-state text style; its padding and centring
   must not reach the amount box, which they were stretching to twice its height. */
.moneyfield.empty{border-style:dashed;border-color:${T.warn};background:${T.warnTint};padding:0 7px;text-align:left;font-size:inherit}

/* call grouping — a themed band per call so two calls never read as one list */
.callband{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:11px 14px;
  border-radius:14px 14px 0 0;border:1px solid ${T.hairline};border-bottom:none;background:${T.surface}}
.callband .dot{width:10px;height:10px;border-radius:999px;flex:0 0 10px}
.callgroup{border:1px solid ${T.hairline};border-radius:0 0 14px 14px;background:${T.surface};
  padding:4px 14px 10px;overflow-x:auto}
.callgroup+.callband{margin-top:20px}
.calltag{font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;
  font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;color:#fff;white-space:nowrap}

/* deliverables */
.delrow{display:flex;align-items:flex-start;gap:12px;padding:10px 0;
  border-bottom:1px solid ${T.hairline};flex-wrap:wrap}
.delrow:last-child{border-bottom:none}
/* Fixed-width status column so the titles line up down the list. */
.delrow>.pill{flex:0 0 150px;justify-content:center;margin-top:1px;white-space:nowrap}
@media(max-width:640px){.delrow>.pill{flex:0 0 auto}}
.badge{display:inline-grid;place-items:center;min-width:17px;height:17px;padding:0 5px;
  border-radius:999px;font-size:10px;font-weight:700;font-family:'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;color:#fff}
.empty{color:${T.muted};font-size:13px;padding:14px 0;text-align:center}

`;

/* ---------- sample data ---------- */
const MONTHS = ["Sep","Oct","Nov","Dec","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug"];
const PHASE_BY_MONTH = {
  Sep:"Kickoff", Oct:"Programming + Homecoming", Nov:"Programming", Dec:"Programming",
  Jan:"Programming", Feb:"Promo season", Mar:"Demo Day + calls open", Apr:"Submissions",
  May:"Submissions", Jun:"Selection", Jul:"Selection", Aug:"Onboarding",
};
const NOW = new Date();
const CURRENT = NOW.toLocaleString("en-US", { month: "short" }); // e.g. "Jun" — updates automatically
/* Sections stored as lists; used to sanity-check restored backups.
   Note: `attendance` is deliberately absent — it is an object map
   (sessionId → {personKey: status}), not a list. */
const ARRAY_SECTIONS = new Set([
  "cycles", "calls", "teams", "classes", "pizza", "sessions",
  "events", "demochecklist", "road", "cohorts", "alumni", "results",
  "eventChecklists", "teamProfiles", "kb", "phase2Teams", "trackerItems", "p2TrackerItems",
]);

/* Team tracker: what to chase each team for. Editable on the Tracker tab. */
const P1_TRACK_SEED = [
  { id: "t-agreement", label: "Participation agreement" },
  { id: "t-budget", label: "Budget submitted" },
  { id: "t-calendar", label: "Calendar of activities" },
  { id: "t-onboard", label: "Onboarding meeting" },
];
const P2_TRACK_SEED = [
  { id: "t2-agreement", label: "Funding agreement" },
  { id: "t2-budget", label: "Budget submitted" },
  { id: "t2-milestones", label: "Milestone plan" },
  { id: "t2-kickoff", label: "Kick-off meeting" },
];

/* cycles: the registry lives in cloud storage (global scope); this is only the first-run seed */
const SEED_CYCLES = [{ id: "2026-27", label: "2026–27", status: "active" }];
const nextCycleLabel = (label) => {
  const m = String(label).match(/(\d{4})/);
  if (!m) return "";
  const y = Number(m[1]) + 1;
  return `${y}–${String((y + 1) % 100).padStart(2, "0")}`;
};

const STAGES = [
  { id:"flagged",   label:"Flagged" },
  { id:"invited",   label:"Invited" },
  { id:"responded", label:"Responded" },
  { id:"scheduled", label:"Scheduled" },
  { id:"completed", label:"Completed" },
  { id:"decided",   label:"Decided" },
];

const JUDGES = 6;            // panel size
const MAX_SCORE = JUDGES * 5; // each judge scores /5 → 30 ceiling
/* The published Phase II maximum. Amounts above it are flagged, never
   rewritten: clamping every keystroke made the field impossible to edit —
   appending a digit to 25000 snapped it to 50000 and it stuck there. */
const MAX_AWARD = 50000;
const SEED_TEAMS = [
  { id:1, name:"NeuroWeave", blurb:"Adaptive EEG headband for focus training", callId:"regular", flaggedBy:["Judges","Program team"], score:26, stage:"scheduled", agreed:"yes", date:"Jul 4, 10:00", outcome:null },
  { id:2, name:"HydroSense", blurb:"Low-cost lead sensors for municipal water", callId:"regular", flaggedBy:["Judges"], score:22, stage:"responded", agreed:"yes", date:"", outcome:null },
  { id:3, name:"GridGuard", blurb:"Anomaly detection for grid SCADA networks", callId:"special-1", flaggedBy:["Judges","Program team"], score:27, stage:"completed", agreed:"yes", date:"Jul 2, 14:30", outcome:"select" },
  { id:4, name:"TerraCast", blurb:"Soil-carbon modelling for small farms", callId:"regular", flaggedBy:["Program team"], score:19, stage:"invited", agreed:"pending", date:"", outcome:null },
  { id:5, name:"PhishFence", blurb:"On-device phishing detection for SMBs", callId:"special-1", flaggedBy:["Judges"], score:21, stage:"flagged", agreed:"pending", date:"", outcome:null },
  { id:6, name:"MediMesh", blurb:"Mesh network for rural clinic devices", callId:"regular", flaggedBy:["Judges","Program team"], score:24, stage:"completed", agreed:"yes", date:"Jul 1, 11:00", outcome:"waitlist" },
  { id:7, name:"AeroPatch", blurb:"Drone-applied crop micro-treatments", callId:"regular", flaggedBy:["Judges"], score:16, stage:"responded", agreed:"declined", date:"", outcome:null },
  { id:8, name:"CipherVault", blurb:"Post-quantum key vault for IoT fleets", callId:"special-1", flaggedBy:["Judges","Program team"], score:27, stage:"scheduled", agreed:"yes", date:"Jul 5, 09:30", outcome:null },
];

const CLASSES = [
  { course: "ENGR 290 — Engineering Design", prof: "Dr. A. Khoury", date: "Feb 11", campus: "SGW", calls: ["regular", "special-1"], done: true },
  { course: "COMP 6231 — Distributed Systems", prof: "Dr. L. Tremblay", date: "Feb 18", campus: "SGW", calls: ["special-1"], done: true },
  { course: "MECH 393 — Capstone", prof: "Dr. R. Okafor", date: "Mar 3", campus: "Loyola", calls: ["regular"], done: false },
  { course: "INSE 6130 — OS Security", prof: "Dr. M. Debbabi", date: "Mar 6", campus: "SGW", calls: ["special-1"], done: false },
];

const PIZZA = [
  { title: "Pizza Q&A · Hall building", date: "Feb 13", time: "12:00", room: "H-820", reg: 42, done: true },
  { title: "Pizza Q&A · EV building", date: "Feb 27", time: "13:00", room: "EV-2.184", reg: 35, done: true },
  { title: "Pizza Q&A · Special call info", date: "Mar 5", time: "12:30", room: "EV-3.309", reg: 28, done: false },
];

/* configurable calls — each has its own topic + colour, which its teams carry.
   PALETTE is imported from ./lib/theme. */
const SEED_CALLS = [
  { id: "regular", name: "Regular", topic: "Open to all GCS student projects", accent: "#912338", open: "Mar 2", close: "May 8", subs: 34, fixed: true },
  { id: "special-1", name: "Special", topic: "Cybersecurity", accent: "#057D78", open: "Mar 2", close: "May 8", subs: 13 },
];

/* critical dates for the planning calendar */
const CRITICAL = [
  { m: "Sep", label: "Kickoff", date: "Sep 12" },
  { m: "Oct", label: "Homecoming", date: "Oct 17" },
  { m: "Feb", label: "Promo opens", date: "Feb 1" },
  { m: "Mar", label: "Calls open", date: "Mar 2" },
  { m: "Mar", label: "Demo Day", date: "Mar 27", key: true },
  { m: "May", label: "Calls close", date: "May 8" },
  { m: "Jun", label: "Selection", date: "Jun 1" },
];

/* Demo Day prep checklist — sourced from the program's process doc */
const DEMO_CHECKLIST = [
  { group: "Logistics", items: [
    ["Set Demo Day date (gauge cohort readiness)", "Program team"],
    ["Confirm Dr. Shihab's availability", "Anne-Marie"],
    ["Book the room", "Greg · Bookings"],
    ["Send room template to Facilities", "Program team"],
    ["Secure the Dean's presence", "Program team"],
    ["Book AV & setup", "Nikki"],
    ["Select & retain catering", "Program team"],
    ["Secure photographer", "Program team"],
  ]},
  { group: "Invitations", items: [
    ["Validate judges with Dr. Nik-Bakht", "Program team"],
    ["Send judge invitations & record confirmations", "Program team"],
    ["Send calendar hold to judges", "Program team"],
    ["Invite mentors", "Program team"],
    ["Invite VC firms (Anges QC, Axelys, Cycle Capital…)", "Program team"],
    ["Invite Luke Quin, Hala & advancement office", "Program team"],
    ["Share with Michelle, Samia, Rhonda → donors & prospects", "Advancement"],
    ["Ask Vincent to reach faculty & students", "Vincent"],
  ]},
  { group: "Content & rehearsals", items: [
    ["Create Eventbrite / Grenadine listing", "Christina S-G"],
    ["Get approval — Guillermo, then Dr. Shihab", "Guillermo"],
    ["Start 'Road to Demo Day' weekly rehearsals", "Program team"],
    ["Prepare 3 team-summary slides", "Program team"],
    ["Collect logos & descriptions from teams", "Program team"],
    ["Collect final presentations", "Program team"],
    ["Run the in-person Demo Day trial", "Program team"],
  ]},
  { group: "Week of Demo Day", items: [
    ["Print judges' names on the fancy paper", "Program team"],
    ["Send reminder to registration list", "Program team"],
  ]},
];

/* Road to Demo Day — rehearsal tracking for the cohort approaching its Demo Day */
const ROAD_TEAMS = [
  { team: "GoniVision", lastSeen: "Mar 2", runs: 3, status: "ready" },
  { team: "Ready Plan Go", lastSeen: "Mar 1", runs: 2, status: "progress" },
  { team: "Re:CON", lastSeen: "Feb 24", runs: 2, status: "progress" },
  { team: "Temperise", lastSeen: "Feb 20", runs: 1, status: "progress" },
  { team: "Smooth Detector", lastSeen: "—", runs: 0, status: "notstarted" },
];

/* Former-cohort success library — for promoting past teams' wins */
const COHORTS = [
  { c: "Cohort 1", year: "2022", teams: [
    { name: "Microlock", blurb: "Hand-hygiene scanner that audits handwashing to curb infection spread.", awards: ["Most Innovative"], phase2: false },
    { name: "Parklive", blurb: "Montreal parking app with pre-planned commutes and spot-finding.", awards: ["Audience"], phase2: false },
    { name: "Alvia", blurb: "Wildfire threat assessment via drones and mapping.", awards: ["Judges"], phase2: true, note: "Servicing a large industrial client" },
    { name: "OurPwr", blurb: "Wearable safety alert for people who feel under threat.", awards: ["Judges"], phase2: true, note: "Launching June 2026" },
    { name: "Xact", blurb: "ML-guided patient positioning for clearer X-rays.", awards: ["Most Innovative"], phase2: false },
    { name: "Yetti SRB", blurb: "Electric remote-controlled snow-removal robot.", awards: [], phase2: false },
  ]},
  { c: "Cohort 2", year: "Spring 2023", teams: [
    { name: "Nova Food", blurb: "Scan-your-receipt grocery app for financial, dietary and eco advice.", awards: [], phase2: false },
    { name: "BetterU", blurb: "Marketplace for trainers, coaches and nutritionists to find clients.", awards: [], phase2: false },
    { name: "InsightWear AI", blurb: "Assistive wearable using OCR + haptics to guide the visually impaired.", awards: ["Judges"], phase2: true },
    { name: "CapmAI", blurb: "Deep-learning add-on that classifies capsule-endoscopy images.", awards: ["Audience", "Most Innovative"], phase2: false },
  ]},
  { c: "Cohort 3", year: "May 2024", teams: [
    { name: "Lodavo", blurb: "Makes saving fun — save money to earn prize-draw tickets.", awards: [], phase2: false },
    { name: "QuoteNet", blurb: "AR + AI painting-estimate app for contractors.", awards: ["Public's Choice", "Judges"], phase2: true },
    { name: "Ploomba", blurb: "Autonomous agritech robots + AI analytics for farms.", awards: ["Judges"], phase2: true },
    { name: "Abraider", blurb: "First handheld device that braids afro-textured hair fast.", awards: ["Most Innovative"], phase2: false },
    { name: "HomeEatz", blurb: "Community platform connecting home cooks to local customers.", awards: [], phase2: false },
  ]},
  { c: "Cohort 4 & 5", year: "Fall 2024", teams: [
    { name: "JAMS", blurb: "AR music platform with AI feedback to keep beginner guitarists going.", awards: ["Judges"], phase2: true },
    { name: "Metabolight", blurb: "High-throughput screening + fermentation for sustainable chemicals.", awards: ["Most Innovative", "Judges"], phase2: true },
    { name: "Keaty", blurb: "Chatbot that helps students manage time and find campus resources.", awards: ["Judges"], phase2: true },
    { name: "Pryvnt", blurb: "External ankle brace worn outside the cleat for soccer & football.", awards: [], phase2: false },
    { name: "HireUp", blurb: "Tech recruitment via skills competitions for faster, unbiased hiring.", awards: [], phase2: false },
    { name: "Edge Star AI", blurb: "Autonomous eco-friendly lawn-care robot.", awards: ["Most Innovative"], phase2: false },
    { name: "Tangify", blurb: "Portable weight-monitoring for free-ranging beef cattle.", awards: [], phase2: false },
  ]},
  { c: "Cohort 6", year: "Jan 2026", teams: [
    { name: "Smooth Detector", blurb: "Multimodal fake-news detection API with uncertainty scoring.", awards: [], phase2: false },
    { name: "Temperise", blurb: "Patented biodegradable thermal battery — 1000 W, −50 to +60 °C.", awards: [], phase2: false },
    { name: "Ready Plan Go", blurb: "AI tax-automation back office for accounting firms.", awards: [], phase2: false, note: "Clients live in US & Canada" },
    { name: "Re:CON", blurb: "In-situ automated fiber placement — 87% faster composite cycles.", awards: [], phase2: false, note: "In pilot testing" },
    { name: "GoniVision", blurb: "Equipment-free AI computer-vision goniometer for range-of-motion.", awards: ["Public's Choice", "Judges"], phase2: false },
  ]},
];
const AWARD_COLOR = { "Judges": T.burgundy, "Most Innovative": T.gold, "Audience": T.turquoise, "Public's Choice": T.info };
const AWARDS = ["Judges", "Most Innovative", "Audience", "Public's Choice"];

const SESSIONS = [
  { date:"Sep 12", time:"16:00–17:00", place:"EV2.309", title:"Kickoff — rules, entrepreneurship, VC primer", who:"Pascal Dubois · Arman · Riccardo (D3)", kind:"milestone", done:true },
  { date:"Oct 3",  time:"16:00–18:00", place:"EV2.309", title:"Fundamentals of entrepreneurship", who:"Ehsan Derayati", kind:"talk", done:true },
  { date:"Oct 17", time:"16:00–18:00", place:"EV2.309", title:"Homecoming — alumni mixer", who:"Past cohorts", kind:"community", done:true },
  { date:"Nov 7",  time:"16:00–18:00", place:"EV2.309", title:"VC funding", who:"Riccardo (D3)", kind:"talk", done:false },
  { date:"Nov 21", time:"16:00–18:00", place:"EV2.309", title:"Storytelling", who:"Johanne Pelletier", kind:"talk", done:false },
  { date:"Dec 5",  time:"16:00–18:00", place:"EV2.309", title:"Monthly progress meetings", who:"Program team × teams", kind:"meeting", done:false },
  { date:"Jan 16", time:"16:00–18:00", place:"EV2.309", title:"Philosophy of entrepreneurship", who:"Pierre Chamberland", kind:"talk", done:false },
  { date:"Feb 6",  time:"16:00–18:00", place:"EV2.309", title:"From the field — Innovation Fund graduate", who:"Alumni guest", kind:"talk", done:false },
  { date:"Feb 20", time:"16:00–18:00", place:"EV2.309", title:"Intellectual property", who:"Denis Keseris", kind:"talk", done:false },
  { date:"Mar 6",  time:"16:00–18:00", place:"EV2.309", title:"Extra session (topic TBD)", who:"To be confirmed", kind:"talk", done:false },
  { date:"Mar 27", time:"TBD", place:"TBD", title:"Demo Day", who:"All teams", kind:"milestone", done:false },
];

const SEED_ALUMNI = [
  { team:"SolarSkin", year:"2023", contact:"founders@solarskin.io", status:"coming" },
  { team:"BioLume", year:"2023", contact:"hello@biolume.co", status:"coming" },
  { team:"RailSense", year:"2024", contact:"team@railsense.ca", status:"maybe" },
  { team:"VoltLoop", year:"2024", contact:"info@voltloop.dev", status:"coming" },
  { team:"AquaTrace", year:"2024", contact:"contact@aquatrace.io", status:"pending" },
  { team:"FormFit", year:"2025", contact:"crew@formfit.app", status:"no" },
  { team:"PavePrint", year:"2025", contact:"build@paveprint.co", status:"coming" },
];

/* ---------- airtable export parsing ---------- */
const pickCol = (headers, re) => headers.find((h) => re.test(String(h).toLowerCase().trim()));
export const mapAgreed = (v) => {
  const s = String(v).toLowerCase();
  if (/declin|reject|can.?t|^no\b|unavail/.test(s)) return "declined";
  if (/yes|agree|confirm|accept|attend|✓/.test(s)) return "yes";
  return "pending";
};
export const mapOutcome = (v) => {
  const s = String(v).toLowerCase().trim();
  if (!s) return null;
  if (/wait/.test(s)) return "waitlist";
  if (/reject|declin|not\s?select|cut|^no\b/.test(s)) return "reject";
  if (/select|accept|award|win|fund|advance/.test(s)) return "select";
  return null;
};
export const mapStage = (v, hasDate, outcome) => {
  const s = String(v).toLowerCase().trim();
  const hit = STAGES.find((st) => s.includes(st.id) || s.includes(st.label.toLowerCase()));
  if (hit) return hit.id;
  if (outcome) return "decided";
  if (hasDate) return "scheduled";
  return "flagged";
};
const splitList = (v) => String(v).split(/[;,/|]/).map((x) => x.trim()).filter(Boolean);

/**
 * Parse an Airtable/Excel export into pipeline teams.
 *
 * `callList` resolves the call column onto a real call id, so a themed call
 * lands in its own group rather than being flattened to "special".
 * `existing` lets a re-import keep a team's id when the name is unchanged,
 * which preserves the link from Team profiles and Demo Day results.
 */
export function rowsToTeams(rows, callList = [], existing = []) {
  const clean = (rows || []).filter((r) => r && Object.keys(r).length);
  if (!clean.length) return [];
  const priorId = new Map(
    (existing || [])
      .filter((t) => t && t.name)
      .map((t) => [String(t.name).trim().toLowerCase(), t.id])
  );
  const headers = Object.keys(clean[0]);
  const hName = pickCol(headers, /team|project|name|startup|venture/);
  if (!hName) return [];
  const hBlurb = pickCol(headers, /blurb|descr|summary|pitch|idea|one.?lin|tagline|about|problem|value|proposition|statement/);
  const hCohort = pickCol(headers, /cohort|call|track|stream|special|theme|stage.?type/);
  const hScore = pickCol(headers, /score|total|rating|eval|points|mark|average/);
  const hFlag = pickCol(headers, /flag|interview.?by|recommend|shortlist|requested|nominat|pick/);
  const hAgreed = pickCol(headers, /agreed|response|rsvp|confirm|accept|attending|reply/);
  const hDate = pickCol(headers, /date|scheduled|slot|when|^time/);
  const hOutcome = pickCol(headers, /outcome|decision|result|selected|verdict/);
  const hStage = pickCol(headers, /stage|pipeline|step|status|phase/);
  return clean
    .map((r, i) => {
      const name = String(r[hName] ?? "").trim();
      if (!name) return null;
      const rawScore = hScore ? String(r[hScore]).replace(/[^\d.]/g, "") : "";
      const score = rawScore ? Math.min(Math.round(parseFloat(rawScore)), MAX_SCORE) : null;
      const date = hDate ? String(r[hDate] ?? "").trim() : "";
      const outcome = hOutcome ? mapOutcome(r[hOutcome]) : null;
      const flags = hFlag ? splitList(r[hFlag]) : [];
      return {
        id: priorId.get(name.toLowerCase()) ?? i + 1,
        name,
        blurb: hBlurb ? String(r[hBlurb] ?? "").trim() : "",
        callId: hCohort ? matchCall(r[hCohort], callList) : legacyCallId("regular", callList),
        flaggedBy: flags.length ? flags : [],
        score: Number.isNaN(score) ? null : score,
        stage: mapStage(hStage ? r[hStage] : "", !!date, outcome),
        agreed: hAgreed ? mapAgreed(r[hAgreed]) : "pending",
        date,
        outcome,
      };
    })
    .filter(Boolean);
}

/* ---------- helpers ---------- */
const Pill = ({ bg, fg, children }) => (
  <span className="pill" style={{ background: bg, color: fg }}>{children}</span>
);
/**
 * A dollar amount, to the cent. What is typed stays on screen exactly as
 * typed while the box has focus — "12." and "12.5" are steps on the way to
 * "12.50", and must not be snapped back — while the number underneath is
 * saved on every keystroke. Leaving the box tidies it: 12.5 shows as 12.50.
 */
function MoneyInput({ value, onChange, placeholder, w, title, ariaLabel }) {
  const [draft, setDraft] = useState(null);
  const shown = (() => {
    if (value === "" || value == null) return "";
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    return Number.isInteger(n) ? String(n) : cents(n).toFixed(2);
  })();
  return (
    <input
      value={draft ?? shown}
      inputMode="decimal"
      onChange={(e) => { setDraft(e.target.value); onChange(parseMoney(e.target.value)); }}
      onBlur={() => setDraft(null)}
      placeholder={placeholder}
      title={title}
      aria-label={ariaLabel || placeholder}
      className="einput mono"
      style={{ width: w || "100%" }}
    />
  );
}

const EInput = ({ value, onChange, placeholder, w, mono, align, title, ariaLabel }) => (
  <input
    value={value ?? ""}
    onChange={(e) => onChange(e.target.value)}
    placeholder={placeholder}
    title={title}
    aria-label={ariaLabel || placeholder}
    className={"einput" + (mono ? " mono" : "")}
    style={{ width: w || "100%", textAlign: align || "left" }}
  />
);

/**
 * Panel scoring for one record.
 *
 * Shows the total, and opens into one box per judge. Entering a breakdown
 * makes the total derived and read-only, so the two can never disagree; a
 * record that only has the old single figure keeps it until someone opens
 * the panel and enters the parts.
 */
function ScorePanel({ rec, panel, onChange, label }) {
  const [open, setOpen] = useState(false);
  const parts = judgeScores(rec, panel);
  const breakdown = hasBreakdown(rec);
  const total = totalScore(rec, panel);
  const max = panel * JUDGE_MAX;
  const inCount = judgesIn(rec, panel);

  const setPart = (i, raw) => {
    const digits = raw.replace(/[^\d]/g, "").slice(0, 1);
    const next = [...parts];
    next[i] = digits === "" ? "" : Math.min(Number(digits), JUDGE_MAX);
    onChange({ scores: next.map((v) => (v === "" ? null : v)) });
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
        {breakdown ? (
          <span className="scorebox" title={`Sum of ${inCount} of ${panel} judges`}
            style={{ display: "inline-grid", placeItems: "center", fontWeight: 600 }}>{total}</span>
        ) : (
          <input className="scorebox" aria-label={label} value={rec.score ?? ""} placeholder="—"
            onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, "").slice(0, 2); onChange({ score: v === "" ? "" : Math.min(Number(v), max) }); }} />
        )}
        <button className="mini" onClick={() => setOpen((o) => !o)}
          title={breakdown ? "Per-judge scores" : "Enter each judge's score instead of one total"}
          style={breakdown ? { borderColor: accentless(inCount, panel), color: accentless(inCount, panel) } : undefined}>
          {breakdown ? `${inCount}/${panel} judges` : "By judge"}
        </button>
      </div>
      {open && (
        <div style={{ display: "flex", gap: 4, marginTop: 7, flexWrap: "wrap", alignItems: "center" }}>
          {parts.map((v, i) => (
            <input key={i} className="scorebox" value={v} placeholder="–"
              aria-label={`Judge ${i + 1} score out of ${JUDGE_MAX}`}
              title={`Judge ${i + 1} · out of ${JUDGE_MAX}`}
              onChange={(e) => setPart(i, e.target.value)}
              style={{ width: 34, padding: "4px 2px" }} />
          ))}
          <span className="mono" style={{ fontSize: 10.5, color: T.muted, marginLeft: 4 }}>
            /{JUDGE_MAX} each · {total ?? 0}/{max}
          </span>
          {breakdown && (
            <button className="mini" title="Clear the breakdown and go back to one typed total"
              onClick={() => { onChange({ scores: [] }); setOpen(false); }}>Clear</button>
          )}
        </div>
      )}
    </div>
  );
}
/* Amber until every judge is in, green once the panel is complete. */
const accentless = (inCount, panel) => (inCount >= panel ? T.ok : T.warnInk);

/**
 * A list of document links.
 *
 * The agreement, the budget sheet, the pitch deck all live in Drive; the app
 * only needs to point at them. Anything that is not http(s) after
 * normalisation is held as text and never rendered as a live link.
 */
function LinkList({ links, onChange, addLabel = "Link", placeholder = "Paste a Drive or SharePoint link" }) {
  const list = links || [];
  const set = (i, patch) => onChange(list.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <>
      {list.map((l, i) => {
        const href = safeUrl(l.url);
        return (
          <div key={l.id || i} style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 6 }}>
            <EInput value={l.label} onChange={(v) => set(i, { label: v })} placeholder="What it is" w="38%" ariaLabel="Link label" />
            <EInput value={l.url} onChange={(v) => set(i, { url: v })} placeholder={placeholder} ariaLabel="Link address" />
            {href ? (
              <a href={href} target="_blank" rel="noopener noreferrer" className="mini"
                 title={href} style={{ textDecoration: "none", whiteSpace: "nowrap", flex: "0 0 auto" }}>
                <ExternalLink size={11} style={{ verticalAlign: -1, marginRight: 4 }} />{linkHost(l.url) || "Open"}
              </a>
            ) : (
              <span className="mini" style={{ flex: "0 0 auto", opacity: l.url ? 1 : 0.5, borderStyle: "dashed" }}
                    title={l.url ? "Not a web address — nothing to open" : "No address yet"}>
                {l.url ? "Not a link" : "Empty"}
              </span>
            )}
            <IconBtn title="Remove link" onClick={() => onChange(list.filter((_, j) => j !== i))}><Trash2 size={13} /></IconBtn>
          </div>
        );
      })}
      <button className="mini" style={{ marginTop: 8 }} onClick={() => onChange([...list, { id: uid(), label: "", url: "" }])}>
        <Plus size={11} style={{ verticalAlign: -1, marginRight: 3 }} />{addLabel}
      </button>
    </>
  );
}

/**
 * A team's documents, for either phase.
 *
 * The budget and the calendar of activities have named slots, each saying
 * plainly whether it is on file and when it last changed; everything else goes
 * in the free list beneath. The record carries `docs.{budget,calendar}` and
 * `links`, so Phase I profiles and Phase II teams share one shape.
 */
function TeamDocs({ rec, onChange, bare }) {
  const docs = rec.docs || {};
  const sum = docsSummary(rec);
  const setDoc = (key, url) => {
    const prev = docs[key] || {};
    // Stamp the date only when the address really changes to something openable.
    const changed = (prev.url || "") !== url;
    onChange({ docs: { ...docs, [key]: { url, at: changed && safeUrl(url) ? todayISO() : prev.at || "" } } });
  };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 2, marginTop: bare ? -4 : 0 }}>
        {bare ? <span /> : <span className="eyebrow">Documents</span>}
        <span className="mono" style={{ fontSize: 10.5, color: sum.onFile === sum.total ? T.ok : T.warnInk }}
          title={sum.missing.length ? `Missing: ${sum.missing.join(", ")}` : "Budget and calendar both on file"}>
          {sum.onFile}/{sum.total} required on file
        </span>
      </div>
      {REQUIRED_DOCS.map((d) => {
        const doc = docs[d.key] || {};
        const href = safeUrl(doc.url);
        return (
          <div key={d.key} className="docslot" style={{ borderColor: href ? T.hairline : T.warn, background: href ? T.surface : T.warnTint }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
              <span style={{ width: 7, height: 7, borderRadius: 999, flex: "0 0 7px", background: href ? T.ok : T.warn }} />
              <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap" }}>{d.label}</span>
              <span className="mono" style={{ fontSize: 10.5, color: href ? T.muted : T.warnInk, marginLeft: "auto", whiteSpace: "nowrap" }}>
                {href ? (doc.at ? `updated ${fmtDate(doc.at)}` : "on file") : doc.url ? "not a web address" : "missing"}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 5 }}>
              <EInput value={doc.url} onChange={(v) => setDoc(d.key, v)}
                placeholder="Paste the Drive or SharePoint link" ariaLabel={`${d.label} link`} />
              {href && (
                <a href={href} target="_blank" rel="noopener noreferrer" className="mini" title={href}
                  style={{ textDecoration: "none", whiteSpace: "nowrap", flex: "0 0 auto", display: "inline-flex", alignItems: "center" }}>
                  <ExternalLink size={11} style={{ marginRight: 4 }} />Open
                </a>
              )}
            </div>
          </div>
        );
      })}
      <div className="eyebrow" style={{ margin: "10px 0 0", fontSize: 10 }}>Other documents</div>
      <LinkList links={rec.links} onChange={(links) => onChange({ links })}
        addLabel="Document" placeholder="Agreement, deck, report…" />
    </div>
  );
}

/* Icon-only control. Every one carries a label so the screen is navigable
   without sight of the glyph. */
const IconBtn = ({ onClick, title, children, color, disabled, style }) => (
  <button
    onClick={onClick}
    title={title}
    aria-label={title}
    disabled={disabled}
    className="iconbtn"
    style={{
      color: color || T.muted,
      opacity: disabled ? 0.3 : 1, cursor: disabled ? "default" : "pointer", ...style,
    }}
  >
    {children}
  </button>
);

/* ---------- annual wheel (signature element) ---------- */

const FLAT_CHECK = DEMO_CHECKLIST.flatMap((g, gi) =>
  g.items.map((it, ii) => ({ id: `${gi}-${ii}`, group: g.group, label: it[0], owner: it[1] }))
);
const uid = () =>
  (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

/**
 * Stamp a stable id onto every row of a list section that lacks one.
 *
 * React keys must be stable. Keying an editable row by its array index means
 * that deleting row 2 makes React reuse row 3's DOM node for row 2 — which
 * moves the caret and swaps the value under the user's cursor mid-edit. Rows
 * saved before ids existed are stamped once, lazily, and the write is a
 * one-time convergence per section.
 */
function useStableIds(list, setList, key = "rid") {
  useEffect(() => {
    const needs = (x) => x && typeof x === "object" && !x[key];
    if (Array.isArray(list) && list.some(needs)) {
      setList((l) => l.map((x) => (needs(x) ? { ...x, [key]: uid() } : x)));
    }
    // `setList` is recreated each render; the guard above makes re-runs no-ops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
}

/* ---------- events: each cycle carries its own set of event checklists,
   cloned from these templates. Kickoff includes the August onboarding steps. */
const KICKOFF_TEMPLATE = [
  ["Logistics", "Set kickoff date & book the room", "Georgia"],
  ["Logistics", "Send calendar invites to all teams", "Program team"],
  ["Logistics", "AV check in the room", "Program team"],
  ["Logistics", "Order pizza / catering", "Georgia"],
  ["Cohort onboarding", "Collect signed participation agreements", "Pascal"],
  ["Cohort onboarding", "Confirm Financial Services accounts opened per team", "Georgia"],
  ["Cohort onboarding", "Collect team logos & one-liners", "Program team"],
  ["Cohort onboarding", "Add teams to the cohort mailing list", "Program team"],
  ["Content", "Update the rules presentation", "Pascal"],
  ["Content", "Confirm Arman — entrepreneurship talk", "Pascal"],
  ["Content", "Confirm Riccardo (D3) — 15 minutes", "Pascal"],
];
const HOMECOMING_TEMPLATE = [
  ["Logistics", "Set the date & book the venue", "Georgia"],
  ["Logistics", "Catering", "Georgia"],
  ["Logistics", "Name tags", "Georgia"],
  ["Logistics", "Photographer", "Program team"],
  ["Invitations", "Build the alumni invite list from the Cohorts library", "Program team"],
  ["Invitations", "Send invitations", "Program team"],
  ["Invitations", "Track RSVPs in the Cohorts tab", "Program team"],
  ["On the night", "Plan the mixer / intro activity", "Program team"],
  ["After", "Send thank-yous", "Pascal"],
  ["After", "Update traction notes from conversations", "Pascal"],
];
const DEFAULT_EVENTS = () => ([
  { id: "ev-kickoff", key: "kickoff", name: "Kickoff", date: "Sep",
    items: KICKOFF_TEMPLATE.map((t, i) => ({ id: `ko-${i}`, group: t[0], label: t[1], owner: t[2], done: false })) },
  { id: "ev-homecoming", key: "homecoming", name: "Homecoming", date: "Oct",
    items: HOMECOMING_TEMPLATE.map((t, i) => ({ id: `hc-${i}`, group: t[0], label: t[1], owner: t[2], done: false })) },
  { id: "ev-demoday", key: "demoday", name: "Demo Day", date: "end Mar",
    items: FLAT_CHECK.map((i) => ({ id: `dd-${i.id}`, group: i.group, label: i.label, owner: i.owner, done: false })) },
]);
const EV_SEED = DEFAULT_EVENTS();

/* ---------- knowledge base: internal team answer sheet (global scope).
   Seeded only from the kickoff deck + locked program decisions; anything I
   could not source is marked draft:true for Pascal to confirm — no invented
   policy. */
const KB_SEED = [
  { id: "kb-r1", category: "rules", draft: false, title: "Mission",
    body: "The GCS Innovation Fund supports innovative student-led projects with strong commercialization potential. It provides financial and mentoring support and grows the school's innovation success stories." },
  { id: "kb-r2", category: "rules", draft: false, title: "Who can apply",
    body: "Student-led projects from the Gina Cody School of Engineering and Computer Science. Each year there are two parallel calls: the Regular call, open to all GCS student projects, and a themed Special call (the topic changes each cycle)." },
  { id: "kb-r3", category: "rules", draft: false, title: "The two phases",
    body: "Phase I — Seed program: the cohort year, September to March. Technology and market development, expert mentorship, the presentation series, monthly check-ins, and preparation for Demo Day.\n\nPhase II — Maturation: awarded after the Demo Day pitch to a panel of expert judges. Selected projects receive up to $50,000 per year to build a prototype, find product–market fit, and secure initial clients and funding.\n\nImportant vocabulary: being Selected at the June–July selection admits a team into the cohort. Funding is decided later, at Demo Day." },
  { id: "kb-r4", category: "rules", draft: false, title: "Eligible expenses",
    body: "Financial Services opens an account per funded project. Eligible categories: hiring individuals, materials & supplies, small equipment, software, and procurement of goods/services. (Not exhaustive — confirm specifics with Financial Services.)" },
  { id: "kb-r5", category: "rules", draft: false, title: "The annual calendar",
    body: "February–March: promo season (class visits, Pizza Q&As).\nMarch: Regular + Special calls open.\nEarly May: calls close.\nJune–July: selection — evaluation (6 judges scoring /5, total /30), interviews, decisions.\nAugust: onboarding.\nSeptember: kickoff.\nOctober: Homecoming.\nEnd of March: Demo Day, followed by Phase II funding decisions." },
  { id: "kb-f1", category: "faq", draft: false, title: "How much funding can a team receive?",
    body: "Up to $50,000 per year, in Phase II, awarded after the Demo Day pitch. The Seed year itself centers on mentorship, programming, and development support." },
  { id: "kb-f2", category: "faq", draft: false, title: "When are applications due?",
    body: "Calls open in March and close in early May. Exact dates are set per cycle — check the current calls on the dashboard or the program page." },
  { id: "kb-f3", category: "faq", draft: true, title: "Can a team apply to both the Regular and Special calls?",
    body: "⚠ Draft — confirm the policy before quoting. Suggested answer: apply to the call that best fits the project; a Special-call project is by definition also within the Regular call's scope, so pick one." },
  { id: "kb-f4", category: "faq", draft: true, title: "Who owns the IP?",
    body: "⚠ Draft — confirm with Denis Keseris / the IP office before quoting. Concordia's IP policy applies; the program itself does not take equity or IP." },
  { id: "kb-f5", category: "faq", draft: true, title: "Is there a team size limit?",
    body: "⚠ Draft — confirm. No limit has been documented; the practical guidance has been a core team that can present and execute." },
  { id: "kb-f6", category: "faq", draft: false, title: "What happens if we're not selected?",
    body: "Teams can reapply in a future cycle, and waitlisted teams are contacted when the next calls open. Feedback is available on request." },
  { id: "kb-t1", category: "templates", draft: true, title: "Interview invitation (email)",
    body: "Subject: GCS Innovation Fund — interview invitation\n\nHi [team name],\n\nThank you for your application to the GCS Innovation Fund. The evaluation committee would like to invite you to a short interview about your project.\n\nCould you share your availability during [date range]? Interviews run about [20] minutes, [on campus / online].\n\nBest,\n[Name]\nResearch & Innovation, Gina Cody School" },
  { id: "kb-t2", category: "templates", draft: true, title: "Acceptance (email)",
    body: "Subject: Welcome to the GCS Innovation Fund\n\nHi [team name],\n\nCongratulations — your project has been selected for this year's cohort! The program runs September to March, ending at Demo Day.\n\nNext steps: [participation agreement] · [kickoff date & location] · [what to prepare].\n\nWe're glad to have you.\n[Name]" },
  { id: "kb-t3", category: "templates", draft: true, title: "Not selected, with feedback offer (email)",
    body: "Subject: GCS Innovation Fund — your application\n\nHi [team name],\n\nThank you for applying. This cycle was competitive and your project was not selected. We'd be glad to share the committee's feedback if useful — just reply to this email.\n\nCalls reopen in March, and we hope you'll consider applying again.\n\nBest,\n[Name]" },
  { id: "kb-t4", category: "templates", draft: true, title: "Waitlist (email)",
    body: "Subject: GCS Innovation Fund — waitlist\n\nHi [team name],\n\nYour project has been placed on this cycle's waitlist. If a spot opens before kickoff, we'll contact you right away — and when the next calls open we'll reach out directly.\n\nBest,\n[Name]" },
  { id: "kb-t5", category: "templates", draft: true, title: "Homecoming invitation (email)",
    body: "Subject: Homecoming — come meet the new cohort\n\nHi [name],\n\nEach October we bring past Innovation Fund teams back to meet the incoming cohort. This year: [date, time, place]. Food's on us.\n\nCan we count you in? [RSVP link]\n\n[Name]" },
];

/* ---------- phase 2: funded teams tracked across cohorts (global scope).
   Each carries the Maturation-year award, a payment ledger, and a meetings log.
   Seeded from the known Cohort 6 & 7 winners; amounts are the awards, paid
   records start empty for Pascal to fill as disbursements happen. */
const PHASE2_SEED = [
  { id: "p2-recon", team: "Re:CON", cohort: "Cohort 6", awarded: 25000, status: "active",
    note: "Most Innovative — automated fiber placement", payments: [], meetings: [] },
  { id: "p2-goni", team: "GoniVision", cohort: "Cohort 6", awarded: 25000, status: "active",
    note: "Public's Choice + Judges' — AI goniometry", payments: [], meetings: [] },
  { id: "p2-misc", team: "MiSC Robotics", cohort: "Cohort 7", awarded: 20000, status: "active",
    note: "Most Innovative + Judges' — affordable lab robots", payments: [], meetings: [] },
  { id: "p2-aegis", team: "AEGIS", cohort: "Cohort 7", awarded: 20000, status: "active",
    note: "Public's Choice + Judges' — cybersecurity training", payments: [], meetings: [] },
  { id: "p2-harv", team: "Har-V", cohort: "Cohort 7", awarded: 20000, status: "active",
    note: "Judges' — manufacturing knowledge memory", payments: [], meetings: [] },
];

/* ============================================================ */
export default function App() {
  const [view, setView] = useState("dashboard");

  /* ---- cycles: registry is global; everything operational is keyed by the viewed cycle ---- */
  const [cycles, setCycles, saveCycles] = useCloudSection("cycles", SEED_CYCLES, "global");
  const saveState = useSaveStatus();
  /* True until every section has had its first answer from storage (and again
     while a cycle switch reloads them). */
  const booting = saveState.loading > 0;
  const sideRef = useRef(null);
  const [sideH, setSideH] = useState(0);
  useEffect(() => {
    const el = sideRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setSideH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [utilOpen, setUtilOpen] = useState(false);
  /* Your own account: who is signed in, and a way to change the password
     without going through an email (which the default mailer may never send). */
  const [pwOpen, setPwOpen] = useState(false);
  const [myEmail, setMyEmail] = useState("");
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setMyEmail((data.session && data.session.user && data.session.user.email) || ""));
  }, []);
  const activeCycle = cycles.find((c) => c.status === "active") || cycles[0] || SEED_CYCLES[0];
  const [viewCycleId, setViewCycleId] = useState(null); // null = follow the active cycle
  const cycleId = viewCycleId ?? activeCycle.id;
  const viewedCycle = cycles.find((c) => c.id === cycleId) || activeCycle;
  const isPastView = cycleId !== activeCycle.id;
  const [cyOpen, setCyOpen] = useState(false);
  const [newCyLabel, setNewCyLabel] = useState("");

  const [callList, setCallList] = useCloudSection("calls", SEED_CALLS, cycleId);
  const [draft, setDraft] = useState({ open: false, name: "", topic: "", accent: PALETTE[1].hex });
  const [sessions, setSessions] = useCloudSection("sessions", SESSIONS, cycleId);
  const [psDraft, setPsDraft] = useState({ date: "", title: "", who: "" });
  const [progTab, setProgTab] = useState("sessions");
  const [teams, setTeams] = useCloudSection("teams", SEED_TEAMS, cycleId);
  const [callFilter, setCallFilter] = useState("all");   // Selection: which call's teams to show
  const [teamQuery, setTeamQuery] = useState("");        // Selection: free-text search
  const [teamsTab, setTeamsTab] = useState("profiles");  // Teams: profiles | deliverables | contacts
  const [profileCallFilter, setProfileCallFilter] = useState("all"); // Teams: which call's teams to show
  const [archive, setArchive] = useState(null);          // Contacts: past cycles' profiles, loaded on demand
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [alumni, setAlumni] = useCloudSection("alumni", SEED_ALUMNI, "global");
  const [selTab, setSelTab] = useState("list");
  const [dragId, setDragId] = useState(null);
  const [importedName, setImportedName] = useState(null);
  const [importError, setImportError] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [classes, setClasses] = useCloudSection("classes", CLASSES, cycleId);
  const [pizza, setPizza] = useCloudSection("pizza", PIZZA, cycleId);
  const [evList, setEvList, saveEvList] = useCloudSection("eventChecklists", EV_SEED, cycleId);
  const [activeEvId, setActiveEvId] = useState(null);
  const [results, setResults] = useCloudSection("results", [], cycleId);
  const [profiles, setProfiles] = useCloudSection("teamProfiles", [], cycleId);
  const [activeProfileId, setActiveProfileId] = useState(null);
  const [kb, setKb] = useCloudSection("kb", KB_SEED, "global");
  const [phase2, setPhase2] = useCloudSection("phase2Teams", PHASE2_SEED, "global");
  const [activeP2Id, setActiveP2Id] = useState(null);
  const [p2Tab, setP2Tab] = useState("profiles");           // Phase II: profiles | deliverables | contacts
  const [p2CohortFilter, setP2CohortFilter] = useState("all");
  const [trackerItems, setTrackerItems] = useCloudSection("trackerItems", P1_TRACK_SEED, cycleId);
  const [p2TrackerItems, setP2TrackerItems] = useCloudSection("p2TrackerItems", P2_TRACK_SEED, "global");
  const [kbTab, setKbTab] = useState("rules");
  const [kbQuery, setKbQuery] = useState("");
  const [copiedId, setCopiedId] = useState(null);
  const [road, setRoad] = useCloudSection("road", ROAD_TEAMS, cycleId);
  const [events, setEvents] = useCloudSection("events", CRITICAL, cycleId);
  const [evDraft, setEvDraft] = useState({ open: false, m: "Sep", label: "", color: PALETTE[2].hex });
  const [cohortsTab, setCohortsTab] = useState("success");
  const [cohortFilter, setCohortFilter] = useState("all");
  const [query, setQuery] = useState("");
  /* The app used to recolour itself from a Regular | Special switcher in the
     top bar. It sat where a filter would sit, read like one, and filtered
     nothing. Each team now carries its own call's colour, so the chrome keeps
     one steady accent: the Regular call's. */
  const accentObj = callList.find((c) => c.id === "regular") || callList[0];
  const accent = accentObj ? accentObj.accent : T.burgundy;

  /* Deliverables: derived once and reused by the dashboard, the nav badge and
     the Teams screen, so every surface agrees on what is outstanding. */
  const deliverables = useMemo(() => deliverableSummary(profiles), [profiles]);

  /* Deleting a filled-in row has no undo and the trash icon sits right next
     to the fields, so anything carrying data asks first. Blank rows — the
     usual case, an "Add" clicked by mistake — are removed without a prompt. */
  const confirmDelete = async (label, hasContent) => {
    if (!hasContent) return true;
    return ui.confirm("This can't be undone.", { title: `Delete ${label}?`, confirmLabel: "Delete", danger: true });
  };

  const upd = (id, patch) => setTeams((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const cycleAgreed = (t) => {
    const order = ["pending", "yes", "declined"];
    upd(t.id, { agreed: order[(order.indexOf(t.agreed) + 1) % 3] });
  };
  // kanban: move a team to a stage, optionally inserting before another card (for ordering)
  const moveTeam = (id, targetStage, beforeId) => {
    setTeams((ts) => {
      const moving = ts.find((t) => t.id === id);
      if (!moving) return ts;
      const without = ts.filter((t) => t.id !== id);
      const updated = { ...moving, stage: targetStage };
      if (beforeId) {
        const idx = without.findIndex((t) => t.id === beforeId);
        if (idx >= 0) return [...without.slice(0, idx), updated, ...without.slice(idx)];
      }
      return [...without, updated];
    });
  };

  const ingest = async (rows, fname) => {
    let parsed;
    try {
      parsed = rowsToTeams(rows, callList, teams);
    } catch {
      setImportError("That file couldn't be read. Try re-exporting from Airtable as CSV or XLSX.");
      return;
    }
    if (!parsed.length) {
      setImportError("Couldn't find a team or project column. Check the export's column headers and try again.");
      return;
    }
    if (teams.length && !(await ui.confirm(
      `Replace the current ${teams.length} team${teams.length === 1 ? "" : "s"} with ${parsed.length} from this file?`,
      { title: "Replace the pipeline", confirmLabel: "Replace", danger: true }
    ))) return;
    setTeams(parsed);
    setImportedName(fname);
    setImportError(null);
    setSelTab("list");
    ui.toast(`Loaded ${parsed.length} team${parsed.length === 1 ? "" : "s"} from ${fname}.`);
  };
  const onFile = (file) => {
    if (!file) return;
    const ext = file.name.split(".").pop().toLowerCase();
    const reader = new FileReader();
    if (ext === "csv") {
      reader.onload = (e) => {
        const res = Papa.parse(e.target.result, { header: true, skipEmptyLines: true });
        ingest(res.data, file.name);
      };
      reader.onerror = () => setImportError("Couldn't read that file.");
      reader.readAsText(file);
    } else if (ext === "xlsx" || ext === "xls") {
      reader.onload = (e) => {
        try {
          const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
          const ws = wb.Sheets[wb.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
          ingest(rows, file.name);
        } catch (err) {
          setImportError("Couldn't read that spreadsheet. Make sure the first sheet has a header row.");
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      setImportError("Use a .csv, .xlsx, or .xls file.");
    }
  };
  const resetData = async () => {
    if (!(await ui.confirm("This replaces the current list with the sample teams.", { title: "Reset to sample data", confirmLabel: "Reset", danger: true }))) return;
    setTeams(SEED_TEAMS);
    setImportedName(null);
    setImportError(null);
  };

  /* ---- cycle rollover: create the next cycle, seed fresh templates, keep history browsable ---- */
  const startNewCycle = async () => {
    const label = (newCyLabel.trim() || nextCycleLabel(activeCycle.label)).trim();
    if (!label) return;
    const id = label.replace(/\s+/g, "").replace(/–/g, "-");
    if (cycles.some((c) => c.id === id)) { await ui.alert(`Cycle ${label} already exists.`); return; }
    if (!(await ui.confirm(
      `${activeCycle.label} becomes browsable history, and ${label} starts with fresh templates.`,
      { title: `Start cycle ${label}?`, confirmLabel: "Start cycle" }
    ))) return;
    const templates = {
      teams: [], classes: [], pizza: [], road: [], results: [], teamProfiles: [],
      attendance: {},
      sessions: SESSIONS.map((s) => ({ ...s, sid: uid(), done: false })),
      eventChecklists: DEFAULT_EVENTS(),
      events: CRITICAL,
      calls: callList.map((c) => ({ ...c, subs: 0 })),
    };
    // Seed every section in ONE request, then commit the registry with a
    // direct (non-debounced) write. Order matters: if the seed fails we stop
    // before the registry changes, so a half-made cycle is never announced.
    const rows = Object.entries(templates).map(([section, data]) => ({ cycle: id, section, data }));
    if (!(await writeRows(rows))) {
      await ui.alert("Couldn't create the cycle — nothing was changed. Check your connection and try again.");
      return;
    }
    const nextRegistry = [
      ...cycles.map((c) => (c.status === "active" ? { ...c, status: "past" } : c)),
      { id, label, status: "active" },
    ];
    if (!(await saveCycles(nextRegistry))) {
      await ui.alert("The new cycle's data was saved but the switch didn't commit. Reload and try again.");
      return;
    }
    setViewCycleId(null);
    setCyOpen(false);
    setNewCyLabel("");
  };

  const renameCycle = async (c) => {
    const label = ((await ui.prompt("What should this cycle be called?", c.label, { title: "Rename cycle" })) || "").trim();
    if (!label || label === c.label) return;
    await saveCycles(cycles.map((x) => (x.id === c.id ? { ...x, label } : x)));
  };

  const deleteCycle = async (c) => {
    if (c.id === activeCycle.id) { await ui.alert("The active cycle can't be deleted. Start or switch to another cycle first."); return; }
    if (!(await ui.confirm(
      `Everything stored in ${c.label} goes with it. This cannot be undone — take a Backup first.`,
      { title: `Delete ${c.label}?`, confirmLabel: "Delete", danger: true }
    ))) return;
    if (!(await saveCycles(cycles.filter((x) => x.id !== c.id)))) {
      await ui.alert("Couldn't update the cycle list — nothing was deleted.");
      return;
    }
    if (!(await deleteCycleData(c.id))) {
      await ui.alert(`${c.label} was removed from the list, but its stored data could not be deleted. It will be cleaned up next time you delete the cycle.`);
    }
    if (viewCycleId === c.id) setViewCycleId(null);
  };

  /* ---- backup: one JSON of everything; restore overwrites everything ---- */
  const exportAll = async () => {
    if (!supabase) { await ui.alert("Connect the database to export."); return; }
    const { data, error } = await supabase.from("app_state").select("cycle,section,data,updated_at");
    if (error) { await ui.alert("Export failed: " + error.message); return; }
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), rows: data || [] }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `innovation-fund-manager-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importAllFile = (file) => {
    if (!file) return;
    if (!supabase) { ui.alert("Connect the database to restore."); return; }
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const parsed = JSON.parse(e.target.result);
        const rows = parsed && Array.isArray(parsed.rows) ? parsed.rows : null;
        if (!rows || !rows.length) { await ui.alert("That doesn't look like a dashboard backup file."); return; }
        // Validate before touching anything: known sections must be arrays,
        // and every row needs a cycle + section. Unknown sections are allowed
        // through so older/newer backups stay restorable.
        const problems = [];
        rows.forEach((r, i) => {
          if (!r || typeof r.cycle !== "string" || typeof r.section !== "string") {
            problems.push(`row ${i + 1}: missing cycle or section`);
          } else if (ARRAY_SECTIONS.has(r.section) && !Array.isArray(r.data)) {
            problems.push(`${r.section} (${r.cycle}): expected a list`);
          }
        });
        if (problems.length) {
          await ui.alert(
            `${problems.slice(0, 5).join("\n")}${problems.length > 5 ? `\n…and ${problems.length - 5} more` : ""}`,
            { title: "This backup looks damaged — nothing was changed" }
          );
          return;
        }
        if (!(await ui.confirm(
          `This overwrites ALL current data (${rows.length} sections) with the backup from ${parsed.exportedAt || "an unknown date"}.`,
          { title: "Restore backup", confirmLabel: "Overwrite everything", danger: true }
        ))) return;
        const ok = await writeRows(rows.map((r) => ({ cycle: r.cycle, section: r.section, data: r.data })));
        if (!ok) { await ui.alert("Restore failed — your current data is unchanged."); return; }
        await ui.alert("Backup restored. The page will reload now.");
        window.location.reload();
      } catch {
        await ui.alert("Couldn't read that file — is it a backup exported from this app?");
      }
    };
    reader.readAsText(file);
  };
  /* ---- events: per-event checklist handlers ---- */
  const activeEv = evList.find((e) => e.id === activeEvId) || evList[0] || null;
  const updEvent = (evId, patch) => setEvList((l) => l.map((e) => (e.id === evId ? { ...e, ...patch } : e)));
  const updEvItems = (evId, fn) => setEvList((l) => l.map((e) => (e.id === evId ? { ...e, items: fn(e.items) } : e)));
  const toggleEvItem = (evId, itemId) => updEvItems(evId, (its) => its.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)));
  const updEvItem = (evId, itemId, patch) => updEvItems(evId, (its) => its.map((i) => (i.id === itemId ? { ...i, ...patch } : i)));
  const rmEvItem = async (evId, itemId) => {
    const it = (evList.find((e) => e.id === evId)?.items || []).find((x) => x.id === itemId) || {};
    if (!(await confirmDelete(it.label ? `“${it.label}”` : "this step", !!(it.label || it.owner)))) return;
    updEvItems(evId, (its) => its.filter((i) => i.id !== itemId));
  };
  const addEvItem = (evId, group) => updEvItems(evId, (its) => [...its, { id: uid(), group, label: "", owner: "", done: false }]);
  const addEvGroup = async (evId) => {
    const g = ((await ui.prompt("Name the new group", "", { title: "Add a group", placeholder: "e.g. Invitations" })) || "").trim();
    if (g) addEvItem(evId, g);
  };
  const addEvent = async () => {
    const n = ((await ui.prompt("Name the event", "", { title: "Add an event", placeholder: "e.g. Investor night" })) || "").trim();
    if (!n) return;
    const ev = { id: uid(), name: n, date: "", items: [{ id: uid(), group: "General", label: "", owner: "", done: false }] };
    setEvList((l) => [...l, ev]);
    setActiveEvId(ev.id);
  };
  const rmEvent = async (evId) => {
    const ev = evList.find((e) => e.id === evId);
    if (!ev) return;
    if (!(await ui.confirm(`Its ${ev.items.length} step${ev.items.length === 1 ? "" : "s"} go with it.`,
      { title: `Remove "${ev.name}"?`, confirmLabel: "Remove", danger: true }))) return;
    setEvList((l) => l.filter((e) => e.id !== evId));
    if (activeEvId === evId) setActiveEvId(null);
  };
  /* One-time per cycle: absorb the legacy flat Demo Day checklist (with its
     user edits and progress) into the Events system, preserving everything. */
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    (async () => {
      const { data: newRow } = await supabase.from("app_state").select("data")
        .eq("cycle", cycleId).eq("section", "eventChecklists").maybeSingle();
      if (!alive || newRow) return;
      const { data: oldRow } = await supabase.from("app_state").select("data")
        .eq("cycle", cycleId).eq("section", "demochecklist").maybeSingle();
      if (!alive || !oldRow || !Array.isArray(oldRow.data) || !oldRow.data.length) return;
      const migrated = DEFAULT_EVENTS().map((ev) =>
        ev.key === "demoday" ? { ...ev, items: oldRow.data } : ev
      );
      await saveEvList(migrated);
    })();
    return () => { alive = false; };
  }, [cycleId]);

  /* ---- team profiles ----
     A profile's call is a reference to a real entry in this cycle's call
     list, so the Teams screen can be read one call at a time exactly like
     Selection. Profiles written before calls were tracked carry either the
     old binary `cohort` flag (read by `callFor`) or nothing at all — for
     those, the call is inherited from the matching pipeline team, so no
     stored data has to be rewritten before the screen is right. */
  const profileCall = (p) => {
    if (!p) return callFor(null, callList);
    if (!p.callId && !p.cohort) {
      const src = teams.find((t) => t.id === p.teamId || (t.name && p.name && t.name === p.name));
      if (src) return callFor(src, callList);
    }
    return callFor(p, callList);
  };
  /* Profiles with their call resolved — what every grouping below reads. */
  const profileRows = useMemo(
    () => profiles.map((p) => ({ ...p, callId: profileCall(p).id })),
    [profiles, teams, callList]   // eslint-disable-line react-hooks/exhaustive-deps
  );
  const profileGroups = callGroups(profileRows, callList);
  const shownProfileGroups = profileCallFilter === "all"
    ? profileGroups
    : profileGroups.filter((g) => g.call.id === profileCallFilter);
  const visibleProfiles = shownProfileGroups.flatMap((g) => g.teams);
  /* The Deliverables tab answers the call filter like its siblings. The
     cohort-wide `deliverables` above still drives the sidebar badge and the
     dashboard, so those never change when someone narrows the view here. */
  const shownDeliverables = useMemo(() => deliverableSummary(visibleProfiles), [visibleProfiles]);
  const activeProfile = visibleProfiles.find((p) => p.id === activeProfileId) || visibleProfiles[0] || null;
  const blankProfile = (t) => ({
    id: uid(), teamId: t ? t.id : null, name: t ? t.name : "",
    callId: t
      ? callFor(t, callList).id
      : (profileCallFilter !== "all" && profileCallFilter !== UNASSIGNED
        ? profileCallFilter
        : (accentObj ? accentObj.id : "regular")),
    members: "", dept: "", supervisor: "", mentor: "", finance: "pending", notes: "",
    budget: "", spent: "", status: "active",
    payments: [], meetings: [], deliverables: [], links: [], docs: {},
  });
  const missingProfiles = teams.filter(
    (t) => t.outcome === "select" && !profiles.some((p) => p.teamId === t.id || (p.name && p.name === t.name))
  );
  const createMissingProfiles = () => {
    if (!missingProfiles.length) return;
    setProfiles((ps) => [...ps, ...missingProfiles.map(blankProfile)]);
  };
  const updProfile = (id, patch) => setProfiles((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  /* Moving a team to another call drops the legacy flag with it, so the two
     can never disagree about where the team belongs. */
  const setProfileCall = (id, callId) => updProfile(id, { callId, cohort: undefined });
  const rmProfile = async (id) => {
    const p = profiles.find((x) => x.id === id);
    if (!p) return;
    if (!(await ui.confirm("Check-ins and deliverables go with it.",
      { title: `Remove the profile for "${p.name || "this team"}"?`, confirmLabel: "Remove", danger: true }))) return;
    setProfiles((ps) => ps.filter((x) => x.id !== id));
    if (activeProfileId === id) setActiveProfileId(null);
  };
  const updSub = (pid, key, subId, patch) =>
    updProfile(pid, { [key]: (profiles.find((p) => p.id === pid)?.[key] || []).map((x) => (x.id === subId ? { ...x, ...patch } : x)) });
  const addSub = (pid, key, blank) =>
    updProfile(pid, { [key]: [...(profiles.find((p) => p.id === pid)?.[key] || []), { id: uid(), ...blank }] });
  const rmSub = (pid, key, subId) =>
    updProfile(pid, { [key]: (profiles.find((p) => p.id === pid)?.[key] || []).filter((x) => x.id !== subId) });
  /* Opening the payments ledger carries over whatever single figure was typed
     into "Paid out" as its first row, so itemising never quietly replaces a
     number that was already on file. */
  const addPayment = (pid, blank) => {
    const p = profiles.find((x) => x.id === pid);
    if (!p) return;
    const rows = p.payments || [];
    const lump = Number(p.spent) || 0;
    const opening = lump > 0 && !rows.length
      ? [{ id: uid(), date: "", amount: lump, note: "Recorded before this was itemised" }]
      : [];
    updProfile(pid, {
      payments: [...rows, ...opening, { id: uid(), ...blank }],
      ...(opening.length ? { spent: "" } : null),  // the lump sum now lives in the row
    });
  };
  /* The same deliverable for many teams at once — most are cohort-wide. */
  const withDeliverable = (rec, title, due) =>
    ({ ...rec, deliverables: [...(rec.deliverables || []), { id: uid(), title, due, status: "pending", note: "" }] });
  const setTrack = (rec, itemId, status) => ({ ...rec, tracker: { ...(rec.tracker || {}), [itemId]: status } });
  const trackP1 = (id, itemId, status) => setProfiles((ps) => ps.map((p) => (p.id === id ? setTrack(p, itemId, status) : p)));
  const followupsOf = (rec, items) => (isRunning(rec) ? items.filter((it) => trackStatus(rec, it.id).id === "followup").length : 0);
  const assignP1 = (title, due, ids) => {
    setProfiles((ps) => ps.map((p) => (ids.includes(p.id) ? withDeliverable(p, title, due) : p)));
    ui.toast(`“${title}” added to ${ids.length} team${ids.length === 1 ? "" : "s"}.`);
  };

  /* ---- knowledge base ---- */
  const updKb = (id, patch) => setKb((ks) => ks.map((k) => (k.id === id ? { ...k, ...patch } : k)));
  const rmKb = async (id) => {
    const k = kb.find((x) => x.id === id) || {};
    if (!(await confirmDelete(k.title ? `“${k.title}”` : "this entry", !!(k.title || k.body)))) return;
    setKb((ks) => ks.filter((x) => x.id !== id));
  };
  const addKb = (category) => setKb((ks) => [...ks, { id: uid(), category, title: "", body: "", draft: true }]);
  const [kbEdit, setKbEdit] = useState(null);
  const copyKb = (k) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(k.body || "");
      setCopiedId(k.id);
      setTimeout(() => setCopiedId(null), 1500);
    }
  };

  /* ---- demo day results ---- */
  const missingResults = teams.filter(
    (t) => t.outcome === "select" && !results.some((r) => r.teamId === t.id || (r.team && r.team === t.name))
  );
  const addMissingResults = () => {
    if (!missingResults.length) return;
    setResults((rs) => [...rs, ...missingResults.map((t) => ({
      id: uid(), teamId: t.id, team: t.name, pitched: false, score: "", scores: [], awards: [], phase2: false, amount: "", note: "",
    }))]);
  };
  const updResult = (id, patch) => setResults((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const rmResult = async (id) => {
    const r = results.find((x) => x.id === id) || {};
    if (!(await confirmDelete(r.team ? `“${r.team}”` : "this result", !!(r.team || r.note || r.awards?.length || r.amount)))) return;
    setResults((rs) => rs.filter((x) => x.id !== id));
  };
  const toggleResultAward = (id, a) => setResults((rs) => rs.map((r) =>
    r.id === id ? { ...r, awards: r.awards.includes(a) ? r.awards.filter((x) => x !== a) : [...r.awards, a] } : r));
  const publishResults = async () => {
    const entries = results.filter((r) => (r.team || "").trim());
    if (!entries.length) { await ui.alert("No results to publish yet — add the cohort's teams first."); return; }
    const label = ((await ui.prompt("Name this cohort in the library", "", { title: "Publish to the library", placeholder: "e.g. Cohort 7" })) || "").trim();
    if (!label) return;
    const libTeams = entries.map((r) => {
      const src = teams.find((t) => t.id === r.teamId || t.name === r.team);
      const note = [
        (r.note || "").trim() || null,
        r.phase2 && Number(r.amount) > 0 ? `${fmtMoney(r.amount)}/yr Phase II` : null,
      ].filter(Boolean).join(" — ");
      return { rid: uid(), name: r.team, blurb: src ? src.blurb : "", awards: r.awards, phase2: !!r.phase2, note };
    });
    const existing = cohortData.findIndex((c) => c.c.toLowerCase() === label.toLowerCase());
    const next = existing >= 0
      ? cohortData.map((c, i) => (i === existing ? { ...c, year: viewedCycle.label, teams: libTeams } : c))
      : [...cohortData, { c: label, year: viewedCycle.label, teams: libTeams }];
    if (!(await ui.confirm(
      `${libTeams.length} team${libTeams.length === 1 ? "" : "s"} will be ${existing >= 0 ? "written over the existing" : "added as a new"} "${label}" entry.`,
      { title: `${existing >= 0 ? "Update" : "Add"} "${label}"?`, confirmLabel: existing >= 0 ? "Update" : "Add" }
    ))) return;
    if (await saveCohorts(next)) {
      ui.toast("Published to the Cohorts library.");
      setView("cohorts");
      setCohortsTab("success");
    } else {
      await ui.alert("Publish failed — the library is unchanged. Check your connection and try again.");
    }
  };

  /* ---- Phase II: funded teams, across every cohort ----
     Stored as `team` (name) and `note`, the shape it has always had; read
     through `name` so the pieces shared with Phase I work unchanged. */
  const p2Teams = useMemo(() => phase2.map((p) => ({ ...p, name: p.team || "" })), [phase2]);
  const p2CohortOf = (p) => String(p.cohort || "").trim() || "No cohort";
  const p2Cohorts = [...new Set(p2Teams.map(p2CohortOf))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const p2Filter = p2Cohorts.includes(p2CohortFilter) ? p2CohortFilter : "all";
  const visibleP2 = p2Filter === "all" ? p2Teams : p2Teams.filter((p) => p2CohortOf(p) === p2Filter);
  const activeP2 = visibleP2.find((p) => p.id === activeP2Id) || visibleP2[0] || null;
  const p2Paid = ledgerTotal;
  const p2Owed = useMemo(() => deliverableSummary(p2Teams), [p2Teams]);
  const shownP2Owed = useMemo(() => deliverableSummary(visibleP2), [visibleP2]);
  const updP2 = (id, patch) => setPhase2((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const blankP2 = (extra = {}) => ({
    id: uid(), team: "", cohort: p2Filter !== "all" && p2Filter !== "No cohort" ? p2Filter : viewedCycle.label,
    awarded: "", status: "active", note: "", members: "", dept: "", supervisor: "", mentor: "", finance: "pending",
    payments: [], meetings: [], deliverables: [], docs: {}, links: [], ...extra,
  });
  const addP2 = () => {
    const p = blankP2();
    setPhase2((ps) => [...ps, p]);
    setActiveP2Id(p.id);
    setP2Tab("profiles");
  };
  const rmP2 = async (id) => {
    const p = phase2.find((x) => x.id === id);
    if (!p) return;
    if (!(await ui.confirm("Payments, deliverables and check-ins go with it.",
      { title: `Remove ${p.team || "this team"} from Phase II?`, confirmLabel: "Remove", danger: true }))) return;
    setPhase2((ps) => ps.filter((x) => x.id !== id));
    if (activeP2Id === id) setActiveP2Id(null);
  };
  const updP2Sub = (pid, key, subId, patch) =>
    updP2(pid, { [key]: (phase2.find((p) => p.id === pid)?.[key] || []).map((x) => (x.id === subId ? { ...x, ...patch } : x)) });
  const addP2Sub = (pid, key, blank) =>
    updP2(pid, { [key]: [...(phase2.find((p) => p.id === pid)?.[key] || []), { id: uid(), ...blank }] });
  const rmP2Sub = (pid, key, subId) =>
    updP2(pid, { [key]: (phase2.find((p) => p.id === pid)?.[key] || []).filter((x) => x.id !== subId) });
  const trackP2 = (id, itemId, status) => setPhase2((ps) => ps.map((p) => (p.id === id ? setTrack(p, itemId, status) : p)));
  const assignP2 = (title, due, ids) => {
    setPhase2((ps) => ps.map((p) => (ids.includes(p.id) ? withDeliverable(p, title, due) : p)));
    ui.toast(`“${title}” added to ${ids.length} team${ids.length === 1 ? "" : "s"}.`);
  };
  const missingP2 = results.filter(
    (r) => r.phase2 && (r.team || "").trim() && !phase2.some((p) => p.team && p.team.toLowerCase() === r.team.toLowerCase())
  );
  /* A team moving up keeps who it is: members, department, supervisor and
     mentor come across from its Phase I profile, so nothing is retyped. */
  const pullP2FromResults = () => {
    if (!missingP2.length) return;
    const fromP1 = (r) => profiles.find((pr) => (r.teamId && pr.teamId === r.teamId)
      || (pr.name || "").trim().toLowerCase() === r.team.trim().toLowerCase());
    setPhase2((ps) => [...ps, ...missingP2.map((r) => {
      const src = fromP1(r) || {};
      return blankP2({
        team: r.team, cohort: viewedCycle.label, awarded: Number(r.amount) || "", note: r.note || "",
        members: src.members || "", dept: src.dept || "", supervisor: src.supervisor || "", mentor: src.mentor || "",
        fromCycle: viewedCycle.label,
      });
    })]);
    ui.toast(`${missingP2.length} team${missingP2.length === 1 ? "" : "s"} added to Phase II.`);
  };
  const p2ContactRows = useMemo(() => {
    const rows = [];
    visibleP2.forEach((p) => parseMembers(p.members).forEach((m, i) => rows.push({
      ...m, rowId: `p2:${p.id}:${i}`, team: p.name || "Untitled team",
      group: { name: p2CohortOf(p), accent: T.burgundy }, cycleLabel: p2CohortOf(p), current: true,
    })));
    return rows.sort((a, b) => (a.team || "").localeCompare(b.team || "") || (a.name || "").localeCompare(b.name || ""));
  }, [visibleP2]); // eslint-disable-line react-hooks/exhaustive-deps

  const cycleRoad = (i) => {
    const order = ["notstarted", "progress", "ready"];
    setRoad((r) => r.map((t, j) => (j === i ? { ...t, status: order[(order.indexOf(t.status) + 1) % 3] } : t)));
  };

  /* ---- attendance: roster × sessions, per cycle ----
     Sessions need stable ids because rows can be reordered; without them,
     attendance would follow a position instead of a session. Ids are assigned
     lazily to any legacy session that predates this feature. */
  /* Stable React keys for every list the user can edit and delete rows from. */
  useStableIds(classes, setClasses);
  useStableIds(pizza, setPizza);
  useStableIds(road, setRoad);
  useStableIds(alumni, setAlumni);
  useStableIds(events, setEvents);

  const [attendance, setAttendance] = useCloudSection("attendance", {}, cycleId);
  const [attSessionId, setAttSessionId] = useState(null);
  useEffect(() => {
    if (sessions.some((s) => !s.sid)) {
      setSessions((ss) => ss.map((s) => (s.sid ? s : { ...s, sid: uid() })));
    }
  }, [sessions]);

  /* Roster is derived from the team profiles' member lists — one line per
     person, "Name  email" or "Name, program, email" — so Pascal maintains
     people in one place only. */
  const roster = profiles.flatMap((p) =>
    parseMembers(p.members).map((m, li) => ({
      ...m, rowId: `${p.id}:${li}`, team: p.name || "Untitled", profileId: p.id,
    }))
  );
  /* Every Phase I team has a place on the attendance list, even before
     anyone is listed for it, so a team can't silently drop off. */
  const rosterTeams = profiles
    .map((p) => ({ id: p.id, name: p.name || "Untitled", withdrawn: !isRunning(p), state: statusOf(p).label.toLowerCase(), people: roster.filter((r) => r.profileId === p.id) }))
    .filter((t) => t.people.length || !t.withdrawn)
    .sort((a, b) => a.name.localeCompare(b.name));
  const gaps = rosterGaps(profiles, missingProfiles);
  const gapCount = gaps.noMembers.length + gaps.noProfile.length;
  const [addingMembers, setAddingMembers] = useState(null); // team whose "add members" box is open
  const openAddMembers = (id) => {
    setAddingMembers(id);
    setTimeout(() => { const el = document.getElementById(`att-team-${id}`); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, 60);
  };
  const addMembers = (id, text) => {
    setProfiles((ps) => ps.map((p) => (p.id === id ? { ...p, members: [String(p.members || "").trim(), text.trim()].filter(Boolean).join("\n") } : p)));
    setAddingMembers(null);
  };
  const setUpTeam = (t) => {
    const p = blankProfile(t);
    setProfiles((ps) => [...ps, p]);
    openAddMembers(p.id);
  };
  const attFor = (sid) => (attendance && attendance[sid]) || {};
  const setAtt = (sid, key, val) =>
    setAttendance((a) => {
      const cur = { ...(a || {}) };
      const row = { ...(cur[sid] || {}) };
      if (val) row[key] = val; else delete row[key];
      cur[sid] = row;
      return cur;
    });
  const cycleAtt = (sid, key) => {
    const order = [undefined, "present", "absent", "excused"];
    const cur = attFor(sid)[key];
    setAtt(sid, key, order[(order.indexOf(cur) + 1) % order.length]);
  };
  const markAllPresent = (sid) => {
    setAttendance((a) => {
      const cur = { ...(a || {}) };
      const row = { ...(cur[sid] || {}) };
      roster.forEach((r) => { row[r.key] = "present"; });
      cur[sid] = row;
      return cur;
    });
  };
  const attStats = (sid) => {
    const row = attFor(sid);
    const present = roster.filter((r) => row[r.key] === "present").length;
    const absent = roster.filter((r) => row[r.key] === "absent").length;
    const excused = roster.filter((r) => row[r.key] === "excused").length;
    const expected = rosterTeams.filter((t) => !t.withdrawn);
    const missingTeams = expected.filter((t) => !t.people.some((r) => row[r.key] === "present")).map((t) => t.name);
    return { present, absent, excused, marked: present + absent + excused, total: roster.length,
      teamsTotal: expected.length, teamsPresent: expected.length - missingTeams.length, missingTeams };
  };

  const PRINT_CSS = `
  @page { margin: 0.6in; }
  body { font-family: Georgia,'Times New Roman',serif; color:#2b2b2b; margin:0; }
  .head { border-bottom:3px solid ${T.burgundy}; padding-bottom:10px; margin-bottom:16px; }
  h1 { font-size:19px; margin:0; color:${T.burgundy}; }
  .sub { font-size:12.5px; color:#555; margin-top:3px; }
  table { border-collapse:collapse; width:100%; }
  th { background:${T.burgundy}; color:#fff; font-family:Arial,sans-serif; font-size:10px;
       letter-spacing:.05em; text-transform:uppercase; text-align:left; padding:7px 8px; }
  td { border-bottom:1px solid #ddd; padding:8px; font-size:12px; vertical-align:middle; }
  tr:nth-child(even) td { background:#faf8f5; }
  .team { font-family:Arial,sans-serif; font-size:10.5px; color:#555; }
  .em { font-family:Arial,sans-serif; font-size:10px; color:#777; }
  .sig { width:190px; border-bottom:1px solid #999; }
  .foot { margin-top:14px; font-size:10px; color:#888; font-family:Arial,sans-serif; }
  .teamhead td { background:#f0eae4 !important; font-family:Arial,sans-serif; font-size:10px;
       text-transform:uppercase; letter-spacing:.05em; color:#555; font-weight:bold; }
  .box { display:inline-block; width:12px; height:12px; border:1.2px solid #666; }
  .grid td, .grid th { text-align:center; }
  .grid td.n, .grid th.n { text-align:left; }
  `;
  const openPrint = (html, title) => {
    const w = window.open("", "_blank");
    if (!w) { ui.alert("Your browser blocked the print window. Allow pop-ups for this site, then try again."); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${PRINT_CSS}</style></head><body>${html}<div class="foot">Gina Cody School of Engineering and Computer Science · Concordia University</div></body></html>`);
    w.document.close(); w.focus();
    setTimeout(() => { try { w.print(); } catch (e) {} }, 350);
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* Blank sign-in sheet for one session — printed, signed, then entered back in. */
  const printSignIn = (s) => {
    if (!rosterTeams.length) { ui.alert("No Phase I teams yet. Set them up under Phase I teams first."); return; }
    // A team with nobody listed still gets lines, so its members can sign in by hand.
    const blank = `<tr><td>&nbsp;</td><td class="em"></td><td style="text-align:center"><span class="box"></span></td><td class="sig"></td></tr>`;
    const rows = rosterTeams.map((t) => {
      const head = `<tr class="teamhead"><td colspan="4">${esc(t.name)}${t.withdrawn ? ` · ${t.state}` : ""}</td></tr>`;
      const people = t.people.length
        ? t.people.map((r) =>
          `<tr><td>${esc(r.name)}</td><td class="em">${esc(r.email)}</td><td style="text-align:center"><span class="box"></span></td><td class="sig"></td></tr>`
        ).join("")
        : blank.repeat(3);
      return head + people;
    }).join("");
    openPrint(
      `<div class="head"><h1>Attendance sheet</h1>
       <div class="sub">${esc(s.title)}${s.who ? " — " + esc(s.who) : ""}<br/>
       ${esc(s.date)}${s.time ? " · " + esc(s.time) : ""}${s.place ? " · " + esc(s.place) : ""} · Cycle ${esc(viewedCycle.label)}</div></div>
       <table><thead><tr><th>Name</th><th>Email</th><th style="width:60px;text-align:center">Present</th><th style="width:200px">Signature</th></tr></thead>
       <tbody>${rows}</tbody></table>`,
      `Attendance — ${s.title}`
    );
  };

  /* Full grid: everyone × every session, matching the master contact sheet. */
  const printAttendanceGrid = () => {
    if (!rosterTeams.length) { ui.alert("No Phase I teams yet. Set them up under Phase I teams first."); return; }
    const mark = { present: "P", absent: "A", excused: "E" };
    const heads = sessions.map((s) => `<th style="font-size:9px">${esc(s.title.length > 22 ? s.title.slice(0, 20) + "…" : s.title)}<br/><span style="font-weight:normal;opacity:.8">${esc(s.date)}</span></th>`).join("");
    const rows = rosterTeams.map((t) => {
      const head = `<tr class="teamhead"><td class="n" colspan="${sessions.length + 1}">${esc(t.name)}${t.withdrawn ? ` · ${t.state}` : ""}</td></tr>`;
      if (!t.people.length) return head + `<tr><td class="n" colspan="${sessions.length + 1}" style="color:#999">No members listed</td></tr>`;
      const people = t.people.map((r) => {
        const cells = sessions.map((s) => `<td>${mark[attFor(s.sid)[r.key]] || ""}</td>`).join("");
        return `<tr><td class="n">${esc(r.name)}</td>${cells}</tr>`;
      }).join("");
      return head + people;
    }).join("");
    openPrint(
      `<div class="head"><h1>Attendance record</h1>
       <div class="sub">GCS Student Innovation Fund — Phase 1 · Cycle ${esc(viewedCycle.label)} · P = present · A = absent · E = excused</div></div>
       <table class="grid"><thead><tr><th class="n">Name</th>${heads}</tr></thead><tbody>${rows}</tbody></table>`,
      `Attendance record — ${viewedCycle.label}`
    );
  };

  /* Removing a person edits the team profile they came from — the member list
     stays the single source of truth — and clears their attendance marks. */
  const removePerson = async (r) => {
    if (!(await ui.confirm("They are deleted from the team's member list and their attendance marks are cleared.",
      { title: `Remove ${r.name} from ${r.team}?`, confirmLabel: "Remove", danger: true }))) return;
    setProfiles((ps) => ps.map((p) => {
      if (p.id !== r.profileId) return p;
      /* Read each line the same way the roster does, so the person removed
         here is exactly the person shown there. */
      const kept = String(p.members || "").split(/\r?\n/).filter((line) => {
        const [m] = parseMembers(line);
        return !!m && m.key !== r.key;
      });
      return { ...p, members: kept.join("\n") };
    }));
    setAttendance((a) => {
      const cur = { ...(a || {}) };
      Object.keys(cur).forEach((sid) => {
        if (cur[sid] && cur[sid][r.key]) { const row = { ...cur[sid] }; delete row[r.key]; cur[sid] = row; }
      });
      return cur;
    });
  };

  /* ---- contact directory ----
     Everyone named in this cycle's team profiles, and optionally everyone
     from past cycles too. Past cycles are not in memory, so they are read
     from storage on demand — together with each cycle's own call list, so a
     past team is labelled with the call it actually applied to rather than
     with whatever happens to share its id this year. */
  const loadArchive = async () => {
    if (archive || archiveBusy) return;
    if (!supabase) { await ui.alert("Past cycles live in cloud storage, which isn't configured here."); setArchive([]); return; }
    setArchiveBusy(true);
    const past = cycles.filter((c) => c.id !== cycleId);
    const out = [];
    let failed = false;
    for (const c of past) {
      const [profRes, callRes] = await Promise.all([
        supabase.from("app_state").select("data").eq("cycle", c.id).eq("section", "teamProfiles").maybeSingle(),
        supabase.from("app_state").select("data").eq("cycle", c.id).eq("section", "calls").maybeSingle(),
      ]);
      if (profRes.error) { failed = true; continue; }
      const pastCalls = callRes.data && Array.isArray(callRes.data.data) ? callRes.data.data : callList;
      const rows = profRes.data && Array.isArray(profRes.data.data) ? profRes.data.data : [];
      rows.forEach((pr) => out.push({ profile: pr, call: callFor(pr, pastCalls), cycle: c }));
    }
    setArchive(out);
    setArchiveBusy(false);
    if (failed) await ui.alert("Some past cycles couldn't be read. The list shows everything that loaded.");
  };

  /* The archive is read relative to the cycle being viewed: keeping it across
     a cycle switch would list the newly-viewed cycle twice, once as current
     and once as loaded. The call filter goes with it, since call ids are
     per-cycle. */
  useEffect(() => {
    setArchive(null);
    setProfileCallFilter("all");
  }, [cycleId]);

  const contactRows = useMemo(() => {
    const rows = [];
    profileRows.forEach((p) => parseMembers(p.members).forEach((m, i) => rows.push({
      ...m, rowId: `now:${p.id}:${i}`, team: p.name || "Untitled team",
      call: callFor(p, callList), group: callFor(p, callList), cycleLabel: viewedCycle.label, current: true,
    })));
    (archive || []).forEach(({ profile, call, cycle }) => parseMembers(profile.members).forEach((m, i) => rows.push({
      ...m, rowId: `past:${cycle.id}:${profile.id}:${i}`, team: profile.name || "Untitled team",
      call, group: call, cycleLabel: cycle.label, current: false,
      /* Usually every loaded cycle is a past one. It is only when a past
         cycle is being viewed that one of them is the live cycle instead,
         and saying so beats labelling the current cohort "past". */
      note: cycle.status === "active" ? "current" : "past",
    })));
    return rows.sort((a, b) =>
      (a.current === b.current ? 0 : a.current ? -1 : 1)
      || (a.team || "").localeCompare(b.team || "")
      || (a.name || "").localeCompare(b.name || ""));
  }, [profileRows, archive, callList, viewedCycle]);

  /* Past cycles keep their own call list, so a past row matches the filter by
     call name as well as by id — "Cybersecurity 2025" and "Cybersecurity" are
     separate rows in storage but the same call to whoever is reading. */
  const callMatches = (call, filterId) => {
    if (filterId === "all") return true;
    if (call.id === filterId) return true;
    const target = callList.find((c) => c.id === filterId);
    return !!(target && call.name && String(call.name).toLowerCase() === String(target.name).toLowerCase());
  };
  /* Filter chips: every configured call, plus Unassigned when somebody's team
     points at a call this cycle no longer has — otherwise those people would
     be reachable only from "All calls" and the counts would not add up. */
  /* Chips for the filter the three tabs share. Counts are teams, since that
     is what every tab is a view of. The Unassigned chip appears when anything
     on screen needs it — a profile whose call was deleted, or a contact read
     back from an archived cycle. */
  const teamFilterGroups = (() => {
    if (profileGroups.some((g) => g.call.id === UNASSIGNED)) return profileGroups;
    const orphan = contactRows.find((r) => r.call.id === UNASSIGNED);
    return orphan ? [...profileGroups, { call: orphan.call, teams: [] }] : profileGroups;
  })();
  /* Seed-year money. Phase I teams are given a budget through their Financial
     Services account; until now the screen recorded only whether that account
     was open, not what was in it. Profiles saved before this have neither
     field, so both read as zero.

     What has been paid out of that budget is itemised exactly as Phase II
     itemises its payments. A team with no rows yet falls back to the single
     figure that used to be typed in — stored as `spent`, the name it has
     always had — so nothing recorded before this reads as zero. */
  const budgetOf = (p) => Number(p.budget) || 0;
  const hasLedger = (p) => ((p && p.payments) || []).length > 0;
  const paidOf = (p) => (hasLedger(p) ? ledgerTotal(p) : Number(p.spent) || 0);
  /* Excel export of the viewed cycle, for reporting upward. Built by a pure
     function in lib/exportWorkbook; this only gathers what is on screen. */
  const exportExcel = () => {
    try {
      const wb = buildWorkbook(XLSX, {
        cycleLabel: viewedCycle.label,
        exportedAt: new Date().toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" }),
        judges: JUDGES, stages: STAGES, calls: callList, teams, profiles: profileRows,
        phase2, results, sessions, attendance, classes, pizza,
        trackerItems: trackerItems || [], p2TrackerItems: p2TrackerItems || [],
      });
      XLSX.writeFile(wb, workbookName(viewedCycle.id, todayISO()));
      ui.toast(`Cycle ${viewedCycle.label} exported to Excel.`);
    } catch (e) {
      ui.alert(`Couldn't build the Excel file: ${e.message}`);
    }
  };
  const cohortBudget = visibleProfiles.filter(isFunded).reduce(
    (a, p) => {
      const b = budgetOf(p), sp = paidOf(p);
      return { allocated: a.allocated + b, paid: a.paid + sp, withBudget: a.withBudget + (b > 0 ? 1 : 0), over: a.over + (b > 0 && sp > b ? 1 : 0) };
    },
    { allocated: 0, paid: 0, withBudget: 0, over: 0 }
  );
  const filteredCallName = (() => {
    if (profileCallFilter === "all") return "";
    const hit = teamFilterGroups.find((g) => g.call.id === profileCallFilter);
    return hit ? (hit.call.id === UNASSIGNED ? "Unassigned" : hit.call.name) : "";
  })();
  const visibleContacts = contactRows.filter((r) => callMatches(r.call, profileCallFilter));
  const printContacts = async (rows, phase = "Phase I") => {
    if (!rows.length) { await ui.alert("No contacts to print."); return; }
    const p1 = phase === "Phase I";
    /* Grouped by team within its cycle: two cycles can hold a team of the
       same name, and merging them would invent a roster that never existed. */
    const byTeam = new Map();
    rows.forEach((r) => {
      const key = `${r.cycleLabel}\u0000${r.team}`;
      if (!byTeam.has(key)) byTeam.set(key, []);
      byTeam.get(key).push(r);
    });
    /* Insertion order, not alphabetical: `rows` already arrives current cycle
       first, then by team, so the sheet reads the way the screen does. */
    const body = [...byTeam.keys()].map((key) => {
      const people = byTeam.get(key);
      const first = people[0];
      const head = p1
        ? `<tr class="teamhead"><td colspan="3">${esc(first.team)} — ${esc(first.group.name)} call · ${esc(first.cycleLabel)}${first.current ? "" : ` (${esc(first.note)})`}</td></tr>`
        : `<tr class="teamhead"><td colspan="3">${esc(first.team)} — ${esc(first.group.name)}</td></tr>`;
      return head + people.map((r) =>
        `<tr><td>${esc(r.name)}</td><td class="em">${esc(r.email || "—")}</td><td class="team">${esc(r.cycleLabel)}</td></tr>`
      ).join("");
    }).join("");
    openPrint(
      `<div class="head"><h1>${phase} contact list</h1>
       <div class="sub">GCS Student Innovation Fund · ${rows.length} contact${rows.length === 1 ? "" : "s"}${!p1 ? " · all cohorts in view" : archive && archive.length ? " · includes other cycles" : ` · cycle ${esc(viewedCycle.label)}`}</div></div>
       <table><thead><tr><th>Name</th><th>Email</th><th style="width:90px">${p1 ? "Cycle" : "Cohort"}</th></tr></thead><tbody>${body}</tbody></table>`,
      `${phase} contacts${p1 ? ` — ${viewedCycle.label}` : ""}`
    );
  };

  /* Removing a session also drops the attendance marked against it, which
     would otherwise sit in the attendance map forever with nothing to key it
     to and quietly inflate every stored cycle. */
  const rmSession = async (i) => {
    const sess = sessions[i] || {};
    const marked = sess.sid ? Object.keys(attFor(sess.sid)).length : 0;
    const ok = await confirmDelete(
      sess.title ? `“${sess.title}”` : "this session",
      !!(sess.title || sess.who || marked)
    );
    if (!ok) return;
    setSessions((ss) => ss.filter((_, j) => j !== i));
    if (sess.sid) {
      setAttendance((a) => {
        if (!a || !a[sess.sid]) return a;
        const cur = { ...a };
        delete cur[sess.sid];
        return cur;
      });
    }
  };

  /* Reorder programming sessions without retyping them. */
  const moveSession = (i, dir) => setSessions((ss) => {
    const j = i + dir;
    if (j < 0 || j >= ss.length) return ss;
    const c = [...ss]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });

  /* Print the finalized programming as a "Calendar of Activities" sheet
     matching the Gina Cody template (Date · Time · Place · Activity). */
  const printCalendar = () => {
    const rows = sessions.map((s) => {
      const activity = esc(s.title) + (s.who && s.who !== "TBD" ? ` — <span class="who">${esc(s.who)}</span>` : "");
      return `<tr><td class="date">${esc(s.date)}</td><td class="time">${esc(s.time)}</td><td class="place">${esc(s.place)}</td><td>${activity}</td></tr>`;
    }).join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Calendar of Activities — ${esc(viewedCycle.label)}</title>
<style>
  @page { margin: 0.7in; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #2b2b2b; margin: 0; }
  .head { border-bottom: 3px solid ${T.burgundy}; padding-bottom: 10px; margin-bottom: 18px; }
  h1 { font-size: 20px; margin: 0; color: ${T.burgundy}; letter-spacing: .01em; }
  .sub { font-size: 13px; color: #555; margin-top: 3px; }
  table { border-collapse: collapse; width: 100%; }
  th { background: ${T.burgundy}; color: #fff; font-family: Arial, sans-serif; font-size: 10.5px;
       letter-spacing: .06em; text-transform: uppercase; text-align: left; padding: 8px 10px; }
  td { border-bottom: 1px solid #ddd; padding: 9px 10px; font-size: 12.5px; vertical-align: top; }
  tr:nth-child(even) td { background: #faf8f5; }
  .date { white-space: nowrap; font-weight: bold; width: 130px; }
  .time { white-space: nowrap; font-family: Arial, sans-serif; font-size: 11.5px; color: #444; width: 96px; }
  .place { white-space: nowrap; font-family: Arial, sans-serif; font-size: 11.5px; color: #444; width: 82px; }
  .who { color: #555; }
  .foot { margin-top: 16px; font-size: 10.5px; color: #888; font-family: Arial, sans-serif; }
</style></head><body>
  <div class="head">
    <h1>Calendar of Activities</h1>
    <div class="sub">GCS Student Innovation Fund — Phase 1 · Cycle ${esc(viewedCycle.label)}</div>
  </div>
  <table><thead><tr><th>Date</th><th>Time</th><th>Place</th><th>Activity</th></tr></thead>
  <tbody>${rows}</tbody></table>
  <div class="foot">Gina Cody School of Engineering and Computer Science · Concordia University</div>
</body></html>`;
    const w = window.open("", "_blank");
    if (!w) { ui.alert("Your browser blocked the print window. Allow pop-ups for this site, then try again."); return; }
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => { try { w.print(); } catch (e) {} }, 350);
  };

  /* inline editing across promo / planning */
  const [editingCall, setEditingCall] = useState(null);
  const [classMsg, setClassMsg] = useState(null);
  const updClass = (i, patch) => setClasses((cs) => cs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  /* Class visits used to record which calls they advertised by the call's
     DISPLAY NAME, so renaming a call silently unlinked every class. They now
     record the call id; legacy name entries are still recognised and are
     rewritten to the id the first time the chip is toggled. */
  const classHasCall = (cls, call) => {
    const list = cls.calls || [];
    return list.includes(call.id) || list.includes(call.name);
  };
  const toggleClassCall = (i, cls, call) => {
    const list = cls.calls || [];
    const next = classHasCall(cls, call)
      ? list.filter((x) => x !== call.id && x !== call.name)
      : [...list.filter((x) => x !== call.name && x !== call.id), call.id];
    updClass(i, { calls: next });
  };
  const addClass = () => setClasses((cs) => [...cs, { rid: uid(), course: "", prof: "", campus: "", date: "", calls: [], done: false }]);
  const rmClass = async (i) => {
    const c = classes[i] || {};
    if (!(await confirmDelete(c.course ? `“${c.course}”` : "this class visit", !!(c.course || c.prof || c.date)))) return;
    setClasses((cs) => cs.filter((_, j) => j !== i));
  };
  const updPizza = (i, patch) => setPizza((ps) => ps.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const addPizza = () => setPizza((ps) => [...ps, { rid: uid(), title: "", date: "", time: "", room: "", reg: 0, done: false }]);
  const rmPizza = async (i) => {
    const q = pizza[i] || {};
    if (!(await confirmDelete(q.title ? `“${q.title}”` : "this Q&A", !!(q.title || q.date || q.room)))) return;
    setPizza((ps) => ps.filter((_, j) => j !== i));
  };
  /* Taking a team out of the pipeline. One routine, so the list row and the
     board card ask the same question and say the same thing. */
  const removeTeam = async (t) => {
    const ok = await ui.confirm(
      "It is removed from the selection pipeline. A Phase I team already set up from it is kept.",
      { title: `Remove ${t.name || "this team"}?`, confirmLabel: "Remove", danger: true }
    );
    if (!ok) return false;
    setTeams((ts) => ts.filter((x) => x.id !== t.id));
    return true;
  };
  /* Removing a call: offered on its card under Calls & promo, and on the
     Selection filter, where an unwanted call is what is actually in the way.
     Teams under it are never deleted with it — they fall to "Unassigned". */
  const removeCall = async (c) => {
    if (!c || c.fixed || c.id === UNASSIGNED) return;
    const attached = teams.filter((t) => callFor(t, callList).id === c.id).length
      + profileRows.filter((pr) => pr.callId === c.id).length;
    const ok = await ui.confirm(
      attached
        ? `${attached} team${attached === 1 ? "" : "s"} sit under this call. They are kept, but move to an “Unassigned” group in Selection and Teams until you put them in another call.`
        : "Class visits advertised under this call lose their tag.",
      { title: `Remove the ${c.name} call?`, confirmLabel: "Remove", danger: true }
    );
    if (!ok) return;
    setCallList((cs) => cs.filter((x) => x.id !== c.id));
    if (callFilter === c.id) setCallFilter("all");
    if (profileCallFilter === c.id) setProfileCallFilter("all");
  };
  const updCall = (id, patch) => setCallList((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const updRoad = (i, patch) => setRoad((r) => r.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const addRoad = () => setRoad((r) => [...r, { rid: uid(), team: "", lastSeen: "—", runs: 0, status: "notstarted", note: "" }]);
  const rmRoad = async (i) => {
    const t = road[i] || {};
    if (!(await confirmDelete(t.team ? `“${t.team}”` : "this row", !!(t.team || t.note || Number(t.runs))))) return;
    setRoad((r) => r.filter((_, j) => j !== i));
  };
  const updAlum = (i, patch) => setAlumni((al) => al.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const addAlum = () => setAlumni((al) => [...al, { rid: uid(), team: "", year: "", contact: "", status: "pending" }]);
  const rmAlum = async (i) => {
    const a = alumni[i] || {};
    if (!(await confirmDelete(a.team ? `“${a.team}”` : "this row", !!(a.team || a.contact)))) return;
    setAlumni((al) => al.filter((_, j) => j !== i));
  };

  const [cohortData, setCohortData, saveCohorts] = useCloudSection("cohorts", COHORTS, "global");
  /* The Cohorts library kept its own Phase II tick, separate from the Phase II
     list that actually tracks the money — so Re:CON and GoniVision, funded at
     $25,000 each, showed as never having reached Phase II and fell out of the
     "Phase II only" filter. The Phase II list is now the authority: a library
     team it funds is Phase II, whatever the old tick says. The tick remains for
     past teams funded before this app kept Phase II records. */
  const fundedNames = useMemo(
    () => new Set((phase2 || []).map((p) => String(p.team || "").trim().toLowerCase()).filter(Boolean)),
    [phase2]
  );
  const hasPhase2Award = (t) => fundedNames.has(String(t.name || "").trim().toLowerCase());
  const inPhase2 = (t) => !!t.phase2 || hasPhase2Award(t);
  const [editTeam, setEditTeam] = useState(null);
  const [cohortMsg, setCohortMsg] = useState(null);
  /* Cohort teams are nested one level down, so they need their own stamp.
     Without it the edit target (`editTeam`) is an array index and removing a
     team silently opens the editor on whichever team slid into its place. */
  useEffect(() => {
    const needs = (t) => t && typeof t === "object" && !t.rid;
    if (cohortData.some((co) => (co.teams || []).some(needs))) {
      setCohortData((cd) => cd.map((co) => ({
        ...co,
        teams: (co.teams || []).map((t) => (needs(t) ? { ...t, rid: uid() } : t)),
      })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cohortData]);
  const updTeam = (ci, ti, patch) => setCohortData((cd) => cd.map((co, a) => (a === ci ? { ...co, teams: co.teams.map((t, b) => (b === ti ? { ...t, ...patch } : t)) } : co)));
  const rmTeam = (ci, ti) => setCohortData((cd) => cd.map((co, a) => (a === ci ? { ...co, teams: co.teams.filter((_, b) => b !== ti) } : co)));
  /* A cohort published by mistake — or a trial run — could only be emptied
     team by team, and an empty one still sat in the library and its filter. */
  const rmCohort = async (ci) => {
    const co = cohortData[ci];
    if (!co) return;
    const n = (co.teams || []).length;
    const ok = await ui.confirm(
      n ? `Its ${n} team${n === 1 ? "" : "s"} go with it. Phase I and Phase II records for those teams are not touched.`
        : "It holds no teams.",
      { title: `Remove “${co.c || "this cohort"}” from the library?`, confirmLabel: "Remove", danger: true }
    );
    if (!ok) return;
    setCohortData((cd) => cd.filter((_, a) => a !== ci));
    if (cohortFilter === co.c) setCohortFilter("all");
  };
  const addTeam = (ci) => {
    const rid = uid();
    setCohortData((cd) => cd.map((co, a) => (a === ci ? { ...co, teams: [...co.teams, { rid, name: "", blurb: "", awards: [], phase2: false, note: "" }] } : co)));
    return rid;
  };
  const toggleAward = (ci, ti, a) => setCohortData((cd) => cd.map((co, x) => (x === ci ? { ...co, teams: co.teams.map((t, y) => (y === ti ? { ...t, awards: t.awards.includes(a) ? t.awards.filter((z) => z !== a) : [...t.awards, a] } : t)) } : co)));
  const teamsFromRows = (rows) => {
    const clean = (rows || []).filter((r) => r && Object.keys(r).length);
    if (!clean.length) return [];
    const h = Object.keys(clean[0]);
    const f = (re) => h.find((x) => re.test(String(x).toLowerCase().trim()));
    const hN = f(/team|name|startup|project|venture/), hB = f(/blurb|descr|summary|pitch|about|tagline/),
      hC = f(/cohort|batch|group/), hY = f(/year|season/), hA = f(/award|prize|won/),
      hP = f(/phase|matur/), hNo = f(/note|traction|update|current|status/);
    if (!hN) return [];
    return clean.map((r) => ({
      name: String(r[hN] ?? "").trim(),
      blurb: hB ? String(r[hB] ?? "").trim() : "",
      cohort: hC ? String(r[hC] ?? "").trim() : "Imported",
      year: hY ? String(r[hY] ?? "").trim() : "",
      awards: hA ? String(r[hA] ?? "").split(/[;,/|]/).map((s) => s.trim()).filter(Boolean) : [],
      phase2: hP ? /yes|true|1|✓|phase/i.test(String(r[hP])) : false,
      note: hNo ? String(r[hNo] ?? "").trim() : "",
    })).filter((t) => t.name);
  };
  const mergeTeams = (list, fname) => {
    if (!list.length) { setCohortMsg("Couldn't find a team/name column in that file."); return; }
    setCohortData((cd) => {
      const next = cd.map((co) => ({ ...co, teams: [...co.teams] }));
      list.forEach((t) => {
        const key = t.cohort || "Imported";
        let g = next.find((co) => co.c.toLowerCase() === key.toLowerCase());
        if (!g) { g = { c: key, year: t.year || "", teams: [] }; next.push(g); }
        g.teams.push({ rid: uid(), name: t.name, blurb: t.blurb, awards: t.awards, phase2: t.phase2, note: t.note });
      });
      return next;
    });
    setCohortMsg(`Added ${list.length} team${list.length === 1 ? "" : "s"} from ${fname}.`);
  };
  const onCohortFile = (file) => {
    if (!file) return;
    const ext = file.name.split(".").pop().toLowerCase();
    const reader = new FileReader();
    if (ext === "csv") {
      reader.onload = (e) => mergeTeams(teamsFromRows(Papa.parse(e.target.result, { header: true, skipEmptyLines: true }).data), file.name);
      reader.readAsText(file);
    } else if (ext === "xlsx" || ext === "xls") {
      reader.onload = (e) => {
        try {
          const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
          mergeTeams(teamsFromRows(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" })), file.name);
        } catch { setCohortMsg("Couldn't read that spreadsheet."); }
      };
      reader.readAsArrayBuffer(file);
    } else setCohortMsg("Use a .csv, .xlsx, or .xls file.");
  };

  const classesFromRows = (rows) => {
    const clean = (rows || []).filter((r) => r && Object.keys(r).length);
    if (!clean.length) return [];
    const h = Object.keys(clean[0]);
    const f = (re) => h.find((x) => re.test(String(x).toLowerCase().trim()));
    const hC = f(/course|class|subject|title/), hP = f(/prof|instructor|teacher|faculty/),
      hM = f(/campus|building|location/), hD = f(/date|day|when/), hT = f(/time|slot/);
    if (!hC) return [];
    return clean.map((r) => ({
      course: String(r[hC] ?? "").trim(),
      prof: hP ? String(r[hP] ?? "").trim() : "",
      campus: hM ? String(r[hM] ?? "").trim() : "",
      date: [hD ? String(r[hD] ?? "").trim() : "", hT ? String(r[hT] ?? "").trim() : ""].filter(Boolean).join(" "),
      rid: uid(), calls: [], done: false,
    })).filter((c) => c.course);
  };
  const onClassFile = (file) => {
    if (!file) return;
    const ext = file.name.split(".").pop().toLowerCase();
    const reader = new FileReader();
    const finish = (rows) => {
      const parsed = classesFromRows(rows);
      if (!parsed.length) { setClassMsg("Couldn't find a course/class column in that file."); return; }
      setClasses((cs) => [...cs, ...parsed]);
      setClassMsg(`Added ${parsed.length} class${parsed.length === 1 ? "" : "es"} from ${file.name}.`);
    };
    if (ext === "csv") {
      reader.onload = (e) => finish(Papa.parse(e.target.result, { header: true, skipEmptyLines: true }).data);
      reader.readAsText(file);
    } else if (ext === "xlsx" || ext === "xls") {
      reader.onload = (e) => {
        try {
          const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
          finish(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" }));
        } catch { setClassMsg("Couldn't read that spreadsheet."); }
      };
      reader.readAsArrayBuffer(file);
    } else setClassMsg("Use a .csv, .xlsx, or .xls file.");
  };


  /* Selection is read one call at a time. Teams are grouped by the call they
     applied to, so a themed call (Cybersecurity, say) never shares a table
     with the Regular call. `allGroups` drives the filter counts; `shownGroups`
     is what the screen renders after the filter and search are applied. */
  const teamMatches = (t) => {
    const q = teamQuery.trim().toLowerCase();
    if (!q) return true;
    return (t.name || "").toLowerCase().includes(q)
      || (t.blurb || "").toLowerCase().includes(q)
      || (t.flaggedBy || []).join(" ").toLowerCase().includes(q);
  };
  const allGroups = callGroups(teams, callList);
  const searchedGroups = callGroups(teams.filter(teamMatches), callList);
  const shownGroups = callFilter === "all"
    ? searchedGroups
    : searchedGroups.filter((g) => g.call.id === callFilter);
  const visibleTeams = shownGroups.flatMap((g) => g.teams);
  const blankTeam = () => ({
    id: uid(),
    name: "", blurb: "",
    callId: callFilter !== "all" && callFilter !== UNASSIGNED ? callFilter : (accentObj ? accentObj.id : "regular"),
    flaggedBy: [], score: "", stage: "flagged", agreed: "pending", date: "", outcome: null,
  });
  const comingPct = alumni.length ? Math.round((alumni.filter((a) => a.status === "coming").length / alumni.length) * 100) : 0;
  const counts = {
    submitted: callList.reduce((a, c) => a + (Number(c.subs) || 0), 0), shortlisted: teams.length,
    scheduled: teams.filter((t) => t.stage === "scheduled" || t.stage === "completed" || t.stage === "decided").length,
    selected: teams.filter((t) => t.outcome === "select").length,
  };

  const NAV = [
    { id: "dashboard", label: "Dashboard", Icon: LayoutGrid },
    { id: "calls", label: "Calls & promo", Icon: Megaphone },
    { id: "selection", label: "Selection", Icon: ListChecks },
    { id: "teams", label: "Phase I teams", Icon: Users, badge: deliverables.outstanding, badgeTone: deliverables.overdue ? T.danger : T.warnInk },
    { id: "phase2", label: "Phase II teams", Icon: Wallet, badge: p2Owed.outstanding, badgeTone: p2Owed.overdue ? T.danger : T.warnInk },
    { id: "planning", label: "Planning", Icon: CalendarCheck },
    { id: "programming", label: "Events & attendance", Icon: CalendarDays },
    { id: "knowledge", label: "Knowledge", Icon: BookOpen },
    { id: "cohorts", label: "Cohorts", Icon: Trophy },
  ];

  const agreedPill = (a) =>
    a === "yes" ? <Pill bg={T.okTint} fg={T.okInk}><Check size={12} /> Agreed</Pill> :
    a === "declined" ? <Pill bg={T.dangerTint} fg={T.dangerInk}><X size={12} /> Declined</Pill> :
    <Pill bg="#FBF1D8" fg={T.warnInk}><Clock size={12} /> Pending</Pill>;

  /* One definition, rendered twice: in the sidebar on desktop and inside the
     topbar menu on narrow screens (where the sidebar footer is hidden). */
  const utilPanel = (
    <>
      <button onClick={() => setCyOpen((o) => !o)} title="Switch cycle"
        style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", textAlign: "left", minHeight: 28, padding: "2px 0" }}>
        <span className="eyebrow">Cycle {viewedCycle.label}</span>
        <ChevronDown size={12} style={{ color: T.muted, transform: cyOpen ? "rotate(180deg)" : "none", transition: ".12s" }} />
      </button>
      {cyOpen && (
        <div style={{ marginTop: 7, border: `1px solid ${T.hairline}`, borderRadius: 11, padding: 7, background: T.paper }}>
          {cycles.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 4, borderRadius: 7, background: c.id === cycleId ? T.surface : "none" }}>
              <button
                onClick={() => { setViewCycleId(c.id === activeCycle.id ? null : c.id); setCyOpen(false); setUtilOpen(false); }}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flex: 1, minWidth: 0, padding: "5px 7px", fontSize: 12.5, fontWeight: c.id === cycleId ? 700 : 500 }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.label}</span>
                <span className="mono" style={{ fontSize: 10, color: c.status === "active" ? T.ok : T.muted }}>{c.status === "active" ? "active" : "past"}</span>
              </button>
              <IconBtn onClick={() => renameCycle(c)} title="Rename cycle"><Pencil size={11} /></IconBtn>
              {c.id !== activeCycle.id && (
                <IconBtn onClick={() => deleteCycle(c)} title="Delete cycle"><Trash2 size={11} /></IconBtn>
              )}
            </div>
          ))}
          <div style={{ display: "flex", gap: 5, marginTop: 7, paddingTop: 7, borderTop: `1px solid ${T.hairline}` }}>
            <input value={newCyLabel} onChange={(e) => setNewCyLabel(e.target.value)}
              placeholder={nextCycleLabel(activeCycle.label) || "2027–28"}
              style={{ flex: 1, minWidth: 0, fontSize: 11.5, padding: "5px 7px", border: `1px solid ${T.hairline}`, borderRadius: 7, fontFamily: "inherit", background: T.surface, color: T.ink }} />
            <button className="mini" onClick={startNewCycle}>Start</button>
          </div>
        </div>
      )}
      <div style={{ fontSize: 12.5, color: T.muted, marginTop: 9 }}>
        {isPastView ? "Past cycle · read and edit history" : PHASE_BY_MONTH[CURRENT]}
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap" }}>
        <button className="mini" onClick={exportExcel} title={`Download cycle ${viewedCycle.label} as an Excel workbook`}>
          <FileSpreadsheet size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Excel
        </button>
        <button className="mini" onClick={exportAll} title="Download a backup of all data">
          <Download size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Backup
        </button>
        <label className="mini" style={{ cursor: "pointer" }} title="Restore from a backup file">
          <Upload size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Restore
          <input type="file" accept=".json,application/json" style={{ display: "none" }} onChange={(e) => { importAllFile(e.target.files[0]); e.target.value = ""; }} />
        </label>
      </div>
      {supabase && myEmail && (
        <div style={{ fontSize: 11.5, color: T.muted, marginTop: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={myEmail}>
          Signed in as {myEmail}
        </div>
      )}
      {supabase && (
        <button className="mini" onClick={() => { setPwOpen(true); setUtilOpen(false); }} style={{ marginTop: 6, marginRight: 6 }} title="Choose a new password for your account">
          <KeyRound size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Change password
        </button>
      )}
      {supabase && (
        <button className="mini" onClick={() => supabase.auth.signOut()} style={{ marginTop: 6 }} title="Sign out of Innovation Fund Manager">
          <LogOut size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Sign out
        </button>
      )}
    </>
  );

  /* Someone else wrote to a screen we were editing. Their version is on the
     server and ours is held locally; both are real work, so the choice goes to
     the person who is here rather than to whoever happened to save last. */
  const resolveConflict = async () => {
    const names = [...new Set(conflictedSections())];
    const list = names.length ? names.join(", ") : "this screen";
    const choice = await ui.choose(
      `Someone else saved changes to ${list} while you were editing. Nothing of theirs has been overwritten, and your edits are still on screen.\n\nTake their version and lose your unsaved edits, or keep yours and write over theirs?`,
      { title: "Changed by someone else", confirmLabel: "Take theirs", altLabel: "Keep mine", cancelLabel: "Decide later" }
    );
    if (choice === true) {
      dropConflicts();
      window.location.reload();
    } else if (choice === "alt") {
      if (await forceConflicts()) ui.toast("Your version was saved over theirs.");
      else await ui.alert("Couldn't save. Check your connection and try again.");
    }
  };

  const saveChip = saveState.conflicted > 0 ? (
    <button className="savechip" onClick={resolveConflict} style={{ color: T.warnInk, fontWeight: 600 }}
      title="Someone else saved this screen while you were editing">
      <AlertTriangle size={12} /> Changed by someone else
    </button>
  ) : saveState.failed > 0 ? (
    <button className="savechip" onClick={retryFailedSaves} title="A change didn't save — click to retry" style={{ color: T.danger }}>
      <AlertTriangle size={12} /> Not saved · Retry
    </button>
  ) : saveState.pending > 0 ? (
    <span className="savechip"><RefreshCw size={12} /> Saving…</span>
  ) : (
    <span className="savechip" style={{ color: T.ok }}><Check size={12} /> Saved</span>
  );

  return (
    <div className="gcs" style={{ "--accent": accent, "--side-h": `${sideH}px` }}>
      <style>{STYLE}</style>
      <DialogHost />
      {pwOpen && <PasswordDialog email={myEmail} onClose={() => setPwOpen(false)} />}

      {/* sidebar */}
      <aside className="side" ref={sideRef}>
        <button className="brand" onClick={() => setView("dashboard")} style={{ background: "none", border: "none", textAlign: "left", width: "100%" }}>
          <div className="brandmark">IF</div>
          <div className="brandtext">
            <div className="disp" style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.1 }}>Innovation Fund Manager</div>
            <div className="eyebrow" style={{ fontSize: 9.5 }}>Gina Cody School</div>
          </div>
        </button>
        {NAV.map(({ id, label, Icon, badge, badgeTone }) => (
          <button key={id} className={"navitem" + (view === id ? " on" : "")} onClick={() => setView(id)}
            title={badge ? `${label} — ${badge} deliverable${badge === 1 ? "" : "s"} outstanding` : label}>
            <Icon size={17} /> {label}
            {badge > 0 && (
              <span className="badge" style={{ marginLeft: "auto", background: view === id ? "rgba(255,255,255,.28)" : badgeTone }}>{badge}</span>
            )}
          </button>
        ))}
        <div className="sidefoot" style={{ marginTop: "auto", padding: "14px 10px 4px" }}>
          {utilPanel}
        </div>
      </aside>

      {/* main */}
      <div className="main">
        <div className="topbar">
          <div className="eyebrow" style={{ whiteSpace: "nowrap" }}>
            Cycle {viewedCycle.label}{isPastView ? " · past" : ""}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {saveChip}
            <button className="utilbtn mini" onClick={() => setUtilOpen((o) => !o)} title="Cycle, backup and account"
              style={{ alignItems: "center", gap: 5 }}>
              <Settings size={13} /> Menu
            </button>
          </div>
        </div>

        {utilOpen && (
          <div className="utilpanel">{utilPanel}</div>
        )}

        {isPastView && (
          <div style={{ background: T.tint, color: T.burgundy, padding: "8px 34px", fontSize: 12.5, fontFamily: MONO, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span>Viewing {viewedCycle.label} · past cycle — edits save to that cycle.</span>
            <button onClick={() => setViewCycleId(null)} style={{ textDecoration: "underline", fontWeight: 700, color: T.burgundy }}>
              Back to {activeCycle.label}
            </button>
          </div>
        )}

        <div className={"content" + (booting ? " booting" : "")} aria-busy={booting}>
          {booting && (
            <div className="boot" role="status" aria-label="Loading your data">
              <div className="bone" style={{ height: 30, width: "min(280px, 60%)" }} />
              <div className="bone" style={{ height: 14, width: "min(460px, 85%)", marginTop: -6 }} />
              <div className="bone" style={{ height: 86, marginTop: 8 }} />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 16 }}>
                <div className="bone" style={{ height: 260 }} />
                <div className="bone" style={{ height: 260 }} />
              </div>
            </div>
          )}
          {view === "dashboard" && (
            <Dashboard
              cycle={viewedCycle} isPast={isPastView} month={CURRENT} season={PHASE_BY_MONTH[CURRENT] || "Programme"} accent={accent}
              calls={callList} selection={teams} counts={counts}
              p1={profileRows} p2={p2Teams} p1Items={trackerItems || []} p2Items={p2TrackerItems || []}
              sessions={sessions} attendance={attendance} roster={roster} events={events} eventPrep={evList}
              classes={classes} pizza={pizza} alumni={alumni}
              gaps={gaps} missingP2={missingP2} onExport={exportExcel}
              go={{
                selection: (callId) => { setCallFilter(callId || "all"); setView("selection"); },
                p1: (tab, teamId) => { setView("teams"); setTeamsTab(tab || "profiles"); if (teamId) { setProfileCallFilter("all"); setActiveProfileId(teamId); } },
                p2: (tab, teamId) => { setView("phase2"); setP2Tab(tab || "profiles"); if (teamId) { setP2CohortFilter("all"); setActiveP2Id(teamId); } },
                events: (tab, sid) => { setView("programming"); setProgTab(tab || "sessions"); if (sid) setAttSessionId(sid); },
                planning: (evId) => { if (evId) setActiveEvId(evId); setView("planning"); },
                calls: () => setView("calls"),
                cohorts: () => setView("cohorts"),
              }} />
          )}

          {view === "calls" && (
            <>
              <PageHead title="Calls & promotion"
                sub="Calls launch together each spring. Add a themed call, give it a topic and pick its colour — its teams carry that colour everywhere they appear." />
              <div className="scards" style={{ marginTop: 20 }}>
                {callList.map((c) => (
                  <CallCard key={c.id} call={c} palette={PALETTE}
                    teamCount={teams.filter((t) => callFor(t, callList).id === c.id).length}
                    editing={editingCall === c.id}
                    onEdit={() => setEditingCall(editingCall === c.id ? null : c.id)}
                    onChange={(patch) => updCall(c.id, patch)}
                    onOpen={() => { setCallFilter(c.id); setView("selection"); }}
                    onRemove={c.fixed ? null : () => removeCall(c)} />
                ))}
                <AddCallCard draft={draft} setDraft={setDraft} palette={PALETTE}
                  onAdd={() => {
                    const name = draft.name.trim();
                    if (!name) return;
                    const id = "call-" + Date.now();
                    setCallList((cs) => [...cs, { id, name, topic: draft.topic.trim() || "Themed call", accent: draft.accent, open: "Mar 2", close: "May 8", subs: 0 }]);
                    setDraft({ open: false, name: "", topic: "", accent: PALETTE[1].hex });
                  }} />
              </div>
              <div className="card" style={{ marginTop: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div className="eyebrow">Class visits · {classes.filter((c) => c.done).length}/{classes.length} done</div>
                  <button className="btn ghost sm" onClick={addClass}><Plus size={14} /> Add class</button>
                </div>

                <label
                  className={"drop" + (dragging ? " drag" : "")}
                  style={{ marginBottom: 12 }}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); onClassFile(e.dataTransfer.files[0]); }}
                >
                  <span className="ic"><UploadCloud size={18} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>Drop a class list to add them in bulk</div>
                    <div style={{ color: T.muted, fontSize: 11.5 }}>CSV or Excel. We map course, professor, campus and date.</div>
                  </div>
                  <span className="btn ghost sm">Browse</span>
                  <input type="file" accept=".csv,.xlsx,.xls" style={{ display: "none" }} onChange={(e) => onClassFile(e.target.files[0])} />
                </label>
                {classMsg && <div style={{ fontSize: 12, color: T.ok, marginBottom: 10 }}>{classMsg}</div>}

                <div style={{ overflowX: "auto" }}>
                  <table className="fixedtable">
                    <colgroup>
                      <col style={{ width: "34%" }} /><col style={{ width: "9%" }} /><col style={{ width: "17%" }} />
                      <col style={{ width: "9%" }} /><col style={{ width: "17%" }} /><col style={{ width: "10%" }} /><col style={{ width: 40 }} />
                    </colgroup>
                    <thead><tr><th scope="col">Course</th><th scope="col">Campus</th><th scope="col">Professor</th><th scope="col">Date</th><th scope="col">Advertised</th><th scope="col">Status</th><th scope="col" aria-label="Remove" /></tr></thead>
                    <tbody>
                      {classes.map((p, i) => (
                        <tr key={p.rid || `class-${i}`}>
                          <td style={{ minWidth: 170 }}><EInput value={p.course} onChange={(v) => updClass(i, { course: v })} placeholder="Course" /></td>
                          <td style={{ minWidth: 80 }}><EInput value={p.campus} onChange={(v) => updClass(i, { campus: v })} placeholder="Campus" /></td>
                          <td style={{ minWidth: 120 }}><EInput value={p.prof} onChange={(v) => updClass(i, { prof: v })} placeholder="Professor" /></td>
                          <td style={{ minWidth: 90 }}><EInput value={p.date} onChange={(v) => updClass(i, { date: v })} placeholder="Date" mono /></td>
                          <td>
                            <span style={{ display: "inline-flex", gap: 5, flexWrap: "wrap" }}>
                              {callList.map((c) => {
                                const on = classHasCall(p, c);
                                return (
                                  <button key={c.id} className={"mini" + (on ? " on" : "")}
                                    style={on ? { borderColor: c.accent, color: "#fff", background: c.accent } : {}}
                                    title={c.topic}
                                    onClick={() => toggleClassCall(i, p, c)}>{c.name}</button>
                                );
                              })}
                            </span>
                          </td>
                          <td>
                            <button className={"mini" + (p.done ? " on" : "")} onClick={() => updClass(i, { done: !p.done })}>
                              {p.done ? <><Check size={11} style={{ verticalAlign: -1 }} /> Done</> : "Planned"}
                            </button>
                          </td>
                          <td><IconBtn onClick={() => rmClass(i)} title="Remove"><Trash2 size={14} /></IconBtn></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card" style={{ marginTop: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div className="eyebrow"><Pizza size={12} style={{ verticalAlign: -2, marginRight: 5 }} />Pizza Q&amp;As · {pizza.filter((p) => p.done).length}/{pizza.length} done</div>
                  <button className="btn ghost sm" onClick={addPizza}><Plus size={14} /> Add Q&amp;A</button>
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table className="fixedtable">
                    <colgroup>
                      <col style={{ width: "36%" }} /><col style={{ width: "12%" }} /><col style={{ width: "11%" }} />
                      <col style={{ width: "14%" }} /><col style={{ width: "11%" }} /><col style={{ width: "11%" }} /><col style={{ width: 40 }} />
                    </colgroup>
                    <thead><tr><th scope="col">Session</th><th scope="col">Date</th><th scope="col">Time</th><th scope="col">Room</th><th scope="col">Registered</th><th scope="col">Status</th><th scope="col" aria-label="Remove" /></tr></thead>
                    <tbody>
                      {pizza.map((p, i) => (
                        <tr key={p.rid || `pizza-${i}`}>
                          <td style={{ minWidth: 180 }}><EInput value={p.title} onChange={(v) => updPizza(i, { title: v })} placeholder="Session" /></td>
                          <td style={{ minWidth: 80 }}><EInput value={p.date} onChange={(v) => updPizza(i, { date: v })} placeholder="Date" mono /></td>
                          <td style={{ minWidth: 70 }}><EInput value={p.time} onChange={(v) => updPizza(i, { time: v })} placeholder="Time" mono /></td>
                          <td style={{ minWidth: 90 }}><EInput value={p.room} onChange={(v) => updPizza(i, { room: v })} placeholder="Room" mono /></td>
                          <td style={{ minWidth: 70 }}><EInput value={p.reg} onChange={(v) => updPizza(i, { reg: v.replace(/\D/g, "") })} placeholder="0" mono align="center" w="56px" /></td>
                          <td>
                            <button className={"mini" + (p.done ? " on" : "")} onClick={() => updPizza(i, { done: !p.done })}>
                              {p.done ? <><Check size={11} style={{ verticalAlign: -1 }} /> Done</> : "Planned"}
                            </button>
                          </td>
                          <td><IconBtn onClick={() => rmPizza(i)} title="Remove"><Trash2 size={14} /></IconBtn></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {view === "selection" && (
            <>
              <PageHead title="Selection pipeline"
                sub={`${JUDGES} judges score out of ${JUDGE_MAX}, so ${MAX_SCORE} is the ceiling. Enter the panel's scores one by one and the total is worked out for you — or type a total if that is all you have. Track who wants to interview each team, then take them to a decision.`} />
              <TabRow>
                <div className="tabs">
                  <button className={selTab === "list" ? "on" : ""} onClick={() => setSelTab("list")}>Interview list</button>
                  <button className={selTab === "board" ? "on" : ""} onClick={() => setSelTab("board")}>Board</button>
                </div>
              </TabRow>

              <div style={{ marginTop: 18 }}>
                {!importedName ? (
                  <label
                    className={"drop" + (dragging ? " drag" : "")}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => { e.preventDefault(); setDragging(false); onFile(e.dataTransfer.files[0]); }}
                  >
                    <span className="ic"><UploadCloud size={19} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>Drop your Airtable export to load the pipeline</div>
                      <div style={{ color: T.muted, fontSize: 12 }}>Excel or CSV. We map team, score, call, flagged-by, interview date and outcome — a “Cybersecurity” or “Special” value lands the team in that call. Showing sample data until you import.</div>
                    </div>
                    <span className="btn ghost sm">Browse</span>
                    <input type="file" accept=".csv,.xlsx,.xls" style={{ display: "none" }} onChange={(e) => onFile(e.target.files[0])} />
                  </label>
                ) : (
                  <div className="importbar">
                    <span style={{ width: 32, height: 32, borderRadius: 9, background: T.paper, color: T.ok, display: "grid", placeItems: "center", flex: "0 0 32px" }}><Check size={16} /></span>
                    <span><b>{teams.length} teams</b> loaded from <span className="mono" style={{ fontSize: 12 }}>{importedName}</span></span>
                    <label className="mini" style={{ cursor: "pointer" }}>
                      Replace file
                      <input type="file" accept=".csv,.xlsx,.xls" style={{ display: "none" }} onChange={(e) => onFile(e.target.files[0])} />
                    </label>
                    <button className="mini" onClick={resetData}><RefreshCw size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Reset to sample</button>
                  </div>
                )}
                {importError && <div style={{ marginTop: 9, fontSize: 12.5, color: T.danger }}>{importError}</div>}
              </div>

              {/* Which call are we looking at? The pipeline is never shown as
                  one undifferentiated list — Regular and each themed call get
                  their own space, colour and counts. */}
              <div className="chiprow" style={{ marginTop: 18 }}>
                <button className={"chip chipx" + (callFilter === "all" ? " on" : "")} onClick={() => setCallFilter("all")}>
                  <span className="lbl">All calls</span><span className="n">{teams.length}</span>
                </button>
                {allGroups.map(({ call, teams: ts }) => (
                  <button
                    key={call.id}
                    title={call.topic}
                    className={"chip chipx" + (callFilter === call.id ? " on" : "")}
                    style={callFilter === call.id
                      ? { background: call.accent, borderColor: call.accent, color: "#fff" }
                      : { borderColor: call.accent, color: call.accent }}
                    onClick={() => setCallFilter(call.id)}
                  >
                    <span className="lbl">{call.name}{call.topic && call.id !== UNASSIGNED ? ` · ${call.topic}` : ""}</span>
                    <span className="n">{ts.length}</span>
                  </button>
                ))}
                {/* A call added by mistake is noticed here, in the way, rather
                    than on the Calls page — so it can go from here. */}
                {(() => {
                  const c = callList.find((x) => x.id === callFilter && !x.fixed);
                  if (!c) return null;
                  return (
                    <button className="mini danger" onClick={() => removeCall(c)}
                      title={`Remove the ${c.name} call — its teams are kept and move to Unassigned`}>
                      <Trash2 size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Remove this call
                    </button>
                  );
                })()}
                <div className="search" style={{ marginLeft: "auto", maxWidth: 260 }}>
                  <Search size={15} style={{ color: T.muted }} />
                  <input placeholder="Search teams…" value={teamQuery} onChange={(e) => setTeamQuery(e.target.value)} aria-label="Search teams" />
                </div>
              </div>

              {selTab === "list" ? (
                <div style={{ marginTop: 18 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
                    <div className="eyebrow">{visibleTeams.length} team{visibleTeams.length === 1 ? "" : "s"} shown · click any field to edit</div>
                    <button className="btn ghost sm"
                      onClick={() => setTeams((ts) => [...ts, blankTeam()])}>
                      <Plus size={14} /> Add team
                    </button>
                  </div>

                  {visibleTeams.length === 0 ? (
                    <div className="card" style={{ color: T.muted, fontSize: 13.5 }}>
                      {teamQuery.trim()
                        ? `No team matches “${teamQuery.trim()}”.`
                        : "No teams in this call yet — drop your Airtable export above, or use “Add team”."}
                    </div>
                  ) : shownGroups.map(({ call, teams: groupTeams }) => {
                    if (!groupTeams.length) return null;
                    const decided = groupTeams.filter((t) => t.outcome).length;
                    const selected = groupTeams.filter((t) => t.outcome === "select").length;
                    return (
                      <div key={call.id}>
                        <div className="callband" style={{ borderTop: `3px solid ${call.accent}` }}>
                          <span className="dot" style={{ background: call.accent }} />
                          <span className="disp" style={{ fontWeight: 700, fontSize: 15 }}>{call.id === UNASSIGNED ? "Unassigned" : `${call.name} call`}</span>
                          {call.topic && <span style={{ color: T.muted, fontSize: 12.5 }}>{call.topic}</span>}
                          <span className="mono" style={{ marginLeft: "auto", fontSize: 11.5, color: T.muted, whiteSpace: "nowrap" }}>
                            {groupTeams.length} team{groupTeams.length === 1 ? "" : "s"} · {decided} decided · {selected} selected
                          </span>
                        </div>
                        <div className="callgroup">
                          <table>
                            <thead>
                              <tr>
                                <th scope="col">Team</th><th scope="col">Call</th><th scope="col">Flagged by</th><th scope="col">Score /{MAX_SCORE}</th>
                                <th scope="col">Agreed?</th><th scope="col">Interview</th><th scope="col">Outcome</th><th scope="col">Next step</th><th scope="col" aria-label="Remove" />
                              </tr>
                            </thead>
                            <tbody>
                              {groupTeams.map((t) => (
                                <tr key={t.id}>
                                  <td style={{ minWidth: 210 }}>
                                    <EInput value={t.name} onChange={(v) => upd(t.id, { name: v })} placeholder="Team name" />
                                    <NoteField value={t.blurb} onChange={(v) => upd(t.id, { blurb: v })} placeholder="What the project is"
                                      style={{ marginTop: 3, border: "1px solid transparent", background: "transparent", fontSize: 12.5, color: T.muted, padding: "4px 8px", resize: "none" }} />
                                  </td>
                                  <td>
                                    <select
                                      value={callFor(t, callList).id}
                                      aria-label={`Call for ${t.name || "this team"}`}
                                      onChange={(e) => upd(t.id, { callId: e.target.value, cohort: undefined })}
                                      style={{ fontFamily: MONO, fontSize: 11.5, padding: "5px 7px", borderRadius: 8, background: T.surface, maxWidth: 130,
                                               border: `1px solid ${callFor(t, callList).accent}`, color: callFor(t, callList).accent, fontWeight: 600 }}>
                                      {callList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                      {callFor(t, callList).id === UNASSIGNED && <option value={UNASSIGNED}>Unassigned</option>}
                                    </select>
                                  </td>
                                  <td style={{ minWidth: 130 }}>
                                    <EInput value={(t.flaggedBy || []).join(", ")} onChange={(v) => upd(t.id, { flaggedBy: v.split(/[,;·]/).map((x) => x.trim()).filter(Boolean) })} placeholder="Judges, Program team" />
                                  </td>
                                  <td>
                                    <ScorePanel rec={t} panel={JUDGES}
                                      label={`Score for ${t.name || "this team"}`}
                                      onChange={(patch) => upd(t.id, patch)} />
                                  </td>
                                  <td><button onClick={() => cycleAgreed(t)} title="Click to cycle: pending → agreed → declined"
                                        style={{ minHeight: 28, display: "inline-flex", alignItems: "center" }}>{agreedPill(t.agreed)}</button></td>
                                  <td style={{ minWidth: 118 }}><EInput value={t.date} onChange={(v) => upd(t.id, { date: v })} placeholder="Set date/time" mono /></td>
                                  <td>
                                    <select value={t.outcome ?? ""} aria-label={`Outcome for ${t.name || "this team"}`} onChange={(e) => upd(t.id, { outcome: e.target.value || null })}
                                      style={{ fontFamily: MONO, fontSize: 12, padding: "5px 7px", border: `1px solid ${T.hairline}`, borderRadius: 8, background: T.surface, color: T.ink }}>
                                      <option value="">Decide…</option>
                                      <option value="select">Selected</option>
                                      <option value="waitlist">Waitlist</option>
                                      <option value="reject">Not selected</option>
                                    </select>
                                  </td>
                                  <td>
                                    <select value={t.stage} aria-label={`Next step for ${t.name || "this team"}`} onChange={(e) => upd(t.id, { stage: e.target.value })}
                                      style={{ fontFamily: MONO, fontSize: 12, padding: "5px 7px", border: `1px solid ${T.hairline}`, borderRadius: 8, background: T.surface, color: T.ink }}>
                                      {STAGES.map((st) => <option key={st.id} value={st.id}>{st.label}</option>)}
                                    </select>
                                  </td>
                                  <td>
                                    <IconBtn title={`Remove ${t.name || "team"} from the pipeline`}
                                      onClick={() => removeTeam(t)}><Trash2 size={14} /></IconBtn>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div className="eyebrow" style={{ marginTop: 18, marginBottom: 8, color: T.muted }}>
                    Drag cards to reorder or move between columns · or use ← →
                    {callFilter === "all" ? " · the stripe on each card is its call" : ""}
                  </div>
                  <div className="board">
                    {STAGES.map((st, si) => {
                      const items = visibleTeams.filter((t) => t.stage === st.id);
                      return (
                        <div key={st.id} className="col"
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => { e.preventDefault(); if (dragId) moveTeam(dragId, st.id, null); setDragId(null); }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span className="eyebrow">{st.label}</span>
                            <span className="mono" style={{ fontSize: 11, color: T.muted }}>{items.length}</span>
                          </div>
                          {items.length === 0 && <div style={{ color: T.muted, fontSize: 11.5, marginTop: 10 }}>Drop here</div>}
                          {items.map((t) => {
                            const call = callFor(t, callList);
                            return (
                              <div key={t.id} className="kchip" draggable
                                onDragStart={() => setDragId(t.id)}
                                onDragEnd={() => setDragId(null)}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (dragId && dragId !== t.id) moveTeam(dragId, t.stage, t.id); setDragId(null); }}
                                style={{ opacity: dragId === t.id ? 0.4 : 1, cursor: "grab", borderLeft: `3px solid ${call.accent}` }}>
                                <div style={{ fontWeight: 600, fontSize: 13 }}>{t.name || "Untitled"}</div>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 7, gap: 6 }}>
                                  <span className="calltag" style={{ background: call.accent }}>{call.name}</span>
                                  <span className="mono" style={{ fontSize: 12, fontWeight: 600 }}
                                    title={hasBreakdown(t) ? `${judgesIn(t, JUDGES)} of ${JUDGES} judges in` : undefined}>
                                    {totalScore(t, JUDGES) != null ? `${totalScore(t, JUDGES)}/${MAX_SCORE}` : "—"}
                                  </span>
                                </div>
                                <div style={{ display: "flex", gap: 6, marginTop: 9, alignItems: "center" }}>
                                  <button className="mini" aria-label="Move to previous stage" style={{ flex: 1, opacity: si === 0 ? 0.35 : 1 }} disabled={si === 0} onClick={() => upd(t.id, { stage: STAGES[si - 1].id })}>←</button>
                                  <button className="mini" aria-label="Move to next stage" style={{ flex: 1, opacity: si === STAGES.length - 1 ? 0.35 : 1 }} disabled={si === STAGES.length - 1} onClick={() => upd(t.id, { stage: STAGES[si + 1].id })}>→</button>
                                  {/* The list has a row delete; the board had none, so a
                                      card dragged in by mistake could only go from the list. */}
                                  <IconBtn title={`Remove ${t.name || "this team"} from the pipeline`} onClick={() => removeTeam(t)}><Trash2 size={13} /></IconBtn>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}

          {view === "teams" && (() => {
            const p1Items = trackerItems || [];
            const p1Follow = trackerSummary(profiles, p1Items).followup;
            /* How the open team's money is kept: itemised under Payments, or
               still the single figure typed in before that card existed. */
            const p1PayN = activeProfile ? (activeProfile.payments || []).length : 0;
            const openP1 = (pid) => { setActiveProfileId(pid); setProfileCallFilter("all"); setTeamsTab("profiles"); };
            return (
            <>
              <PageHead title={`Phase I teams · cycle ${viewedCycle.label}`}
                sub="The seed year, from kickoff to Demo Day: each team's people, seed budget, documents, deliverables and monthly check-ins. Teams funded at Demo Day carry on under Phase II teams." />
              <PhaseTabs tab={teamsTab} onTab={setTeamsTab} owed={deliverables} followups={p1Follow}
                onAdd={() => { const p = blankProfile(null); setProfiles((ps) => [...ps, p]); setTeamsTab("profiles"); setActiveProfileId(p.id); }}
                filter={{
                  noun: "Call", value: profileCallFilter, onChange: setProfileCallFilter, allCount: profileRows.length,
                  options: teamFilterGroups.map(({ call, teams: ps }) => ({
                    id: call.id, count: ps.length,
                    label: `${call.name}${call.topic && call.id !== UNASSIGNED ? ` · ${call.topic}` : ""}`,
                  })),
                }} />
              {missingProfiles.length > 0 && (
                <Handoff
                  text={`${missingProfiles.length} team${missingProfiles.length === 1 ? " was" : "s were"} selected but ${missingProfiles.length === 1 ? "isn't" : "aren't"} set up here yet.`}
                  action={`Add ${missingProfiles.length === 1 ? "it" : "them"}`} onClick={createMissingProfiles} />
              )}

              {teamsTab === "contacts" ? (
                <ContactsTab rows={visibleContacts} groupLabel="Call" showCycle
                  onPrint={(rows) => printContacts(rows, "Phase I")}
                  emptyText="No contacts in this view. People come from each team's People section — one per line, name and email."
                  tools={archive === null ? (
                    <button className="mini" onClick={loadArchive} disabled={archiveBusy} title="Also read the team profiles stored for every past cycle">
                      {archiveBusy ? "Loading past cycles…" : "+ Include past cycles"}
                    </button>
                  ) : (
                    <button className="mini on" onClick={() => setArchive(null)} title="Show this cycle only">
                      <Check size={11} style={{ verticalAlign: -1, marginRight: 4 }} />
                      Past cycles shown{archive.length ? "" : " · none found"}
                    </button>
                  )} />
              ) : teamsTab === "deliverables" ? (
                <DeliverablesTab teams={visibleProfiles} summary={shownDeliverables}
                  scopeNote={profileCallFilter !== "all" ? filteredCallName : ""} elsewhere={deliverables.outstanding}
                  onSubmit={(pid, id) => updSub(pid, "deliverables", id, { status: "submitted" })}
                  onOpen={openP1} onAssign={assignP1} />
              ) : teamsTab === "tracker" ? (
                <TrackerTab teams={visibleProfiles} items={p1Items} setItems={setTrackerItems}
                  scopeNote={profileCallFilter !== "all" ? filteredCallName : ""}
                  onSet={trackP1} onOpen={openP1} />
              ) : profiles.length === 0 ? (
                <div className="card" style={{ marginTop: 16, color: T.muted, fontSize: 13.5 }}>
                  No Phase I teams yet. They come from the teams marked Selected in Selection, or add one with “Add team”.
                </div>
              ) : (
                <>
                  <Figures items={[
                    { n: visibleProfiles.filter(isRunning).length, l: `Teams running${profileCallFilter !== "all" ? ` in ${filteredCallName}` : ""}` },
                    { n: fmtMoney(cohortBudget.allocated), l: `Seed budgets · ${cohortBudget.withBudget} team${cohortBudget.withBudget === 1 ? "" : "s"}` },
                    { n: fmtMoney(cohortBudget.paid), l: "Paid out so far" },
                    { n: fmtMoney(Math.max(cohortBudget.allocated - cohortBudget.paid, 0)),
                      l: cohortBudget.over > 0 ? `Still to pay · ${cohortBudget.over} over budget` : "Still to pay",
                      tone: cohortBudget.over > 0 ? T.danger : undefined },
                  ]} />

                  {visibleProfiles.length === 0 ? (
                    <div className="card" style={{ marginTop: 16, color: T.muted, fontSize: 13.5 }}>
                      No teams in this call yet. Open a team from another call and change its call, or add one.
                    </div>
                  ) : (
                    <div className="workspace">
                      <TeamList activeId={activeProfile && activeProfile.id} onPick={setActiveProfileId}
                        items={p1Items} moneyOf={(p) => ({ granted: budgetOf(p), used: paidOf(p) })}
                        groups={shownProfileGroups.map(({ call, teams: ps }) => ({
                          id: call.id, accent: call.accent, teams: ps,
                          label: call.id === UNASSIGNED ? "Unassigned" : `${call.name} call`,
                        }))} />
                      {activeProfile && (
                        <div className="teamdetail">
                          <TeamHeader rec={activeProfile} name={activeProfile.name}
                            onName={(v) => updProfile(activeProfile.id, { name: v })}
                            onChange={(patch) => updProfile(activeProfile.id, patch)}
                            followups={followupsOf(activeProfile, p1Items)}
                            groupControl={
                              <select value={profileCall(activeProfile).id}
                                aria-label={`Call for ${activeProfile.name || "this team"}`}
                                title="Which call this team applied to — changing it moves the team to that group"
                                onChange={(e) => setProfileCall(activeProfile.id, e.target.value)}
                                style={{ fontFamily: MONO, fontSize: 11.5, padding: "5px 7px", borderRadius: 8, background: T.surface, maxWidth: 210,
                                         border: `1px solid ${profileCall(activeProfile).accent}`, color: profileCall(activeProfile).accent, fontWeight: 600 }}>
                                {callList.map((c) => <option key={c.id} value={c.id}>{c.name}{c.topic ? ` — ${c.topic}` : ""}</option>)}
                                {profileCall(activeProfile).id === UNASSIGNED && <option value={UNASSIGNED}>Unassigned</option>}
                              </select>
                            } />
                          <div className="teamcols">
                            <div>
                              <PeopleCard rec={activeProfile} onChange={(patch) => updProfile(activeProfile.id, patch)}
                                membersHint="No members yet, so this team won't appear on attendance lists or in Contacts." />
                              <FundingBlock grantedLabel="Seed budget" granted={budgetOf(activeProfile)}
                                usedLabel="Paid out" used={paidOf(activeProfile)}
                                footnote={p1PayN
                                  ? ledgerNote(activeProfile)
                                  : "drawn from the team's Financial Services account — record each payment under Payments"}
                                grantedInput={
                                  <span className="moneyfield"><span className="cur">$</span>
                                    <MoneyInput value={activeProfile.budget} w="86px" placeholder="0" ariaLabel="Seed-year budget"
                                      onChange={(v) => updProfile(activeProfile.id, { budget: v })} />
                                  </span>
                                }
                                usedInput={p1PayN ? (
                                  /* Itemised: the figure is the ledger's total, read here and
                                     changed under Payments, exactly as in Phase II. */
                                  <span className="mono" title="The total of the payments recorded — change it under Payments"
                                    style={{ display: "inline-block", fontSize: 13, padding: "6px 2px",
                                             color: paidOf(activeProfile) > budgetOf(activeProfile) ? T.danger
                                               : budgetOf(activeProfile) > 0 && paidOf(activeProfile) >= budgetOf(activeProfile) ? T.ok : T.ink }}>
                                    {fmtMoney(paidOf(activeProfile))}
                                  </span>
                                ) : (
                                  /* Nothing itemised yet: the single figure teams were given
                                     before this ledger existed stays readable and editable. */
                                  <span className={"moneyfield" + (budgetOf(activeProfile) > 0 && paidOf(activeProfile) === 0 ? " empty" : "")}
                                    title={budgetOf(activeProfile) > 0 && paidOf(activeProfile) === 0 ? "Nothing paid out yet" : undefined}>
                                    <span className="cur">$</span>
                                    <MoneyInput value={activeProfile.spent} w="86px" placeholder="0" ariaLabel="Paid out"
                                      onChange={(v) => updProfile(activeProfile.id, { spent: v })} />
                                  </span>
                                )} />
                              <PaymentsCard rec={activeProfile}
                                onAdd={(blank) => addPayment(activeProfile.id, blank)}
                                onUpd={(id, patch) => updSub(activeProfile.id, "payments", id, patch)}
                                onRm={(id) => rmSub(activeProfile.id, "payments", id)} />
                              <Section title="Documents"><TeamDocs rec={activeProfile} onChange={(patch) => updProfile(activeProfile.id, patch)} bare /></Section>
                            </div>
                            <div>
                              <DeliverablesCard items={activeProfile.deliverables}
                                onAdd={(blank) => addSub(activeProfile.id, "deliverables", blank)}
                                onUpd={(id, patch) => updSub(activeProfile.id, "deliverables", id, patch)}
                                onRm={(id) => rmSub(activeProfile.id, "deliverables", id)} />
                              <CheckinsCard rec={activeProfile}
                                onAdd={(blank) => addSub(activeProfile.id, "meetings", blank)}
                                onUpd={(id, patch) => updSub(activeProfile.id, "meetings", id, patch)}
                                onRm={(id) => rmSub(activeProfile.id, "meetings", id)} />
                            </div>
                          </div>
                          <Section title="Notes">
                            <NoteField value={activeProfile.notes} onChange={(v) => updProfile(activeProfile.id, { notes: v })} label="Notes"
                              placeholder="Anything worth remembering — context, risks, decisions, who said what. Grows as you type." minRows={4} />
                          </Section>
                          <div className="teamfoot">
                            <button className="mini danger" onClick={() => rmProfile(activeProfile.id)}>
                              <Trash2 size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Remove {activeProfile.name || "this team"}…
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
            );
          })()}

          {view === "planning" && (
            <>
              <PageHead title="Planning & critical dates"
                sub="The year's milestones — and an owned checklist for every event, from Kickoff to Demo Day." />

              <div className="card" style={{ marginTop: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <div className="eyebrow">Program year · critical dates</div>
                  <button className="btn ghost sm" onClick={() => setEvDraft((d) => ({ open: !d.open, m: "Sep", label: "", color: PALETTE[2].hex, idx: null }))}>
                    <Plus size={14} /> Add date
                  </button>
                </div>

                {evDraft.open && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14, padding: 12, background: T.paper, borderRadius: 12 }}>
                    <select value={evDraft.m} onChange={(e) => setEvDraft({ ...evDraft, m: e.target.value })}
                      style={{ padding: "8px 10px", border: `1px solid ${T.hairline}`, borderRadius: 9, fontFamily: "inherit", fontSize: 13, background: T.surface, color: T.ink }}>
                      {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                    <input value={evDraft.label} onChange={(e) => setEvDraft({ ...evDraft, label: e.target.value })} placeholder="Event (e.g. Judges briefing)"
                      style={{ flex: 1, minWidth: 160, padding: "8px 10px", border: `1px solid ${T.hairline}`, borderRadius: 9, fontFamily: "inherit", fontSize: 13, background: T.surface, color: T.ink }} />
                    <div style={{ display: "flex", gap: 6 }}>
                      {PALETTE.slice(0, 6).map((p) => (
                        <button key={p.hex} title={p.name} onClick={() => setEvDraft({ ...evDraft, color: p.hex })}
                          style={{ width: 22, height: 22, borderRadius: 999, background: p.hex, border: evDraft.color === p.hex ? `2px solid ${T.ink}` : "2px solid transparent" }} />
                      ))}
                    </div>
                    <button className="btn" style={{ background: evDraft.color }} onClick={() => {
                      if (!evDraft.label.trim()) return;
                      const item = { m: evDraft.m, label: evDraft.label.trim(), date: evDraft.m, color: evDraft.color, custom: true };
                      setEvents((ev) => evDraft.idx != null ? ev.map((x, j) => (j === evDraft.idx ? { ...x, ...item } : x)) : [...ev, item]);
                      setEvDraft({ open: false, m: "Sep", label: "", color: PALETTE[2].hex, idx: null });
                    }}>{evDraft.idx != null ? "Save" : "Add"}</button>
                    {evDraft.idx != null && (
                      <button className="btn ghost" onClick={() => { setEvents((ev) => ev.filter((_, j) => j !== evDraft.idx)); setEvDraft({ open: false, m: "Sep", label: "", color: PALETTE[2].hex, idx: null }); }}>Remove</button>
                    )}
                    <button className="btn ghost" onClick={() => setEvDraft({ open: false, m: "Sep", label: "", color: PALETTE[2].hex, idx: null })}>Cancel</button>
                  </div>
                )}

                <div className="calstrip">
                  {MONTHS.map((m) => {
                    const evs = events.filter((c) => c.m === m);
                    return (
                      <div key={m} className={"calcell" + (m === CURRENT ? " cur" : "")}>
                        <div className="mo">{m}</div>
                        {evs.map((e, k) => {
                          const bg = e.color ? e.color : e.key ? accent : e.label === "Homecoming" ? T.gold : T.muted;
                          return (
                            <button key={e.rid || `${m}-${k}`} className="evt" title={`${e.label} — click to edit`} style={{ background: bg, color: inkOn(bg) }}
                              onClick={() => { const idx = events.indexOf(e); setEvDraft({ open: true, m: e.m, label: e.label, color: bg, idx }); }}>
                              {e.label}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
                <div style={{ color: T.muted, fontSize: 11.5, marginTop: 9 }}>Tip: click any date to edit it, or use “Add date” for a new one.</div>
              </div>

              <div className="grid resp" style={{ gridTemplateColumns: "1.35fr 1fr", marginTop: 16 }}>
                <div className="card">
                  <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
                    {evList.map((ev) => {
                      const d = ev.items.filter((i) => i.done).length;
                      return (
                        <button key={ev.id} className={"chip" + (activeEv && activeEv.id === ev.id ? " on" : "")} onClick={() => setActiveEvId(ev.id)}>
                          {ev.name} <span className="mono" style={{ fontSize: 10, opacity: 0.8 }}>{d}/{ev.items.length}</span>
                        </button>
                      );
                    })}
                    <button className="chip" onClick={addEvent}><Plus size={12} style={{ verticalAlign: -2 }} /> Event</button>
                  </div>

                  {activeEv ? (() => {
                    const evDone = activeEv.items.filter((i) => i.done).length;
                    const evTotal = activeEv.items.length;
                    const evPct = evTotal ? Math.round((evDone / evTotal) * 100) : 0;
                    const groups = [...new Set(activeEv.items.map((i) => i.group))];
                    return (
                      <>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <EInput value={activeEv.name} onChange={(v) => updEvent(activeEv.id, { name: v })} placeholder="Event name" />
                              <EInput value={activeEv.date} onChange={(v) => updEvent(activeEv.id, { date: v })} placeholder="Date" mono w="86px" />
                            </div>
                            <div style={{ color: T.muted, fontSize: 12.5, paddingLeft: 8 }}>{evDone} of {evTotal} steps done</div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "0 0 auto" }}>
                            <div className="disp" style={{ fontSize: 30, fontWeight: 800, color: accent }}>{evPct}%</div>
                            <IconBtn onClick={() => rmEvent(activeEv.id)} title="Remove this event"><Trash2 size={14} /></IconBtn>
                          </div>
                        </div>
                        <div className="track" style={{ marginTop: 12 }}><div style={{ width: evPct + "%", background: accent }} /></div>
                        {groups.map((group) => (
                          <div key={group} style={{ marginTop: 16 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                              <div className="eyebrow">{group}</div>
                              <button className="mini" style={{ fontSize: 11 }} onClick={() => addEvItem(activeEv.id, group)}><Plus size={11} style={{ verticalAlign: -1 }} /> Step</button>
                            </div>
                            {activeEv.items.filter((c) => c.group === group).map((c) => (
                              <div key={c.id} className={"chk" + (c.done ? " done" : "")} style={{ cursor: "default" }}>
                                <button onClick={() => toggleEvItem(activeEv.id, c.id)} title="Check off" style={{ flex: "0 0 auto", display: "grid", placeItems: "center" }}>
                                  {c.done ? <CheckCircle2 size={17} style={{ color: accent }} /> : <Circle size={17} style={{ color: T.muted }} />}
                                </button>
                                <EInput value={c.label} onChange={(v) => updEvItem(activeEv.id, c.id, { label: v })} placeholder="Step" />
                                <EInput value={c.owner} onChange={(v) => updEvItem(activeEv.id, c.id, { owner: v })} placeholder="Owner" w="120px" align="right" />
                                <IconBtn onClick={() => rmEvItem(activeEv.id, c.id)} title="Remove" style={{ flex: "0 0 auto" }}><Trash2 size={13} /></IconBtn>
                              </div>
                            ))}
                          </div>
                        ))}
                        <button className="mini" style={{ marginTop: 14 }} onClick={() => addEvGroup(activeEv.id)}><Plus size={11} style={{ verticalAlign: -1 }} /> Group</button>
                      </>
                    );
                  })() : (
                    <div style={{ color: T.muted, fontSize: 13 }}>No events yet — add one above.</div>
                  )}
                </div>

                <div className="card" style={{ alignSelf: "flex-start" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <div className="eyebrow">Road to Demo Day</div>
                    <button className="btn ghost sm" onClick={addRoad}><Plus size={13} /> Team</button>
                  </div>
                  <div style={{ color: T.muted, fontSize: 12.5, marginBottom: 8 }}>Edit names and dates seen. Click the status to cycle.</div>
                  {road.map((t, i) => {
                    const meta = t.status === "ready" ? { c: T.ok, l: "Ready" } : t.status === "progress" ? { c: T.warnInk, l: "In progress" } : { c: T.muted, l: "Not started" };
                    return (
                      <div key={t.rid || `road-${i}`} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "9px 0", borderBottom: i === road.length - 1 ? "none" : `1px solid ${T.hairline}` }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <EInput value={t.team} onChange={(v) => updRoad(i, { team: v })} placeholder="Team" />
                          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 1, flexWrap: "wrap" }}>
                            <span className="mono" style={{ color: T.muted, fontSize: 10.5, paddingLeft: 8 }}>seen</span>
                            <EInput value={t.lastSeen} onChange={(v) => updRoad(i, { lastSeen: v })} placeholder="—" mono w="64px" ariaLabel="Last seen" />
                            <button className="mono" title="Log another rehearsal run" style={{ fontSize: 10.5, color: T.muted, border: `1px solid ${T.hairline}`, borderRadius: 6, padding: "5px 8px", minHeight: 26 }}
                              onClick={() => updRoad(i, { runs: (Number(t.runs) || 0) + 1 })}>{t.runs} run{Number(t.runs) === 1 ? "" : "s"} +</button>
                          </div>
                          <NoteField value={t.note} onChange={(v) => updRoad(i, { note: v })}
                            placeholder="Rehearsal feedback — what to fix before the next run"
                            minRows={1} style={{ marginTop: 6, fontSize: 12.5 }} />
                        </div>
                        <button className="mini" onClick={() => cycleRoad(i)} title="Click to change the status"
                          style={{ borderColor: meta.c, color: meta.c, whiteSpace: "nowrap", marginTop: 2, minWidth: 92, textAlign: "center" }}>{meta.l}</button>
                        <IconBtn title="Remove team" style={{ marginTop: 4 }} onClick={() => rmRoad(i)}><Trash2 size={13} /></IconBtn>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="card" style={{ marginTop: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 6 }}>
                  <div>
                    <div className="eyebrow">Demo Day results · cycle {viewedCycle.label}</div>
                    <div style={{ color: T.muted, fontSize: 12.5, marginTop: 3 }}>Record each team's pitch, awards and Phase II funding — then publish the cohort into the success library.</div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {missingResults.length > 0 && (
                      <button className="btn ghost sm" onClick={addMissingResults}>
                        <Plus size={13} /> Add {missingResults.length} selected team{missingResults.length === 1 ? "" : "s"}
                      </button>
                    )}
                    <button className="btn sm" onClick={publishResults}>
                      <Trophy size={13} /> Publish to library
                    </button>
                  </div>
                </div>
                {results.length === 0 ? (
                  <div style={{ color: T.muted, fontSize: 13, padding: "10px 0" }}>
                    No results yet. {missingResults.length ? "Use “Add selected teams” to pull in the cohort." : "Teams appear here once the pipeline has Selected outcomes."}
                  </div>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table>
                      <thead><tr>
                        <th scope="col">Team</th><th scope="col">Pitched</th>
                        <th scope="col">Pitch score /{MAX_SCORE}</th>
                        <th scope="col">Awards</th><th scope="col">Phase II</th><th scope="col">Amount /yr</th>
                        <th scope="col">Note</th><th scope="col" aria-label="Remove" />
                      </tr></thead>
                      <tbody>
                        {results.map((r) => (
                          <tr key={r.id}>
                            <td style={{ minWidth: 170 }}><EInput value={r.team} onChange={(v) => updResult(r.id, { team: v })} placeholder="Team" /></td>
                            <td>
                              <button className={"mini" + (r.pitched ? " on" : "")} onClick={() => updResult(r.id, { pitched: !r.pitched })}>
                                {r.pitched ? <><Check size={11} style={{ verticalAlign: -1 }} /> Yes</> : "—"}
                              </button>
                            </td>
                            <td style={{ minWidth: 150 }}>
                              {/* The pitch that decides Phase 2 funding used to
                                  leave nothing behind but a tick. */}
                              <ScorePanel rec={r} panel={JUDGES}
                                label={`Demo Day score for ${r.team || "this team"}`}
                                onChange={(patch) => updResult(r.id, patch)} />
                            </td>
                            <td style={{ minWidth: 210 }}>
                              <span style={{ display: "inline-flex", gap: 5, flexWrap: "wrap" }}>
                                {AWARDS.map((a) => {
                                  const on = r.awards.includes(a);
                                  return (
                                    <button key={a} className="mini" onClick={() => toggleResultAward(r.id, a)}
                                      style={on ? { borderColor: AWARD_COLOR[a], color: a === "Most Innovative" ? T.ink : "#fff", background: AWARD_COLOR[a] } : {}}>{a}</button>
                                  );
                                })}
                              </span>
                            </td>
                            <td>
                              <button className={"mini" + (r.phase2 ? " on" : "")} onClick={() => updResult(r.id, { phase2: !r.phase2 })}>
                                {r.phase2 ? "Phase II" : "—"}
                              </button>
                            </td>
                            <td style={{ minWidth: 96 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                                <span className="mono" style={{ color: T.muted, fontSize: 12 }}>$</span>
                                <MoneyInput value={r.amount} onChange={(v) => updResult(r.id, { amount: v })} placeholder="0" w="80px"
                                  ariaLabel={`Phase II amount for ${r.team || "this team"}`}
                                  title={Number(r.amount) > MAX_AWARD ? `Above the $${MAX_AWARD.toLocaleString()}/yr maximum` : undefined} />
                              </div>
                            </td>
                            <td style={{ minWidth: 200 }}><NoteField value={r.note} onChange={(v) => updResult(r.id, { note: v })} placeholder="Traction note" minRows={1} style={{ fontSize: 12.5 }} /></td>
                            <td><IconBtn onClick={() => rmResult(r.id)} title="Remove"><Trash2 size={14} /></IconBtn></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {view === "programming" && (
            <>
              <PageHead title="Events & attendance · Sep → Mar"
                sub="The presentation series that leads each cohort to Demo Day, and who came. Tick a session once it's held." />
              <TabRow right={progTab === "sessions" ? (
                <>
                  <span className="mono" style={{ fontSize: 12, color: T.muted }}>{sessions.filter((s) => s.done).length}/{sessions.length} held</span>
                  <button className="btn ghost sm" onClick={printCalendar} title="Open a printable Calendar of Activities">
                    <Download size={14} /> Print calendar
                  </button>
                </>
              ) : (
                <button className="btn ghost sm" onClick={printAttendanceGrid} title="Print the full attendance record">
                  <Download size={14} /> Print full record
                </button>
              )}>
                  <div className="tabs">
                    <button className={progTab === "sessions" ? "on" : ""} onClick={() => setProgTab("sessions")}>Sessions</button>
                    <button className={progTab === "attendance" ? "on" : ""} onClick={() => setProgTab("attendance")}>Attendance</button>
                  </div>
              </TabRow>

              {progTab === "sessions" && (<>
              <div className="card" style={{ marginTop: 20 }}>
                {sessions.length > 0 && (
                  <div className="sessionrow" style={{ display: "flex", gap: 12, alignItems: "center", paddingBottom: 8, borderBottom: `1px solid ${T.hairline}` }}>
                    <span style={{ flex: "0 0 12px" }} />
                    <span className="eyebrow" style={{ flex: "0 0 106px" }}>Date &amp; time</span>
                    <span className="eyebrow" style={{ flex: 1, minWidth: 160 }}>Session &amp; speaker</span>
                    <span className="eyebrow" style={{ flex: "0 0 84px" }}>Place</span>
                    <span className="eyebrow" style={{ flex: "0 0 112px" }}>Room booking</span>
                    <span className="eyebrow" style={{ flex: "0 0 auto" }}>Order</span>
                    <span className="eyebrow" style={{ flex: "0 0 auto" }}>Status</span>
                    <span style={{ flex: "0 0 auto", width: 60 }} />
                  </div>
                )}
                <div>
                  {sessions.map((s, i) => {
                    const color = s.kind === "milestone" ? accent : s.kind === "community" ? T.gold : s.kind === "meeting" ? T.info : T.muted;
                    return (
                      <div key={s.sid || `session-${i}`} className="sessionrow" style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 0", borderBottom: i === sessions.length - 1 ? "none" : `1px solid ${T.hairline}` }}>
                        <span style={{ width: 12, height: 12, borderRadius: 999, background: s.done ? color : T.surface, boxShadow: `0 0 0 2px ${color}`, marginTop: 9, flex: "0 0 12px" }} />
                        <div style={{ width: 106, flex: "0 0 106px" }}>
                          <EInput value={s.date} onChange={(v) => setSessions((ss) => ss.map((x, j) => (j === i ? { ...x, date: v } : x)))} placeholder="Date" mono ariaLabel="Session date" />
                          <EInput value={s.time} onChange={(v) => setSessions((ss) => ss.map((x, j) => (j === i ? { ...x, time: v } : x)))} placeholder="Time" mono ariaLabel="Session time" />
                        </div>
                        <div style={{ flex: 1, minWidth: 160 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <EInput value={s.title} onChange={(v) => setSessions((ss) => ss.map((x, j) => (j === i ? { ...x, title: v } : x)))} placeholder="Session title" />
                            {s.kind === "milestone" && <Sparkles size={14} style={{ color: accent, flex: "0 0 auto" }} />}
                          </div>
                          <EInput value={s.who} onChange={(v) => setSessions((ss) => ss.map((x, j) => (j === i ? { ...x, who: v } : x)))} placeholder="Speaker" />
                        </div>
                        <div style={{ width: 84, flex: "0 0 84px", marginTop: 1 }}>
                          <EInput value={s.place} onChange={(v) => setSessions((ss) => ss.map((x, j) => (j === i ? { ...x, place: v } : x)))} placeholder="Room" mono ariaLabel="Room" />
                        </div>
                        <div style={{ width: 112, flex: "0 0 112px", marginTop: 1, display: "flex", flexDirection: "column", gap: 3 }}>
                          <button className="mini" onClick={() => setSessions((ss) => ss.map((x, j) => (j === i ? { ...x, roomRequested: !x.roomRequested } : x)))}
                            style={{ fontSize: 10.5, padding: "3px 7px", display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap", borderColor: s.roomRequested ? T.info : T.hairline, color: s.roomRequested ? T.info : T.muted }} title="Room request sent to Facilities">
                            {s.roomRequested ? <Check size={11} /> : <Circle size={10} />} Request sent
                          </button>
                          <button className="mini" onClick={() => setSessions((ss) => ss.map((x, j) => (j === i ? { ...x, roomConfirmed: !x.roomConfirmed } : x)))}
                            style={{ fontSize: 10.5, padding: "3px 7px", display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap", borderColor: s.roomConfirmed ? T.ok : T.hairline, color: s.roomConfirmed ? T.ok : T.muted }} title="Room booking confirmed">
                            {s.roomConfirmed ? <CheckCircle2 size={11} /> : <Circle size={10} />} Confirmed
                          </button>
                        </div>
                        <div style={{ display: "flex", gap: 2, marginTop: 3, flex: "0 0 auto" }}>
                          <IconBtn title="Move up" disabled={i === 0} onClick={() => moveSession(i, -1)}><ChevronUp size={15} /></IconBtn>
                          <IconBtn title="Move down" disabled={i === sessions.length - 1} onClick={() => moveSession(i, 1)}><ChevronDown size={15} /></IconBtn>
                        </div>
                        {(() => {
                          /* A date that has gone by without the session being
                             marked used to keep reading "Upcoming" for ever. */
                          const left = daysUntil(parseProgramDate(s.date, viewedCycle.id));
                          const missed = !s.done && left !== null && left < 0;
                          const tone = s.done ? T.ok : missed ? T.warnInk : left === 0 ? accent : T.muted;
                          return (
                            <button onClick={() => setSessions((ss) => ss.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
                              className="mini" title={s.done ? "Held — click to undo" : missed ? "This date has passed. Click if the session was held, or change its date." : "Click once the session has been held"}
                              style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 5, whiteSpace: "nowrap", minWidth: 96,
                                       borderColor: s.done ? T.ok : missed ? T.warn : T.hairline, color: tone, background: missed ? T.warnTint : T.surface }}>
                              {s.done ? <CheckCircle2 size={14} /> : <Circle size={14} />}{s.done ? "Held" : missed ? "Was it held?" : left === 0 ? "Today" : "Upcoming"}
                            </button>
                          );
                        })()}
                        <IconBtn onClick={() => printSignIn(s)} title="Print attendance sheet for this session" style={{ marginTop: 8 }}><Download size={14} /></IconBtn>
                        <IconBtn title="Remove session" style={{ marginTop: 8 }} onClick={() => rmSession(i)}><Trash2 size={14} /></IconBtn>
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 18, paddingTop: 16, borderTop: `1px solid ${T.hairline}`, flexWrap: "wrap" }}>
                  <input value={psDraft.date} onChange={(e) => setPsDraft({ ...psDraft, date: e.target.value })} placeholder="Date"
                    style={{ width: 76, padding: "8px 10px", border: `1px solid ${T.hairline}`, borderRadius: 9, fontFamily: "inherit", fontSize: 13, background: T.surface, color: T.ink }} />
                  <input value={psDraft.title} onChange={(e) => setPsDraft({ ...psDraft, title: e.target.value })} placeholder="Session title"
                    style={{ flex: 2, minWidth: 160, padding: "8px 10px", border: `1px solid ${T.hairline}`, borderRadius: 9, fontFamily: "inherit", fontSize: 13, background: T.surface, color: T.ink }} />
                  <input value={psDraft.who} onChange={(e) => setPsDraft({ ...psDraft, who: e.target.value })} placeholder="Speaker"
                    style={{ flex: 1, minWidth: 120, padding: "8px 10px", border: `1px solid ${T.hairline}`, borderRadius: 9, fontFamily: "inherit", fontSize: 13, background: T.surface, color: T.ink }} />
                  <button className="btn" onClick={() => {
                    if (!psDraft.title.trim()) return;
                    setSessions((ss) => [...ss, { sid: uid(), date: psDraft.date.trim() || "TBD", time: "16:00–18:00", place: "EV2.309", title: psDraft.title.trim(), who: psDraft.who.trim() || "TBD", kind: "talk", done: false }]);
                    setPsDraft({ date: "", title: "", who: "" });
                  }}><Plus size={15} /> Add</button>
                </div>
              </div>
              </>)}

              {progTab === "attendance" && (<>
                {/* The roster check: every Phase I team must be on the list. */}
                {gapCount === 0 ? (
                  rosterTeams.length > 0 && (
                    <div role="status" style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 16, fontSize: 13, color: T.ok }}>
                      <CheckCircle2 size={15} /> All {rosterTeams.filter((t) => !t.withdrawn).length} Phase I teams are on the attendance list.
                    </div>
                  )
                ) : (
                  <div className="card" role="alert" style={{ marginTop: 16, borderColor: T.warn, background: "#FFFBF1" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 14, color: T.warnInk }}>
                      <AlertTriangle size={15} /> {gapCount} team{gapCount === 1 ? " is" : "s are"} missing from the attendance list
                    </div>
                    <div style={{ fontSize: 12.5, color: T.muted, margin: "4px 0 6px" }}>
                      The list is built from each Phase I team's members. Fix these so nobody is left off a session.
                    </div>
                    {gaps.noProfile.map((t) => (
                      <div key={"np-" + t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${T.hairline}`, flexWrap: "wrap" }}>
                        <div style={{ flex: 1, minWidth: 180 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t.name || "Untitled"}</div>
                          <div style={{ fontSize: 12, color: T.muted }}>Selected, but not set up as a Phase I team yet</div>
                        </div>
                        <button className="btn ghost sm" onClick={() => setUpTeam(t)}>
                          <Plus size={13} /> Add to Phase I
                        </button>
                      </div>
                    ))}
                    {gaps.noMembers.map((p) => (
                      <div key={"nm-" + p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${T.hairline}`, flexWrap: "wrap" }}>
                        <div style={{ flex: 1, minWidth: 180 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{p.name || "Untitled"}</div>
                          <div style={{ fontSize: 12, color: T.muted }}>No members listed</div>
                        </div>
                        <button className="btn ghost sm" onClick={() => openAddMembers(p.id)}>
                          <Users size={13} /> Add members
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {rosterTeams.length === 0 ? (
                  gaps.noProfile.length === 0 && (
                    <div className="card" style={{ marginTop: 20, color: T.muted, fontSize: 13.5 }}>
                      No Phase I teams yet. Attendance is built from the member lists in <button onClick={() => setView("teams")} style={{ color: accent, fontWeight: 600, textDecoration: "underline" }}>Phase I teams</button> — add one person per line (name and email) and they'll appear here.
                    </div>
                  )
                ) : (() => {
                  const cur = sessions.find((s) => s.sid === attSessionId) || sessions[0];
                  if (!cur) return <div className="card" style={{ marginTop: 20, color: T.muted, fontSize: 13.5 }}>Add a session first.</div>;
                  const st = attStats(cur.sid);
                  const pill = { present: { bg: T.okTint, fg: T.okInk, lbl: "Present" }, absent: { bg: T.dangerTint, fg: T.dangerInk, lbl: "Absent" }, excused: { bg: "#FBF1D8", fg: T.warnInk, lbl: "Excused" } };
                  return (
                    <>
                      <div className="chiprow" style={{ marginTop: 18 }}>
                        {sessions.map((s) => {
                          const ss = attStats(s.sid);
                          return (
                            <button key={s.sid} title={s.title} className={"chip" + (cur.sid === s.sid ? " on" : "")} onClick={() => setAttSessionId(s.sid)}>
                              {s.date} · {s.title.length > 20 ? s.title.slice(0, 18) + "…" : s.title}
                              <span className="mono" style={{ fontSize: 10, marginLeft: 6, opacity: 0.85 }}>{ss.marked ? `${ss.present}/${ss.total}` : "—"}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="card" style={{ marginTop: 14 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
                          <div>
                            <div className="disp" style={{ fontWeight: 700, fontSize: 16 }}>{cur.title}</div>
                            <div style={{ color: T.muted, fontSize: 12.5, marginTop: 2 }}>
                              {cur.date}{cur.time ? " · " + cur.time : ""}{cur.place ? " · " + cur.place : ""}{cur.who ? " · " + cur.who : ""}
                            </div>
                            <div className="mono" style={{ fontSize: 12, marginTop: 6 }}>
                              <span style={{ color: T.ok }}>{st.present} present</span> · <span style={{ color: T.danger }}>{st.absent} absent</span> · <span style={{ color: T.warnInk }}>{st.excused} excused</span> · <span style={{ color: T.muted }}>{st.total - st.marked} unmarked</span>
                            </div>
                            {st.marked > 0 && st.teamsTotal > 0 && (
                              <div style={{ fontSize: 12.5, marginTop: 4, color: st.missingTeams.length ? T.warnInk : T.ok }}>
                                {st.teamsPresent}/{st.teamsTotal} teams had someone present
                                {st.missingTeams.length > 0 && st.missingTeams.length <= 6 && <span style={{ color: T.muted }}> — none from {st.missingTeams.join(", ")}</span>}
                              </div>
                            )}
                          </div>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <button className="mini" onClick={() => markAllPresent(cur.sid)} disabled={!roster.length}>Mark all present</button>
                            <button className="btn ghost sm" onClick={() => printSignIn(cur)}>
                              <Download size={13} /> Sign-in sheet
                            </button>
                          </div>
                        </div>
                        <div className="track" style={{ marginBottom: 4 }}><div style={{ width: (st.total ? (st.present / st.total) * 100 : 0) + "%", background: accent }} /></div>

                        {rosterTeams.map((t) => {
                          const here = t.people.filter((r) => attFor(cur.sid)[r.key] === "present").length;
                          return (
                            <div key={t.id} id={`att-team-${t.id}`} style={{ marginTop: 14, scrollMarginTop: 80 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 4 }}>
                                <div className="eyebrow">{t.name}{t.withdrawn ? ` · ${t.state}` : ""}</div>
                                {t.people.length > 0 && <span className="mono" style={{ fontSize: 10.5, color: T.muted }}>{here}/{t.people.length} present</span>}
                              </div>
                              {t.people.length === 0 && (
                                addingMembers === t.id ? (
                                  <MemberEditor team={t.name} onSave={(text) => addMembers(t.id, text)} onCancel={() => setAddingMembers(null)} />
                                ) : (
                                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.hairline}`, flexWrap: "wrap" }}>
                                    <span style={{ flex: 1, fontSize: 13, color: T.warnInk }}>No one listed for this team yet.</span>
                                    <button className="mini" onClick={() => setAddingMembers(t.id)}><Users size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Add members</button>
                                  </div>
                                )
                              )}
                              {t.people.map((r) => {
                                const v = attFor(cur.sid)[r.key];
                                const p = v ? pill[v] : null;
                                return (
                                  <div key={r.rowId} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.hairline}` }}>
                                    <button onClick={() => cycleAtt(cur.sid, r.key)} title="Click to cycle present → absent → excused"
                                      style={{ flex: "0 0 92px", textAlign: "left", minHeight: 28 }}>
                                      {p ? <Pill bg={p.bg} fg={p.fg}>{p.lbl}</Pill> : <Pill bg={T.chip} fg={T.mutedInk}>Unmarked</Pill>}
                                    </button>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{ fontSize: 13, fontWeight: 500 }}>{r.name}</div>
                                      {r.email && <div className="mono" style={{ fontSize: 10.5, color: T.muted }}>{r.email}</div>}
                                    </div>
                                    <IconBtn onClick={() => removePerson(r)} title={`Remove ${r.name} from ${r.team}`} style={{ flex: "0 0 auto" }}>
                                      <Trash2 size={13} />
                                    </IconBtn>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}
              </>)}
            </>
          )}

          {view === "knowledge" && (
            <>
              <PageHead title="Knowledge base"
                sub="The team's answer sheet — rules, applicant FAQ, and ready-to-send email templates. Entries marked draft need Pascal's confirmation before quoting." />
              <TabRow right={
                <button className="btn ghost sm" onClick={() => { addKb(kbTab); }}>
                  <Plus size={13} /> Add entry
                </button>
              }>
                <div className="tabs">
                  <button className={kbTab === "rules" ? "on" : ""} onClick={() => setKbTab("rules")}>Rules & eligibility</button>
                  <button className={kbTab === "faq" ? "on" : ""} onClick={() => setKbTab("faq")}>FAQ</button>
                  <button className={kbTab === "templates" ? "on" : ""} onClick={() => setKbTab("templates")}>Templates</button>
                </div>
              </TabRow>

              <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 16, flexWrap: "wrap" }}>
                <div className="search">
                  <Search size={15} style={{ color: T.muted }} />
                  <input placeholder="Search this tab…" value={kbQuery} onChange={(e) => setKbQuery(e.target.value)} aria-label="Search the knowledge base" />
                </div>
              </div>

              {(() => {
                const q = kbQuery.trim().toLowerCase();
                const items = kb.filter((k) => k.category === kbTab &&
                  (!q || (k.title || "").toLowerCase().includes(q) || (k.body || "").toLowerCase().includes(q)));
                if (!items.length)
                  return <div className="card" style={{ marginTop: 16, color: T.muted, fontSize: 13.5 }}>Nothing here{q ? " matches that search" : " yet"} — add an entry.</div>;
                return (
                  <div className="scards" style={{ marginTop: 16, alignItems: "start" }}>
                    {/* Entries vary from two lines to twenty, so each card takes its
                        own height rather than stretching to the tallest in its row. */}
                    {items.map((k) => (
                      kbEdit === k.id ? (
                        <div key={k.id} className="card" style={{ padding: 15, borderColor: T.burgundy, boxShadow: `0 0 0 1px ${T.tint} inset` }}>
                          <input value={k.title} onChange={(e) => updKb(k.id, { title: e.target.value })} placeholder={kbTab === "faq" ? "Question" : "Title"}
                            style={{ width: "100%", padding: "7px 9px", border: `1px solid ${T.hairline}`, borderRadius: 8, fontFamily: "inherit", fontSize: 14, fontWeight: 600, marginBottom: 8, background: T.surface, color: T.ink, boxSizing: "border-box" }} />
                          <div style={{ marginBottom: 10 }}>
                            <NoteField value={k.body} onChange={(v) => updKb(k.id, { body: v })} minRows={7}
                              mono={kbTab === "templates"}
                              placeholder={kbTab === "templates" ? "Email body — [brackets] for the parts to personalize" : "The answer, in plain language"}
                              style={{ fontSize: 12.5 }} />
                          </div>
                          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                            <button className={"mini" + (k.draft ? " on" : "")} style={k.draft ? { borderColor: T.warn, color: T.warnInk, background: "#FBF1D8" } : {}}
                              onClick={() => updKb(k.id, { draft: !k.draft })}>{k.draft ? "⚠ Draft" : "Confirmed"}</button>
                            <button className="btn" style={{ flex: 1, justifyContent: "center", fontSize: 12, padding: "7px 12px" }} onClick={() => setKbEdit(null)}>Done</button>
                            <button className="btn ghost" style={{ padding: "7px 10px" }} onClick={() => { rmKb(k.id); setKbEdit(null); }} title="Remove entry"><Trash2 size={14} /></button>
                          </div>
                        </div>
                      ) : (
                        <div key={k.id} className="card" style={{ padding: 15 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                            <span className="disp" style={{ fontWeight: 700, fontSize: 14.5 }}>{k.title || "Untitled"}</span>
                            <div style={{ display: "flex", gap: 6, alignItems: "center", flex: "0 0 auto" }}>
                              {k.draft && <Pill bg="#FBF1D8" fg={T.warnInk}>⚠ Draft</Pill>}
                              <IconBtn onClick={() => setKbEdit(k.id)} title="Edit"><Pencil size={13} /></IconBtn>
                            </div>
                          </div>
                          <div style={{ color: T.muted, fontSize: 12.5, marginTop: 7, lineHeight: 1.5, whiteSpace: "pre-wrap", fontFamily: k.category === "templates" ? MONO : "inherit" }}>
                            {k.body}
                          </div>
                          {k.category === "templates" && (
                            <button className="mini" style={{ marginTop: 11 }} onClick={() => copyKb(k)}>
                              <Copy size={11} style={{ verticalAlign: -1, marginRight: 4 }} />{copiedId === k.id ? "Copied ✓" : "Copy email"}
                            </button>
                          )}
                        </div>
                      )
                    ))}
                  </div>
                );
              })()}
            </>
          )}

          {view === "cohorts" && (
            <>
              <PageHead title="Cohorts"
                sub="Every team we've backed — their wins, Phase II runs and traction — ready to promote. Plus who's coming to Homecoming." />
              <TabRow>
                <div className="tabs">
                  <button className={cohortsTab === "success" ? "on" : ""} onClick={() => setCohortsTab("success")}>Success stories</button>
                  <button className={cohortsTab === "homecoming" ? "on" : ""} onClick={() => setCohortsTab("homecoming")}>Homecoming</button>
                </div>
              </TabRow>

              {cohortsTab === "success" ? (
                <>
                  <div style={{ display: "flex", gap: 9, flexWrap: "wrap", alignItems: "center", marginTop: 18 }}>
                    <button className={"chip" + (cohortFilter === "all" ? " on" : "")} onClick={() => setCohortFilter("all")}>All</button>
                    {cohortData.map((co) => (
                      <button key={co.c} className={"chip" + (cohortFilter === co.c ? " on" : "")} onClick={() => setCohortFilter(co.c)}>{co.c}</button>
                    ))}
                    <button className={"chip" + (cohortFilter === "phase2" ? " on" : "")} onClick={() => setCohortFilter("phase2")}>Phase II only</button>
                    <div className="search" style={{ marginLeft: "auto" }}>
                      <Search size={15} style={{ color: T.muted }} />
                      <input placeholder="Search teams…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search past teams" />
                    </div>
                  </div>

                  <label
                    className={"drop" + (dragging ? " drag" : "")}
                    style={{ marginTop: 14 }}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => { e.preventDefault(); setDragging(false); onCohortFile(e.dataTransfer.files[0]); }}
                  >
                    <span className="ic"><UploadCloud size={18} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>Bulk-add past teams</div>
                      <div style={{ color: T.muted, fontSize: 11.5 }}>CSV or Excel. We map name, description, cohort, year, awards, Phase II and note. New cohorts are created automatically.</div>
                    </div>
                    <span className="btn ghost sm">Browse</span>
                    <input type="file" accept=".csv,.xlsx,.xls" style={{ display: "none" }} onChange={(e) => onCohortFile(e.target.files[0])} />
                  </label>
                  {cohortMsg && <div style={{ fontSize: 12, color: T.ok, marginTop: 8 }}>{cohortMsg}</div>}

                  {(() => {
                    const q = query.trim().toLowerCase();
                    const match = (t) => (cohortFilter !== "phase2" || inPhase2(t)) && (!q || (t.name || "").toLowerCase().includes(q) || (t.blurb || "").toLowerCase().includes(q));
                    const anyVisible = cohortData.some((co) => (cohortFilter === "all" || cohortFilter === "phase2" || cohortFilter === co.c) && co.teams.some(match));
                    if (!anyVisible)
                      return <div className="card" style={{ marginTop: 16, color: T.muted, fontSize: 13.5 }}>No teams match that. Try another cohort, clear the search, or drop in a file above.</div>;
                    return cohortData.map((co, ci) => {
                      if (cohortFilter !== "all" && cohortFilter !== "phase2" && cohortFilter !== co.c) return null;
                      const visible = co.teams.map((t, ti) => ({ t, ti })).filter(({ t }) => match(t));
                      if (!visible.length) return null;
                      return (
                        <div key={co.c || ci} style={{ marginTop: 22 }}>
                          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 11 }}>
                            <span className="disp" style={{ fontWeight: 700, fontSize: 16 }}>{co.c}</span>
                            <span className="mono" style={{ fontSize: 12, color: T.muted }}>{co.year}</span>
                            <span className="mono" style={{ fontSize: 11, color: T.muted }}>· {co.teams.length} team{co.teams.length === 1 ? "" : "s"}</span>
                            <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
                              <button className="btn ghost" style={{ fontSize: 11.5, padding: "5px 10px" }} onClick={() => setEditTeam(addTeam(ci))}><Plus size={13} /> Add team</button>
                              <IconBtn title={`Remove “${co.c}” from the library`} onClick={() => rmCohort(ci)}><Trash2 size={14} /></IconBtn>
                            </div>
                          </div>
                          <div className="scards">
                            {visible.map(({ t, ti }) => (
                              editTeam === t.rid && t.rid ? (
                                <TeamEditCard key={t.rid} t={t} awards={AWARDS} funded={hasPhase2Award(t)}
                                  onChange={(patch) => updTeam(ci, ti, patch)}
                                  onToggleAward={(a) => toggleAward(ci, ti, a)}
                                  onDone={() => setEditTeam(null)}
                                  onRemove={async () => {
                                    if (!(await ui.confirm("It is removed from the success library.", { title: `Remove ${t.name || "this team"}?`, confirmLabel: "Remove", danger: true }))) return;
                                    rmTeam(ci, ti); setEditTeam(null);
                                  }} />
                              ) : (
                                <TeamCard key={t.rid || `${ci}-${ti}`} t={t} phase2={inPhase2(t)} onEdit={() => setEditTeam(t.rid)}
                                  onRemove={async () => {
                                    if (!(await ui.confirm("It is removed from the success library.", { title: `Remove ${t.name || "this team"}?`, confirmLabel: "Remove", danger: true }))) return;
                                    rmTeam(ci, ti);
                                  }} />
                              )
                            ))}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </>
              ) : (
                <div className="grid resp" style={{ gridTemplateColumns: "0.8fr 2fr", marginTop: 20 }}>
                  <div className="card stat" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div className="n" style={{ color: accent }}>{comingPct}%</div>
                    <div className="l">of alumni teams confirmed for Homecoming</div>
                    <div style={{ marginTop: 14 }}>
                      <div className="track"><div style={{ width: comingPct + "%", background: accent }} /></div>
                    </div>
                  </div>
                  <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                    <div style={{ display: "flex", justifyContent: "flex-end", padding: "10px 12px 0" }}>
                      <button className="btn ghost sm" onClick={addAlum}><Plus size={14} /> Add team</button>
                    </div>
                    <table>
                      <thead><tr><th>Team</th><th>Cohort year</th><th>Contact</th><th>RSVP</th><th></th></tr></thead>
                      <tbody>
                        {alumni.map((a, i) => (
                          <tr key={a.rid || `alum-${i}`}>
                            <td style={{ minWidth: 150 }}>
                              <span style={{ display: "flex", alignItems: "center" }}>
                                <GraduationCap size={14} style={{ marginRight: 5, color: T.muted, flex: "0 0 auto" }} />
                                <EInput value={a.team} onChange={(v) => updAlum(i, { team: v })} placeholder="Team" />
                              </span>
                            </td>
                            <td style={{ minWidth: 90 }}><EInput value={a.year} onChange={(v) => updAlum(i, { year: v })} placeholder="Year" mono /></td>
                            <td style={{ minWidth: 150 }}><EInput value={a.contact} onChange={(v) => updAlum(i, { contact: v })} placeholder="Contact" /></td>
                            <td>
                              <div style={{ display: "inline-flex", gap: 5 }}>
                                {[["coming", "Coming"], ["maybe", "Maybe"], ["no", "Can't"]].map(([v, lbl]) => (
                                  <button key={v} className={"mini" + (a.status === v ? " on" : "")}
                                    onClick={() => updAlum(i, { status: v })}>{lbl}</button>
                                ))}
                              </div>
                            </td>
                            <td><IconBtn onClick={() => rmAlum(i)} title="Remove"><Trash2 size={14} /></IconBtn></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {view === "phase2" && (() => {
            const p2Items = p2TrackerItems || [];
            const p2Follow = trackerSummary(p2Teams, p2Items).followup;
            const openP2 = (pid) => { setActiveP2Id(pid); setP2CohortFilter("all"); setP2Tab("profiles"); };
            return (
            <>
              <PageHead title="Phase II teams · all cohorts"
                sub="The maturation year — up to $50,000 a year, paid in tranches: each team's people, award and payments, documents, deliverables and check-ins." />
              <PhaseTabs tab={p2Tab} onTab={setP2Tab} owed={p2Owed} followups={p2Follow} onAdd={addP2}
                filter={{
                  noun: "Cohort", value: p2Filter, onChange: setP2CohortFilter, allCount: p2Teams.length,
                  options: p2Cohorts.map((c) => ({ id: c, label: c, count: p2Teams.filter((p) => p2CohortOf(p) === c).length })),
                }} />
              {missingP2.length > 0 && (
                <Handoff
                  text={`${missingP2.length} team${missingP2.length === 1 ? " was" : "s were"} awarded Phase II at Demo Day ${viewedCycle.label} but ${missingP2.length === 1 ? "isn't" : "aren't"} here yet. Their people come across from Phase I.`}
                  action={`Add ${missingP2.length === 1 ? "it" : "them"}`} onClick={pullP2FromResults} />
              )}

              {p2Tab === "contacts" ? (
                <ContactsTab rows={p2ContactRows} groupLabel="Cohort"
                  onPrint={(rows) => printContacts(rows, "Phase II")}
                  emptyText="No contacts in this view. People come from each team's People section — one per line, name and email." />
              ) : p2Tab === "deliverables" ? (
                <DeliverablesTab teams={visibleP2} summary={shownP2Owed}
                  scopeNote={p2Filter !== "all" ? p2Filter : ""} elsewhere={p2Owed.outstanding}
                  onSubmit={(pid, id) => updP2Sub(pid, "deliverables", id, { status: "submitted" })}
                  onOpen={openP2} onAssign={assignP2} />
              ) : p2Tab === "tracker" ? (
                <TrackerTab teams={visibleP2} items={p2Items} setItems={setP2TrackerItems}
                  scopeNote={p2Filter !== "all" ? p2Filter : ""}
                  onSet={trackP2} onOpen={openP2} />
              ) : p2Teams.length === 0 ? (
                <div className="card" style={{ marginTop: 16, color: T.muted, fontSize: 13.5 }}>
                  No Phase II teams yet. They come from the teams awarded Phase II at Demo Day, or add one with “Add team”.
                </div>
              ) : (() => {
                const funded = visibleP2.filter(isFunded);
                const withAward = funded.filter((p) => Number(p.awarded) > 0).length;
                const totAwarded = funded.reduce((s, p) => s + (Number(p.awarded) || 0), 0);
                const totPaid = funded.reduce((s, p) => s + p2Paid(p), 0);
                const toPay = visibleP2.filter(isRunning).reduce((s, p) => s + Math.max((Number(p.awarded) || 0) - p2Paid(p), 0), 0);
                const paid = activeP2 ? p2Paid(activeP2) : 0;
                const awarded = activeP2 ? Number(activeP2.awarded) || 0 : 0;
                return (
                  <>
                    <Figures items={[
                      { n: visibleP2.filter(isRunning).length, l: `Teams running${p2Filter !== "all" ? ` in ${p2Filter}` : ""}` },
                      { n: fmtMoney(totAwarded), l: `Awarded · ${withAward} team${withAward === 1 ? "" : "s"}` },
                      { n: fmtMoney(totPaid), l: "Paid out so far" },
                      { n: fmtMoney(toPay), l: "Still to pay" },
                    ]} />

                    <div className="workspace">
                      <TeamList activeId={activeP2 && activeP2.id} onPick={setActiveP2Id}
                        items={p2Items} moneyOf={(p) => ({ granted: Number(p.awarded) || 0, used: p2Paid(p) })}
                        groups={(p2Filter === "all" ? p2Cohorts : [p2Filter]).map((c) => ({
                          id: c, label: c, accent: T.burgundy, teams: p2Teams.filter((p) => p2CohortOf(p) === c),
                        }))} />
                      {activeP2 && (
                        <div className="teamdetail">
                          <TeamHeader rec={activeP2} name={activeP2.team}
                            onName={(v) => updP2(activeP2.id, { team: v })}
                            onChange={(patch) => updP2(activeP2.id, patch)}
                            followups={followupsOf(activeP2, p2Items)}
                            origin={activeP2.fromCycle ? `Came from Phase I · cycle ${activeP2.fromCycle}` : null}
                            groupControl={
                              <span title="Which cohort this team belongs to" style={{ border: `1px solid ${T.burgundy}`, borderRadius: 8, display: "inline-flex" }}>
                                <EInput value={activeP2.cohort} onChange={(v) => updP2(activeP2.id, { cohort: v })} placeholder="Cohort" mono w="104px" ariaLabel="Cohort" />
                              </span>
                            } />
                          <div className="teamcols">
                            <div>
                              <PeopleCard rec={activeP2} onChange={(patch) => updP2(activeP2.id, patch)}
                                membersHint="No members yet, so nobody on this team appears in Contacts." />
                              <FundingBlock grantedLabel="Award ($/yr)" granted={awarded}
                                usedLabel="Paid out" used={paid}
                                warning={awarded > MAX_AWARD ? `above the $${MAX_AWARD.toLocaleString()}/yr maximum` : null}
                                footnote={ledgerNote(activeP2)}
                                grantedInput={
                                  <span className="moneyfield"><span className="cur">$</span>
                                    <MoneyInput value={activeP2.awarded} onChange={(v) => updP2(activeP2.id, { awarded: v })} placeholder="0" w="86px" ariaLabel="Award amount" />
                                  </span>
                                }
                                usedInput={
                                  <span className="mono" title="The total of the payments recorded — change it under Payments"
                                    style={{ display: "inline-block", fontSize: 13, padding: "6px 2px", color: awarded > 0 && paid >= awarded ? T.ok : T.ink }}>
                                    {fmtMoney(paid)}
                                  </span>
                                } />
                              <PaymentsCard rec={activeP2}
                                onAdd={(blank) => addP2Sub(activeP2.id, "payments", blank)}
                                onUpd={(id, patch) => updP2Sub(activeP2.id, "payments", id, patch)}
                                onRm={(id) => rmP2Sub(activeP2.id, "payments", id)} />
                              <Section title="Documents"><TeamDocs rec={activeP2} onChange={(patch) => updP2(activeP2.id, patch)} bare /></Section>
                            </div>
                            <div>
                              <DeliverablesCard items={activeP2.deliverables}
                                onAdd={(blank) => addP2Sub(activeP2.id, "deliverables", blank)}
                                onUpd={(id, patch) => updP2Sub(activeP2.id, "deliverables", id, patch)}
                                onRm={(id) => rmP2Sub(activeP2.id, "deliverables", id)} />
                              <CheckinsCard rec={activeP2}
                                onAdd={(blank) => addP2Sub(activeP2.id, "meetings", blank)}
                                onUpd={(id, patch) => updP2Sub(activeP2.id, "meetings", id, patch)}
                                onRm={(id) => rmP2Sub(activeP2.id, "meetings", id)} />
                            </div>
                          </div>
                          <Section title="Notes">
                            <NoteField value={activeP2.note} onChange={(v) => updP2(activeP2.id, { note: v })} label="Notes"
                              placeholder="Anything worth remembering — context, risks, decisions, who said what. Grows as you type." minRows={4} />
                          </Section>
                          <div className="teamfoot">
                            <button className="mini danger" onClick={() => rmP2(activeP2.id)}>
                              <Trash2 size={11} style={{ verticalAlign: -1, marginRight: 4 }} />Remove {activeP2.team || "this team"}…
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </>
            );
          })()}
        </div>
      </div>
    </div>
  );
}

/* ---------- small components ---------- */
/** The row under a page heading: the page's tabs, and actions for the tab in view. */
function TabRow({ children, right }) {
  return (
    <div className="tabrow">
      {children}
      {right && <div className="pageactions">{right}</div>}
    </div>
  );
}
/** Every page opens the same way: its name, one line on what it is for, and
    the page-wide actions on the right. */
function PageHead({ title, sub, actions }) {
  return (
    <div className="pagehead">
      <div style={{ minWidth: 0, flex: "1 1 420px" }}>
        <h1 className="h1 disp">{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {actions && <div className="pageactions">{actions}</div>}
    </div>
  );
}
/* Paste or type a team's members straight into the attendance list. They are
   saved to the team's Members field, the one place people are kept. */
function MemberEditor({ team, onSave, onCancel }) {
  const [text, setText] = useState("");
  const n = parseMembers(text).length;
  return (
    <div style={{ padding: "6px 0 10px", borderBottom: `1px solid ${T.hairline}` }}>
      <NoteField value={text} onChange={setText} minRows={3} label={`Members of ${team}`}
        placeholder={"One per line — name, program, email"} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <button className="btn sm" disabled={!n} onClick={() => onSave(text)}>
          {n ? `Add ${n} ${n === 1 ? "person" : "people"}` : "Add people"}
        </button>
        <button className="mini" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
function TeamCard({ t, phase2, onEdit, onRemove }) {
  return (
    <div className="card" style={{ padding: 15 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <span className="disp" style={{ fontWeight: 700, fontSize: 15 }}>{t.name || "Untitled team"}</span>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flex: "0 0 auto" }}>
          {phase2 && <Pill bg={T.tint} fg={T.burgundy}>Phase II</Pill>}
          <IconBtn onClick={onEdit} title="Edit team"><Pencil size={13} /></IconBtn>
          {onRemove && <IconBtn onClick={onRemove} title={`Remove ${t.name || "this team"} from the library`}><Trash2 size={13} /></IconBtn>}
        </div>
      </div>
      <div style={{ color: T.muted, fontSize: 12.5, marginTop: 6, lineHeight: 1.45 }}>{t.blurb}</div>
      {(t.awards.length > 0 || t.note) && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 11, alignItems: "center" }}>
          {t.awards.map((a) => (
            <span key={a} className="award" style={{ background: AWARD_COLOR[a] || T.muted, color: a === "Most Innovative" ? T.ink : "#fff" }}>
              <Award size={10} style={{ verticalAlign: -1, marginRight: 3 }} />{a}
            </span>
          ))}
          {t.note && <span style={{ fontSize: 11.5, color: T.ok, fontWeight: 600 }}>● {t.note}</span>}
        </div>
      )}
    </div>
  );
}
function TeamEditCard({ t, awards, funded, onChange, onToggleAward, onDone, onRemove }) {
  const inp = { width: "100%", padding: "7px 9px", border: `1px solid ${T.hairline}`, borderRadius: 8, fontFamily: "inherit", fontSize: 12.5, background: T.surface, color: T.ink };
  return (
    <div className="card" style={{ padding: 15, borderColor: T.burgundy, boxShadow: `0 0 0 1px ${T.tint} inset` }}>
      <input value={t.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Team name" style={{ ...inp, fontSize: 14, fontWeight: 600, marginBottom: 8 }} />
      <div style={{ marginBottom: 10 }}>
        <NoteField value={t.blurb} onChange={(v) => onChange({ blurb: v })} placeholder="What the project is" minRows={2} style={{ fontSize: 12.5 }} />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {awards.map((a) => {
          const on = t.awards.includes(a);
          return <button key={a} className="mini" style={on ? { borderColor: AWARD_COLOR[a], color: a === "Most Innovative" ? T.ink : "#fff", background: AWARD_COLOR[a] } : {}} onClick={() => onToggleAward(a)}>{a}</button>;
        })}
        {funded ? (
          <span className="mini" title="Funded in Phase II teams — change it there"
            style={{ borderColor: T.burgundy, color: "#fff", background: T.burgundy, display: "inline-flex", alignItems: "center" }}>
            Phase II · funded
          </span>
        ) : (
          <button className="mini" style={t.phase2 ? { borderColor: T.burgundy, color: "#fff", background: T.burgundy } : {}}
            title="For teams funded before Phase II was tracked here"
            onClick={() => onChange({ phase2: !t.phase2 })}>Phase II</button>
        )}
      </div>
      <div style={{ marginBottom: 11 }}>
        <NoteField value={t.note || ""} onChange={(v) => onChange({ note: v })} placeholder="Traction note — clients, funding, pilots, press" minRows={2} style={{ fontSize: 12.5 }} />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn" style={{ flex: 1, justifyContent: "center" }} onClick={onDone}>Done</button>
        <button className="btn ghost" onClick={onRemove} title="Remove team"><Trash2 size={14} /></button>
      </div>
    </div>
  );
}
function CallCard({ call, teamCount, palette, editing, onEdit, onChange, onOpen, onRemove }) {
  const fld = (k, ph, opts = {}) => (
    <input value={call[k] ?? ""} onChange={(e) => onChange({ [k]: opts.num ? e.target.value.replace(/\D/g, "") : e.target.value })} placeholder={ph}
      className={opts.mono ? "mono" : ""}
      style={{ width: opts.w || "100%", padding: "7px 9px", border: `1px solid ${T.hairline}`, borderRadius: 8, fontFamily: opts.mono ? MONO : "inherit", fontSize: 13, background: T.surface, color: T.ink }} />
  );
  if (editing) {
    return (
      <div className="card" style={{ padding: 16, borderColor: call.accent, boxShadow: `0 0 0 1px ${call.accent} inset` }}>
        <div className="eyebrow" style={{ marginBottom: 10 }}>Edit call</div>
        <div style={{ marginBottom: 8 }}>{fld("name", "Call name")}</div>
        <div style={{ marginBottom: 11 }}>{fld("topic", "Topic")}</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 11 }}>
          {fld("open", "Opens", { mono: true })}{fld("close", "Closes", { mono: true })}{fld("subs", "Subs", { mono: true, num: true })}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 13 }}>
          {palette.map((p) => (
            <button key={p.hex} title={p.name} onClick={() => onChange({ accent: p.hex })}
              style={{ width: 24, height: 24, borderRadius: 999, background: p.hex, border: call.accent === p.hex ? `2px solid ${T.ink}` : "2px solid transparent" }} />
          ))}
        </div>
        <button className="btn" style={{ background: call.accent, width: "100%", justifyContent: "center" }} onClick={onEdit}>Done</button>
      </div>
    );
  }
  return (
    <div className="card" style={{ padding: 16, borderTop: `3px solid ${call.accent}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
        <span style={{ width: 10, height: 10, borderRadius: 999, background: call.accent }} />
        <span className="disp" style={{ fontWeight: 700, fontSize: 16 }}>{call.name} call</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <IconBtn onClick={onEdit} title="Edit call"><Pencil size={13} /></IconBtn>
          {onRemove && <IconBtn onClick={onRemove} title="Remove call"><Trash2 size={14} /></IconBtn>}
        </div>
      </div>
      <div style={{ color: T.muted, fontSize: 13, marginTop: 6 }}>{call.topic}</div>
      <div style={{ display: "flex", gap: 22, marginTop: 16 }}>
        <div><div className="eyebrow">Opens</div><div className="mono" style={{ fontSize: 13.5, marginTop: 3 }}>{call.open}</div></div>
        <div><div className="eyebrow">Closes</div><div className="mono" style={{ fontSize: 13.5, marginTop: 3 }}>{call.close}</div></div>
        <div><div className="eyebrow">Subs</div><div className="disp" style={{ fontSize: 21, fontWeight: 800, marginTop: 1, color: call.accent }}>{call.subs}</div></div>
      </div>
      <button className="mini" style={{ marginTop: 14, borderColor: call.accent, color: call.accent }} onClick={onOpen}
        title={`Open Selection filtered to the ${call.name} call`}>
        {teamCount} shortlisted team{teamCount === 1 ? "" : "s"} →
      </button>
    </div>
  );
}
function AddCallCard({ draft, setDraft, palette, onAdd }) {
  if (!draft.open) {
    return (
      <button className="card" onClick={() => setDraft((d) => ({ ...d, open: true }))}
        style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, color: T.muted, border: `1.5px dashed ${T.hairline}`, cursor: "pointer", minHeight: 150 }}>
        <Plus size={22} />
        <span style={{ fontWeight: 600, fontSize: 13.5 }}>Add a call</span>
        <span style={{ fontSize: 11.5 }}>Choose a topic and colour</span>
      </button>
    );
  }
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <div className="card" style={{ padding: 16, borderColor: draft.accent, boxShadow: `0 0 0 1px ${draft.accent} inset` }}>
      <div className="eyebrow" style={{ marginBottom: 10 }}>New call</div>
      <input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Call name (e.g. Special)"
        style={{ width: "100%", padding: "8px 10px", border: `1px solid ${T.hairline}`, borderRadius: 9, fontFamily: "inherit", fontSize: 13, marginBottom: 8, background: T.surface, color: T.ink }} />
      <input value={draft.topic} onChange={(e) => set({ topic: e.target.value })} placeholder="Topic (e.g. Climate tech)"
        style={{ width: "100%", padding: "8px 10px", border: `1px solid ${T.hairline}`, borderRadius: 9, fontFamily: "inherit", fontSize: 13, marginBottom: 11, background: T.surface, color: T.ink }} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 13 }}>
        {palette.map((p) => (
          <button key={p.hex} title={p.name} onClick={() => set({ accent: p.hex })}
            style={{ width: 24, height: 24, borderRadius: 999, background: p.hex, border: draft.accent === p.hex ? `2px solid ${T.ink}` : "2px solid transparent", outline: draft.accent === p.hex ? `2px solid ${p.hex}` : "none", outlineOffset: 1 }} />
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn" style={{ background: draft.accent, flex: 1, justifyContent: "center" }} onClick={onAdd}>Add call</button>
        <button className="btn ghost" onClick={() => setDraft({ open: false, name: "", topic: "", accent: palette[1].hex })}>Cancel</button>
      </div>
    </div>
  );
}

/* ============================================================
   Shared by Phase I and Phase II

   Both phases follow a team through the same steps: who they are, what they
   were given, the documents on file, what they owe us and how often we meet
   them. The two pages are built from these same pieces, so a team reads the
   same in either phase; Phase II adds its payment ledger.
   ============================================================ */

/** Tabs on the left; the filter and the one action every tab shares on the right. */
function PhaseTabs({ tab, onTab, owed, followups, filter, onAdd }) {
  return (
    <TabRow right={
      <>
        <label className="filtersel" title={`Show one ${filter.noun} or all of them — applies to every tab`}>
          <span className="eyebrow">{filter.noun}</span>
          <select value={filter.value} onChange={(e) => filter.onChange(e.target.value)} aria-label={`Filter by ${filter.noun}`}>
            <option value="all">All · {filter.allCount}</option>
            {filter.options.map((o) => <option key={o.id} value={o.id}>{o.label} · {o.count}</option>)}
          </select>
        </label>
        <button className="btn ghost sm" onClick={onAdd}><Plus size={13} /> Add team</button>
      </>
    }>
      <div className="tabs">
        <button className={tab === "profiles" ? "on" : ""} onClick={() => onTab("profiles")}>Teams</button>
        <button className={tab === "tracker" ? "on" : ""} onClick={() => onTab("tracker")}>
          Tracker
          {followups > 0 && <span className="badge" style={{ marginLeft: 6, background: T.warnInk }} title="Needs follow-up">{followups}</span>}
        </button>
        <button className={tab === "deliverables" ? "on" : ""} onClick={() => onTab("deliverables")}>
          Deliverables
          {owed.outstanding > 0 && (
            <span className="badge" style={{ marginLeft: 6, background: owed.overdue ? T.danger : T.warnInk }}>{owed.outstanding}</span>
          )}
        </button>
        <button className={tab === "contacts" ? "on" : ""} onClick={() => onTab("contacts")}>Contacts</button>
      </div>
    </TabRow>
  );
}

/** Headline figures in one quiet strip, so the work below stays above the fold. */
function Figures({ items }) {
  return (
    <div className="card figures">
      {items.map((f) => (
        <div key={f.l} className="fig">
          <div className="n disp" style={{ color: f.tone || "var(--accent)" }}>{f.n}</div>
          <div className="l">{f.l}</div>
        </div>
      ))}
    </div>
  );
}

/** A tinted strip offering to bring teams in from the step before. */
function Handoff({ text, action, onClick }) {
  return (
    <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", background: T.tint, borderRadius: 12, padding: "10px 14px" }}>
      <span style={{ fontSize: 13, color: T.burgundy, flex: "1 1 240px" }}>{text}</span>
      <button className="mini" style={{ borderColor: T.burgundy, color: T.burgundy }} onClick={onClick}>{action}</button>
    </div>
  );
}

/** "$12.5k" — money short enough for a one-line list row. */
const kMoney = (n) => (n >= 1000 ? `$${(Math.round(n / 100) / 10).toLocaleString("en-US")}k` : fmtMoney(n));

/** The teams, as a list beside the team in view. Each row carries what needs
    chasing — worst deliverable, at risk, a quiet spell — without opening it. */
/** The team list down the side of both phases. It carries a search, because
    the question is as often "which team is this person on?" as it is "where
    is this team?" — and nobody should have to open teams one by one to find
    out. Matching is on the team's name and on anyone in its member list. */
function TeamList({ groups, activeId, onPick, moneyOf, items }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const match = (p) => {
    if (!needle) return { ok: true, people: [] };
    if ((p.name || "").toLowerCase().includes(needle)) return { ok: true, people: [] };
    const people = parseMembers(p.members).filter(
      (m) => m.name.toLowerCase().includes(needle) || m.email.toLowerCase().includes(needle)
    );
    return { ok: people.length > 0, people };
  };
  const shown = groups.map((g) => ({
    ...g,
    rows: g.teams.map((p) => ({ p, hit: match(p) })).filter((x) => x.hit.ok),
  }));
  const found = shown.reduce((n, g) => n + g.rows.length, 0);
  return (
    <nav className="card teamlist" aria-label="Teams">
      <div className="tlsearch">
        <div className="search">
          <Search size={14} style={{ color: T.muted, flex: "0 0 auto" }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search teams or members"
            placeholder="Search a team or a member…" />
          {q && <IconBtn title="Clear the search" onClick={() => setQ("")}><X size={13} /></IconBtn>}
        </div>
      </div>
      {needle && found === 0 && (
        <div style={{ color: T.muted, fontSize: 12.5, padding: "6px 10px 10px" }}>
          No team or member matches “{q.trim()}”.
        </div>
      )}
      {shown.map(({ id, label, accent, rows }) => {
        if (!rows.length) return null;
        return (
          <div key={id} className="tlgroup">
            <div className="eyebrow" style={{ color: accent, padding: "4px 10px 6px" }}>{label} · {rows.length}</div>
            {[...rows].sort((a, b) => (a.p.name || "").localeCompare(b.p.name || "")).map(({ p, hit }) => {
              const st = statusOf(p);
              const running = isRunning(p);
              const cin = lastCheckin(p);
              const m = moneyOf(p);
              /* The dot means what it means on the dashboard: red for overdue
                 or overpaid, amber for anything else to chase, green for clear. */
              const health = teamHealth(p, { award: m.granted, items: items || [] });
              const dot = { danger: T.danger, warn: T.warn, ok: T.ok }[health.level];
              const on = activeId === p.id;
              return (
                <button key={p.id} className={"teamrow" + (on ? " on" : "")} aria-current={on ? "true" : undefined}
                  onClick={() => {
                    onPick(p.id);
                    // Stacked on a phone, the team opens below the list: take the reader to it.
                    if (window.innerWidth <= 1000) setTimeout(() => { const el = document.querySelector(".teamdetail"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 50);
                  }}
                  title={!running ? st.label : health.flags.length ? health.flags.join(" · ") : "On track"}>
                  <span className="tdot" style={{ background: running ? dot : "transparent", borderColor: running ? "transparent" : T.muted }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="tname" style={st.id === "withdrawn" ? { textDecoration: "line-through", color: T.muted } : undefined}>{p.name || "Untitled"}</span>
                    <span className="tmeta">
                      {st.id !== "active" ? st.label : running && cin.stale ? "check-in due" : "on track"}
                      {m.granted > 0 ? ` · ${kMoney(m.used)} of ${kMoney(m.granted)}` : ""}
                    </span>
                    {/* Searching by person: say who on this team was matched,
                        otherwise the list answers with a team name alone. */}
                    {hit.people.length > 0 && (
                      <span className="tlhit">{hit.people.map((x) => x.name || x.email).join(", ")}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
function TeamHeader({ rec, name, onName, onChange, groupControl, origin, followups }) {
  const st = statusOf(rec);
  const running = isRunning(rec);
  const out = running ? (rec.deliverables || []).filter(isOutstanding) : [];
  const worst = running ? profileDeliverableState(rec) : null;
  const cin = lastCheckin(rec);
  const ds = docsSummary(rec);
  return (
    <div className="card teamhead">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <input className="teamname disp" value={name || ""} onChange={(e) => onName(e.target.value)} placeholder="Team name" aria-label="Team name" />
          {origin && <div className="mono" style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>{origin}</div>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {groupControl}
          <select value={st.id} aria-label="Team status" onChange={(e) => onChange({ status: e.target.value })}
            style={{ fontFamily: MONO, fontSize: 11.5, padding: "5px 7px", borderRadius: 8, background: T.surface, fontWeight: 600,
                     border: `1px solid ${st.fg}`, color: st.fg }}>
            {TEAM_STATUS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
          <button className={"mini" + (rec.finance === "opened" ? " on" : "")} title="Financial Services account"
            style={rec.finance === "opened" ? { borderColor: T.ok, color: T.ok, background: T.surface } : {}}
            onClick={() => onChange({ finance: rec.finance === "opened" ? "pending" : "opened" })}>
            {rec.finance === "opened" ? <><Check size={11} style={{ verticalAlign: -1 }} /> Account opened</> : "Account pending"}
          </button>
        </div>
      </div>
      <div className="teamsum">
        {running
          ? (out.length
            ? <Pill bg={worst.bg} fg={worst.fg}>{out.length} deliverable{out.length === 1 ? "" : "s"} · {worst.label.toLowerCase()}</Pill>
            : <Pill bg={T.okTint} fg={T.okInk}><Check size={12} /> Nothing owed</Pill>)
          : <Pill bg={st.bg} fg={st.fg}>{st.label}</Pill>}
        {running && <Pill bg={cin.stale ? T.warnTint : T.surface} fg={cin.stale ? T.warnInk : T.muted}>Last check-in · {cin.label.toLowerCase()}</Pill>}
        <Pill bg={ds.missing.length ? T.warnTint : T.surface} fg={ds.missing.length ? T.warnInk : T.muted}>Documents · {ds.onFile}/{ds.total}</Pill>
        {followups > 0 && <Pill bg={T.warnTint} fg={T.warnInk}>{followups} to follow up</Pill>}
      </div>
    </div>
  );
}

/** A titled card; every section of a team page is one. */
function Section({ title, right, children }) {
  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
        <div className="eyebrow">{title}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

/** Who is on the team and who supports it. */
function PeopleCard({ rec, onChange, membersHint }) {
  const n = parseMembers(rec.members).length;
  return (
    <Section title={`People · ${n} member${n === 1 ? "" : "s"}`}>
      <NoteField value={rec.members} onChange={(v) => onChange({ members: v })}
        placeholder={"One per line — name, program, email"} minRows={3} label="Members" />
      {isRunning(rec) && !n && <div style={{ fontSize: 12, color: T.warnInk, marginTop: 4 }}>{membersHint}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginTop: 10 }} className="peoplegrid">
        <div><div className="eyebrow" style={{ marginBottom: 3 }}>Department</div><EInput value={rec.dept} onChange={(v) => onChange({ dept: v })} placeholder="e.g. MIE" ariaLabel="Department" /></div>
        <div><div className="eyebrow" style={{ marginBottom: 3 }}>Supervisor</div><EInput value={rec.supervisor} onChange={(v) => onChange({ supervisor: v })} placeholder="Professor" ariaLabel="Supervisor" /></div>
        <div><div className="eyebrow" style={{ marginBottom: 3 }}>Mentor</div><EInput value={rec.mentor} onChange={(v) => onChange({ mentor: v })} placeholder="Assigned mentor" ariaLabel="Mentor" /></div>
      </div>
    </Section>
  );
}

/** What the team was given and what has gone out, laid out the same in both phases. */
function FundingBlock({ grantedLabel, granted, grantedInput, usedLabel, used, usedInput, footnote, warning }) {
  const over = Math.max(used - granted, 0);
  const left = Math.max(granted - used, 0);
  const pct = granted ? Math.min(Math.round((used / granted) * 100), 100) : 0;
  return (
    <Section title="Funding">
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div><div className="eyebrow" style={{ marginBottom: 3 }}>{grantedLabel}</div>{grantedInput}</div>
        <div><div className="eyebrow" style={{ marginBottom: 3 }}>{usedLabel}</div>{usedInput}</div>
        {warning && <span style={{ fontSize: 11.5, color: T.warnInk, paddingBottom: 6 }}>{warning}</span>}
      </div>
      {granted > 0 && (
        <div className="track" style={{ marginTop: 11 }}>
          <div style={{ width: pct + "%", background: over > 0 ? T.danger : left === 0 ? T.ok : "var(--accent)" }} />
        </div>
      )}
      <div style={{ fontSize: 11.5, marginTop: 5, color: over > 0 ? T.danger : T.muted }}>
        {granted > 0 && (over > 0
          ? `${fmtMoney(over)} over · `
          : left > 0 ? `${fmtMoney(left)} of ${fmtMoney(granted)} remaining · ` : "All of it · ")}
        {footnote}
      </div>
    </Section>
  );
}

/** What the team owes us. */
function DeliverablesCard({ items, onAdd, onUpd, onRm }) {
  const list = items || [];
  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 10, flexWrap: "wrap" }}>
        <div className="eyebrow">Deliverables · {list.filter((d) => d.status === "submitted").length}/{list.length} submitted</div>
        <button className="mini" onClick={() => onAdd({ title: "", due: "", status: "pending", note: "" })}><Plus size={11} style={{ verticalAlign: -1 }} /> Deliverable</button>
      </div>
      {list.length === 0 && <div style={{ color: T.muted, fontSize: 12.5 }}>Nothing due yet. Add one here, or give every team the same one from the Deliverables tab.</div>}
      {list.map((d) => {
        const st = deliverableState(d);
        const submitted = d.status === "submitted";
        return (
          <div key={d.id} style={{ padding: "10px 0", borderBottom: `1px solid ${T.hairline}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ flex: 1, minWidth: 150 }}>
                <EInput value={d.title} onChange={(v) => onUpd(d.id, { title: v })} placeholder="What they owe us" ariaLabel="Deliverable" />
              </span>
              <DateField value={d.due} onChange={(v) => onUpd(d.id, { due: v })} title="Due date" />
              <button className="mini" title={submitted ? "Mark as still outstanding" : "Mark as submitted"}
                onClick={() => onUpd(d.id, { status: submitted ? "pending" : "submitted" })}
                style={{ borderColor: st.fg, color: submitted ? "#fff" : st.fg, background: submitted ? T.ok : T.surface, whiteSpace: "nowrap" }}>
                {submitted ? <><Check size={11} style={{ verticalAlign: -1, marginRight: 3 }} />Submitted</> : st.label}
              </button>
              <IconBtn title="Remove deliverable" onClick={() => onRm(d.id)}><Trash2 size={13} /></IconBtn>
            </div>
            <NoteField value={d.note} onChange={(v) => onUpd(d.id, { note: v })}
              placeholder="Notes — what exactly is expected, what's been chased, what's missing" minRows={1}
              style={{ marginTop: 7, fontSize: 12.5 }} />
          </div>
        );
      })}
    </div>
  );
}



/** Check-in meetings, newest first, with how long it has been since the last
    one. A written note folds to a short preview so a long meeting can't
    swallow the page; "Show all" opens it to read or edit, "Fold" closes it. */
function CheckinsCard({ rec, onAdd, onUpd, onRm }) {
  const list = [...(rec.meetings || [])].sort((x, y) => String(y.date || "9999").localeCompare(String(x.date || "9999")));
  const cin = lastCheckin(rec);
  const [openIds, setOpenIds] = useState(() => new Set());
  // Another team, a fresh start: its long notes open folded.
  useEffect(() => { setOpenIds(new Set()); }, [rec.id]);
  const toggle = (id, on) => setOpenIds((cur) => { const n = new Set(cur); (on ?? !n.has(id)) ? n.add(id) : n.delete(id); return n; });
  const folded = list.filter((m) => isLongNote(m.note) && !openIds.has(m.id)).length;
  return (
    <Section title={`Check-ins · ${list.length}`} right={
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {isRunning(rec) && (
          <span className="mono" style={{ fontSize: 10.5, color: cin.stale ? T.warnInk : T.muted }}
            title={cin.stale ? `More than ${CHECKIN_DAYS} days without a check-in` : undefined}>
            last: {cin.label.toLowerCase()}
          </span>
        )}
        {list.some((m) => isLongNote(m.note)) && (
          <button className="mini" onClick={() => setOpenIds(folded ? new Set(list.map((m) => m.id)) : new Set())}>
            {folded ? "Show all notes" : "Fold all notes"}
          </button>
        )}
        <button className="mini" onClick={() => onAdd({ date: todayISO(), note: "" })}><Plus size={11} style={{ verticalAlign: -1 }} /> Check-in</button>
      </div>
    }>
      {list.length === 0 && <div style={{ color: T.muted, fontSize: 12.5 }}>No check-ins logged yet. Add one after each meeting with the team.</div>}
      {list.map((m) => {
        const long = isLongNote(m.note);
        const open = !long || openIds.has(m.id);
        const ago = daysUntil(m.date);
        return (
          <div key={m.id} className="checkin">
            <div className="checkin-head">
              <DateField value={m.date} onChange={(v) => onUpd(m.id, { date: v })} w="132px" title="Check-in date" />
              {ago !== null && ago <= 0 && <span className="mono" style={{ fontSize: 10.5, color: T.muted }}>{lastCheckin({ meetings: [m] }).label.toLowerCase()}</span>}
              <span style={{ marginLeft: "auto" }} />
              {long && (
                <button className="mini" onClick={() => toggle(m.id)} aria-expanded={open}>
                  {open ? <><ChevronUp size={11} style={{ verticalAlign: -1 }} /> Fold</> : <><ChevronDown size={11} style={{ verticalAlign: -1 }} /> Show all</>}
                </button>
              )}
              <IconBtn title="Remove check-in" onClick={() => onRm(m.id)}><Trash2 size={13} /></IconBtn>
            </div>
            {open ? (
              /* A note being written never folds under the cursor: focusing it marks it open. */
              <div onFocus={() => { if (!openIds.has(m.id)) toggle(m.id, true); }}>
                <NoteField value={m.note} onChange={(v) => onUpd(m.id, { note: v })} label={`Notes for the check-in of ${m.date || "this meeting"}`}
                  placeholder="Notes, decisions, action items — as long as you need" minRows={2}
                  style={long ? { maxHeight: 420, overflowY: "auto" } : undefined} />
              </div>
            ) : (
              <button className="notepreview" onClick={() => toggle(m.id, true)} title="Show the whole note to read or edit it">
                <span className="clamp">{m.note}</span>
              </button>
            )}
          </div>
        );
      })}
    </Section>
  );
}
/** Long enough to fold: more than four lines, or a dense paragraph. */
const isLongNote = (t) => !!t && (String(t).split("\n").length > 4 || String(t).length > 280);

/** Phase II's tranche ledger: the disbursed figure is its total, never typed. */
/** The money ledger both phases keep: dated rows with an amount and a note,
    adding up to the figure shown under Funding — what the fund has paid a
    team, against its Phase I seed budget or its Phase II award. */
function PaymentsCard({ rec, onAdd, onUpd, onRm }) {
  const list = rec.payments || [];
  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <div className="eyebrow">Payments · {list.length}</div>
        <button className="mini" onClick={() => onAdd({ date: todayISO(), amount: "", note: "" })}><Plus size={11} style={{ verticalAlign: -1 }} /> Payment</button>
      </div>
      {list.length === 0 && <div style={{ color: T.muted, fontSize: 12.5 }}>No payments recorded yet.</div>}
      {list.map((pay) => (
        <div key={pay.id} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "9px 0", borderBottom: `1px solid ${T.hairline}`, flexWrap: "wrap" }}>
          <div style={{ flex: "0 0 auto", paddingTop: 1 }}>
            <DateField value={pay.date} onChange={(v) => onUpd(pay.id, { date: v })} w="126px" title="Payment date" />
          </div>
          <span className={"moneyfield" + (Number(pay.amount) > 0 ? "" : " empty")}
            title={Number(pay.amount) > 0 ? "Payment amount" : "How much was paid — without it this payment adds nothing to the total"}>
            <span className="cur">$</span>
            <MoneyInput value={pay.amount} onChange={(v) => onUpd(pay.id, { amount: v })} placeholder="Amount" w="86px" ariaLabel="Payment amount" />
          </span>
          <div style={{ flex: "1 1 160px", minWidth: 0 }}>
            <NoteField value={pay.note} onChange={(v) => onUpd(pay.id, { note: v })} placeholder="What it covers — tranche, milestone, conditions" minRows={1} />
          </div>
          <IconBtn title="Remove payment" style={{ marginTop: 4 }} onClick={() => onRm(pay.id)}><Trash2 size={13} /></IconBtn>
        </div>
      ))}
    </div>
  );
}
function AssignToAll({ count, onAssign }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  if (!open) {
    return (
      <button className="mini" onClick={() => setOpen(true)} disabled={!count}
        title={count ? `Add the same deliverable to all ${count} running teams in view` : "No running teams in view"}>
        <Plus size={11} style={{ verticalAlign: -1 }} /> Give every team a deliverable
      </button>
    );
  }
  const go = () => { if (!title.trim()) return; onAssign(title.trim(), due); setOpen(false); setTitle(""); setDue(""); };
  return (
    <div className="card" style={{ marginTop: 12, padding: 14, borderColor: T.burgundy }}>
      <div className="eyebrow" style={{ marginBottom: 8 }}>Same deliverable for all {count} running team{count === 1 ? "" : "s"} in view</div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ flex: "1 1 220px" }}>
          <EInput value={title} onChange={setTitle} placeholder="e.g. Interim report" ariaLabel="Deliverable for every team" />
        </span>
        <DateField value={due} onChange={setDue} title="Due date" />
        <button className="btn sm" onClick={go} disabled={!title.trim()}>Add to {count} team{count === 1 ? "" : "s"}</button>
        <button className="mini" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

/** What are we waiting on? One list, worst first, then a roll-up by team. */
function DeliverablesTab({ teams, summary, scopeNote, elsewhere, onSubmit, onOpen, onAssign }) {
  const running = teams.filter(isRunning);
  return (
    <>
      <Figures items={[
        { n: summary.overdue, l: "Overdue or due today", tone: summary.overdue ? T.danger : undefined },
        { n: summary.soon, l: `Due within ${SOON_DAYS} days`, tone: summary.soon ? T.warnInk : undefined },
        { n: summary.outstanding, l: "Outstanding in all" },
        { n: summary.teamsOwing, l: "Teams that owe us something" },
      ]} />

      <div className="card" style={{ marginTop: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 4 }}>
          <div className="eyebrow">
            <Inbox size={12} style={{ verticalAlign: -2, marginRight: 5 }} />
            Waiting on · {summary.outstanding} outstanding{scopeNote ? ` in ${scopeNote}` : ""}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <AssignToAll count={running.length} onAssign={(title, due) => onAssign(title, due, running.map((t) => t.id))} />
            <span className="mono" style={{ fontSize: 11.5, color: T.muted }}>Today is {fmtDate(todayISO())}</span>
          </div>
        </div>
        {summary.rows.length === 0 ? (
          <div className="empty">
            <PackageCheck size={22} style={{ color: T.ok, display: "block", margin: "0 auto 8px" }} />
            {scopeNote && elsewhere > 0
              ? `Nothing outstanding in ${scopeNote}. ${elsewhere} elsewhere — clear the filter to see them.`
              : "Nothing outstanding. Every deliverable on file is submitted."}
          </div>
        ) : summary.rows.map((d) => (
          <div key={`${d.profileId}:${d.id}`} className="delrow">
            <Pill bg={d.state.bg} fg={d.state.fg}>{d.state.label}</Pill>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{d.title || "Untitled deliverable"}</div>
              <div style={{ color: T.muted, fontSize: 12, marginTop: 2 }}>{d.team}{d.due ? ` · due ${fmtDate(d.due)}` : " · no due date set"}</div>
              {d.note && <div style={{ color: T.muted, fontSize: 12, marginTop: 5, whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{d.note}</div>}
            </div>
            <div style={{ display: "flex", gap: 6, flex: "0 0 auto", alignItems: "center" }}>
              <button className="mini" onClick={() => onSubmit(d.profileId, d.id)}><Check size={11} style={{ verticalAlign: -1, marginRight: 3 }} />Mark submitted</button>
              <button className="mini" title="Open this team" onClick={() => onOpen(d.profileId)}>Open team</button>
            </div>
          </div>
        ))}
      </div>

      {teams.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 6 }}>By team</div>
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead><tr>
                <th scope="col">Team</th><th scope="col">Outstanding</th><th scope="col">Submitted</th><th scope="col">Status</th>
                <th scope="col">Last check-in</th><th scope="col">Documents</th><th scope="col" aria-label="Open" />
              </tr></thead>
              <tbody>
                {[...teams].sort((a, b) => (a.name || "").localeCompare(b.name || "")).map((p) => {
                  const all = p.deliverables || [];
                  const out = all.filter(isOutstanding);
                  const worst = profileDeliverableState(p);
                  const st = statusOf(p);
                  const cin = lastCheckin(p);
                  const ds = docsSummary(p);
                  return (
                    <tr key={p.id}>
                      <td style={{ minWidth: 150, fontWeight: 600 }}>{p.name || "Untitled team"}</td>
                      <td className="mono">{isRunning(p) ? out.length : "—"}</td>
                      <td className="mono" style={{ color: T.muted }}>{all.length - out.length}/{all.length}</td>
                      <td>{!isRunning(p)
                        ? <Pill bg={st.bg} fg={st.fg}>{st.id === "withdrawn" ? <Ban size={12} /> : <CheckCircle2 size={12} />} {st.label}</Pill>
                        : worst ? <Pill bg={worst.bg} fg={worst.fg}>{worst.label}</Pill>
                        : <Pill bg={T.okTint} fg={T.okInk}><Check size={12} /> All in</Pill>}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{isRunning(p)
                        ? <span className="mono" style={{ fontSize: 11.5, color: cin.stale ? T.warnInk : T.muted }}>{cin.label}</span>
                        : <span style={{ color: T.muted }}>—</span>}</td>
                      <td>{ds.missing.length
                        ? <Pill bg={T.warnTint} fg={T.warnInk}><span title={`Missing: ${ds.missing.join(", ")}`}>{ds.onFile}/{ds.total} · no {ds.missing.map((m) => m.toLowerCase()).join(" or ")}</span></Pill>
                        : <Pill bg={T.okTint} fg={T.okInk}><Check size={12} /> Both on file</Pill>}</td>
                      <td><button className="mini" onClick={() => onOpen(p.id)}>Open</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

/** Everyone on file, ready to copy, email (BCC) or print. */
function ContactsTab({ rows, groupLabel, showCycle, tools, emptyText, onPrint }) {
  const [copied, setCopied] = useState(false);
  const emails = [...new Set(rows.map((r) => r.email).filter(Boolean))];
  const copy = async () => {
    if (!emails.length) { await ui.alert("No email addresses in this view yet."); return; }
    const list = emails.join("; ");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(list);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } else {
      await ui.prompt("Copy these addresses", list, { title: `${emails.length} addresses` });
    }
  };
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
        <button className="mini" onClick={copy} title="Copy every address in this view, ready to paste into a mail client">
          <Copy size={11} style={{ verticalAlign: -1, marginRight: 4 }} />
          {copied ? "Copied ✓" : `Copy ${emails.length} email${emails.length === 1 ? "" : "s"}`}
        </button>
        <a className="mini" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
          href={`mailto:?bcc=${encodeURIComponent(emails.join(","))}`}
          title="Open your mail app with everyone in BCC, so nobody sees anyone else's address">
          <Mail size={11} style={{ verticalAlign: -1, marginRight: 4 }} /> Email everyone (BCC)
        </a>
        <button className="mini" onClick={() => onPrint(rows)}>
          <Printer size={11} style={{ verticalAlign: -1, marginRight: 4 }} /> Print
        </button>
        {tools}
        <span className="mono" style={{ fontSize: 11.5, color: T.muted, marginLeft: "auto" }}>
          {rows.length} contact{rows.length === 1 ? "" : "s"}
        </span>
      </div>
      {rows.length === 0 ? (
        <div className="card" style={{ marginTop: 16, color: T.muted, fontSize: 13.5 }}>{emptyText}</div>
      ) : (
        <div className="card" style={{ marginTop: 14 }}>
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead><tr>
                <th scope="col">Name</th><th scope="col">Email</th><th scope="col">Team</th><th scope="col">{groupLabel}</th>
                {showCycle && <th scope="col">Cycle</th>}
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.rowId} style={r.current === false ? { opacity: 0.62 } : undefined}>
                    <td style={{ minWidth: 150, fontWeight: 600 }}>{r.name}</td>
                    <td style={{ minWidth: 190 }}>
                      {r.email
                        ? <a className="mono" href={`mailto:${r.email}`} style={{ fontSize: 11.5, color: T.info }}>{r.email}</a>
                        : <span style={{ color: T.muted, fontSize: 12 }}>no email on file</span>}
                    </td>
                    <td style={{ fontSize: 12.5 }}>{r.team}</td>
                    <td><Pill bg={T.surface} fg={r.group.accent}>{r.group.name}</Pill></td>
                    {showCycle && (
                      <td className="mono" style={{ fontSize: 11, color: T.muted, whiteSpace: "nowrap" }}>
                        {r.cycleLabel}{r.current ? "" : ` · ${r.note}`}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

/** Laura's tracker: one row per team, one column per thing we are waiting on.
    Like attendance, but for the team rather than each student. */
function TrackerTab({ teams, items, setItems, onSet, onOpen, scopeNote }) {
  const [editing, setEditing] = useState(false);
  const [onlyFollow, setOnlyFollow] = useState(false);
  const rows = teams.filter(isRunning).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const sum = trackerSummary(teams, items);
  const shown = onlyFollow ? rows.filter((t) => items.some((it) => trackStatus(t, it.id).id === "followup")) : rows;
  const hidden = teams.length - rows.length;
  const rmItem = async (it) => {
    const used = rows.filter((t) => trackStatus(t, it.id).id !== "notdone").length;
    if (used && !(await ui.confirm(`${used} team${used === 1 ? " has" : "s have"} a status recorded for it.`,
      { title: `Stop tracking “${it.label || "this item"}”?`, confirmLabel: "Remove", danger: true }))) return;
    setItems((xs) => xs.filter((x) => x.id !== it.id));
  };
  return (
    <>
      <Figures items={[
        { n: sum.followup, l: `Need follow-up · ${sum.teamsFollowup} team${sum.teamsFollowup === 1 ? "" : "s"}`, tone: sum.followup ? T.warnInk : undefined },
        { n: sum.scheduled, l: "Scheduled", tone: sum.scheduled ? T.info : undefined },
        { n: `${sum.done}/${sum.total}`, l: "Done", tone: sum.total && sum.done === sum.total ? T.ok : undefined },
        { n: sum.teams, l: `Running teams${scopeNote ? ` in ${scopeNote}` : ""}` },
      ]} />

      <div className="card" style={{ marginTop: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
          <div className="eyebrow">Tracker · {items.length} item{items.length === 1 ? "" : "s"} per team</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className={"mini" + (onlyFollow ? " on" : "")} onClick={() => setOnlyFollow((v) => !v)} aria-pressed={onlyFollow}>
              {onlyFollow ? <><Check size={11} style={{ verticalAlign: -1, marginRight: 3 }} />Needs follow-up only</> : "Show needs follow-up only"}
            </button>
            <button className={"mini" + (editing ? " on" : "")} onClick={() => setEditing((v) => !v)} aria-pressed={editing}>
              <Pencil size={11} style={{ verticalAlign: -1, marginRight: 4 }} />{editing ? "Done editing" : "Edit items"}
            </button>
          </div>
        </div>

        {editing && (
          <div style={{ background: T.paper, borderRadius: 12, padding: 12, marginBottom: 12 }}>
            <div style={{ fontSize: 12.5, color: T.muted, marginBottom: 8 }}>What to track for every team — a document to submit, a meeting to book. Applies to all teams in this phase.</div>
            {items.map((it) => (
              <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <EInput value={it.label} onChange={(v) => setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, label: v } : x)))}
                    placeholder="e.g. Budget submitted" ariaLabel="Tracker item" />
                </span>
                <IconBtn title={`Remove ${it.label || "item"}`} onClick={() => rmItem(it)}><Trash2 size={13} /></IconBtn>
              </div>
            ))}
            <button className="mini" onClick={() => setItems((xs) => [...xs, { id: uid(), label: "" }])}><Plus size={11} style={{ verticalAlign: -1 }} /> Item</button>
          </div>
        )}

        {!items.length ? (
          <div className="empty">Nothing to track yet. Use “Edit items” to add what you're waiting on from each team.</div>
        ) : !rows.length ? (
          <div className="empty">No running teams{scopeNote ? ` in ${scopeNote}` : ""} yet.</div>
        ) : !shown.length ? (
          <div className="empty"><CheckCircle2 size={20} style={{ color: T.ok, display: "block", margin: "0 auto 6px" }} />No team needs a follow-up.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="tracktable">
              <thead><tr>
                <th scope="col">Team</th>
                {items.map((it) => <th scope="col" key={it.id}>{it.label || "Untitled"}</th>)}
                <th scope="col">Done</th>
              </tr></thead>
              <tbody>
                {shown.map((t) => {
                  const done = items.filter((it) => trackStatus(t, it.id).id === "done").length;
                  return (
                    <tr key={t.id}>
                      <th scope="row"><button className="tlink" onClick={() => onOpen(t.id)} title="Open this team">{t.name || "Untitled"}</button></th>
                      {items.map((it) => {
                        const st = trackStatus(t, it.id);
                        return (
                          <td key={it.id}>
                            <select className="tracksel" value={st.id} aria-label={`${it.label || "Item"} — ${t.name || "team"}`}
                              onChange={(e) => onSet(t.id, it.id, e.target.value)}
                              style={{ color: st.fg, background: st.bg, borderColor: st.id === "notdone" ? T.hairline : st.fg }}>
                              {TRACK_STATUS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                            </select>
                          </td>
                        );
                      })}
                      <td className="mono" style={{ fontSize: 12, color: done === items.length ? T.ok : T.muted, whiteSpace: "nowrap" }}>{done}/{items.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {hidden > 0 && <div style={{ fontSize: 11.5, color: T.muted, marginTop: 10 }}>{hidden} completed or withdrawn team{hidden === 1 ? " isn't" : "s aren't"} listed.</div>}
      </div>
    </>
  );
}

/** Change your own password while signed in. Supabase updates the account the
    session belongs to, so nobody can change someone else's from here. */
function PasswordDialog({ email, onClose }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const problem = passwordProblem(pw, pw2);
    if (problem) { setErr(problem); return; }
    setBusy(true); setErr("");
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) { setErr(authMessage(error, "password")); return; }
      onClose();
      ui.toast("Password changed. Use the new one next time you sign in.");
    } catch (e2) {
      setErr(authMessage(e2, "password"));
    } finally {
      setBusy(false);
    }
  };
  const field = { width: "100%", padding: "9px 11px", border: `1px solid ${T.hairline}`, borderRadius: 9, fontFamily: "inherit", fontSize: 14, background: T.surface, color: T.ink };
  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(50,48,47,.35)", display: "grid", placeItems: "center", padding: 16 }}>
      <form role="dialog" aria-modal="true" aria-labelledby="pwtitle" onSubmit={save} noValidate className="card"
        style={{ width: "min(400px, 100%)", padding: 24, boxShadow: "0 18px 50px rgba(0,0,0,.18)" }}>
        <h2 id="pwtitle" className="disp" style={{ fontSize: 18, fontWeight: 700 }}>Change your password</h2>
        {email && <p style={{ fontSize: 13, color: T.muted, margin: "4px 0 16px" }}>For {email}.</p>}
        <input type="email" autoComplete="username" value={email || ""} readOnly hidden />
        <label style={{ display: "block", fontSize: 12.5, fontWeight: 600, marginBottom: 5 }} htmlFor="pw-new">New password</label>
        <input id="pw-new" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus style={field} aria-describedby="pw-hint" />
        <div id="pw-hint" style={{ fontSize: 12, color: T.muted, margin: "4px 0 12px" }}>At least {MIN_PASSWORD} characters.</div>
        <label style={{ display: "block", fontSize: 12.5, fontWeight: 600, marginBottom: 5 }} htmlFor="pw-again">Confirm password</label>
        <input id="pw-again" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} style={field} />
        {err && <div role="alert" style={{ fontSize: 13, color: T.dangerInk, marginTop: 12, lineHeight: 1.45 }}>{err}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
        </div>
      </form>
    </div>
  );
}
