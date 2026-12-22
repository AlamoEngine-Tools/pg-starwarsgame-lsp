#!/usr/bin/env node
// Keeps the public project board in step with .github/board/board.json.
//
//   node scripts/board-sync.js plan    every change the manifest asks for, nothing written
//   node scripts/board-sync.js check   the same, plus drift only the UI can fix and the issue
//                                      rules; exits 1 when anything is off
//
// It reads through the gh CLI, so a local run uses the local gh login. Output is English and
// stays outside the catalogues: it is read by the maintainers.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const MANIFEST = '.github/board/board.json';
const OPTION_COLORS = ['GRAY', 'BLUE', 'GREEN', 'YELLOW', 'ORANGE', 'RED', 'PINK', 'PURPLE'];
const REPORTED_IN = /^Reported in /;

// ---- manifest -------------------------------------------------------------------------------

function fail(message) {
    throw new Error(message);
}

function isString(value) {
    return typeof value === 'string';
}

function validateManifest(manifest) {
    const p = manifest.project ?? fail('The manifest has no "project".');
    if (!isString(p.owner) || !Number.isInteger(p.number)) fail('project needs "owner" and a numeric "number".');
    if (!/^[^/]+\/[^/]+$/.test(p.repository ?? '')) fail('project.repository must be "owner/name".');
    if (!isString(p.readme)) fail('project.readme must name the README file.');

    for (const [field, options] of Object.entries(manifest.fields ?? {})) {
        const seen = new Set();
        for (const option of options) {
            if (!isString(option.name) || option.name === '') fail(`A ${field} option has no name.`);
            if (seen.has(option.name)) fail(`${field} option "${option.name}" is listed twice.`);
            seen.add(option.name);
            if (!OPTION_COLORS.includes(option.color)) fail(`${field} option "${option.name}" has no color from ${OPTION_COLORS.join(', ')}.`);
            if (!isString(option.description)) fail(`${field} option "${option.name}" has no description.`);
        }
    }

    for (const view of manifest.views ?? []) {
        if (!isString(view.name) || !isString(view.filter)) fail('Every view needs a "name" and a "filter".');
    }

    const deleted = manifest.deleted ?? [];
    for (const name of deleted) {
        if (REPORTED_IN.test(name)) fail(`Label "${name}" is on the deleted list: a Reported in label is archived, never deleted.`);
    }
    const labelNames = new Set();
    for (const label of manifest.labels ?? []) {
        if (labelNames.has(label.name.toLowerCase())) fail(`Label "${label.name}" is listed twice.`);
        labelNames.add(label.name.toLowerCase());
        if (deleted.some(d => d.toLowerCase() === label.name.toLowerCase())) fail(`Label "${label.name}" is both listed and on the deleted list.`);
        if (!/^[0-9a-fA-F]{6}$/.test(label.color ?? '')) fail(`Label "${label.name}" needs a six-digit hex color.`);
        if (!isString(label.description)) fail(`Label "${label.name}" has no description.`);
        const state = label.state ?? 'active';
        if (state !== 'active' && state !== 'archived') fail(`Label "${label.name}" has the state "${state}"; use active or archived.`);
    }

    const rules = manifest.rules;
    if (rules) {
        const status = (manifest.fields?.Status ?? []).map(o => o.name);
        for (const key of ['firstTriaged', 'firstScheduled']) {
            if (!status.includes(rules[key])) fail(`rules.${key} names "${rules[key]}", which is not a Status option.`);
        }
    }
    return manifest;
}

// ---- reading the API responses --------------------------------------------------------------

function names(connection) {
    return (connection?.nodes ?? []).map(n => n.name).filter(isString);
}

function normalizeProject(response) {
    const p = response.data.organization.projectV2;
    return {
        id: p.id,
        title: p.title,
        shortDescription: p.shortDescription ?? '',
        readme: p.readme ?? '',
        fields: p.fields.nodes.filter(f => f.name).map(f => ({
            id: f.id,
            name: f.name,
            dataType: f.dataType,
            options: f.options ? f.options.map(({id, name, color, description}) => ({id, name, color, description: description ?? ''})) : null,
        })),
        views: p.views.nodes.map(v => ({
            id: v.id,
            number: v.number,
            name: v.name,
            layout: v.layout,
            filter: v.filter ?? '',
            groupBy: names(v.groupByFields),
            columnsBy: names(v.verticalGroupByFields),
            sortBy: (v.sortByFields?.nodes ?? []).map(s => s.field?.name).filter(isString),
        })),
        workflows: p.workflows.nodes.map(({id, number, name, enabled}) => ({id, number, name, enabled})),
    };
}

function normalizeItems(pages) {
    return pages.flatMap(page => page.data.organization.projectV2.items.nodes).map(node => {
        const content = node.content ?? {};
        const values = {};
        for (const value of node.fieldValues.nodes) {
            if (value.__typename === 'ProjectV2ItemFieldSingleSelectValue') values[value.field.name] = {optionId: value.optionId, name: value.name};
        }
        return {
            id: node.id,
            type: node.type,
            archived: node.isArchived,
            number: content.number ?? null,
            state: content.state ?? null,
            issueType: content.issueType?.name ?? null,
            milestone: content.milestone?.title ?? null,
            values,
        };
    });
}

function normalizeLabels(labels) {
    return labels.map(l => ({name: l.name, color: l.color.toLowerCase(), description: l.description ?? '', archived: Boolean(l.archived_at)}));
}

// ---- the plan -------------------------------------------------------------------------------

function normalizeText(text) {
    return text.replace(/\r\n/g, '\n').replace(/\s+$/, '') + '\n';
}

function itemsHolding(items, field, optionId) {
    return items.filter(i => i.values[field]?.optionId === optionId).map(i => i.number ?? i.id);
}

function planProject(manifest, readme, project, changes) {
    const set = {};
    const lines = [];
    if (normalizeText(readme) !== normalizeText(project.readme)) {
        set.readme = normalizeText(readme);
        lines.push('project: README updated');
    }
    for (const key of ['title', 'shortDescription']) {
        const wanted = manifest.project[key];
        if (wanted !== undefined && wanted !== project[key]) {
            set[key] = wanted;
            lines.push(`project: ${key} "${project[key]}" -> "${wanted}"`);
        }
    }
    if (lines.length) changes.push({kind: 'project', projectId: project.id, set, lines});
}

function planField(field, wanted, live, items, changes, findings) {
    const liveField = live.fields.find(f => f.name === field);
    if (!liveField || !liveField.options) {
        findings.push({level: 'blocked', text: `Field "${field}" is not a single-select field on the board; create it in the project settings.`});
        return;
    }
    const lines = [];
    const kept = new Set();
    const options = wanted.map(option => {
        const byName = liveField.options.find(o => o.name === option.name);
        const byOldName = option.renamedFrom ? liveField.options.find(o => o.name === option.renamedFrom) : undefined;
        if (byName && byOldName) fail(`${field} option "${option.name}" renames "${option.renamedFrom}", but the board has both.`);
        const source = byName ?? byOldName;
        const sent = {name: option.name, color: option.color, description: option.description};
        if (!source) {
            lines.push(`${field}: add "${option.name}"`);
            return sent;
        }
        kept.add(source.id);
        if (source === byOldName) {
            const count = itemsHolding(items, field, source.id).length;
            lines.push(`${field}: rename "${source.name}" -> "${option.name}" (${count} items keep their value)`);
        }
        if (source.color !== option.color) lines.push(`${field}: "${option.name}" color ${source.color} -> ${option.color}`);
        if (source.description !== option.description) lines.push(`${field}: "${option.name}" description "${source.description}" -> "${option.description}"`);
        return {id: source.id, ...sent};
    });

    let blocked = false;
    for (const option of liveField.options.filter(o => !kept.has(o.id))) {
        const holding = itemsHolding(items, field, option.id);
        if (holding.length) {
            blocked = true;
            findings.push({level: 'blocked', text: `${field}: "${option.name}" still holds ${holding.length} items, so it is not removed; move them first`, numbers: holding});
        } else {
            lines.push(`${field}: remove "${option.name}"`);
        }
    }
    if (blocked) return;

    const order = options.filter(o => o.id).map(o => o.id).join();
    const liveOrder = liveField.options.filter(o => kept.has(o.id)).map(o => o.id).join();
    if (!lines.length && order !== liveOrder) lines.push(`${field}: reorder options`);
    if (lines.length) changes.push({kind: 'field-options', field, fieldId: liveField.id, options, lines});
}

function sameList(a, b) {
    return a.length === b.length && a.every((value, i) => value === b[i]);
}

function planViews(manifest, project, changes, findings) {
    for (const view of manifest.views ?? []) {
        const liveView = project.views.find(v => v.name === view.name);
        if (!liveView) {
            findings.push({level: 'drift', text: `View "${view.name}" does not exist; create it in the UI.`});
            continue;
        }
        if (liveView.filter !== view.filter) {
            changes.push({
                kind: 'view-filter', viewId: liveView.id, view: view.name, from: liveView.filter, to: view.filter,
                lines: [`view "${view.name}": filter "${liveView.filter}" -> "${view.filter}"`],
            });
        }
        for (const [key, label] of [['groupBy', 'grouping'], ['columnsBy', 'columns'], ['sortBy', 'sort']]) {
            if (view[key] && !sameList(view[key], liveView[key])) {
                findings.push({level: 'drift', text: `View "${view.name}": ${label} is "${liveView[key].join(', ')}", expected "${view[key].join(', ')}"; change it in the UI.`});
            }
        }
    }
    for (const liveView of project.views) {
        if (!(manifest.views ?? []).some(v => v.name === liveView.name)) findings.push({level: 'note', text: `View "${liveView.name}" is not in the manifest; it stays.`});
    }
}

function planWorkflows(manifest, project, findings) {
    const wanted = manifest.workflows ?? {};
    for (const [name, enabled] of Object.entries(wanted)) {
        const workflow = project.workflows.find(w => w.name === name);
        if (!workflow) findings.push({level: 'drift', text: `Workflow "${name}" does not exist on the board.`});
        else if (workflow.enabled !== enabled) {
            findings.push({level: 'drift', text: `Workflow "${name}" is ${workflow.enabled ? 'enabled' : 'disabled'}; ${enabled ? 'enable' : 'disable'} it in the project's Workflows settings.`});
        }
    }
    for (const workflow of project.workflows) {
        if (!Object.hasOwn(wanted, workflow.name)) findings.push({level: 'note', text: `Workflow "${workflow.name}" is not in the manifest.`});
    }
}

function planLabels(manifest, labels, changes, findings) {
    const live = new Map(labels.map(l => [l.name.toLowerCase(), l]));
    const listed = new Set();
    for (const label of manifest.labels ?? []) {
        const key = label.name.toLowerCase();
        listed.add(key);
        const color = label.color.toLowerCase();
        const archived = (label.state ?? 'active') === 'archived';
        const current = live.get(key);
        if (!current) {
            changes.push({kind: 'label-create', name: label.name, color, description: label.description, archived, lines: [`label: create "${label.name}"${archived ? ' (archived)' : ''}`]});
            continue;
        }
        const update = {kind: 'label-update', name: label.name, lines: []};
        if (current.color !== color) {
            update.color = color;
            update.lines.push(`label: "${label.name}" color ${current.color} -> ${color}`);
        }
        if (current.description !== label.description) {
            update.description = label.description;
            update.lines.push(`label: "${label.name}" description "${current.description}" -> "${label.description}"`);
        }
        if (update.lines.length) changes.push(update);
        if (archived && !current.archived) changes.push({kind: 'label-archive', name: label.name, lines: [`label: archive "${label.name}"`]});
        if (!archived && current.archived) changes.push({kind: 'label-unarchive', name: label.name, lines: [`label: unarchive "${label.name}"`]});
    }
    for (const name of manifest.deleted ?? []) {
        const key = name.toLowerCase();
        listed.add(key);
        if (live.has(key)) changes.push({kind: 'label-delete', name: live.get(key).name, lines: [`label: delete "${live.get(key).name}"`]});
    }
    for (const label of labels) {
        if (!listed.has(label.name.toLowerCase())) findings.push({level: 'note', text: `Label "${label.name}" is not in the manifest; it stays.`});
    }
}

function planChanges(manifest, readme, live) {
    const changes = [];
    const findings = [];
    planProject(manifest, readme, live.project, changes);
    for (const [field, wanted] of Object.entries(manifest.fields ?? {})) planField(field, wanted, live.project, live.items, changes, findings);
    planViews(manifest, live.project, changes, findings);
    planWorkflows(manifest, live.project, findings);
    planLabels(manifest, live.labels, changes, findings);
    return {changes, findings};
}

// ---- issue rules ----------------------------------------------------------------------------

function checkIssues(manifest, live) {
    const status = manifest.fields.Status;
    const rules = manifest.rules;
    // An item may still carry an option's old name until the rename is applied.
    const indexOf = name => status.findIndex(o => o.name === name || o.renamedFrom === name);
    const triaged = indexOf(rules.firstTriaged);
    const scheduled = indexOf(rules.firstScheduled);

    const found = {status: [], milestone: [], type: [], priority: []};
    const openItems = live.items.filter(i => i.type === 'ISSUE' && i.state === 'OPEN' && !i.archived);
    for (const item of openItems) {
        const index = item.values.Status ? indexOf(item.values.Status.name) : -1;
        if (index < 0) {
            found.status.push(item.number);
            continue;
        }
        if (Boolean(item.milestone) !== index >= scheduled) found.milestone.push(item.number);
        if (index > 0 && !item.issueType) found.type.push(item.number);
        if (rules.prioritised.includes(item.issueType) && index >= triaged && !item.values.Priority) found.priority.push(item.number);
    }
    const onBoard = new Set(openItems.map(i => i.number));
    const pullRequests = live.items.filter(i => i.type === 'PULL_REQUEST' && !i.archived).map(i => i.number);

    const texts = {
        'on-board': 'Open issues not on the board',
        status: 'Open issues without a Status the manifest lists',
        milestone: `Open issues whose milestone does not match the Status (a milestone from ${rules.firstScheduled} on, none before)`,
        type: 'Open issues past the first Status without a type',
        priority: `Open ${rules.prioritised.join(' and ')} issues from ${rules.firstTriaged} on without a Priority`,
        'pull-requests': 'Pull request items not archived',
    };
    const numbers = {
        'on-board': live.openIssues.map(i => i.number).filter(n => !onBoard.has(n)),
        ...found,
        'pull-requests': pullRequests,
    };
    const findings = [];
    for (const [rule, text] of Object.entries(texts)) {
        const list = [...numbers[rule]].sort((a, b) => a - b);
        if (list.length) findings.push({level: 'invariant', rule, text, numbers: list});
    }
    if (live.latestRelease && !live.labels.some(l => l.name === `Reported in ${live.latestRelease}`)) {
        findings.push({level: 'invariant', rule: 'reported-in', text: `No label "Reported in ${live.latestRelease}" for the latest release`});
    }
    return findings;
}

// ---- reading the board through gh -----------------------------------------------------------

const PROJECT_QUERY = `query($owner: String!, $number: Int!) {
  organization(login: $owner) {
    projectV2(number: $number) {
      id title shortDescription readme
      fields(first: 50) {
        nodes {
          ... on ProjectV2FieldCommon { id name dataType }
          ... on ProjectV2SingleSelectField { options { id name color description } }
        }
      }
      views(first: 30) {
        nodes {
          id number name layout filter
          groupByFields(first: 5) { nodes { ... on ProjectV2FieldCommon { name } } }
          verticalGroupByFields(first: 5) { nodes { ... on ProjectV2FieldCommon { name } } }
          sortByFields(first: 5) { nodes { direction field { ... on ProjectV2FieldCommon { name } } } }
        }
      }
      workflows(first: 30) { nodes { id number name enabled } }
    }
  }
}`;

const ITEMS_QUERY = `query($owner: String!, $number: Int!, $endCursor: String) {
  organization(login: $owner) {
    projectV2(number: $number) {
      items(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id isArchived type
          fieldValues(first: 30) {
            nodes {
              __typename
              ... on ProjectV2ItemFieldSingleSelectValue { optionId name field { ... on ProjectV2FieldCommon { name } } }
            }
          }
          content {
            __typename
            ... on Issue { number state issueType { name } milestone { number title } }
            ... on PullRequest { number state }
          }
        }
      }
    }
  }
}`;

const OPEN_ISSUES_QUERY = `query($repoOwner: String!, $repoName: String!, $endCursor: String) {
  repository(owner: $repoOwner, name: $repoName) {
    issues(first: 100, after: $endCursor, states: [OPEN]) {
      pageInfo { hasNextPage endCursor }
      nodes { number }
    }
  }
}`;

function graphql(gh, query, variables) {
    const args = ['api', 'graphql', '-f', `query=${query}`];
    for (const [key, value] of Object.entries(variables)) {
        if (value === null || value === undefined) continue;
        args.push(typeof value === 'number' ? '-F' : '-f', `${key}=${value}`);
    }
    const response = JSON.parse(gh(args));
    if (response.errors?.length) fail(`GraphQL: ${response.errors.map(e => e.message).join('; ')}`);
    return response;
}

function pages(gh, query, variables, connection) {
    const result = [];
    let endCursor = null;
    do {
        const page = graphql(gh, query, {...variables, endCursor});
        result.push(page);
        const info = connection(page).pageInfo;
        endCursor = info.hasNextPage ? info.endCursor : null;
    } while (endCursor);
    return result;
}

function fetchState(manifest, gh) {
    const {owner, number, repository} = manifest.project;
    const [repoOwner, repoName] = repository.split('/');
    const project = normalizeProject(graphql(gh, PROJECT_QUERY, {owner, number}));
    const items = normalizeItems(pages(gh, ITEMS_QUERY, {owner, number}, p => p.data.organization.projectV2.items));
    const openIssues = pages(gh, OPEN_ISSUES_QUERY, {repoOwner, repoName}, p => p.data.repository.issues)
        .flatMap(p => p.data.repository.issues.nodes).map(i => ({number: i.number}));

    const rawLabels = [];
    for (let page = 1; ; page++) {
        const batch = JSON.parse(gh(['api', `repos/${repository}/labels?per_page=100&page=${page}`]));
        rawLabels.push(...batch);
        if (batch.length < 100) break;
    }
    // Every release so far is a prerelease, so releases/latest answers 404: take the newest that
    // is not a draft.
    const releases = JSON.parse(gh(['api', `repos/${repository}/releases?per_page=20`]));
    const latest = releases.find(r => !r.draft);
    return {project, items, openIssues, labels: normalizeLabels(rawLabels), latestRelease: latest ? latest.tag_name.replace(/^v/, '') : null};
}

// ---- report ---------------------------------------------------------------------------------

const HEADINGS = {blocked: 'Blocked', invariant: 'Issue rules', drift: 'Drift the API cannot fix', note: 'Notes'};

function formatReport({changes, findings}) {
    const out = [];
    if (changes.length) {
        out.push('Changes:');
        for (const change of changes) for (const line of change.lines) out.push(`  ${line}`);
    } else {
        out.push('Changes: none');
    }
    for (const [level, heading] of Object.entries(HEADINGS)) {
        const group = findings.filter(f => f.level === level);
        if (!group.length) continue;
        out.push('', `${heading}:`);
        for (const finding of group) {
            const numbers = finding.numbers?.length ? ` (${finding.numbers.length}) - ${finding.numbers.map(n => `#${n}`).join(' ')}` : '';
            out.push(`  ${finding.text}${numbers}`);
        }
    }
    return out.join('\n') + '\n';
}

function exitCode(mode, {changes, findings}) {
    if (findings.some(f => f.level === 'blocked')) return 1;
    if (mode === 'check' && (changes.length || findings.some(f => f.level !== 'note'))) return 1;
    return 0;
}

// ---- command line ---------------------------------------------------------------------------

function runGh(args) {
    const result = spawnSync('gh', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
    if (result.error) throw result.error;
    if (result.status !== 0) fail(`gh ${args.slice(0, 2).join(' ')} failed: ${result.stderr.trim()}`);
    return result.stdout;
}

function main(argv) {
    const mode = argv[0] ?? 'plan';
    if (!['plan', 'check'].includes(mode)) fail(`Unknown mode "${mode}"; use plan or check.`);
    const root = path.resolve(__dirname, '..');
    const manifestPath = path.join(root, MANIFEST);
    const manifest = validateManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
    const readme = fs.readFileSync(path.join(path.dirname(manifestPath), manifest.project.readme), 'utf8');

    const live = fetchState(manifest, runGh);
    const report = planChanges(manifest, readme, live);
    if (mode === 'check') report.findings.push(...checkIssues(manifest, live));

    const text = formatReport(report);
    process.stdout.write(text);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### board-sync ${mode}\n\n\`\`\`\n${text}\`\`\`\n`);
    return exitCode(mode, report);
}

if (require.main === module) {
    try {
        process.exitCode = main(process.argv.slice(2));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}

module.exports = {
    MANIFEST,
    validateManifest,
    normalizeProject,
    normalizeItems,
    normalizeLabels,
    planChanges,
    checkIssues,
    fetchState,
    formatReport,
    exitCode,
};
