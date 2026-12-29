import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const NAMES = { claude: "Claude, through the real Anthropic API", openai: "OpenAI, through the real OpenAI API", offline: "On-device engine, no calls to an AI", simulated: "SIMULATED replies. This is not a live test" };
const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 260);

/** Writes report.json and report.md. Returns true only when every check passed. */
export function writeReport(r, dir) {
  const turns = r.scenarios.flatMap((s) => s.turns.map((t) => ({ s, t })));
  const checks = turns.flatMap(({ t }) => t.checks);
  const failed = checks.filter((c) => c.status === "fail").length;
  const calls = turns.flatMap(({ t }) => t.calls ?? []);
  r.result = r.blocked ? "blocked" : failed || !checks.length ? "failed" : "passed";
  r.totals = { checks: checks.length, failed, calls: calls.length, answered: calls.filter((c) => c.status === 200).length };
  const md = [`# ${r.result === "passed" ? "Passed" : r.result === "blocked" ? "Blocked" : "Failed"}: ${NAMES[r.engine]}`, ""];
  md.push(`Build \`${r.build}\` · commit \`${r.commit.slice(0, 7)}\` · ${r.startedAt}`, "");
  if (r.site) md.push(`**Tested on the published app:** ${r.site}`, "");
  if (r.only) md.push(`**Part of the tests only:** ${r.only.join(", ")}. This run does not decide about a release.`, "");
  if (r.blocked) md.push(r.blocked, "");
  else {
    md.push(`${checks.length - failed} of ${checks.length} checks passed.${calls.length ? ` ${r.totals.answered} of ${calls.length} calls to ${r.ai} were answered.` : ""}`, "");
    for (const [d, b] of Object.entries(r.browsers)) md.push(`- ${d}: ${b}`);
    if (r.phoneMemory) md.push(`- memory of the largest phone page: ${r.phoneMemory} MB`);
    md.push("", "| Test | Step | Device | Result | What failed |", "|---|---|---|---|---|");
    for (const { s, t } of turns) {
      const bad = t.checks.filter((c) => c.status === "fail");
      md.push(`| ${t.id} | ${cell(t.name)} | ${s.device} | ${bad.length ? `**Fail** (${bad.length} of ${t.checks.length})` : `Pass (${t.checks.length})`} | ${bad.map((c) => `${cell(c.label)}: ${cell(c.detail)}`).join("<br>") || ""} |`);
    }
    if (calls.length) {
      md.push("", `## Calls to ${r.ai}`, "", "| Time (UTC) | HTTP | Model | What for | Master memory | Tokens in | Tokens out | Stop | Request ID |", "|---|---|---|---|---|---|---|---|---|");
      for (const c of calls) md.push(`| ${c.at.slice(11, 19)} | ${c.status || "failed"} | ${cell(c.model)} | ${cell(c.task)} | ${c.memory ? "sample" : "none"} | ${c.inputTokens ?? ""} | ${c.outputTokens ?? ""} | ${cell(c.stop)} | ${cell(c.requestId ?? c.error)} |`);
      const cert = calls.find((c) => c.certificate)?.certificate;
      if (cert) md.push("", `Server certificate: ${cell(cert)}`);
    }
    md.push("", "## Every check", "");
    for (const { t } of turns) md.push(`### ${t.id} ${t.name}`, ...(t.say ? ["", `> ${t.say}`] : []), ...(t.reply ? ["", `Reply: ${cell(t.reply)}`] : []), "", ...t.checks.map((c) => `- ${c.status === "pass" ? "✅" : "❌"} ${c.label}${c.detail ? ` (${cell(c.detail)})` : ""}`), "");
    for (const p of [...new Set(r.problems)]) md.push(`Note: ${p}`);
  }
  writeFileSync(join(dir, "report.json"), JSON.stringify(r, null, 2));
  writeFileSync(join(dir, "report.md"), md.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join("\n") + "\n");
  console.log(`\n${md.slice(0, 5).join("\n")}\nFull report: ${join(dir, "report.md")}`);
  return r.result === "passed";
}
