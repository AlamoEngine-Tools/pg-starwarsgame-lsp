// Tests for scripts/board-sync.js. Run: node --test scripts/board-sync.test.js
//
// The responses below are trimmed copies of what the GitHub API returned for project 4 on
// 2026-12-22: the same shape, fewer nodes.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    validateManifest,
    normalizeProject,
    normalizeItems,
    normalizeLabels,
    planChanges,
    checkIssues,
    fetchState,
    formatReport,
    exitCode,
    MANIFEST,
} = require('./board-sync');

// ---- recorded responses ---------------------------------------------------------------------

const STATUS_ID = 'PVTSSF_lADOA7mztc4BlpSBzhkVT-I';
const PRIORITY_ID = 'PVTSSF_lADOA7mztc4BlpSBzhkVuNk';

function rawStatusOptions() {
    return [
        {id: 'e5632651', name: 'New', color: 'ORANGE', description: 'Filed, not yet looked at'},
        {id: '2f7ee079', name: 'In Triage', color: 'BLUE', description: 'Being assessed'},
        {id: 'bdf92ec6', name: 'Ready for Planning', color: 'GRAY', description: 'Old text'},
        {id: 'f75ad846', name: 'Planned', color: 'GRAY', description: 'Scheduled for a release'},
        {id: '17c1bc00', name: 'Approved', color: 'GREEN', description: 'Approved, not merged'},
        {id: '98236657', name: 'Done', color: 'PURPLE', description: 'Closed'},
    ];
}

function rawProject({statusOptions = rawStatusOptions(), priorityOptions = [], views, workflows, readme = '# Board\n'} = {}) {
    return {
        data: {
            organization: {
                projectV2: {
                    id: 'PVT_kwDOA7mztc4BlpSB',
                    number: 4,
                    title: 'EaWEdit - PG.StarWarsGame.LSP',
                    shortDescription: 'What is being worked on',
                    public: true,
                    readme,
                    fields: {
                        nodes: [
                            {__typename: 'ProjectV2Field', id: 'PVTF_lADOA7mztc4BlpSBzhkVT-A', name: 'Title', dataType: 'TITLE'},
                            {__typename: 'ProjectV2SingleSelectField', id: STATUS_ID, name: 'Status', dataType: 'SINGLE_SELECT', options: statusOptions},
                            {__typename: 'ProjectV2SingleSelectField', id: PRIORITY_ID, name: 'Priority', dataType: 'SINGLE_SELECT', options: priorityOptions},
                        ],
                    },
                    views: {
                        nodes: views ?? [
                            {
                                id: 'PVTV_lADOA7mztc4BlpSBzgL6Ds4',
                                number: 1,
                                name: 'Upcoming Releases',
                                layout: 'BOARD_LAYOUT',
                                filter: '-milestone:Backlog -status:New',
                                groupByFields: {nodes: [{id: 'PVTF_lADOA7mztc4BlpSBzhkVT-U', name: 'Milestone'}]},
                                verticalGroupByFields: {nodes: [{id: STATUS_ID, name: 'Status'}]},
                                sortByFields: {nodes: [{direction: 'ASC', field: {id: PRIORITY_ID, name: 'Priority'}}]},
                            },
                        ],
                    },
                    workflows: {
                        nodes: workflows ?? [
                            {id: 'PWF_lADOA7mztc4BlpSBzgczgRI', number: 7, name: 'Auto-add to project', enabled: true},
                            {id: 'PWF_lADOA7mztc4BlpSBzgczgWA', number: 9, name: 'Code review approved', enabled: true},
                        ],
                    },
                },
            },
        },
    };
}

function rawItem({id, type = 'ISSUE', archived = false, number, state = 'OPEN', issueType = 'Feature', milestone = null, status, priority}) {
    const values = [{__typename: 'ProjectV2ItemFieldTextValue', text: `Item ${number}`, field: {id: 'PVTF_lADOA7mztc4BlpSBzhkVT-A', name: 'Title'}}];
    if (status) values.push({__typename: 'ProjectV2ItemFieldSingleSelectValue', optionId: status[0], name: status[1], field: {id: STATUS_ID, name: 'Status'}});
    if (priority) values.push({__typename: 'ProjectV2ItemFieldSingleSelectValue', optionId: priority[0], name: priority[1], field: {id: PRIORITY_ID, name: 'Priority'}});
    const content = type === 'PULL_REQUEST'
        ? {__typename: 'PullRequest', number, state}
        : {__typename: 'Issue', number, state, issueType: issueType ? {name: issueType} : null, milestone: milestone ? {number: 2, title: milestone} : null};
    return {id: id ?? `PVTI_${number}`, isArchived: archived, type, fieldValues: {nodes: values}, content};
}

function itemsPage(nodes, endCursor = null) {
    return {data: {organization: {projectV2: {items: {pageInfo: {hasNextPage: endCursor !== null, endCursor}, nodes}}}}};
}

function rawLabels() {
    return [
        {name: 'XML', color: '9fa953', description: 'The issue only affects the XML side of the LSP', archived_at: null},
        {name: 'OS::Mac', color: 'D4C5F9', description: '', archived_at: null},
        {name: 'question', color: 'd876e3', description: 'Further information is requested', archived_at: null},
        {name: 'Reported in 0.3.0', color: 'e99695', description: 'Reported in version 0.3.0', archived_at: '2026-10-03T10:47:14Z'},
        {name: 'Reported in 0.5.2', color: 'e99695', description: 'Reported against the 0.5.2 release', archived_at: null},
        {name: 'Made in the UI', color: '000000', description: 'Nobody listed it', archived_at: null},
    ];
}

// ---- manifest builders ----------------------------------------------------------------------

function manifest(overrides = {}) {
    return validateManifest({
        project: {owner: 'AlamoEngine-Tools', number: 4, repository: 'AlamoEngine-Tools/pg-starwarsgame-lsp', title: 'EaWEdit - PG.StarWarsGame.LSP', shortDescription: 'What is being worked on', readme: 'README.md'},
        fields: {
            Status: [
                {name: 'New', color: 'ORANGE', description: 'Filed, not yet looked at'},
                {name: 'In Triage', color: 'BLUE', description: 'Being assessed'},
                {name: 'Backlog', renamedFrom: 'Ready for Planning', color: 'GRAY', description: 'Accepted, not scheduled for a release'},
                {name: 'Planned', color: 'GRAY', description: 'Scheduled for a release'},
                {name: 'Done', color: 'PURPLE', description: 'Closed'},
            ],
            Priority: [
                {name: 'P0 - Critical', color: 'RED', description: 'Blocks modding'},
                {name: 'P1 - High', color: 'ORANGE', description: 'A wrong result'},
            ],
        },
        views: [
            {name: 'Upcoming Releases', filter: 'is:issue has:milestone', groupBy: ['Milestone'], columnsBy: ['Status'], sortBy: ['Priority']},
        ],
        workflows: {'Auto-add to project': true, 'Code review approved': false},
        labels: [
            {name: 'XML', color: '9fa953', description: 'The issue only affects the XML side of the LSP'},
            {name: 'OS::Mac', color: 'd4c5f9', description: ''},
            {name: 'Reported in 0.3.0', color: 'e99695', description: 'Reported against the 0.3.0 release', state: 'archived'},
            {name: 'Reported in 0.5.2', color: 'e99695', description: 'Reported against the 0.5.2 release'},
            {name: 'Cross-Language Support', color: 'b48bee', description: 'The XML and Lua sides interact'},
        ],
        deleted: ['question'],
        rules: {firstTriaged: 'Backlog', firstScheduled: 'Planned', prioritised: ['Feature', 'Bug']},
        ...overrides,
    });
}

function live({project = rawProject(), items = [], labels = rawLabels(), openIssues, latestRelease = '0.5.2'} = {}) {
    const normalizedItems = normalizeItems([itemsPage(items)]);
    return {
        project: normalizeProject(project),
        items: normalizedItems,
        openIssues: openIssues ?? normalizedItems.filter(i => i.type === 'ISSUE' && i.state === 'OPEN').map(i => ({number: i.number})),
        labels: normalizeLabels(labels),
        latestRelease,
    };
}

const optionsChange = (plan, field) => plan.changes.find(c => c.kind === 'field-options' && c.field === field);

// ---- manifest validation --------------------------------------------------------------------

test('validateManifest refuses a Reported in label on the deleted list', () => {
    assert.throws(() => manifest({deleted: ['Reported in 0.3.0']}), /Reported in 0\.3\.0.*archived, never deleted/s);
});

test('validateManifest refuses a label that is both listed and deleted', () => {
    assert.throws(() => manifest({deleted: ['XML']}), /XML.*both/s);
});

test('validateManifest refuses two options with one name', () => {
    const fields = {Status: [{name: 'New', color: 'GRAY', description: ''}, {name: 'New', color: 'BLUE', description: ''}]};
    assert.throws(() => manifest({fields}), /Status.*New.*twice/s);
});

test('validateManifest refuses an option without a color', () => {
    const fields = {Status: [{name: 'New', description: ''}]};
    assert.throws(() => manifest({fields}), /Status.*New.*color/s);
});

test('validateManifest refuses a label state other than active or archived', () => {
    assert.throws(() => manifest({labels: [{name: 'XML', color: '9fa953', description: '', state: 'hidden'}]}), /XML.*hidden/s);
});

test('validateManifest refuses a rule that names no Status option', () => {
    assert.throws(() => manifest({rules: {firstTriaged: 'Ready', firstScheduled: 'Planned', prioritised: []}}), /firstTriaged.*Ready/s);
});

// ---- normalizing the recorded responses -----------------------------------------------------

test('normalizeProject reads options, view grouping and workflow states', () => {
    const p = normalizeProject(rawProject());
    assert.equal(p.id, 'PVT_kwDOA7mztc4BlpSB');
    assert.deepEqual(p.fields.find(f => f.name === 'Status').options.map(o => o.id).slice(0, 2), ['e5632651', '2f7ee079']);
    assert.equal(p.fields.find(f => f.name === 'Title').options, null);
    assert.deepEqual(p.views[0], {
        id: 'PVTV_lADOA7mztc4BlpSBzgL6Ds4', number: 1, name: 'Upcoming Releases', layout: 'BOARD_LAYOUT',
        filter: '-milestone:Backlog -status:New', groupBy: ['Milestone'], columnsBy: ['Status'], sortBy: ['Priority'],
    });
    assert.deepEqual(p.workflows.map(w => [w.name, w.enabled]), [['Auto-add to project', true], ['Code review approved', true]]);
});

test('normalizeItems reads field values by field name across pages', () => {
    const items = normalizeItems([
        itemsPage([rawItem({number: 1, status: ['e5632651', 'New']})], 'c1'),
        itemsPage([rawItem({number: 2, type: 'PULL_REQUEST', status: ['98236657', 'Done']})]),
    ]);
    assert.deepEqual(items.map(i => [i.number, i.type, i.values.Status.optionId]), [[1, 'ISSUE', 'e5632651'], [2, 'PULL_REQUEST', '98236657']]);
    assert.equal(items[0].issueType, 'Feature');
});

test('normalizeLabels lower-cases colors and reads archived_at as the state', () => {
    const labels = normalizeLabels(rawLabels());
    assert.deepEqual(labels.find(l => l.name === 'OS::Mac'), {name: 'OS::Mac', color: 'd4c5f9', description: '', archived: false});
    assert.equal(labels.find(l => l.name === 'Reported in 0.3.0').archived, true);
});

// ---- field options --------------------------------------------------------------------------

test('a renamed option keeps its id, so its items keep their value', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    const backlog = optionsChange(plan, 'Status').options.find(o => o.name === 'Backlog');
    assert.equal(backlog.id, 'bdf92ec6');
});

test('every option sent for a field carries the id of the option it replaces', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    const sent = optionsChange(plan, 'Status').options;
    assert.deepEqual(sent.map(o => o.id), ['e5632651', '2f7ee079', 'bdf92ec6', 'f75ad846', '98236657']);
});

test('an option that holds no items is removed', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    assert.ok(!optionsChange(plan, 'Status').options.some(o => o.name === 'Approved'));
    assert.ok(!plan.findings.some(f => f.level === 'blocked'));
});

test('an option that still holds items is never removed, and the items are named', () => {
    const items = [rawItem({number: 300, status: ['17c1bc00', 'Approved']}), rawItem({number: 301, status: ['17c1bc00', 'Approved'], archived: true})];
    const plan = planChanges(manifest(), '# Board\n', live({items}));
    assert.equal(optionsChange(plan, 'Status'), undefined);
    const blocked = plan.findings.find(f => f.level === 'blocked');
    assert.match(blocked.text, /Status.*Approved.*2 items/s);
    assert.deepEqual(blocked.numbers, [300, 301]);
});

test('options added to an empty field are sent without ids', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    const sent = optionsChange(plan, 'Priority').options;
    assert.deepEqual(sent.map(o => [o.name, o.id]), [['P0 - Critical', undefined], ['P1 - High', undefined]]);
});

test('a rename whose old and new names both exist is refused', () => {
    const statusOptions = [...rawStatusOptions(), {id: 'aaaa1111', name: 'Backlog', color: 'GRAY', description: ''}];
    assert.throws(() => planChanges(manifest(), '# Board\n', live({project: rawProject({statusOptions})})), /Backlog.*Ready for Planning.*both/s);
});

test('a field the board does not have is reported, not created', () => {
    const fields = {...manifest().fields, Effort: [{name: '1', color: 'GRAY', description: 'Almost none'}]};
    const plan = planChanges(manifest({fields}), '# Board\n', live());
    assert.ok(plan.findings.some(f => f.level === 'blocked' && /Effort/.test(f.text)));
});

test('a field that already matches plans nothing', () => {
    const statusOptions = [
        {id: 'e5632651', name: 'New', color: 'ORANGE', description: 'Filed, not yet looked at'},
        {id: '2f7ee079', name: 'In Triage', color: 'BLUE', description: 'Being assessed'},
        {id: 'bdf92ec6', name: 'Backlog', color: 'GRAY', description: 'Accepted, not scheduled for a release'},
        {id: 'f75ad846', name: 'Planned', color: 'GRAY', description: 'Scheduled for a release'},
        {id: '98236657', name: 'Done', color: 'PURPLE', description: 'Closed'},
    ];
    const plan = planChanges(manifest(), '# Board\n', live({project: rawProject({statusOptions})}));
    assert.equal(optionsChange(plan, 'Status'), undefined);
});

test('a changed description or color is planned with the id kept', () => {
    const statusOptions = rawStatusOptions().map(o => (o.name === 'Done' ? {...o, color: 'GREEN'} : o));
    const plan = planChanges(manifest(), '# Board\n', live({project: rawProject({statusOptions})}));
    const change = optionsChange(plan, 'Status');
    assert.ok(change.lines.some(l => /Done.*GREEN.*PURPLE/.test(l)));
    assert.equal(change.options.find(o => o.name === 'Done').id, '98236657');
});

// ---- project, views, workflows --------------------------------------------------------------

test('the README is compared without regard to line endings or a final newline', () => {
    const plan = planChanges(manifest(), '# Board\r\n\r\n', live());
    assert.ok(!plan.changes.some(c => c.kind === 'project'));
});

test('a different README is planned as an update sent with LF line endings', () => {
    const plan = planChanges(manifest(), '# Board\r\n\r\nNew text\r\n', live());
    assert.equal(plan.changes.find(c => c.kind === 'project').set.readme, '# Board\n\nNew text\n');
});

test('a view filter that differs is planned with both values', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    const change = plan.changes.find(c => c.kind === 'view-filter');
    assert.deepEqual([change.viewId, change.from, change.to], ['PVTV_lADOA7mztc4BlpSBzgL6Ds4', '-milestone:Backlog -status:New', 'is:issue has:milestone']);
});

test('grouping and sort only the UI can change are drift, not changes', () => {
    const views = [{...rawProject().data.organization.projectV2.views.nodes[0], filter: 'is:issue has:milestone', sortByFields: {nodes: []}}];
    const plan = planChanges(manifest(), '# Board\n', live({project: rawProject({views})}));
    assert.ok(!plan.changes.some(c => c.kind === 'view-filter'));
    assert.ok(plan.findings.some(f => f.level === 'drift' && /Upcoming Releases.*sort.*Priority/s.test(f.text)));
});

test('a workflow in the wrong state is drift with the UI step to fix it', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    const drift = plan.findings.find(f => f.level === 'drift' && /Code review approved/.test(f.text));
    assert.match(drift.text, /disable/i);
});

test('a workflow the manifest names but the board lacks is drift', () => {
    const plan = planChanges(manifest({workflows: {'No such workflow': true}}), '# Board\n', live());
    assert.ok(plan.findings.some(f => f.level === 'drift' && /No such workflow/.test(f.text)));
});

// ---- labels ---------------------------------------------------------------------------------

test('a label missing from the repository is created', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    assert.ok(plan.changes.some(c => c.kind === 'label-create' && c.name === 'Cross-Language Support'));
});

test('a label color is compared without regard to case', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    assert.ok(!plan.changes.some(c => c.kind === 'label-update' && c.name === 'OS::Mac'));
});

test('an archived label keeps its state and gets its description updated', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    const changes = plan.changes.filter(c => c.name === 'Reported in 0.3.0');
    assert.deepEqual(changes.map(c => c.kind), ['label-update']);
    assert.equal(changes[0].description, 'Reported against the 0.3.0 release');
});

test('an active label the manifest archives is archived', () => {
    const labels = rawLabels().map(l => (l.name === 'Reported in 0.3.0' ? {...l, archived_at: null} : l));
    const plan = planChanges(manifest(), '# Board\n', live({labels}));
    assert.ok(plan.changes.some(c => c.kind === 'label-archive' && c.name === 'Reported in 0.3.0'));
});

test('only a label on the deleted list is deleted', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    assert.deepEqual(plan.changes.filter(c => c.kind === 'label-delete').map(c => c.name), ['question']);
});

test('a label in neither list is a note and stays', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    assert.ok(!plan.changes.some(c => c.name === 'Made in the UI'));
    assert.ok(plan.findings.some(f => f.level === 'note' && /Made in the UI/.test(f.text)));
});

test('a deleted label that is already gone plans nothing', () => {
    const labels = rawLabels().filter(l => l.name !== 'question');
    const plan = planChanges(manifest(), '# Board\n', live({labels}));
    assert.ok(!plan.changes.some(c => c.kind === 'label-delete'));
});

// ---- issue rules ----------------------------------------------------------------------------

const STATUS = {New: ['e5632651', 'New'], Triage: ['2f7ee079', 'In Triage'], Backlog: ['bdf92ec6', 'Backlog'], Planned: ['f75ad846', 'Planned']};
const rule = (findings, name) => findings.find(f => f.rule === name);

test('an open issue that is not on the board is reported', () => {
    const findings = checkIssues(manifest(), live({items: [rawItem({number: 1, status: STATUS.New})], openIssues: [{number: 1}, {number: 2}]}));
    assert.deepEqual(rule(findings, 'on-board').numbers, [2]);
});

test('a milestone on an unscheduled issue, and none on a scheduled one, are both reported', () => {
    const items = [
        rawItem({number: 1, status: STATUS.Backlog, milestone: 'Backlog', priority: ['p1', 'P1 - High']}),
        rawItem({number: 2, status: STATUS.Planned, priority: ['p1', 'P1 - High']}),
        rawItem({number: 3, status: STATUS.Planned, milestone: '0.7.0', priority: ['p1', 'P1 - High']}),
        rawItem({number: 4, status: STATUS.Backlog, priority: ['p1', 'P1 - High']}),
    ];
    assert.deepEqual(rule(checkIssues(manifest(), live({items})), 'milestone').numbers, [1, 2]);
});

test('an issue past New without a type is reported', () => {
    const items = [rawItem({number: 1, status: STATUS.New, issueType: null}), rawItem({number: 2, status: STATUS.Triage, issueType: null})];
    assert.deepEqual(rule(checkIssues(manifest(), live({items})), 'type').numbers, [2]);
});

test('a Feature or Bug past triage without a Priority is reported, a Task is not', () => {
    const items = [
        rawItem({number: 1, status: STATUS.Triage}),
        rawItem({number: 2, status: STATUS.Backlog}),
        rawItem({number: 3, status: STATUS.Backlog, issueType: 'Task'}),
        rawItem({number: 4, status: STATUS.Backlog, issueType: 'Bug', priority: ['p0', 'P0 - Critical']}),
    ];
    assert.deepEqual(rule(checkIssues(manifest(), live({items})), 'priority').numbers, [2]);
});

test('an issue on the board without a Status is reported', () => {
    const findings = checkIssues(manifest(), live({items: [rawItem({number: 7})]}));
    assert.deepEqual(rule(findings, 'status').numbers, [7]);
});

test('an unarchived pull request item is reported, an archived one is not', () => {
    const items = [rawItem({number: 10, type: 'PULL_REQUEST', state: 'MERGED'}), rawItem({number: 11, type: 'PULL_REQUEST', state: 'MERGED', archived: true})];
    assert.deepEqual(rule(checkIssues(manifest(), live({items})), 'pull-requests').numbers, [10]);
});

test('a missing Reported in label for the latest release is reported', () => {
    const findings = checkIssues(manifest(), live({latestRelease: '0.6.0'}));
    assert.match(rule(findings, 'reported-in').text, /Reported in 0\.6\.0/);
    assert.equal(rule(checkIssues(manifest(), live()), 'reported-in'), undefined);
});

test('closed issues are not held to the rules', () => {
    const items = [rawItem({number: 1, state: 'CLOSED', status: STATUS.Backlog, milestone: '0.5.0', issueType: null})];
    assert.deepEqual(checkIssues(manifest(), live({items})), []);
});

// ---- reading the board through gh -----------------------------------------------------------

function fakeGh(responses) {
    const calls = [];
    const gh = args => {
        calls.push(args);
        const joined = args.join(' ');
        const match = responses.find(([pattern]) => pattern.test(joined));
        if (!match) throw new Error(`no recorded response for: gh ${joined}`);
        const value = typeof match[1] === 'function' ? match[1](joined) : match[1];
        return JSON.stringify(value);
    };
    return {gh, calls};
}

test('fetchState pages the items with endCursor until the last page', () => {
    const {gh, calls} = fakeGh([
        [/items\(first/, joined => (/endCursor=c1/.test(joined)
            ? itemsPage([rawItem({number: 2, status: STATUS.New})])
            : itemsPage([rawItem({number: 1, status: STATUS.New})], 'c1'))],
        [/projectV2\(number/, rawProject()],
        [/issues\(first/, {data: {repository: {issues: {pageInfo: {hasNextPage: false, endCursor: null}, nodes: [{number: 1}, {number: 2}]}}}}],
        [/labels/, joined => (/page=1\b/.test(joined) ? rawLabels() : [])],
        [/releases/, [{tag_name: 'v0.6.0', draft: true}, {tag_name: 'v0.5.2', draft: false, prerelease: true}]],
    ]);
    const state = fetchState(manifest(), gh);
    assert.deepEqual(state.items.map(i => i.number), [1, 2]);
    assert.equal(calls.filter(a => a.join(' ').includes('items(first')).length, 2);
    assert.equal(state.latestRelease, '0.5.2');
    assert.equal(state.labels.length, rawLabels().length);
    assert.deepEqual(state.openIssues, [{number: 1}, {number: 2}]);
});

// ---- report ---------------------------------------------------------------------------------

test('the report names every change and finding', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    const text = formatReport(plan);
    assert.match(text, /Status: rename "Ready for Planning" -> "Backlog"/);
    assert.match(text, /Status: remove "Approved"/);
    assert.match(text, /label: delete "question"/);
    assert.match(text, /Made in the UI/);
});

test('plan fails only on a blocked change, check on any change or finding but a note', () => {
    const clean = {changes: [], findings: [{level: 'note', text: 'x'}]};
    const drift = {changes: [], findings: [{level: 'drift', text: 'x'}]};
    const change = {changes: [{kind: 'label-delete', name: 'x'}], findings: []};
    const blocked = {changes: [], findings: [{level: 'blocked', text: 'x'}]};
    assert.deepEqual([clean, drift, change, blocked].map(r => exitCode('plan', r)), [0, 0, 0, 1]);
    assert.deepEqual([clean, drift, change, blocked].map(r => exitCode('check', r)), [0, 1, 1, 1]);
});

// ---- the repository's own manifest ----------------------------------------------------------

// The fixtures above imitate the manifest; this one reads it. It fails when an edit to the
// manifest breaks a guard, before the workflow does.
test('the repository manifest is valid and its README exists', () => {
    const root = path.resolve(__dirname, '..');
    const parsed = validateManifest(JSON.parse(fs.readFileSync(path.join(root, MANIFEST), 'utf8')));
    assert.ok(fs.existsSync(path.join(root, path.dirname(MANIFEST), parsed.project.readme)));
});
