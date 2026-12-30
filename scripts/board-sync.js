#!/usr/bin/env node
// Keeps the public project board in step with .github/board/board.json.
//
//   node scripts/board-sync.js plan    every change the manifest asks for, nothing written; the
//                                      board is issue-only, so every pull request item is
//                                      archived as well, open ones included
//   node scripts/board-sync.js check   the same, plus drift only the UI can fix and the issue
//                                      rules; exits 1 when anything is off
//   node scripts/board-sync.js apply   makes the changes plan lists, after writing a snapshot of
//                                      the board and the labels to --snapshot (default: a file in
//                                      the temp folder); refuses a blocked plan
//   node scripts/board-sync.js migrate the one-off data work .github/board/migration.json
//                                      describes, nothing written; with --apply it is done,
//                                      after a snapshot as for apply
//   node scripts/board-sync.js release --version <x.y.z>
//                                      after a release: the label "Reported in <x.y.z>", the open
//                                      leftovers of milestone "Release <x.y.z>" moved to the next
//                                      release milestone (or, without one, to no milestone and
//                                      back to Backlog), the milestone closed; --apply does it
//
//   --project <n>   work on another project of the owner, such as a copy for a rehearsal
//   --board-only    leave out everything outside the project (labels, milestones, issue
//                   labels); a copy of the board shares them with the real one
//
// migration.json takes three keys, each a selector rather than a list of issues, so a second
// run finds nothing left to do:
//   milestonesToDelete         milestones to take off their open issues and then delete;
//                              blocked while one holds a closed issue or a scheduled one
//   labelsOffIssues            labels to take off every issue that carries them; pull
//                              requests keep them
//   archiveClosedPullRequests  archive the board items of closed and merged pull requests
//
// It reads through the gh CLI, so a local run uses the local gh login. Output is English and
// stays outside the catalogues: it is read by the maintainers.

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const MANIFEST = '.github/board/board.json';
const MIGRATION_FILE = '.github/board/migration.json';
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

    for (const [field, options] of Object.entries(manifest.issueFields ?? {})) {
        if (!Array.isArray(options) || !options.every(isString)) fail(`issueFields.${field} must list option names.`);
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
            isIssueField: Boolean(f.isIssueField),
            // An organization issue field keeps its options on the issue field; the project field
            // lists none.
            issueFieldOptions: f.issueField?.options ? f.issueField.options.map(o => o.name) : null,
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

function normalizeItem(node, content = node.content ?? {}) {
    const values = {};
    for (const value of node.fieldValues.nodes) {
        if (value.__typename === 'ProjectV2ItemFieldSingleSelectValue') values[value.field.name] = {optionId: value.optionId, name: value.name};
        if (value.__typename === 'ProjectV2ItemIssueFieldValue' && value.issueFieldValue?.name) {
            values[value.field.name] = {optionId: value.issueFieldValue.optionId, name: value.issueFieldValue.name};
        }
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
}

function normalizeItems(pages) {
    return pages.flatMap(page => page.data.organization.projectV2.items.nodes).map(node => normalizeItem(node));
}

// The archived items of one project, read from the projectItems of issues or pull requests. The
// item's content is the issue or pull request it hangs under.
function normalizeArchivedItems(pages, kind, projectNumber) {
    return pages.flatMap(page => page.data.repository[kind].nodes).flatMap(parent => parent.projectItems.nodes
        .filter(item => item.isArchived && item.project?.number === projectNumber)
        .map(item => normalizeItem(item, parent)));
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
    if (liveField?.isIssueField) {
        findings.push({level: 'blocked', text: `Field "${field}" is an organization issue field; its options belong to the organization settings and are listed under issueFields.`});
        return;
    }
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

// Read only: changing an issue field's options changes it for every repository of the
// organization, so a difference is drift for the organization settings.
function planIssueFields(manifest, project, findings) {
    for (const [field, wanted] of Object.entries(manifest.issueFields ?? {})) {
        const liveField = project.fields.find(f => f.name === field);
        if (!liveField?.isIssueField) {
            findings.push({level: 'drift', text: `Field "${field}" is not an organization issue field on the board.`});
        } else if (!sameList(liveField.issueFieldOptions ?? [], wanted)) {
            findings.push({level: 'drift', text: `Issue field "${field}": options are "${(liveField.issueFieldOptions ?? []).join(', ')}", expected "${wanted.join(', ')}"; change them in the organization settings.`});
        }
    }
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

// The board is issue-only: a pull request shows through the issue it links. The standing rule
// archives every pull request item, open ones included; the one-off migration archived only the
// closed and merged ones and left the open ones as a note.
function planPullRequestArchive(live, {closedOnly = false} = {}) {
    const pullRequests = live.items.filter(i => i.type === 'PULL_REQUEST' && !i.archived).sort((a, b) => a.number - b.number);
    const archived = closedOnly ? pullRequests.filter(i => i.state !== 'OPEN') : pullRequests;
    const open = closedOnly ? pullRequests.filter(i => i.state === 'OPEN').map(i => i.number) : [];
    const what = closedOnly ? 'closed pull request items' : 'pull request items';
    const change = archived.length
        ? {
            kind: 'items-archive',
            projectId: live.project.id,
            items: archived.map(({id, number}) => ({id, number})),
            lines: [`archive ${archived.length} ${what} - ${archived.map(i => `#${i.number}`).join(' ')}`],
        }
        : null;
    return {change, open};
}

function planChanges(manifest, readme, live) {
    const changes = [];
    const findings = [];
    planProject(manifest, readme, live.project, changes);
    for (const [field, wanted] of Object.entries(manifest.fields ?? {})) planField(field, wanted, live.project, live.items, changes, findings);
    planIssueFields(manifest, live.project, findings);
    planViews(manifest, live.project, changes, findings);
    planWorkflows(manifest, live.project, findings);
    planLabels(manifest, live.labels, changes, findings);
    const archive = planPullRequestArchive(live);
    if (archive.change) changes.push(archive.change);
    return {changes, findings};
}

// ---- issue rules ----------------------------------------------------------------------------

// The position of a Status name in the manifest's order. An item may still carry an option's old
// name until the rename is applied.
function statusIndex(manifest) {
    const status = manifest.fields.Status;
    return name => status.findIndex(o => o.name === name || o.renamedFrom === name);
}

function checkIssues(manifest, live) {
    const rules = manifest.rules;
    const indexOf = statusIndex(manifest);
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

    const texts = {
        'on-board': 'Open issues not on the board',
        status: 'Open issues without a Status the manifest lists',
        milestone: `Open issues whose milestone does not match the Status (a milestone from ${rules.firstScheduled} on, none before)`,
        type: 'Open issues past the first Status without a type',
        priority: `Open ${rules.prioritised.join(' and ')} issues from ${rules.firstTriaged} on without a Priority`,
    };
    const numbers = {
        'on-board': live.openIssues.map(i => i.number).filter(n => !onBoard.has(n)),
        ...found,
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
          ... on ProjectV2FieldCommon { id name dataType isIssueField }
          ... on ProjectV2SingleSelectField {
            options { id name color description }
            issueField { ... on IssueFieldSingleSelect { name options { name } } }
          }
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

const FIELD_VALUES = `fieldValues(first: 30) {
            nodes {
              __typename
              ... on ProjectV2ItemFieldSingleSelectValue { optionId name field { ... on ProjectV2FieldCommon { name } } }
              ... on ProjectV2ItemIssueFieldValue {
                field { ... on ProjectV2FieldCommon { name } }
                issueFieldValue { ... on IssueFieldSingleSelectValue { optionId name } }
              }
            }
          }`;

// The project's items connection leaves archived items out, and its query argument does not
// bring them back (measured on project 4, 2026-12-22). An option an archived item holds still
// must not be removed, so they are read through each issue's and pull request's projectItems.
function archivedItemsQuery(kind) {
    const content = kind === 'issues' ? 'number state issueType { name } milestone { number title }' : 'number state';
    return `query($repoOwner: String!, $repoName: String!, $endCursor: String) {
  repository(owner: $repoOwner, name: $repoName) {
    ${kind}(first: 50, after: $endCursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        ${content}
        projectItems(first: 10, includeArchived: true) {
          nodes { id isArchived type project { number } ${FIELD_VALUES} }
        }
      }
    }
  }
}`;
}

const ITEMS_QUERY = `query($owner: String!, $number: Int!, $endCursor: String) {
  organization(login: $owner) {
    projectV2(number: $number) {
      items(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id isArchived type
          ${FIELD_VALUES}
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

function restPages(gh, endpoint) {
    const result = [];
    for (let page = 1; ; page++) {
        const batch = JSON.parse(gh(['api', `${endpoint}${endpoint.includes('?') ? '&' : '?'}per_page=100&page=${page}`]));
        result.push(...batch);
        if (batch.length < 100) return result;
    }
}

function fetchState(manifest, gh) {
    const {owner, number, repository} = manifest.project;
    const [repoOwner, repoName] = repository.split('/');
    const project = normalizeProject(graphql(gh, PROJECT_QUERY, {owner, number}));
    const items = normalizeItems(pages(gh, ITEMS_QUERY, {owner, number}, p => p.data.organization.projectV2.items));
    for (const kind of ['issues', 'pullRequests']) {
        const found = pages(gh, archivedItemsQuery(kind), {repoOwner, repoName}, p => p.data.repository[kind]);
        items.push(...normalizeArchivedItems(found, kind, number));
    }
    const openIssues = pages(gh, OPEN_ISSUES_QUERY, {repoOwner, repoName}, p => p.data.repository.issues)
        .flatMap(p => p.data.repository.issues.nodes).map(i => ({number: i.number}));

    const rawLabels = restPages(gh, `repos/${repository}/labels`);
    // Every release so far is a prerelease, so releases/latest answers 404: take the newest that
    // is not a draft.
    const releases = JSON.parse(gh(['api', `repos/${repository}/releases?per_page=20`]));
    const latest = releases.find(r => !r.draft);
    return {project, items, openIssues, labels: normalizeLabels(rawLabels), latestRelease: latest ? latest.tag_name.replace(/^v/, '') : null};
}

// ---- apply ----------------------------------------------------------------------------------

// The plan already keeps these; checking again against the state the apply read means an edit
// to the planner cannot clear the board's values without failing here first.
function assertGuards(plan, live) {
    for (const change of plan.changes) {
        if (change.kind === 'label-delete' && REPORTED_IN.test(change.name)) {
            fail(`Label "${change.name}" is a Reported in label: it is archived, never deleted.`);
        }
        if (change.kind !== 'field-options') continue;
        const liveField = live.project.fields.find(f => f.name === change.field);
        for (const option of change.options) {
            const namesake = liveField.options.find(o => o.name === option.name);
            if (namesake && option.id !== namesake.id) {
                fail(`${change.field} option "${option.name}" would be sent without id ${namesake.id}, and its items would lose their value.`);
            }
        }
        const sent = new Set(change.options.map(o => o.id).filter(Boolean));
        for (const option of liveField.options.filter(o => !sent.has(o.id))) {
            const holding = itemsHolding(live.items, change.field, option.id);
            if (holding.length) fail(`${change.field} option "${option.name}" holds ${holding.length} items and is missing from the update.`);
        }
    }
}

const UPDATE_PROJECT = 'mutation($input: UpdateProjectV2Input!) { updateProjectV2(input: $input) { clientMutationId } }';
const UPDATE_FIELD = `mutation($input: UpdateProjectV2FieldInput!) {
  updateProjectV2Field(input: $input) { projectV2Field { ... on ProjectV2SingleSelectField { options { id name } } } }
}`;
const UPDATE_VIEW = 'mutation($input: UpdateProjectV2ViewInput!) { updateProjectV2View(input: $input) { clientMutationId } }';
const UPDATE_ITEM_FIELD = `mutation($input: UpdateProjectV2ItemFieldValueInput!) {
  updateProjectV2ItemFieldValue(input: $input) { projectV2Item { id } }
}`;
const ARCHIVE_ITEM ='mutation($input: ArchiveProjectV2ItemInput!) { archiveProjectV2Item(input: $input) { item { id } } }';

// Runs one write per entry of a grouped change and names the entry a failure stopped at.
function forEach(list, write) {
    list.forEach((entry, done) => {
        try {
            write(entry);
        } catch (error) {
            fail(`${error.message} (at #${entry.number ?? entry}, after ${done} of ${list.length} in this change)`);
        }
    });
}

function mutate(gh, query, input) {
    const response = JSON.parse(gh(['api', 'graphql', '--input', '-'], JSON.stringify({query, variables: {input}})));
    if (response.errors?.length) fail(`GraphQL: ${response.errors.map(e => e.message).join('; ')}`);
    return response.data;
}

function labelPath(repository, name) {
    return `repos/${repository}/labels/${encodeURIComponent(name)}`;
}

function applyOne(change, gh, repository) {
    switch (change.kind) {
        case 'project':
            mutate(gh, UPDATE_PROJECT, {projectId: change.projectId, ...change.set});
            return;
        case 'field-options': {
            const data = mutate(gh, UPDATE_FIELD, {fieldId: change.fieldId, singleSelectOptions: change.options});
            const after = new Set((data?.updateProjectV2Field?.projectV2Field?.options ?? []).map(o => o.id));
            for (const option of change.options.filter(o => o.id && !after.has(o.id))) {
                fail(`${change.field}: option id ${option.id} ("${option.name}") was lost in the update; restore from the snapshot.`);
            }
            return;
        }
        case 'view-filter':
            mutate(gh, UPDATE_VIEW, {viewId: change.viewId, filter: change.to});
            return;
        case 'label-create':
            gh(['api', '-X', 'POST', `repos/${repository}/labels`, '-f', `name=${change.name}`, '-f', `color=${change.color}`, '-f', `description=${change.description}`]);
            if (change.archived) gh(['api', '-X', 'PATCH', labelPath(repository, change.name), '-F', 'archived=true']);
            return;
        case 'label-update': {
            const fields = [];
            if (change.color !== undefined) fields.push('-f', `color=${change.color}`);
            if (change.description !== undefined) fields.push('-f', `description=${change.description}`);
            gh(['api', '-X', 'PATCH', labelPath(repository, change.name), ...fields]);
            return;
        }
        case 'label-archive':
        case 'label-unarchive':
            gh(['api', '-X', 'PATCH', labelPath(repository, change.name), '-F', `archived=${change.kind === 'label-archive'}`]);
            return;
        case 'label-delete':
            gh(['api', '-X', 'DELETE', labelPath(repository, change.name)]);
            return;
        case 'milestone-clear':
            forEach(change.numbers, n => gh(['api', '-X', 'PATCH', `repos/${repository}/issues/${n}`, '--input', '-'], JSON.stringify({milestone: null})));
            return;
        case 'milestone-move':
            forEach(change.numbers, n => gh(['api', '-X', 'PATCH', `repos/${repository}/issues/${n}`, '--input', '-'], JSON.stringify({milestone: change.to})));
            return;
        case 'milestone-close':
            gh(['api', '-X', 'PATCH', `repos/${repository}/milestones/${change.number}`, '-f', 'state=closed']);
            return;
        case 'items-status':
            forEach(change.items, item => mutate(gh, UPDATE_ITEM_FIELD, {projectId: change.projectId, itemId: item.id, fieldId: change.fieldId, value: {singleSelectOptionId: change.optionId}}));
            return;
        case 'milestone-delete':
            gh(['api', '-X', 'DELETE', `repos/${repository}/milestones/${change.number}`]);
            return;
        case 'issue-labels-remove':
            forEach(change.numbers, n => gh(['api', '-X', 'DELETE', `repos/${repository}/issues/${n}/labels/${encodeURIComponent(change.label)}`]));
            return;
        case 'items-archive':
            forEach(change.items, item => mutate(gh, ARCHIVE_ITEM, {projectId: change.projectId, itemId: item.id}));
            return;
        default:
            fail(`Unknown change "${change.kind}".`);
    }
}

function applyChanges(changes, {gh, repository, log}) {
    const applied = [];
    for (const change of changes) {
        try {
            applyOne(change, gh, repository);
        } catch (error) {
            const stopped = new Error(`${error.message} (stopped after ${applied.length} of ${changes.length} changes)`);
            stopped.applied = applied;
            throw stopped;
        }
        applied.push(change);
        for (const line of change.lines) log(`applied: ${line}`);
    }
    return applied;
}

function forProject(manifest, number) {
    return number ? {...manifest, project: {...manifest.project, number}} : manifest;
}

// Labels and milestones belong to the repository, which a copy of the board shares.
const OUTSIDE_THE_BOARD = /^(label|milestone|issue-labels)-/;

function selectChanges(plan, {repository}) {
    return repository ? plan : {...plan, changes: plan.changes.filter(c => !OUTSIDE_THE_BOARD.test(c.kind))};
}

function runApply(manifest, readme, gh, {repository = true, project = null, snapshotPath, write = fs.writeFileSync, log = console.log}) {
    const target = forProject(manifest, project);
    const live = fetchState(target, gh);
    const plan = selectChanges(planChanges(target, readme, live), {repository});
    if (plan.findings.some(f => f.level === 'blocked')) return {...plan, applied: []};
    assertGuards(plan, live);
    write(snapshotPath, JSON.stringify(live, null, 2));
    log(`snapshot: ${snapshotPath}`);
    const applied = applyChanges(plan.changes, {gh, repository: target.project.repository, log});
    return {...plan, applied};
}

// ---- migrate --------------------------------------------------------------------------------

const MIGRATION_KEYS = {milestonesToDelete: 'names', labelsOffIssues: 'names', archiveClosedPullRequests: 'flag'};

function validateMigration(migration) {
    for (const [key, value] of Object.entries(migration)) {
        const kind = MIGRATION_KEYS[key] ?? fail(`The migration has an unknown key "${key}"; use ${Object.keys(MIGRATION_KEYS).join(', ')}.`);
        if (kind === 'names' && !(Array.isArray(value) && value.every(isString))) fail(`${key} must list names.`);
        if (kind === 'flag' && typeof value !== 'boolean') fail(`${key} must be true or false.`);
    }
    return migration;
}

const restIssue = i => ({number: i.number, state: i.state.toUpperCase(), pullRequest: Boolean(i.pull_request)});
const byNumber = (a, b) => a - b;
const numbered = numbers => numbers.map(n => `#${n}`).join(' ');

function fetchMilestones(gh, repo) {
    return restPages(gh, `repos/${repo}/milestones?state=all`)
        .map(m => ({number: m.number, title: m.title, state: m.state, openIssues: m.open_issues, closedIssues: m.closed_issues}));
}

function fetchMigrationState(manifest, migration, gh, {repository}) {
    const live = fetchState(manifest, gh);
    const state = {live, milestones: [], milestoneIssues: {}, labelIssues: {}};
    if (!repository) return state;
    const repo = manifest.project.repository;
    if (migration.milestonesToDelete?.length) {
        state.milestones = fetchMilestones(gh, repo);
        for (const title of migration.milestonesToDelete) {
            const milestone = state.milestones.find(m => m.title === title);
            if (milestone) state.milestoneIssues[title] = restPages(gh, `repos/${repo}/issues?milestone=${milestone.number}&state=all`).map(restIssue);
        }
    }
    for (const label of migration.labelsOffIssues ?? []) {
        state.labelIssues[label] = restPages(gh, `repos/${repo}/issues?labels=${encodeURIComponent(label)}&state=all`).map(restIssue);
    }
    return state;
}

// Open issues whose board Status is the first scheduled one or later: they keep their milestone.
function scheduledOn(manifest, state, numbers) {
    const indexOf = statusIndex(manifest);
    const scheduled = indexOf(manifest.rules.firstScheduled);
    const issues = new Map(state.live.items.filter(i => i.type === 'ISSUE').map(i => [i.number, i]));
    return numbers
        .map(number => ({number, status: issues.get(number)?.values.Status?.name}))
        .filter(({status}) => status && indexOf(status) >= scheduled);
}

function planMigration(manifest, migration, state, {repository = true} = {}) {
    const changes = [];
    const findings = [];

    for (const title of repository ? migration.milestonesToDelete ?? [] : []) {
        const milestone = state.milestones.find(m => m.title === title);
        if (!milestone) {
            findings.push({level: 'note', text: `Milestone "${title}" does not exist; nothing to delete`});
            continue;
        }
        const entries = state.milestoneIssues[title] ?? [];
        const closed = entries.filter(e => e.state !== 'OPEN').map(e => e.number).sort(byNumber);
        const open = entries.filter(e => e.state === 'OPEN').map(e => e.number).sort(byNumber);
        const scheduled = scheduledOn(manifest, state, open).map(s => s.number);
        if (closed.length) findings.push({level: 'blocked', text: `Milestone "${title}" holds closed issues or pull requests; deleting it would take their history`, numbers: closed});
        if (scheduled.length) findings.push({level: 'blocked', text: `Open issues on milestone "${title}" are at ${manifest.rules.firstScheduled} or later and keep it`, numbers: scheduled});
        if (closed.length || scheduled.length) continue;
        if (open.length) changes.push({kind: 'milestone-clear', milestone: title, numbers: open, lines: [`milestone "${title}": take off ${open.length} open issues - ${numbered(open)}`]});
        changes.push({kind: 'milestone-delete', title, number: milestone.number, lines: [`milestone "${title}": delete milestone ${milestone.number}`]});
    }

    for (const label of repository ? migration.labelsOffIssues ?? [] : []) {
        const numbers = (state.labelIssues[label] ?? []).filter(i => !i.pullRequest).map(i => i.number).sort(byNumber);
        if (numbers.length) changes.push({kind: 'issue-labels-remove', label, numbers, lines: [`label "${label}": take off ${numbers.length} issues - ${numbered(numbers)}`]});
    }

    if (migration.archiveClosedPullRequests) {
        const {change, open} = planPullRequestArchive(state.live, {closedOnly: true});
        if (change) changes.push(change);
        if (open.length) findings.push({level: 'note', text: 'Open pull request items stay on the board until they close', numbers: open});
    }
    return {changes, findings};
}

// The plan already blocks these; checking again against the state the apply read means an edit
// to the planner cannot delete history or unschedule an issue without failing here first.
function assertMigrationGuards(manifest, plan, state) {
    for (const change of plan.changes) {
        if (change.kind === 'milestone-delete') {
            const closed = (state.milestoneIssues[change.title] ?? []).filter(e => e.state !== 'OPEN').map(e => e.number);
            if (closed.length) fail(`Milestone "${change.title}" holds ${numbered(closed)}, which are closed; deleting it would take their history.`);
        }
        if (change.kind === 'milestone-clear') {
            for (const {number, status} of scheduledOn(manifest, state, change.numbers)) {
                fail(`#${number} is at ${status}, so it keeps milestone "${change.milestone}".`);
            }
        }
    }
}

function runMigrate(manifest, migration, gh, {repository = true, project = null, apply = false, snapshotPath, write = fs.writeFileSync, log = console.log}) {
    const target = forProject(manifest, project);
    const state = fetchMigrationState(target, migration, gh, {repository});
    const plan = planMigration(target, migration, state, {repository});
    if (!apply) return plan;
    if (plan.findings.some(f => f.level === 'blocked')) return {...plan, applied: []};
    assertMigrationGuards(target, plan, state);
    write(snapshotPath, JSON.stringify(state, null, 2));
    log(`snapshot: ${snapshotPath}`);
    const applied = applyChanges(plan.changes, {gh, repository: target.project.repository, log});
    return {...plan, applied};
}

// ---- release --------------------------------------------------------------------------------

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const RELEASE_MILESTONE = /^Release (\d+\.\d+\.\d+)$/;

function compareVersions(a, b) {
    const [x, y] = [a, b].map(v => v.match(VERSION).slice(1).map(Number));
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function fetchReleaseState(manifest, version, gh) {
    const live = fetchState(manifest, gh);
    const repo = manifest.project.repository;
    const milestones = fetchMilestones(gh, repo);
    const milestone = milestones.find(m => m.title === `Release ${version}`);
    const leftovers = milestone ? restPages(gh, `repos/${repo}/issues?milestone=${milestone.number}&state=open`).map(restIssue) : [];
    return {live, milestones, leftovers};
}

// After a release: its Reported in label, its open leftovers moved to the next release milestone
// (or to no milestone with the Status before the first scheduled one), and its milestone closed.
function planRelease(manifest, version, state) {
    const changes = [];
    const findings = [];

    const name = `Reported in ${version}`;
    if (!state.live.labels.some(l => l.name === name)) {
        const color = (manifest.labels ?? []).find(l => REPORTED_IN.test(l.name))?.color ?? 'e99695';
        changes.push({kind: 'label-create', name, color, description: `Reported against the ${version} release`, archived: false, lines: [`label: create "${name}"`]});
    }

    const title = `Release ${version}`;
    const milestone = state.milestones.find(m => m.title === title);
    if (!milestone) {
        findings.push({level: 'note', text: `Milestone "${title}" does not exist; nothing to close`});
        return {changes, findings};
    }

    const numbers = state.leftovers.map(i => i.number).sort(byNumber);
    const next = state.milestones
        .filter(m => m.state === 'open' && RELEASE_MILESTONE.test(m.title))
        .map(m => ({...m, version: m.title.match(RELEASE_MILESTONE)[1]}))
        .filter(m => compareVersions(m.version, version) > 0)
        .sort((a, b) => compareVersions(a.version, b.version))[0];
    if (numbers.length && next) {
        changes.push({kind: 'milestone-move', numbers, to: next.number, title: next.title, lines: [`milestone "${title}": move ${numbers.length} open issues to "${next.title}" - ${numbered(numbers)}`]});
    } else if (numbers.length) {
        changes.push({kind: 'milestone-clear', milestone: title, numbers, lines: [`milestone "${title}": take off ${numbers.length} open issues - ${numbered(numbers)}`]});
        const statusChange = planBackToBacklog(manifest, state, numbers);
        if (statusChange) changes.push(statusChange);
    }
    if (milestone.state === 'open') changes.push({kind: 'milestone-close', number: milestone.number, title, lines: [`milestone "${title}": close milestone ${milestone.number}`]});
    return {changes, findings};
}

// The Status an unscheduled issue goes back to: the one just before the first scheduled one.
function planBackToBacklog(manifest, state, numbers) {
    const status = manifest.fields.Status;
    const wanted = status[statusIndex(manifest)(manifest.rules.firstScheduled) - 1];
    const field = state.live.project.fields.find(f => f.name === 'Status');
    const option = field.options.find(o => o.name === wanted.name || o.name === wanted.renamedFrom);
    const issues = new Set(state.leftovers.filter(i => !i.pullRequest).map(i => i.number));
    const items = state.live.items
        .filter(i => i.type === 'ISSUE' && !i.archived && issues.has(i.number) && numbers.includes(i.number))
        .sort((a, b) => a.number - b.number)
        .map(({id, number}) => ({id, number}));
    if (!items.length) return null;
    return {
        kind: 'items-status',
        projectId: state.live.project.id,
        fieldId: field.id,
        optionId: option.id,
        optionName: wanted.name,
        items,
        lines: [`Status: ${items.length} issues back to ${wanted.name} - ${numbered(items.map(i => i.number))}`],
    };
}

function runRelease(manifest, version, gh, {apply = false, project = null, snapshotPath, write = fs.writeFileSync, log = console.log}) {
    if (!VERSION.test(version ?? '')) fail(`Release version "${version}" is not x.y.z.`);
    const target = forProject(manifest, project);
    const state = fetchReleaseState(target, version, gh);
    const plan = planRelease(target, version, state);
    if (!apply) return plan;
    write(snapshotPath, JSON.stringify(state, null, 2));
    log(`snapshot: ${snapshotPath}`);
    const applied = applyChanges(plan.changes, {gh, repository: target.project.repository, log});
    return {...plan, applied};
}

// ---- report ---------------------------------------------------------------------------------

const HEADINGS = {blocked: 'Blocked', invariant: 'Issue rules', drift: 'Drift the API cannot fix', note: 'Notes'};

function formatReport({changes, findings, applied}) {
    const out = [];
    const listed = applied ?? changes;
    const heading = applied ? 'Applied' : 'Changes';
    if (listed.length) {
        out.push(`${heading}:`);
        for (const change of listed) for (const line of change.lines) out.push(`  ${line}`);
    } else {
        out.push(`${heading}: none`);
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

function runGh(args, input) {
    const result = spawnSync('gh', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, input});
    if (result.error) throw result.error;
    if (result.status !== 0) fail(`gh ${args.slice(0, 4).join(' ')} failed: ${result.stderr.trim()}`);
    return result.stdout;
}

function parseArgs(argv) {
    const args = {mode: 'plan', project: null, repository: true, snapshot: null, apply: false, version: null};
    let modeSeen = false;
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--project') {
            args.project = Number.parseInt(argv[++i], 10);
            if (!Number.isInteger(args.project)) fail('--project needs a project number.');
        } else if (arg === '--board-only') {
            args.repository = false;
        } else if (arg === '--version') {
            args.version = argv[++i] ?? fail('--version needs a release version.');
        } else if (arg === '--apply') {
            args.apply = true;
        } else if (arg === '--snapshot') {
            args.snapshot = argv[++i] ?? fail('--snapshot needs a file.');
        } else if (arg.startsWith('--') || modeSeen) {
            fail(`Unknown option "${arg}".`);
        } else {
            args.mode = arg;
            modeSeen = true;
        }
    }
    if (args.apply && !['migrate', 'release'].includes(args.mode)) fail('--apply belongs to migrate and release; the apply mode writes by itself.');
    return args;
}

function snapshotFile(args) {
    return args.snapshot ?? path.join(os.tmpdir(), `board-snapshot-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
}

function main(argv) {
    const args = parseArgs(argv);
    if (!['plan', 'check', 'apply', 'migrate', 'release'].includes(args.mode)) fail(`Unknown mode "${args.mode}"; use plan, check, apply, migrate or release.`);
    const root = path.resolve(__dirname, '..');
    const manifestPath = path.join(root, MANIFEST);
    const manifest = validateManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
    const readme = fs.readFileSync(path.join(path.dirname(manifestPath), manifest.project.readme), 'utf8');

    let report;
    if (args.mode === 'release') {
        report = runRelease(manifest, args.version, runGh, {apply: args.apply, project: args.project, snapshotPath: snapshotFile(args)});
    } else if (args.mode === 'migrate') {
        const migration = validateMigration(JSON.parse(fs.readFileSync(path.join(root, MIGRATION_FILE), 'utf8')));
        report = runMigrate(manifest, migration, runGh, {repository: args.repository, project: args.project, apply: args.apply, snapshotPath: snapshotFile(args)});
    } else if (args.mode === 'apply') {
        report = runApply(manifest, readme, runGh, {repository: args.repository, project: args.project, snapshotPath: snapshotFile(args)});
    } else {
        const target = forProject(manifest, args.project);
        const live = fetchState(target, runGh);
        report = selectChanges(planChanges(target, readme, live), {repository: args.repository});
        if (args.mode === 'check') report.findings.push(...checkIssues(target, live));
    }

    const text = formatReport(report);
    process.stdout.write(text);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### board-sync ${args.mode}\n\n\`\`\`\n${text}\`\`\`\n`);
    return exitCode(args.mode, report);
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
    assertGuards,
    applyChanges,
    runApply,
    parseArgs,
    MIGRATION_FILE,
    planRelease,
    runRelease,
    validateMigration,
    planMigration,
    assertMigrationGuards,
    runMigrate,
};
