// Usage: GITHUB_TOKEN=... node .github/scripts/contributions-card.mjs <login> [out.svg]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

const esc = (value) => String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function renderContributions(days) {
  if (!days.length || days.some((day) => !/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isInteger(day.contributionCount) || day.contributionCount < 0)) {
    throw new Error("Expected dated, nonnegative contribution counts");
  }
  const total = days.reduce((sum, day) => sum + day.contributionCount, 0);
  const peak = Math.max(...days.map((day) => day.contributionCount));
  const ceiling = Math.max(2, Math.ceil(peak / 2) * 2);
  const x = (i) => 48 + i * 712 / Math.max(1, days.length - 1);
  const y = (n) => 151 - n * 83 / ceiling;
  const points = days.map((day, i) => `${x(i).toFixed(2)},${y(day.contributionCount).toFixed(2)}`);
  const dateLabel = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const ticks = [...new Set([0, Math.floor((days.length - 1) / 3), Math.floor((days.length - 1) * 2 / 3), days.length - 1])];
  const description = `${total} contributions from ${days[0].date} to ${days.at(-1).date}. Peak: ${peak} in one day.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="788" height="195" viewBox="0 0 788 195" role="img" aria-labelledby="contributions-title contributions-desc">
  <title id="contributions-title">Contributions over the last ${days.length} days</title>
  <desc id="contributions-desc">${esc(description)}</desc>
  <defs><linearGradient id="contributions-area" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#A78BFA" stop-opacity="0.28"/><stop offset="1" stop-color="#A78BFA" stop-opacity="0.02"/></linearGradient></defs>
  <style>text{font-family:"Segoe UI",Ubuntu,sans-serif;font-size:12px;fill:#94A3B8}.heading{font-size:14px;font-weight:600;fill:#E2E8F0}</style>
  <rect width="788" height="195" rx="10" fill="#242938"/>
  <text x="28" y="33" class="heading">Contribution activity</text>
  <text x="28" y="51">Last ${days.length} days · daily contributions</text>
  <text x="760" y="33" text-anchor="end" class="heading">${total.toLocaleString("en-US")} contributions</text>
  <text x="760" y="51" text-anchor="end">Peak ${peak.toLocaleString("en-US")} / day</text>
  ${[0, ceiling / 2, ceiling].map((n) => `<line x1="48" y1="${y(n)}" x2="760" y2="${y(n)}" stroke="#3B4261" stroke-dasharray="3 5"/><text x="38" y="${y(n) + 4}" text-anchor="end">${n}</text>`).join("\n  ")}
  <path d="M48 151 L${points.join(" L")} L${x(days.length - 1)} 151 Z" fill="url(#contributions-area)"/>
  <polyline points="${points.join(" ")}" fill="none" stroke="#A78BFA" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
  ${days.map((day, i) => `<circle cx="${x(i).toFixed(2)}" cy="${y(day.contributionCount).toFixed(2)}" r="2.5" fill="#C4B5FD"><title>${day.date}: ${day.contributionCount} contributions</title></circle>`).join("\n  ")}
  ${ticks.map((i) => `<text x="${x(i)}" y="176" text-anchor="${i === 0 ? "start" : i === days.length - 1 ? "end" : "middle"}">${dateLabel(days[i].date)}</text>`).join("\n  ")}
</svg>
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const login = process.argv[2] || process.env.GITHUB_REPOSITORY_OWNER;
  const out = process.argv[3] || "profile/contributions.svg";
  if (!login || !process.env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN and a GitHub login are required");
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, "Content-Type": "application/json", "User-Agent": "readme-contributions-card" },
    body: JSON.stringify({ query: "query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}", variables: { login } }),
  });
  const body = await response.json();
  if (!response.ok || body.errors) throw new Error(JSON.stringify(body.errors ?? body));
  if (!body.data?.user) throw new Error(`User not found: ${login}`);
  const days = body.data.user.contributionsCollection.contributionCalendar.weeks.flatMap((week) => week.contributionDays).slice(-30);
  const svg = renderContributions(days);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, svg);
  console.log(`Wrote ${out}: ${days.length} days of GitHub contributions`);
}
