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
    assertGuards,
    applyChanges,
    runApply,
    parseArgs,
    validateMigration,
    runMigrate,
    runRelease,
    assertMigrationGuards,
    MANIFEST,
    MIGRATION_FILE,
} = require('./board-sync');

// ---- recorded responses ---------------------------------------------------------------------

const STATUS_ID = 'PVTSSF_lADOA7mztc4BlpSBzhkVT-I';
const PRIORITY_ID = 'PVTSSF_lADOA7mztc4BlpSBzhkVuNk';
const EFFORT_ID = 'PVTSSF_lADOA7mztc4BlpSBzhkVxwc';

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

function rawProject({statusOptions = rawStatusOptions(), priorityOptions = [], effortOptions = ['1', '2'], views, workflows, readme = '# Board\n'} = {}) {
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
                            {__typename: 'ProjectV2SingleSelectField', id: PRIORITY_ID, name: 'Priority', dataType: 'SINGLE_SELECT', isIssueField: false, options: priorityOptions, issueField: null},
                            // An organization issue field: its options live on the issue field, so
                            // the project field lists none.
                            {
                                __typename: 'ProjectV2SingleSelectField', id: EFFORT_ID, name: 'Effort', dataType: 'SINGLE_SELECT', isIssueField: true, options: [],
                                issueField: {__typename: 'IssueFieldSingleSelect', name: 'Effort', options: effortOptions.map(name => ({name}))},
                            },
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

function rawItem({id, type = 'ISSUE', archived = false, number, state = 'OPEN', issueType = 'Feature', milestone = null, status, priority, effort}) {
    const values = [{__typename: 'ProjectV2ItemFieldTextValue', text: `Item ${number}`, field: {id: 'PVTF_lADOA7mztc4BlpSBzhkVT-A', name: 'Title'}}];
    if (status) values.push({__typename: 'ProjectV2ItemFieldSingleSelectValue', optionId: status[0], name: status[1], field: {id: STATUS_ID, name: 'Status'}});
    if (priority) values.push({__typename: 'ProjectV2ItemFieldSingleSelectValue', optionId: priority[0], name: priority[1], field: {id: PRIORITY_ID, name: 'Priority'}});
    if (effort) {
        values.push({
            __typename: 'ProjectV2ItemIssueFieldValue',
            field: {id: EFFORT_ID, name: 'Effort'},
            issueFieldValue: {__typename: 'IssueFieldSingleSelectValue', optionId: effort[0], name: effort[1]},
        });
    }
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
        issueFields: {Effort: ['1', '2']},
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
    const fields = {...manifest().fields, Size: [{name: 'S', color: 'GRAY', description: 'Small'}]};
    const plan = planChanges(manifest({fields}), '# Board\n', live());
    assert.ok(plan.findings.some(f => f.level === 'blocked' && /Size/.test(f.text)));
});

// ---- organization issue fields --------------------------------------------------------------

test('normalizeProject marks an issue field and reads its options from the issue field', () => {
    const effort = normalizeProject(rawProject()).fields.find(f => f.name === 'Effort');
    assert.equal(effort.isIssueField, true);
    assert.deepEqual(effort.issueFieldOptions, ['1', '2']);
    assert.equal(normalizeProject(rawProject()).fields.find(f => f.name === 'Status').isIssueField, false);
});

test('normalizeItems reads an issue field value by the field name', () => {
    const [item] = normalizeItems([itemsPage([rawItem({number: 1, effort: ['IFSSO_1', '5']})])]);
    assert.deepEqual(item.values.Effort, {optionId: 'IFSSO_1', name: '5'});
});

test('project options for an organization issue field are refused', () => {
    const fields = {...manifest().fields, Effort: [{name: '1', color: 'GRAY', description: 'Almost none'}]};
    const plan = planChanges(manifest({fields}), '# Board\n', live());
    assert.ok(!plan.changes.some(c => c.field === 'Effort'));
    assert.ok(plan.findings.some(f => f.level === 'blocked' && /Effort.*organization issue field/s.test(f.text)));
});

test('issue field options are compared, and a difference is drift for the organization settings', () => {
    assert.ok(!planChanges(manifest(), '# Board\n', live()).findings.some(f => /Effort/.test(f.text)));
    const plan = planChanges(manifest(), '# Board\n', live({project: rawProject({effortOptions: ['1', '3']})}));
    const drift = plan.findings.find(f => f.level === 'drift' && /Effort/.test(f.text));
    assert.match(drift.text, /"1, 3".*"1, 2".*organization/s);
    assert.ok(!plan.changes.some(c => c.field === 'Effort'));
});

test('an issue field the manifest names but the board shows as a project field is drift', () => {
    const plan = planChanges(manifest({issueFields: {Priority: ['P0 - Critical']}}), '# Board\n', live());
    assert.ok(plan.findings.some(f => f.level === 'drift' && /Priority.*not an organization issue field/s.test(f.text)));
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

test('a pull request item is a planned archive, not an issue rule', () => {
    const items = [rawItem({number: 10, type: 'PULL_REQUEST', state: 'OPEN'})];
    assert.equal(rule(checkIssues(manifest(), live({items})), 'pull-requests'), undefined);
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
    const gh = (args, input) => {
        calls.push(Object.assign([...args], {input}));
        const joined = args.join(' ');
        const match = responses.find(([pattern]) => pattern.test(joined));
        if (!match) throw new Error(`no recorded response for: gh ${joined}`);
        const value = typeof match[1] === 'function' ? match[1](joined, input) : match[1];
        return JSON.stringify(value);
    };
    return {gh, calls};
}

// The project's items connection leaves archived items out; they are read through the
// projectItems of each issue and pull request. A page of either, as the API answers it.
function archivedPage(kind, nodes = []) {
    return {data: {repository: {[kind]: {pageInfo: {hasNextPage: false, endCursor: null}, nodes}}}};
}

const noArchivedItems = [/projectItems/, joined => archivedPage(/pullRequests\(first/.test(joined) ? 'pullRequests' : 'issues')];

function archivedParent(number, items, {state = 'CLOSED', type = 'ISSUE'} = {}) {
    const content = rawItem({number, state, type}).content;
    return {...content, projectItems: {nodes: items.map(i => ({...i, type}))}};
}

test('fetchState adds the archived items of the project, which its items connection leaves out', () => {
    const approved = rawItem({id: 'PVTI_arch61', number: 61, archived: true, status: ['17c1bc00', 'Approved']});
    const {gh} = fakeGh([
        [/projectItems/, joined => (/pullRequests\(first/.test(joined)
            ? archivedPage('pullRequests', [archivedParent(240, [{...rawItem({id: 'PVTI_arch240', number: 240, archived: true}), project: {number: 4}}], {state: 'MERGED', type: 'PULL_REQUEST'})])
            : archivedPage('issues', [
                archivedParent(61, [{...approved, project: {number: 4}}, {...approved, id: 'PVTI_other', project: {number: 9}}]),
                archivedParent(62, [{...rawItem({number: 62, status: STATUS.New}), project: {number: 4}}], {state: 'OPEN'}),
            ]))],
        [/items\(first/, itemsPage([rawItem({number: 62, status: STATUS.New})])],
        [/projectV2\(number/, rawProject()],
        [/issues\(first/, {data: {repository: {issues: {pageInfo: {hasNextPage: false, endCursor: null}, nodes: [{number: 62}]}}}}],
        [/labels/, joined => (/page=1\b/.test(joined) ? rawLabels() : [])],
        [/releases/, [{tag_name: 'v0.5.2', draft: false}]],
    ]);
    const state = fetchState(manifest(), gh);
    assert.deepEqual(state.items.map(i => [i.id, i.number, i.type, i.archived]), [
        ['PVTI_62', 62, 'ISSUE', false],
        ['PVTI_arch61', 61, 'ISSUE', true],
        ['PVTI_arch240', 240, 'PULL_REQUEST', true],
    ]);
    assert.equal(state.items[1].values.Status.name, 'Approved');
    // So an option an archived item holds is never removed.
    const plan = planChanges(manifest(), '# Board\n', state);
    assert.ok(plan.findings.some(f => f.level === 'blocked' && /Approved/.test(f.text)));
});

test('fetchState pages the items with endCursor until the last page', () => {
    const {gh, calls} = fakeGh([
        noArchivedItems,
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

// ---- apply ----------------------------------------------------------------------------------

// The board as the API reads it, for a whole apply run. A mutation answers with the options the
// field holds afterwards, as the real API does when asked for them.
function boardGh({items = [], labels = rawLabels(), failOn} = {}) {
    let mutations = 0;
    return fakeGh([
        noArchivedItems,
        [/graphql --input/, (joined, input) => {
            mutations += 1;
            if (failOn === mutations) throw new Error('HTTP 502');
            const {query, variables} = JSON.parse(input);
            if (!/updateProjectV2Field/.test(query)) return {data: {}};
            const options = variables.input.singleSelectOptions.map((o, i) => ({id: o.id ?? `made${i}`, name: o.name}));
            return {data: {updateProjectV2Field: {projectV2Field: {options}}}};
        }],
        [/-X (POST|PATCH|DELETE)/, {}],
        [/items\(first/, itemsPage(items)],
        [/projectV2\(number/, rawProject()],
        [/issues\(first/, {data: {repository: {issues: {pageInfo: {hasNextPage: false, endCursor: null}, nodes: []}}}}],
        [/labels/, joined => (/page=1\b/.test(joined) ? labels : [])],
        [/releases/, [{tag_name: 'v0.5.2', draft: false}]],
    ]);
}

const mutationsOf = calls => calls.filter(c => c.includes('--input')).map(c => JSON.parse(c.input));
const restWritesOf = calls => calls.filter(c => c[1] === '-X');

function apply({gh, repository = true, project} = {}) {
    const written = [];
    const order = [];
    const tracked = (args, input) => {
        if (args.includes('--input') || args[1] === '-X') order.push('mutation');
        return gh(args, input);
    };
    const result = runApply(manifest(), '# Board\n\nNew\n', tracked, {
        repository,
        project,
        snapshotPath: 'snap.json',
        write: (file, text) => {
            order.push('snapshot');
            written.push([file, JSON.parse(text)]);
        },
        log: () => {},
    });
    return {result, written, order};
}

test('apply refuses a blocked plan and writes nothing', () => {
    const {gh, calls} = boardGh({items: [rawItem({number: 300, status: ['17c1bc00', 'Approved']})]});
    const {result, written} = apply({gh});
    assert.equal(result.applied.length, 0);
    assert.ok(result.findings.some(f => f.level === 'blocked'));
    assert.deepEqual(mutationsOf(calls), []);
    assert.deepEqual(restWritesOf(calls), []);
    assert.deepEqual(written, []);
});

test('apply writes the snapshot before the first mutation', () => {
    const {gh} = boardGh();
    const {order, written} = apply({gh});
    assert.equal(order[0], 'snapshot');
    assert.ok(order.length > 1);
    assert.equal(written[0][0], 'snap.json');
    assert.ok(Array.isArray(written[0][1].items) && Array.isArray(written[0][1].labels));
});

test('apply sends the Status options with the ids of the options they keep', () => {
    const {gh, calls} = boardGh();
    apply({gh});
    const body = mutationsOf(calls).find(b => /updateProjectV2Field/.test(b.query));
    assert.equal(body.variables.input.fieldId, STATUS_ID);
    assert.deepEqual(body.variables.input.singleSelectOptions.map(o => o.id), ['e5632651', '2f7ee079', 'bdf92ec6', 'f75ad846', '98236657']);
});

test('apply sends a view filter and the README', () => {
    const {gh, calls} = boardGh();
    apply({gh});
    const bodies = mutationsOf(calls);
    const view = bodies.find(b => /updateProjectV2View/.test(b.query));
    assert.deepEqual(view.variables.input, {viewId: 'PVTV_lADOA7mztc4BlpSBzgL6Ds4', filter: 'is:issue has:milestone'});
    const project = bodies.find(b => /updateProjectV2\(/.test(b.query));
    assert.deepEqual(project.variables.input, {projectId: 'PVT_kwDOA7mztc4BlpSB', readme: '# Board\n\nNew\n'});
});

test('apply writes labels through REST with the name encoded', () => {
    const {gh, calls} = boardGh({labels: rawLabels().map(l => (l.name === 'Reported in 0.3.0' ? {...l, archived_at: null} : l))});
    apply({gh});
    const writes = restWritesOf(calls).map(c => c.join(' '));
    assert.ok(writes.includes('api -X DELETE repos/AlamoEngine-Tools/pg-starwarsgame-lsp/labels/question'));
    assert.ok(writes.includes('api -X PATCH repos/AlamoEngine-Tools/pg-starwarsgame-lsp/labels/Reported%20in%200.3.0 -f description=Reported against the 0.3.0 release'));
    assert.ok(writes.includes('api -X PATCH repos/AlamoEngine-Tools/pg-starwarsgame-lsp/labels/Reported%20in%200.3.0 -F archived=true'));
    assert.ok(writes.some(w => w.startsWith('api -X POST repos/AlamoEngine-Tools/pg-starwarsgame-lsp/labels -f name=Cross-Language Support -f color=b48bee')));
});

test('the plan archives every pull request item, open, closed or merged, and no issue', () => {
    const items = [
        rawItem({number: 232, type: 'PULL_REQUEST', state: 'MERGED'}),
        rawItem({number: 233, type: 'PULL_REQUEST', state: 'CLOSED'}),
        rawItem({number: 234, type: 'PULL_REQUEST', state: 'OPEN'}),
        rawItem({number: 235, type: 'PULL_REQUEST', state: 'MERGED', archived: true}),
        rawItem({number: 75, status: STATUS.Backlog}),
    ];
    const change = planChanges(manifest(), '# Board\n', live({items})).changes.find(c => c.kind === 'items-archive');
    assert.deepEqual(change.items, [{id: 'PVTI_232', number: 232}, {id: 'PVTI_233', number: 233}, {id: 'PVTI_234', number: 234}]);
    assert.equal(change.projectId, 'PVT_kwDOA7mztc4BlpSB');
    assert.deepEqual(change.lines, ['archive 3 pull request items - #232 #233 #234']);
});

test('check fails on an open pull request item through the planned archive', () => {
    const items = [rawItem({number: 234, type: 'PULL_REQUEST', state: 'OPEN'})];
    const plan = planChanges(manifest(), '# Board\n', live({items}));
    assert.equal(exitCode('check', {changes: plan.changes, findings: checkIssues(manifest(), live({items}))}), 1);
});

test('apply archives an open pull request item through the archive mutation', () => {
    const {gh, calls} = boardGh({items: [rawItem({number: 234, type: 'PULL_REQUEST', state: 'OPEN'})]});
    apply({gh, repository: false});
    const archived = mutationsOf(calls).filter(b => /archiveProjectV2Item/.test(b.query ?? '')).map(b => b.variables.input);
    assert.deepEqual(archived, [{projectId: 'PVT_kwDOA7mztc4BlpSB', itemId: 'PVTI_234'}]);
});

test('apply on the board only leaves the repository labels alone', () => {
    const {gh, calls} = boardGh();
    const {result} = apply({gh, repository: false});
    assert.deepEqual(restWritesOf(calls), []);
    assert.ok(!result.applied.some(c => c.kind.startsWith('label-')));
});

test('apply against another project number reads that project', () => {
    const {gh, calls} = boardGh();
    apply({gh, repository: false, project: 9});
    assert.ok(calls.filter(c => /projectV2\(number/.test(c.join(' '))).every(c => c.includes('number=9')));
});

test('apply stops at the first failed mutation and names what was applied', () => {
    const {gh, calls} = boardGh({failOn: 2});
    assert.throws(() => apply({gh}), error => /HTTP 502/.test(error.message) && error.applied.length === 1);
    // The README went through, the Status update was sent and failed, nothing after it was sent.
    assert.equal(mutationsOf(calls).length, 2);
    assert.deepEqual(restWritesOf(calls), []);
});

test('assertGuards refuses an option sent without the id of its live namesake', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    const change = plan.changes.find(c => c.kind === 'field-options' && c.field === 'Status');
    delete change.options.find(o => o.name === 'Done').id;
    assert.throws(() => assertGuards(plan, live()), /Status.*Done.*id 98236657/s);
});

test('assertGuards refuses dropping an option that holds items', () => {
    const state = live({items: [rawItem({number: 300, status: ['17c1bc00', 'Approved']})]});
    const plan = planChanges(manifest(), '# Board\n', live());
    assert.throws(() => assertGuards(plan, state), /Status.*Approved.*1 items/s);
});

test('assertGuards refuses deleting a Reported in label', () => {
    const plan = {changes: [{kind: 'label-delete', name: 'Reported in 0.5.2'}], findings: []};
    assert.throws(() => assertGuards(plan, live()), /Reported in 0\.5\.2.*never deleted/s);
});

test('applyChanges checks that the options kept their ids after the update', () => {
    const plan = planChanges(manifest(), '# Board\n', live());
    const fieldChange = plan.changes.filter(c => c.kind === 'field-options' && c.field === 'Status');
    const gh = () => JSON.stringify({data: {updateProjectV2Field: {projectV2Field: {options: [{id: 'new1', name: 'New'}]}}}});
    assert.throws(() => applyChanges(fieldChange, {gh, repository: 'o/r', log: () => {}}), /Status.*e5632651.*lost/s);
});

test('parseArgs reads the mode, a project number, --board-only, --snapshot and --apply', () => {
    assert.deepEqual(parseArgs(['apply', '--project', '7', '--board-only', '--snapshot', 'x.json']), {mode: 'apply', project: 7, repository: false, snapshot: 'x.json', apply: false, version: null});
    assert.deepEqual(parseArgs(['migrate', '--apply']), {mode: 'migrate', project: null, repository: true, snapshot: null, apply: true, version: null});
    assert.deepEqual(parseArgs([]), {mode: 'plan', project: null, repository: true, snapshot: null, apply: false, version: null});
    assert.throws(() => parseArgs(['apply', '--force']), /--force/);
    assert.throws(() => parseArgs(['apply', '--no-labels']), /--no-labels/);
    assert.throws(() => parseArgs(['plan', '--apply']), /--apply.*migrate/s);
});

// ---- migrate --------------------------------------------------------------------------------

const MIGRATION = {milestonesToDelete: ['Backlog'], labelsOffIssues: ['.NET'], archiveClosedPullRequests: true};

function migrationItems() {
    return [
        rawItem({number: 75, status: STATUS.Backlog, milestone: 'Backlog'}),
        rawItem({number: 76, status: STATUS.Triage, milestone: 'Backlog'}),
        rawItem({number: 169, status: STATUS.Planned, milestone: 'Release 0.7.0'}),
        rawItem({number: 232, type: 'PULL_REQUEST', state: 'MERGED'}),
        rawItem({number: 233, type: 'PULL_REQUEST', state: 'CLOSED'}),
        rawItem({number: 234, type: 'PULL_REQUEST', state: 'OPEN'}),
        rawItem({number: 235, type: 'PULL_REQUEST', state: 'MERGED', archived: true}),
    ];
}

const backlogMilestone = (overrides = {}) => ({number: 1, title: 'Backlog', state: 'open', open_issues: 2, closed_issues: 0, ...overrides});
const restIssue = (number, state = 'open', pull = false) => ({number, state, ...(pull ? {pull_request: {url: `pulls/${number}`}} : {})});

// The REST answers come first: "issues?labels=" would otherwise match the labels listing.
function migrateGh({
    items = migrationItems(),
    milestones = [backlogMilestone()],
    milestoneIssues = [restIssue(75), restIssue(76)],
    labelIssues = [restIssue(169), restIssue(424), restIssue(240, 'closed', true)],
    failOn,
} = {}) {
    let writes = 0;
    const written = value => () => {
        writes += 1;
        if (failOn === writes) throw new Error('HTTP 502');
        return value;
    };
    const firstPage = list => joined => (/page=1\b/.test(joined) ? list : []);
    return fakeGh([
        noArchivedItems,
        [/graphql --input/, written({data: {archiveProjectV2Item: {item: {id: 'x'}}}})],
        [/-X (PATCH|DELETE)/, written({})],
        [/milestones\?state=all/, milestones],
        [/issues\?milestone=/, firstPage(milestoneIssues)],
        [/issues\?labels=/, firstPage(labelIssues)],
        [/items\(first/, itemsPage(items)],
        [/projectV2\(number/, rawProject()],
        [/issues\(first/, {data: {repository: {issues: {pageInfo: {hasNextPage: false, endCursor: null}, nodes: []}}}}],
        [/labels/, firstPage(rawLabels())],
        [/releases/, [{tag_name: 'v0.5.2', draft: false}]],
    ]);
}

function migrate({gh, repository = true, project, apply = true} = {}) {
    const written = [];
    const order = [];
    const tracked = (args, input) => {
        if (args.includes('--input') || args[1] === '-X') order.push('write');
        return gh(args, input);
    };
    const result = runMigrate(manifest(), MIGRATION, tracked, {
        repository,
        project,
        apply,
        snapshotPath: 'snap.json',
        write: (file, text) => {
            order.push('snapshot');
            written.push([file, JSON.parse(text)]);
        },
        log: () => {},
    });
    return {result, written, order};
}

const REPO = 'repos/AlamoEngine-Tools/pg-starwarsgame-lsp';

test('validateMigration refuses lists that are not names, a flag that is not a boolean and unknown keys', () => {
    assert.throws(() => validateMigration({milestonesToDelete: 'Backlog'}), /milestonesToDelete/);
    assert.throws(() => validateMigration({labelsOffIssues: [3]}), /labelsOffIssues/);
    assert.throws(() => validateMigration({archiveClosedPullRequests: 'yes'}), /archiveClosedPullRequests/);
    assert.throws(() => validateMigration({milestones: []}), /milestones/);
    assert.deepEqual(validateMigration(MIGRATION), MIGRATION);
});

test('migrate plans taking the milestone off its open issues, then deleting it', () => {
    const {result, order} = migrate({gh: migrateGh().gh, apply: false});
    assert.deepEqual(order, []);
    assert.deepEqual(result.changes.map(c => c.kind), ['milestone-clear', 'milestone-delete', 'issue-labels-remove', 'items-archive']);
    assert.deepEqual(result.changes[0].numbers, [75, 76]);
    assert.equal(result.changes[1].number, 1);
    const text = formatReport(result);
    assert.match(text, /milestone "Backlog": take off 2 open issues - #75 #76/);
    assert.match(text, /milestone "Backlog": delete milestone 1/);
});

test('a milestone that holds a closed issue is blocked and neither cleared nor deleted', () => {
    const {result} = migrate({gh: migrateGh({milestoneIssues: [restIssue(75), restIssue(100, 'closed')]}).gh, apply: false});
    assert.ok(!result.changes.some(c => c.kind.startsWith('milestone-')));
    const blocked = result.findings.find(f => f.level === 'blocked');
    assert.match(blocked.text, /Backlog/);
    assert.deepEqual(blocked.numbers, [100]);
});

test('an issue on the milestone from the first scheduled Status on is blocked', () => {
    const items = [rawItem({number: 75, status: STATUS.Planned, milestone: 'Backlog'}), rawItem({number: 76, status: STATUS.Triage, milestone: 'Backlog'})];
    const {result} = migrate({gh: migrateGh({items}).gh, apply: false});
    assert.ok(!result.changes.some(c => c.kind.startsWith('milestone-')));
    const blocked = result.findings.find(f => f.level === 'blocked');
    assert.match(blocked.text, /Backlog.*Planned/s);
    assert.deepEqual(blocked.numbers, [75]);
});

test('a milestone that is already gone plans nothing and is a note', () => {
    const {result} = migrate({gh: migrateGh({milestones: []}).gh, apply: false});
    assert.ok(!result.changes.some(c => c.kind.startsWith('milestone-')));
    assert.ok(result.findings.some(f => f.level === 'note' && /Backlog/.test(f.text)));
});

test('a label comes off issues only, never off pull requests', () => {
    const {result} = migrate({gh: migrateGh().gh, apply: false});
    const change = result.changes.find(c => c.kind === 'issue-labels-remove');
    assert.equal(change.label, '.NET');
    assert.deepEqual(change.numbers, [169, 424]);
});

test('closed and merged pull request items are archived, open ones are a note', () => {
    const {result} = migrate({gh: migrateGh().gh, apply: false});
    const change = result.changes.find(c => c.kind === 'items-archive');
    assert.deepEqual(change.items.map(i => i.number), [232, 233]);
    const note = result.findings.find(f => f.level === 'note' && /pull request/i.test(f.text));
    assert.deepEqual(note.numbers, [234]);
});

test('migrate --apply writes the snapshot first, then the REST writes and the archive mutations', () => {
    const {gh, calls} = migrateGh();
    const {order, written} = migrate({gh});
    assert.equal(order[0], 'snapshot');
    assert.deepEqual(written[0][1].milestones.map(m => m.title), ['Backlog']);
    assert.deepEqual(written[0][1].milestoneIssues.Backlog.map(i => i.number), [75, 76]);
    assert.deepEqual(restWritesOf(calls).map(c => [c.join(' '), c.input]), [
        [`api -X PATCH ${REPO}/issues/75 --input -`, '{"milestone":null}'],
        [`api -X PATCH ${REPO}/issues/76 --input -`, '{"milestone":null}'],
        [`api -X DELETE ${REPO}/milestones/1`, undefined],
        [`api -X DELETE ${REPO}/issues/169/labels/.NET`, undefined],
        [`api -X DELETE ${REPO}/issues/424/labels/.NET`, undefined],
    ]);
    const archived = mutationsOf(calls).filter(b => /archiveProjectV2Item/.test(b.query ?? '')).map(b => b.variables.input);
    assert.deepEqual(archived, [
        {projectId: 'PVT_kwDOA7mztc4BlpSB', itemId: 'PVTI_232'},
        {projectId: 'PVT_kwDOA7mztc4BlpSB', itemId: 'PVTI_233'},
    ]);
});

test('migrate --apply refuses a blocked plan and writes nothing', () => {
    const {gh, calls} = migrateGh({milestoneIssues: [restIssue(75), restIssue(100, 'closed')]});
    const {result, written} = migrate({gh});
    assert.deepEqual(result.applied, []);
    assert.deepEqual(written, []);
    assert.deepEqual(restWritesOf(calls), []);
    assert.deepEqual(mutationsOf(calls), []);
});

test('migrate on the board only neither reads nor writes milestones or issue labels', () => {
    const {gh, calls} = migrateGh();
    const {result} = migrate({gh, repository: false});
    assert.deepEqual(restWritesOf(calls), []);
    assert.ok(!calls.some(c => /milestones|issues\?/.test(c.join(' '))));
    assert.deepEqual(result.applied.map(c => c.kind), ['items-archive']);
    // Unread is not missing: no note may claim the milestone is gone.
    assert.ok(!result.findings.some(f => /Milestone/.test(f.text)));
});

test('migrate stops at the first failed write and names the issue', () => {
    const {gh, calls} = migrateGh({failOn: 2});
    assert.throws(() => migrate({gh}), error => /HTTP 502/.test(error.message) && /#76/.test(error.message) && error.applied.length === 0);
    assert.equal(restWritesOf(calls).length, 2);
});

test('assertMigrationGuards refuses deleting a milestone that holds a closed issue', () => {
    const plan = {changes: [{kind: 'milestone-delete', title: 'Backlog', number: 1}], findings: []};
    const state = {live: live(), milestoneIssues: {Backlog: [{number: 100, state: 'CLOSED', pullRequest: false}]}};
    assert.throws(() => assertMigrationGuards(manifest(), plan, state), /Backlog.*#100/s);
});

test('assertMigrationGuards refuses taking the milestone off a scheduled issue', () => {
    const plan = {changes: [{kind: 'milestone-clear', milestone: 'Backlog', numbers: [169]}], findings: []};
    const state = {live: live({items: [rawItem({number: 169, status: STATUS.Planned, milestone: 'Backlog'})]}), milestoneIssues: {Backlog: []}};
    assert.throws(() => assertMigrationGuards(manifest(), plan, state), /#169.*Planned/s);
});

// ---- release --------------------------------------------------------------------------------

const releaseMilestone = (number, version, state = 'open') => ({number, title: `Release ${version}`, state, open_issues: 0, closed_issues: 0});

function releaseGh({
    items = [rawItem({number: 470, status: STATUS.Planned, milestone: 'Release 0.6.0'})],
    milestones = [releaseMilestone(12, '0.6.0'), releaseMilestone(16, '0.10.0'), releaseMilestone(14, '0.7.0'), releaseMilestone(15, '0.5.2', 'closed')],
    leftovers = [restIssue(470), restIssue(555, 'open', true)],
    labels = rawLabels(),
} = {}) {
    const firstPage = list => joined => (/page=1\b/.test(joined) ? list : []);
    return fakeGh([
        noArchivedItems,
        [/graphql --input/, {data: {updateProjectV2ItemFieldValue: {projectV2Item: {id: 'x'}}}}],
        [/-X (POST|PATCH|DELETE)/, {}],
        [/milestones\?state=all/, milestones],
        [/issues\?milestone=/, firstPage(leftovers)],
        [/items\(first/, itemsPage(items)],
        [/projectV2\(number/, rawProject()],
        [/issues\(first/, {data: {repository: {issues: {pageInfo: {hasNextPage: false, endCursor: null}, nodes: []}}}}],
        [/labels/, firstPage(labels)],
        [/releases/, [{tag_name: 'v0.5.2', draft: false}]],
    ]);
}

function release(version, {gh, apply = false} = {}) {
    const written = [];
    const result = runRelease(manifest(), version, gh, {apply, snapshotPath: 'snap.json', write: (file, text) => written.push([file, JSON.parse(text)]), log: () => {}});
    return {result, written};
}

test('release creates the Reported in label, moves the leftovers to the next release by version and closes the milestone', () => {
    const {result} = release('0.6.0', {gh: releaseGh().gh});
    assert.deepEqual(result.changes.map(c => c.kind), ['label-create', 'milestone-move', 'milestone-close']);
    const [label, move, close] = result.changes;
    assert.deepEqual([label.name, label.color, label.description], ['Reported in 0.6.0', 'e99695', 'Reported against the 0.6.0 release']);
    assert.deepEqual([move.numbers, move.to, move.title], [[470, 555], 14, 'Release 0.7.0']);
    assert.equal(close.number, 12);
    assert.match(formatReport(result), /milestone "Release 0\.6\.0": move 2 open issues to "Release 0\.7\.0" - #470 #555/);
});

test('the next release is compared as a version: 0.10.0 follows 0.9.0', () => {
    const {result} = release('0.9.0', {gh: releaseGh({milestones: [releaseMilestone(20, '0.9.0'), releaseMilestone(21, '0.10.0')]}).gh});
    const move = result.changes.find(c => c.kind === 'milestone-move');
    assert.deepEqual([move.to, move.title], [21, 'Release 0.10.0']);
});

test('with no later release milestone the leftovers lose the milestone and their issues go back to Backlog', () => {
    // An open pull request item still on the board keeps its Status.
    const items = [rawItem({number: 470, status: STATUS.Planned, milestone: 'Release 0.6.0'}), rawItem({number: 555, type: 'PULL_REQUEST', state: 'OPEN', status: STATUS.Planned})];
    const {result} = release('0.6.0', {gh: releaseGh({items, milestones: [releaseMilestone(12, '0.6.0'), releaseMilestone(15, '0.5.2', 'closed')]}).gh});
    assert.deepEqual(result.changes.map(c => c.kind), ['label-create', 'milestone-clear', 'items-status', 'milestone-close']);
    assert.deepEqual(result.changes[1].numbers, [470, 555]);
    const status = result.changes[2];
    assert.deepEqual(status.items, [{id: 'PVTI_470', number: 470}]);
    assert.deepEqual([status.fieldId, status.optionId, status.optionName], [STATUS_ID, 'bdf92ec6', 'Backlog']);
});

test('a release whose label exists and whose milestone is closed plans nothing', () => {
    const labels = [...rawLabels(), {name: 'Reported in 0.6.0', color: 'e99695', description: 'Reported against the 0.6.0 release', archived_at: null}];
    const {result} = release('0.6.0', {gh: releaseGh({labels, milestones: [releaseMilestone(12, '0.6.0', 'closed')], leftovers: []}).gh});
    assert.deepEqual(result.changes, []);
});

test('a release without a milestone is a note and still gets its label', () => {
    const {result} = release('0.6.0', {gh: releaseGh({milestones: [], leftovers: []}).gh});
    assert.deepEqual(result.changes.map(c => c.kind), ['label-create']);
    assert.ok(result.findings.some(f => f.level === 'note' && /Release 0\.6\.0/.test(f.text)));
});

test('release refuses a version that is not x.y.z', () => {
    assert.throws(() => release('v0.6.0', {gh: releaseGh().gh}), /v0\.6\.0/);
});

test('release --apply writes the snapshot, then moves, closes and sets the Status', () => {
    const {gh, calls} = releaseGh({milestones: [releaseMilestone(12, '0.6.0')]});
    const {written} = release('0.6.0', {gh, apply: true});
    assert.deepEqual(written[0][1].leftovers.map(i => i.number), [470, 555]);
    const writes = restWritesOf(calls).map(c => [c.join(' '), c.input]);
    assert.ok(writes.some(([w]) => w.startsWith(`api -X POST ${REPO}/labels -f name=Reported in 0.6.0 -f color=e99695`)));
    assert.ok(writes.some(([w, input]) => w === `api -X PATCH ${REPO}/issues/470 --input -` && input === '{"milestone":null}'));
    assert.ok(writes.some(([w]) => w === `api -X PATCH ${REPO}/milestones/12 -f state=closed`));
    const status = mutationsOf(calls).filter(b => /updateProjectV2ItemFieldValue/.test(b.query ?? '')).map(b => b.variables.input);
    assert.deepEqual(status, [{projectId: 'PVT_kwDOA7mztc4BlpSB', itemId: 'PVTI_470', fieldId: STATUS_ID, value: {singleSelectOptionId: 'bdf92ec6'}}]);
});

test('release --apply moves the leftovers with the number of the next milestone', () => {
    const {gh, calls} = releaseGh();
    release('0.6.0', {gh, apply: true});
    const moves = restWritesOf(calls).filter(c => /issues\/\d+ --input/.test(c.join(' '))).map(c => c.input);
    assert.deepEqual(moves, ['{"milestone":14}', '{"milestone":14}']);
});

test('parseArgs reads release with --version and --apply', () => {
    assert.deepEqual(parseArgs(['release', '--version', '0.6.0', '--apply']), {mode: 'release', project: null, repository: true, snapshot: null, apply: true, version: '0.6.0'});
    assert.throws(() => parseArgs(['release', '--version']), /--version/);
});

test('migrate fails only on a blocked finding', () => {
    assert.equal(exitCode('migrate', {changes: [{kind: 'items-archive'}], findings: [{level: 'note', text: 'x'}]}), 0);
    assert.equal(exitCode('migrate', {changes: [], findings: [{level: 'blocked', text: 'x'}]}), 1);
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

test('after an apply the report heads the changes as applied', () => {
    const change = {kind: 'label-delete', name: 'x', lines: ['label: delete "x"']};
    assert.match(formatReport({changes: [change], findings: [], applied: [change]}), /^Applied:\n {2}label: delete "x"/);
    assert.match(formatReport({changes: [change], findings: []}), /^Changes:\n/);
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

test('the repository migration file is valid', () => {
    const root = path.resolve(__dirname, '..');
    validateMigration(JSON.parse(fs.readFileSync(path.join(root, MIGRATION_FILE), 'utf8')));
});
