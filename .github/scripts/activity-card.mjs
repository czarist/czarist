// Renders profile/activity.svg: GitHub stats and most used languages in one card.
// It copies the streak card's geometry and tokens (README.md) so both rows read as one block:
// 788x195, the same 28/14/12px type scale, divider on the streak's 2/3 line, violet accent.
//
// Usage: GITHUB_TOKEN=... node .github/scripts/activity-card.mjs <login> [out.svg]
// EXCLUDE_LANGS (comma-separated, default "HTML") drops languages from the chart.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const login = process.argv[2] || process.env.GITHUB_REPOSITORY_OWNER;
const out = process.argv[3] || "profile/activity.svg";
const token = process.env.GITHUB_TOKEN;
const exclude = new Set(
  (process.env.EXCLUDE_LANGS ?? "HTML").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
);
const LANGS_COUNT = 6;

// Design tokens: keep in sync with the streak card URL in README.md.
const T = {
  width: 788,
  height: 195,
  radius: 10,
  surface: "#242938",
  stroke: "#3B4261",
  text: "#E2E8F0",
  muted: "#94A3B8",
  accent: "#A78BFA", // same violet as the streak ring and fire
};

// Octicons (MIT, github.com/primer/octicons), 16x16.
const ICONS = {
  commits:
    "M1.643 3.143L.427 1.927A.25.25 0 000 2.104V5.75c0 .138.112.25.25.25h3.646a.25.25 0 00.177-.427L2.715 4.215a6.5 6.5 0 11-1.18 4.458.75.75 0 10-1.493.154 8.001 8.001 0 101.6-5.684zM7.75 4a.75.75 0 01.75.75v2.992l2.028.812a.75.75 0 01-.557 1.392l-2.5-1A.75.75 0 017 8.25v-3.5A.75.75 0 017.75 4z",
  prs: "M7.177 3.073L9.573.677A.25.25 0 0110 .854v4.792a.25.25 0 01-.427.177L7.177 3.427a.25.25 0 010-.354zM3.75 2.5a.75.75 0 100 1.5.75.75 0 000-1.5zm-2.25.75a2.25 2.25 0 113 2.122v5.256a2.251 2.251 0 11-1.5 0V5.372A2.25 2.25 0 011.5 3.25zM11 2.5h-1V4h1a1 1 0 011 1v5.628a2.251 2.251 0 101.5 0V5A2.5 2.5 0 0011 2.5zm1 10.25a.75.75 0 111.5 0 .75.75 0 01-1.5 0zM3.75 12a.75.75 0 100 1.5.75.75 0 000-1.5z",
  issues:
    "M8 1.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM0 8a8 8 0 1116 0A8 8 0 010 8zm9 3a1 1 0 11-2 0 1 1 0 012 0zm-.25-6.25a.75.75 0 00-1.5 0v3.5a.75.75 0 001.5 0v-3.5z",
  contribs:
    "M2 2.5A2.5 2.5 0 014.5 0h8.75a.75.75 0 01.75.75v12.5a.75.75 0 01-.75.75h-2.5a.75.75 0 110-1.5h1.75v-2h-8a1 1 0 00-.714 1.7.75.75 0 01-1.072 1.05A2.495 2.495 0 012 11.5v-9zm10.5-1V9h-8c-.356 0-.694.074-1 .208V2.5a1 1 0 011-1h8zM5 12.25v3.25a.25.25 0 00.4.2l1.45-1.087a.25.25 0 01.3 0L8.6 15.7a.25.25 0 00.4-.2v-3.25a.25.25 0 00-.25-.25h-3.5a.25.25 0 00-.25.25z",
};

if (!login || !token) throw new Error("Usage: GITHUB_TOKEN=... node activity-card.mjs <login> [out]");

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "readme-activity-card" },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(JSON.stringify(body.errors ?? body));
  return body.data;
}

const { user } = await gql(
  `query($login: String!) {
    user(login: $login) {
      contributionsCollection { totalCommitContributions totalPullRequestReviewContributions }
      followers { totalCount }
      repositoriesContributedTo(first: 1, contributionTypes: [COMMIT, ISSUE, PULL_REQUEST, REPOSITORY]) { totalCount }
      pullRequests(first: 1) { totalCount }
      issues(first: 1) { totalCount }
    }
  }`,
  { login },
);
if (!user) throw new Error(`User not found: ${login}`);

// Language bytes across public, non-fork repositories the user owns.
const sizes = new Map();
let stars = 0;
for (let cursor = null, more = true; more; ) {
  const { repositories: page } = (
    await gql(
      `query($login: String!, $cursor: String) {
        user(login: $login) {
          repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
            pageInfo { hasNextPage endCursor }
            nodes { stargazerCount languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } } }
          }
        }
      }`,
      { login, cursor },
    )
  ).user;
  for (const repo of page.nodes) {
    stars += repo.stargazerCount;
    for (const { size, node } of repo.languages.edges) {
      if (exclude.has(node.name.toLowerCase())) continue;
      const lang = sizes.get(node.name) ?? { name: node.name, color: node.color ?? T.muted, size: 0 };
      lang.size += size;
      sizes.set(node.name, lang);
    }
  }
  more = page.pageInfo.hasNextPage;
  cursor = page.pageInfo.endCursor;
}
const langs = [...sizes.values()].sort((a, b) => b.size - a.size).slice(0, LANGS_COUNT);
const langTotal = langs.reduce((sum, l) => sum + l.size, 0) || 1;
for (const l of langs) l.pct = (l.size / langTotal) * 100;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fmt = (n) => n.toLocaleString("en-US");
const r2 = (n) => Math.round(n * 100) / 100;

// Rank: same formula as github-readme-stats (calculateRank.js, MIT), so the grade matches the old card.
const expCdf = (x) => 1 - 2 ** -x;
const logCdf = (x) => x / (1 + x);
const cc = user.contributionsCollection;
const score =
  1 -
  (2 * expCdf(cc.totalCommitContributions / 250) +
    3 * expCdf(user.pullRequests.totalCount / 50) +
    1 * expCdf(user.issues.totalCount / 25) +
    1 * expCdf(cc.totalPullRequestReviewContributions / 2) +
    4 * logCdf(stars / 50) +
    1 * logCdf(user.followers.totalCount / 10)) /
    12;
const percentile = score * 100;
const LEVELS = ["S", "A+", "A", "A-", "B+", "B", "B-", "C+", "C"];
const grade = LEVELS[[1, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100].findIndex((t) => percentile <= t)];

// Three columns on the streak card's 1/3 and 2/3 lines. Side columns share the rows below.
const third = r2(T.width / 3);
const Y = { caption: 46, rows: [64, 94, 124, 154], bar: 58 };

// Left: stat list with accent badges.
const kpis = [
  [cc.totalCommitContributions, "Commits (last year)", "commits"],
  [user.pullRequests.totalCount, "Pull requests", "prs"],
  [user.issues.totalCount, "Issues", "issues"],
  [user.repositoriesContributedTo.totalCount, "Contributed to", "contribs"],
];
const kpiSvg = kpis
  .map(([value, label, icon], i) => {
    const y = Y.rows[i];
    return `<g class="f" style="animation-delay:${0.2 + i * 0.1}s">
    <circle cx="38" cy="${y - 5}" r="12" class="badge"/>
    <path transform="translate(30 ${y - 13})" d="${ICONS[icon]}" class="icon"/>
    <text x="60" y="${y}" class="stat">${esc(label)}</text>
    <text x="${r2(third - 26)}" y="${y}" class="value">${fmt(value)}</text>
  </g>`;
  })
  .join("\n  ");

// Center: rank ring drawn like the streak ring (r40, 5px), arc = share of users ranked below.
const C = 2 * Math.PI * 40;
const arc = r2((C * (100 - percentile)) / 100);
const rankSvg = `<g class="f" style="animation-delay:0.4s">
    <circle cx="${r2(T.width / 2)}" cy="71" r="40" class="track"/>
    <circle cx="${r2(T.width / 2)}" cy="71" r="40" class="ring" stroke-dasharray="${arc} ${r2(C)}" transform="rotate(-90 ${r2(T.width / 2)} 71)"/>
    <text x="${r2(T.width / 2)}" y="80" class="num">${grade}</text>
    <text x="${r2(T.width / 2)}" y="140" class="label strong">GitHub Rank</text>
    <text x="${r2(T.width / 2)}" y="166" class="sub">Top ${percentile.toFixed(1)}%</text>
  </g>`;

const split = r2(third * 2);
// Right: caption, segmented bar (2px surface gaps) on the first stat row, legend on the other three.
const pad = 26;
const barX = split + pad;
const barW = T.width - pad - barX;
const gap = 2;
let cursorX = barX;
const avail = barW - gap * (langs.length - 1);
const segments = langs
  .map((l) => {
    const w = (avail * l.pct) / 100;
    const seg = `<rect x="${r2(cursorX)}" y="${Y.bar}" width="${r2(Math.max(w, 1))}" height="8" fill="${l.color}"/>`;
    cursorX += w + gap;
    return seg;
  })
  .join("");
const legendCols = [barX, barX + 108];
const legendRows = Y.rows.slice(1);
const legend = langs
  .map((l, i) => {
    const x = r2(legendCols[i % 2]);
    const y = legendRows[Math.floor(i / 2)];
    return `<circle cx="${r2(x + 4)}" cy="${y - 4}" r="4" fill="${l.color}"/><text x="${r2(x + 13)}" y="${y}" class="lang">${esc(l.name)}<tspan class="pct" dx="4">${l.pct.toFixed(1)}%</tspan></text>`;
  })
  .join("\n    ");

const desc =
  `${fmt(kpis[0][0])} commits last year, ${fmt(kpis[1][0])} pull requests, ${fmt(kpis[2][0])} issues, ` +
  `contributed to ${fmt(kpis[3][0])} repos last year. GitHub rank ${grade}. Most used languages: ` +
  langs.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(", ") + ".";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${T.width}" height="${T.height}" viewBox="0 0 ${T.width} ${T.height}" role="img" aria-labelledby="title desc">
  <title id="title">GitHub activity</title>
  <desc id="desc">${esc(desc)}</desc>
  <style>
    text { font-family: "Segoe UI", Ubuntu, sans-serif; }
    .num { font-size: 28px; font-weight: 700; fill: ${T.text}; text-anchor: middle; }
    .label { font-size: 14px; fill: ${T.text}; text-anchor: middle; }
    .sub { font-size: 12px; fill: ${T.muted}; text-anchor: middle; }
    .lang { font-size: 12px; fill: ${T.text}; }
    .pct { fill: ${T.muted}; }
    .stat { font-size: 14px; fill: ${T.text}; }
    .value { font-size: 14px; font-weight: 700; fill: ${T.text}; text-anchor: end; }
    .strong { font-weight: 700; }
    .track { fill: none; stroke: ${T.accent}; stroke-opacity: 0.16; stroke-width: 5; }
    .ring { fill: none; stroke: ${T.accent}; stroke-width: 5; stroke-linecap: round; }
    .caption { font-size: 14px; fill: ${T.text}; }
    .badge { fill: ${T.accent}; fill-opacity: 0.16; }
    .icon { fill: ${T.accent}; fill-rule: evenodd; }
    .f { opacity: 0; animation: fadein 0.5s linear forwards; }
    @keyframes fadein { from { opacity: 0; } to { opacity: 1; } }
  </style>
  <clipPath id="card"><rect width="${T.width}" height="${T.height}" rx="${T.radius}"/></clipPath>
  <clipPath id="bar"><rect x="${r2(barX)}" y="${Y.bar}" width="${r2(barW)}" height="8" rx="4"/></clipPath>
  <g clip-path="url(#card)">
  <rect width="${T.width}" height="${T.height}" fill="${T.surface}"/>
  <line x1="${third}" y1="28" x2="${third}" y2="170" stroke="${T.stroke}" stroke-width="1"/>
  <line x1="${split}" y1="28" x2="${split}" y2="170" stroke="${T.stroke}" stroke-width="1"/>
  ${kpiSvg}
  ${rankSvg}
  <g class="f" style="animation-delay:0.6s">
    <text x="${r2(barX)}" y="${Y.caption - 8}" class="caption">Most used languages</text>
    <g clip-path="url(#bar)">${segments}</g>
    ${legend}
  </g>
  </g>
</svg>
`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, svg);
console.log(`Wrote ${out}: ${desc}`);
