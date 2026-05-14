import * as fs from 'fs';
import * as path from 'path';
import { AuditResult, Issue, Severity } from '../types';

function escapeHTML(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function severityClass(s: Severity): string {
  return { high: 'sev-high', medium: 'sev-med', low: 'sev-low' }[s] ?? 'sev-low';
}

function riskClass(score: number): string {
  if (score >= 75) return 'risk-low';
  if (score >= 45) return 'risk-med';
  return 'risk-high';
}

function scoreGauge(score: number): string {
  const deg = Math.round((score / 100) * 180);
  const color = score >= 75 ? '#22c55e' : score >= 45 ? '#f59e0b' : '#ef4444';
  return `
  <div class="gauge-wrapper">
    <svg class="gauge" viewBox="0 0 200 110" xmlns="http://www.w3.org/2000/svg">
      <path d="M 10 100 A 90 90 0 0 1 190 100" stroke="#1e293b" stroke-width="18" fill="none"/>
      <path d="M 10 100 A 90 90 0 0 1 190 100" stroke="${color}" stroke-width="18" fill="none"
        stroke-dasharray="${deg * 2.828 / 180 * 282.74} 282.74"
        stroke-linecap="round"/>
      <text x="100" y="95" text-anchor="middle" fill="${color}" font-size="38" font-weight="bold" font-family="monospace">${score}</text>
      <text x="100" y="108" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="sans-serif">/ 100</text>
    </svg>
  </div>`;
}

function subScoreBar(label: string, value: number): string {
  const color = value >= 75 ? '#22c55e' : value >= 45 ? '#f59e0b' : '#ef4444';
  const pct = Math.min(100, value);
  return `
    <div class="subscore-row">
      <span class="subscore-label">${escapeHTML(label)}</span>
      <div class="subscore-track">
        <div class="subscore-fill" style="width:${pct}%;background:${color}"></div>
      </div>
      <span class="subscore-val" style="color:${color}">${value}</span>
    </div>`;
}

function issueRow(issue: Issue, projectPath: string): string {
  const rel = escapeHTML(issue.file.replace(projectPath, '').replace(/^[\\/]/, ''));
  const snippet = issue.snippet
    ? `<pre class="snippet">${escapeHTML(issue.snippet)}</pre>`
    : '';
  return `
    <tr>
      <td><span class="badge ${severityClass(issue.severity)}">${issue.severity}</span></td>
      <td class="mono">${rel}:${issue.line}</td>
      <td class="type-cell">${escapeHTML(issue.type)}</td>
      <td>${escapeHTML(issue.description)}
        ${issue.impact ? `<div class="impact">${escapeHTML(issue.impact)}</div>` : ''}
        ${snippet}
      </td>
      <td class="conf">${Math.round(issue.confidence * 100)}%<br/>${issue.rank ?? ''}</td>
    </tr>`;
}

function buildFixPrompt(result: AuditResult): string {
  const grouped = new Map<string, Issue[]>();
  for (const issue of result.issues.filter(item => item.severity !== 'low')) {
    const rel = issue.file.replace(result.projectPath, '').replace(/^[\\/]/, '');
    const existing = grouped.get(rel) ?? [];
    existing.push(issue);
    grouped.set(rel, existing);
  }

  const lines = [
    'Please fix these code-audit findings file by file. Preserve intended behavior and add or update tests for each behavior change.',
  ];
  for (const [file, issues] of grouped) {
    lines.push('', `File: ${file}`);
    issues.slice(0, 12).forEach((issue, index) => {
      lines.push(
        `${index + 1}. Line ${issue.line} - ${issue.type} [${issue.severity.toUpperCase()}]: ${issue.description}`,
      );
      if (issue.snippet) lines.push('```', issue.snippet, '```');
      if (issue.recommendation) lines.push(`Expected fix: ${issue.recommendation}`);
    });
  }
  return lines.join('\n');
}

function buildHTML(result: AuditResult): string {
  const { score, risk, subScores, summary, issues, recommendations } = result;
  const rc = riskClass(score);
  const date = new Date(result.timestamp).toLocaleString();
  const projectName = path.basename(result.projectPath);

  const subScoreBars = [
    ['Data Integrity',     subScores.dataIntegrity],
    ['Test Reliability',   subScores.testReliability],
    ['Logic Robustness',   subScores.logicRobustness],
    ['Side-Effect Safety', subScores.sideEffectSafety],
  ] as [string, number][];

  const issueRows = issues
    .slice()
    .sort((a, b) => {
      const order: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
      return order[a.severity] - order[b.severity];
    })
    .map(i => issueRow(i, result.projectPath))
    .join('');

  const recItems = recommendations
    .map(r => `<li>${escapeHTML(r)}</li>`)
    .join('');

  const groupItems = result.issueGroups.slice(0, 12)
    .map(g => `<div class="group">
      <div class="group-head">
        <span class="badge ${severityClass(g.severity)}">${g.severity}</span>
        <strong>${escapeHTML(g.title)}</strong>
        <span class="conf">rank ${g.rank}</span>
      </div>
      <div class="group-meta">${escapeHTML(g.files.slice(0, 5).join(', '))}${g.files.length > 5 ? ' ...' : ''}</div>
      <div class="impact">${escapeHTML(g.impact)}</div>
      <div class="action">${escapeHTML(g.recommendation)}</div>
    </div>`)
    .join('');

  const hotspotItems = result.hotspots.slice(0, 8)
    .map(h => `<li><a href="${escapeHTML(h.relativePath)}"><strong>${escapeHTML(h.relativePath)}</strong></a> <span class="conf">rank ${h.rank} · ${h.issueCount} issues · ${h.highSeverity} high</span><br/><span>${escapeHTML(h.reasons.join(' · '))}</span></li>`)
    .join('');

  const scoreItems = result.scoreExplanation.deductions
    .map(d => `<li><strong>-${d.points} ${escapeHTML(d.score)}</strong> ${escapeHTML(d.reason)}</li>`)
    .join('');
  const fixPrompt = buildFixPrompt(result);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Code Audit — ${escapeHTML(projectName)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
           background: #0f172a; color: #e2e8f0; min-height: 100vh; padding: 2rem; }
    h1, h2, h3 { font-weight: 700; }
    a { color: #60a5fa; }

    .header { display:flex; align-items:center; justify-content:space-between;
              border-bottom:1px solid #1e293b; padding-bottom:1.5rem; margin-bottom:2rem; }
    .header h1 { font-size:1.5rem; color:#f8fafc; }
    .header .meta { font-size:.82rem; color:#64748b; text-align:right; line-height:1.6; }

    .grid-3 { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:1.25rem; margin-bottom:2rem; }
    .card { background:#1e293b; border-radius:.75rem; padding:1.5rem; border:1px solid #334155; }
    .card h3 { font-size:.75rem; text-transform:uppercase; letter-spacing:.05em;
               color:#64748b; margin-bottom:.75rem; }

    /* Score card */
    .score-card { display:flex; flex-direction:column; align-items:center; }
    .gauge-wrapper svg.gauge { width:200px; }
    .risk-badge { margin-top:.5rem; font-size:.85rem; font-weight:700;
                  text-transform:uppercase; letter-spacing:.08em; padding:.2rem .8rem;
                  border-radius:999px; }
    .risk-low  { background:#14532d; color:#86efac; }
    .risk-med  { background:#713f12; color:#fde68a; }
    .risk-high { background:#7f1d1d; color:#fca5a5; }

    /* Sub-scores */
    .subscore-row { display:grid; grid-template-columns:140px 1fr 36px;
                    align-items:center; gap:.75rem; margin-bottom:.6rem; }
    .subscore-label { font-size:.83rem; color:#94a3b8; }
    .subscore-track { background:#0f172a; border-radius:999px; height:8px; overflow:hidden; }
    .subscore-fill  { height:8px; border-radius:999px; transition:width .4s; }
    .subscore-val   { font-size:.85rem; font-weight:700; text-align:right; }

    /* Summary counters */
    .stat-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:.75rem; }
    .stat { text-align:center; }
    .stat .num { font-size:2rem; font-weight:700; line-height:1.1; }
    .stat .lbl { font-size:.75rem; color:#64748b; margin-top:.2rem; text-transform:uppercase; }
    .num-high   { color:#ef4444; }
    .num-med    { color:#f59e0b; }
    .num-low    { color:#60a5fa; }

    /* Issues table */
    section { margin-bottom:2rem; }
    section h2 { font-size:1rem; margin-bottom:1rem; color:#f1f5f9;
                 border-bottom:1px solid #1e293b; padding-bottom:.5rem; }
    table { width:100%; border-collapse:collapse; font-size:.83rem; }
    th { background:#1e293b; color:#94a3b8; text-align:left; padding:.6rem .75rem;
         font-size:.72rem; text-transform:uppercase; letter-spacing:.05em; }
    td { padding:.55rem .75rem; border-bottom:1px solid #1e293b; vertical-align:top; }
    tr:hover td { background:#1e293b40; }
    .mono { font-family:monospace; color:#93c5fd; font-size:.78rem; white-space:nowrap; }
    .type-cell { font-family:monospace; font-size:.75rem; color:#a78bfa; white-space:nowrap; }
    .conf { color:#64748b; font-size:.78rem; white-space:nowrap; }
    .impact { margin-top:.35rem; color:#cbd5e1; font-size:.8rem; line-height:1.45; }
    .action { margin-top:.35rem; color:#bfdbfe; font-size:.8rem; line-height:1.45; }
    .group { background:#1e293b; border:1px solid #334155; border-radius:.5rem; padding:1rem; margin-bottom:.75rem; }
    .group-head { display:flex; gap:.6rem; align-items:center; flex-wrap:wrap; }
    .group-meta { margin-top:.45rem; font-family:monospace; color:#93c5fd; font-size:.76rem; }

    /* Severity badges */
    .badge { font-size:.7rem; font-weight:700; text-transform:uppercase;
             padding:.15rem .5rem; border-radius:.25rem; white-space:nowrap; }
    .sev-high { background:#7f1d1d; color:#fca5a5; }
    .sev-med  { background:#713f12; color:#fde68a; }
    .sev-low  { background:#1e3a5f; color:#93c5fd; }

    /* Snippet */
    pre.snippet { background:#0f172a; border-left:3px solid #334155;
                  margin-top:.4rem; padding:.4rem .6rem; font-size:.72rem;
                  border-radius:.25rem; overflow-x:auto; color:#94a3b8;
                  max-height:60px; white-space:pre-wrap; }
    textarea.fix-prompt { width:100%; min-height:260px; resize:vertical; background:#0f172a;
                  color:#dbeafe; border:1px solid #334155; border-radius:.5rem;
                  padding:1rem; font-family:monospace; font-size:.78rem; line-height:1.45; }

    /* Recommendations */
    ul.recs { list-style:none; display:flex; flex-direction:column; gap:.6rem; }
    ul.recs li { background:#1e293b; border-left:3px solid #3b82f6;
                 padding:.6rem .9rem; border-radius:.25rem; font-size:.85rem;
                 line-height:1.5; }

    .empty-state { text-align:center; padding:2rem; color:#64748b; font-style:italic; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>🔍 Code Audit Report</h1>
      <div style="color:#64748b;font-size:.85rem;margin-top:.3rem">${escapeHTML(projectName)}</div>
    </div>
    <div class="meta">
      <div>${date}</div>
      <div>${summary.totalFiles} files &nbsp;·&nbsp; ${summary.totalIssues} issues</div>
    </div>
  </div>

  <div class="grid-3">
    <!-- Score card -->
    <div class="card score-card">
      <h3>Trust Score</h3>
      ${scoreGauge(score)}
      <div class="risk-badge ${rc}">${risk} risk</div>
    </div>

    <!-- Sub-scores -->
    <div class="card">
      <h3>Sub-Scores</h3>
      ${subScoreBars.map(([l, v]) => subScoreBar(l, v)).join('')}
    </div>

    <!-- Summary -->
    <div class="card">
      <h3>Issue Breakdown</h3>
      <div class="stat-grid">
        <div class="stat">
          <div class="num num-high">${summary.highSeverity}</div>
          <div class="lbl">High</div>
        </div>
        <div class="stat">
          <div class="num num-med">${summary.mediumSeverity}</div>
          <div class="lbl">Medium</div>
        </div>
        <div class="stat">
          <div class="num num-low">${summary.lowSeverity}</div>
          <div class="lbl">Low</div>
        </div>
      </div>
      <div style="margin-top:1.25rem;font-size:.8rem;color:#64748b;line-height:1.8">
        <div>Source files: <strong style="color:#e2e8f0">${summary.sourceFiles}</strong></div>
        <div>Test files:   <strong style="color:#e2e8f0">${summary.testFiles}</strong></div>
        <div>LOC:          <strong style="color:#e2e8f0">${result.metrics.totalLinesOfCode}</strong></div>
        <div>Dependency edges: <strong style="color:#e2e8f0">${result.metrics.dependencyEdges}</strong></div>
        <div>Untested surfaces: <strong style="color:#e2e8f0">${result.metrics.sourceFilesWithoutTests}</strong></div>
      </div>
    </div>
  </div>

  <!-- Issues -->
  <section>
    <h2>Fix Priority</h2>
    ${groupItems || '<div class="empty-state">No grouped issues</div>'}
  </section>

  <section>
    <h2>Hotspots</h2>
    ${hotspotItems ? `<ul class="recs">${hotspotItems}</ul>` : '<div class="empty-state">No hotspots</div>'}
  </section>

  <section>
    <h2>Score Breakdown</h2>
    ${scoreItems ? `<ul class="recs">${scoreItems}</ul>` : '<div class="empty-state">No score deductions</div>'}
  </section>

  <section>
    <h2>Fix Prompt</h2>
    <textarea class="fix-prompt" readonly>${escapeHTML(fixPrompt)}</textarea>
  </section>

  <section>
    <h2>Issues (${issues.length})</h2>
    ${issues.length === 0
      ? '<div class="empty-state">✓ No issues detected</div>'
      : `<table>
          <thead><tr>
            <th>Severity</th><th>Location</th><th>Type</th><th>Description</th><th>Conf.</th>
          </tr></thead>
          <tbody>${issueRows}</tbody>
        </table>`
    }
  </section>

  <!-- Recommendations -->
  <section>
    <h2>Recommendations</h2>
    <ul class="recs">${recItems}</ul>
  </section>
</body>
</html>`;
}

/**
 * Write an HTML report to disk.
 * Returns the path of the written file.
 */
export function writeHTMLReport(result: AuditResult, outputDir: string): string {
  fs.mkdirSync(outputDir, { recursive: true });

  const timestamp = new Date(result.timestamp)
    .toISOString()
    .replace(/[:.]/g, '-')
    .slice(0, 19);

  const filePath = path.join(outputDir, `audit-report-${timestamp}.html`);
  fs.writeFileSync(filePath, buildHTML(result), 'utf-8');
  return filePath;
}
