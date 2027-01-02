# Changelog

## 0.6.0

### Highlights

#### Documentation Site

Empire at War Edit has a manual: setup, a page per feature, tutorials, and a reference for every XML tag,
story event, story reward, Lua function, and diagnostic.

Manual: [Empire at War Edit](https://aet-sweaw-modding.readthedocs.io/eaw-edit/)

---

#### Unified Navigation via the Mod Browser

The Mod Browser lists localisation files and campaigns beside the game data, and replaces the Localisation
Editor and Campaign Editor views. Every kind of object opens on a page of its own, whose tiles can be moved,
resized, and hidden. One search field serves every list, and a filter can be pinned for the project.

Manual: [Mod Browser](https://aet-sweaw-modding.readthedocs.io/eaw-edit/mod-browser/)

![The Mod Browser open on a story of a campaign, with its plot files and battles on the page and in the tree](media/whats-new/0.6.0/mod-browser.png)

#### Texture Viewer and Sound Player

A texture opens in a viewer with its mip levels, its colour channels, and the colour of the texel under the
pointer. A sound opens in a player with its waveform, and an SFX event plays its samples as the game picks
them. Both open from the Mod Browser.

Manual: [Mod Browser](https://aet-sweaw-modding.readthedocs.io/eaw-edit/mod-browser/)

![The sound player open on an SFX event, with a waveform for each sample](media/whats-new/0.6.0/sound-player.png)

#### Overhauled Story Graph

An event card shows its trigger, its parameters, and its reward, each in the colour of its type. In Edit mode
a reward is linked to an event or a battle by dragging from the reward, and an edge takes a corner where it is
double-clicked. Event and reward types are listed by display names such as *Seconds Elapsed*, each with its
documentation.

Manual: [Story mode](https://aet-sweaw-modding.readthedocs.io/eaw-edit/story/)

![The story graph zoomed in on event cards with their triggers, parameters, and rewards](media/whats-new/0.6.0/story-graph.png)

#### UI/UX Overhaul

The panels share one design language: a page toolbar, one search field for every list, one table for the Mod
Browser and the localisation grids, and flyouts that open at their button. Text, icons, and focus marks are
readable in the ten default colour themes of VS Code, the two high-contrast themes included.

---

#### Unit Preview and Diagnostics

The unit preview draws cloaks, ion stun, engine glow by speed, blended animations, death clones, and wrecks as
the game does, and a turret turns by handles on the model. New diagnostics cover animation overrides, cloaks
whose model lacks their parts, built-in damage types, and the names of engine lists.

Manual: [Model preview](https://aet-sweaw-modding.readthedocs.io/eaw-edit/model-preview/)

![A unit in the unit preview with the handle of its front turret drawn](media/whats-new/0.6.0/unit-preview.png)

### Migration

| Before                                                         | Now                                                                                                                              |
|----------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------|
| The Localisation Editor view                                   | The Localisation outline of the Mod Browser                                                                                      |
| The Campaign Editor view                                       | The Story outline of the Mod Browser                                                                                             |
| A compiled `.dat` edited in the grid                           | The file converted to CSV or XML with Convert Localisation File to Another Format, the DAT built with Export Localisation to DAT |
| `aetswg-*.log` files in the project folder                     | Logs under `~/.aetswg/logs/`; the old files can be deleted                                                                       |
| `aet-eaw-edit.experimental.storyEditing`                       | Nothing; Edit mode needs no setting, and the entry can be removed                                                                |
| A program or a download address set in a workspace or a folder | The same entry in the user settings; the eight settings are named under Breaking changes                                         |

A suppression of a retired ID silences nothing and is reported by `aetswg-013-0003`:

| Before                                                                                        | Now                                                                       |
|-----------------------------------------------------------------------------------------------|---------------------------------------------------------------------------|
| `aetswg-011-0003`, `aetswg-011-0004`                                                          | `aetswg-002-0009` or `aetswg-006-0014`                                    |
| `aetswg-011-0001`, `aetswg-011-0002`                                                          | `aetswg-011-0019`                                                         |
| `aetswg-003-0074`                                                                             | `aetswg-011-0019` for `Damage_Types`, `aetswg-011-0021` for `Armor_Types` |
| `aetswg-001-0029`                                                                             | `aetswg-005-0001` for a key, `aetswg-001-0021` for an object              |
| `aetswg-001-0021` on a Lua name of the wrong type                                             | `aetswg-006-0005`                                                         |
| `aetswg-001-0001`, `aetswg-001-0008`, `aetswg-001-0011`, `aetswg-001-0013`, `aetswg-001-0023` | Nothing; the entry can be removed                                         |
| `aetswg-009-0003`, `aetswg-007-0007`                                                          | Nothing; the entry can be removed                                         |

### Breaking changes

- **Localisation Editor and Campaign Editor views removed** - the two side bar views and the localisation
  editor's own tab are gone. Open Localisation Editor opens the file under its language in the Mod Browser,
  and Open Story Graph opens the story's or battle's page, whose action opens the graph. The credits preview
  commands are offered in the Mod Browser only
  ([#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **Story editing setting removed** - the story graph's Edit mode is no longer experimental and is there
  without a setting. Simulation stays experimental: The dial shows it disabled while
  `aet-eaw-edit.experimental.storySimulator` is off
- **A compiled DAT is no longer edited** - the `.dat` files of a `"type": "DAT"` localisation project were
  rewritten on every save. A `.dat` still opens, shows its rows, and is validated. Its cells, its row actions,
  Add language, Fill language, and Save are disabled with the reason `Convert to CSV or XML to edit`
  ([#339](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/339))
- **Value types renamed** - the schema's value types `Type11`, `Type24`, `Type25`, `Type26`, `Type35` to
  `Type38`, `Type46`, `Type49`, `Type51`, and `HardwareUInt` are now `NormalizedDouble`, `StringList`,
  `IntVector`, `HexUIntList`, `WeatherSfxEventLoop`, `WeatherSfxEventIntermittent`, `SfxEventPerWeatherMap`,
  `AmbientSfxEventIntermittent`, `QuadraticCurve`, `FloatPairList`, `Ignored`, and `Double`. A schema file
  naming an old type no longer loads
  ([#527](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/527))
- **Schema 3.0.0** - the server reads schema 3.x only. The hardcoded sets are enums, and the `hardcodedSet`
  reference kind is gone ([#503](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/503))
- **`.tga` hardpoint reticles** - a hardpoint reticle replaced by a `.tga` is no longer drawn in the preview.
  The game opens only the `.dds` of a reticle's name
  ([#420](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/420))
- **No bloom without shader sources** - the preview's bloom takes its values from the game's own effect.
  Without the `.fx` sources it is off, and its checkbox is disabled with the reason
  ([#418](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/418))
- **Programs and download addresses are set per machine** - `aet-eaw-edit.lsp.executable`,
  `aet-eaw-edit.lua.analyzerPath`, `aet-eaw-edit.lsp.devMode.enabled`, `aet-eaw-edit.lsp.devMode.projectPath`,
  `aet-eaw-edit.tools.aloViewerExecutable`, `aet-eaw-edit.tools.particleEditorExecutable`,
  `aet-eaw-edit.lsp.schema.url`, and `aet-eaw-edit.lsp.source.baseline.url` are read from the user settings
  only. A value in a workspace's or a folder's settings is ignored, so a downloaded mod cannot name the
  program the extension starts
- **Three commands renamed** - `EaWEdit: Restart LSP Server` is `EaWEdit: Restart`,
  `EaWEdit: Force LSP Startup` is `EaWEdit: Force Start`, and
  `EaWEdit: Initialise Localisation Project from Baseline` is
  `EaWEdit: Initialise Localisation Project from the Game's Texts`. The status bar, the notifications, and the
  output channel *EaWEdit Trace* name the product EaWEdit, and a message that EaWEdit is not running names
  the command that starts it

### Features

- **A page per kind of game object** - planets, upgrades, teams and squadrons, units, and every other game
  object open on a page of their own in the Mod Browser. A unit's page shows its hardpoints, abilities,
  models, and SFX events, and a fighter or an infantry unit counts as a unit through the squadron or company
  that lists it. A tile with nothing to show stays in place and gives the reason
  ([#347](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/347))
- **Arrange the tiles of a page** - Arrange tiles at the end of the breadcrumb bar lets the tiles of a preview
  page be moved, resized, hidden, and added back, on 1 to 12 columns. The layout is kept per kind of page, for
  every project, in `~/.aetswg/settings/user.state.json`, and Reset to default deletes it. A tile that a later
  release adds is reported in the header and offered under Add tile
  ([#347](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/347))
- **Localisation and Story outlines in the Mod Browser** - the Mod Browser has two more outlines, Localisation
  and Story, and Story opens the Campaign list of Game Data. Localisation lists the text and credits files of
  each language, the project's own before those of its dependencies, and a file opens as the translation grid
  or the credits editor in the browser's own tab. A text file opened under a language shows that language's
  column, and Open file shows every language
  ([#383](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/383),
  [#384](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/384),
  [#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **Campaigns in the Mod Browser** - the Campaign list is grouped by campaign set. A campaign lists its
  stories and its map with planets and trade routes, a story its plot files, its battles in play order, its
  Lua scripts, and its flags, notifications, and AI triggers, and a plot file its events. An entry has the
  same pages wherever in the tree it is reached, and story events, flags, notifications, and AI triggers are
  listed per story, no longer as lists of Game Data
  ([#497](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/497))
- **Open a story graph from the Mod Browser** - a story and a battle open as a preview page with their plot
  files and, for a story, its battles. The action Open story graph opens the graph on that story or battle
  ([#385](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/385))
- **Texture pages in the Mod Browser** - a DDS, TGA, or PNG texture, loose or packed in the game's archives,
  opens on a page with its picture, dimensions, format, mip levels, and alpha channel. A unit's button that is
  packed in the command bar's mega texture, such as `i_button_a_wing.tga`, opens as the icon the mega texture
  holds ([#498](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/498))
- **Texture viewer** - `EaWEdit: View Texture` opens a texture in a panel of its own, with every mip level,
  the red, green, blue, and alpha channels switched on and off, a checkered, black, or white background, and
  the picture tiled two by two. The view zooms with the wheel and pans by dragging, and the texel under the
  pointer shows its position, colour, and alpha. In the Mod Browser it is the first action of a texture
  ([#498](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/498))
- **Sound player** - a WAV or MP3 file, loose or packed in the game's archives, opens on a page with its
  waveform, length, sample rate, channels, encoding, and file size. `EaWEdit: Play Sound` opens the sound
  player, with a waveform, a time ruler, and a zoom for each sound, and a volume slider. In the Mod Browser it
  is the first action of a sound and of an SFX event
  ([#499](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/499))
- **SFX events in the sound player** - an SFX event is read with its `Use_Preset` applied and plays as the
  game picks its samples: one pre sample, one sample, and one post sample, at random or, with
  `Play_Sequentially`, in order. Show Effective Object shows the event with its preset applied, and the text
  of a localised event's `Text_ID` is shown under each sample. The game's own SFX events do not play, because
  the baseline holds only their names
  ([#499](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/499))
- **Usage of an animation in the Mod Browser** - an animation lists the objects that play it: those whose
  model has it, and those that borrow it through `Land_Model_Anim_Override_Name` or
  `Space_Model_Anim_Override_Name`. An object is listed only where the game loads the animation for it. An
  animation the game never opens, because its name holds none of the game's animation types or its take
  follows a missing one, is reported under Problems
  ([#293](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/293))
- **Affiliation in the Mod Browser** - the Game Objects list has an Affiliation column with the factions of
  each object's `Affiliation`, and the search field has an Affiliation filter. A variant without an
  affiliation of its own shows its base's
  ([#286](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/286))
- **One search field for every list** - the Mod Browser's lists, the translation and credits grids, the story
  graph's events and palette, the simulation trace, the model tree, and the hardpoint list share one search
  field. It reads a pattern as plain text, with wildcards, or as a regular expression, and holds the list's
  filters, such as Origin or Branch, as buttons with a clear button each. In the Mod Browser a column filter
  narrows the loaded rows without loading the list again, and the footer counts the rows shown, loaded, and
  listed ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222),
  [#387](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/387))
- **Pinned search filters** - each filter of a search field can pin its choice for the project, for example
  the mod's own origin without the game. A list, graph, or file without a choice of its own starts with the
  pin, in this session and the next, and Unpin clears it. The pins are kept in
  `.aetswg/settings/view.state.json`
  ([#381](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/381))
- **Load all in the Mod Browser's lists** - a button next to Load more loads the rest of a list. The setting
  `aet-eaw-edit.editors.modBrowserMaxRows` is the number of rows a list opens with and Load more adds, 5000 by
  default. Left empty, every list loads whole
  ([#378](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/378))
- **Values copied from a row's menu** - the context menu of a row in a list of the Mod Browser copies the cell
  it was opened on and the row. The geometry tables of the model inspector copy a cell, a row, or the whole
  table, each number as the file has it, and a row of the model tree its name or the names of the selection
- **Select All in the model tree** - the command `EaWEdit: Select All in Model Tree` selects every row the
  tree lists, in a preview and in the editor of a model file. Its default key is the editor's key for Select
  All, and Keyboard Shortcuts changes it. A field that is being typed into keeps the command for its own text
- **Effect groups as a tree** - the Effect groups section of the model preview lists a group as a row that
  folds open to its effects. The group's eye switches all of them and its count reads how many play. An
  effect's row has two lines, its name and the bone it is on, and the eye, the selection and the details of
  its row in the model tree
- **Search in the effect groups** - the Effect groups section has the search of the other lists. A pattern
  lists the groups it finds an effect of, unfolded to those effects: by the effect's name, by its bone, or
  by the group's label for all of that group
- **Effect groups by kind** - an effect that belongs to no family is grouped by what it is: death, explosions,
  fire, electrical damage, smoke, steam, dust, debris, damage or lights. Such effects were grouped by a word
  of their file name, which gave groups such as `P atat` and split one kind over several. An effect of no
  kind is in no group
- **Rename a campaign set** - the context menu of a `Campaign_Set` in the Mod Browser's campaign list renames
  the set in every campaign of the project that names it, as one undo step. A dependency's campaigns keep
  their name ([#181](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/181),
  [#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **Localisation file actions in the Mod Browser** - the context menu of a localisation file opens it as text,
  exports it to DAT, and converts it to another format. The Text and Credits lists offer New localisation
  project and Set localisation project format. Open Localisation File as Text and Export Localisation to DAT
  ask for the file when they are run from the command palette
  ([#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **One toolbar on every editor page** - the story graph, the localisation and credits editors, the model
  preview, and the encyclopedia preview have one toolbar across the top, with Save first and the validation
  state last. Discard, next to Save in the story graph and the localisation and credits editors, drops every
  staged change and asks first; the setting `aet-eaw-edit.editors.confirmDiscard` turns the question back on.
  The header of a side panel folds away with the chevron in its corner
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Localisation and credits editors on the shared table and toolbar** - Add language, Fill language, Convert,
  and Export DAT are buttons of the page toolbar. The translation grid is the table of the Mod Browser's lists
  and has no side panel, and the credits crawl played full screen covers the whole tab
  ([#384](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/384))
- **Flyouts point at their button** - a flyout in the model preview and the story graph has a pointer that
  ends at the button that opened it
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Zoom in percent** - the encyclopedia card's zoom is a slider that shows its size in percent, and the story
  graph zooms with the wheel about the middle of the view
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Panels readable in every default theme** - in the ten default colour themes of VS Code, the two
  high-contrast themes included, every text in the extension's panels has a contrast of at least 4.5:1, and
  every icon and focus mark of at least 3:1. A selected or hovered row draws its content in a colour that
  reads on that row, and whatever is switched on has a border
  ([#488](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/488))
- **One icon per type** - every type of game data, asset, and script folder has one icon wherever it is
  drawn: its list in the Mod Browser, a relation that holds it, the previews, and the story graph. Game
  objects, factions, particle systems, hero clashes, weather, and dynamic tracks are glyphs of the
  extension's own icon font. An entry right under its list draws no icon, since the list's covers it
- **Story event cards** - an event card opens with a header in the colour of its trigger, with the trigger's
  icon and type above the event's name. The trigger's parameters follow, then the reward as a row in its own
  colour with its icon, its name, and its remove button. Every reward type has an icon
  ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **Edges, waypoints, and linking by dragging** - edges run square-cornered and leave and enter a card at dots
  on its header and on its reward. In Edit mode a double-click on an edge adds a corner that can be dragged,
  saved per edge in `.aetswg/story-layout.json`. A wire dragged from a reward's dot highlights the events and
  battles the reward can reach and sets the reward's parameter when it is dropped on one; dropped on empty
  canvas, it opens a list of new and existing targets
  ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **Story graph canvas** - a thread or a chapter is a tinted region titled in its colour, and the canvas has a
  dotted grid that can be turned off. Between 12% and 32% zoom an event is drawn as an outline with its header
  and reward, and below 12% as a block in the trigger's colour, as on the minimap. The minimap fills the
  bottom of the side panel, with the lanes, the grid, zoom, fit, and arrange as buttons on it
  ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **Display names and documentation for story types** - the story graph's palette names an event or reward
  type in words, such as *Seconds Elapsed* for `STORY_ELAPSED`, and its search finds a type by either name.
  The setting `aet-eaw-edit.editors.storyTypeNames` switches to the technical names. An info button on each
  type opens its documentation, and is red on a type the engine does not run and yellow on an unverified one
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Play order of battles on the campaign graph** - a battle on the galactic story graph shows its place in
  the order of play, such as `Battle 2 of 9`. The automatic layout puts the battles in that order on the first
  open of a campaign and on Arrange
  ([#180](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/180))
- **Model files shown as they are** - a model file opened on its own shows every part the file marks visible,
  runs every effect the file leaves on, and stands in the file's pose until an animation plays. The game's
  rules for hardpoints, abilities, and cloaks apply only in the unit preview, which opens a game object from
  its XML ([#452](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/452))
- **Map environments in the unit preview** - a land unit can be shown on the model of each map environment its
  `Land_Terrain_Model_Mapping` names. The choice resets when the preview opens
  ([#294](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/294))
- **Speed, ion stun, and disabled engines in the unit preview** - a speed slider draws the engine effects as
  bright as the game does at that speed, from a fifth at rest to full at `Max_Speed`. Engines disabled
  flickers them as a hit that disables engines does, and Ion stun shows the unit's `pi` effects. The slider
  and Engines disabled need the `SIMPLE_SPACE_LOCOMOTOR` behaviour, and Ion stun needs `ION_STUN_EFFECT`
- **Turret handles in every mode** - pointing at a turret in the model preview shows its yaw and pitch handles
  in the Model, Animation, and Gameplay modes, for every turret that turns. The handles work while an
  animation plays. The yaw handle is green and the pitch handle red, the colours of the axes they turn about
  ([#437](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/437))
- **Reset all turrets** - one button in the model preview puts every turned turret back into its authored pose
  and shows how many are turned ([#438](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/438))
- **Damage state and detail level as lists** - the two sliders of the model preview are buttons that open a
  list. The list names the health range of each damage state, and the meshes and triangles of each detail
  level
- **Scene reset, Destroy all, and Repair all** - Scene reset, next to the mode switch of the model preview,
  puts the subject back as it loaded, without loading it again. The camera, the overlays, and the mode stay as
  set. In the Gameplay mode, Destroy all hardpoints and Repair all hardpoints moved there from the title of
  the Hardpoints section ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Update a camera preset** - the Update button of a camera preset in the model preview saves the current
  camera position and angle to it. The preset keeps its name and its bindings
  ([#501](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/501))
- **Another model's animations in the preview** - the Animations section of the model preview names the
  animation set in use: the model's own, or the one an object's `Land_Model_Anim_Override_Name` or
  `Space_Model_Anim_Override_Name` gives it. Its list offers every other model that has animations, and a set
  picked there is marked as not the one the game plays
  ([#164](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/164))
- **Player for particle files** - a particle file has play, pause, stop, restart, and a speed slider for its
  particle systems. Stop lets the particles in the air finish
  ([#289](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/289))
- **Engine lists completed and checked by name** - the behaviour modules, ability types, and ability classes
  are enums of the schema. Every tag that names members of an engine list gets completion narrowed to the
  tag's group, and each name is checked on its own. `Render_Mode`, `Terrain`, a hardpoint's `Type`,
  `Activation_Style`, and the random story lists gain both
  ([#503](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/503))
- **Diagnostics for a cloak without its parts** - the game decides by part names what a stealth or Force cloak
  hides. `CrossTag33` (`aetswg-007-0033`) reports a model without a `BASEMESH` part, which hides nothing, and
  `CrossTag34` (`aetswg-007-0034`) one without a `STEALTH` part, which shows no shell: a warning when the
  cloak's colour also leaves the look unchanged, information otherwise. `CrossTag35` (`aetswg-007-0035`) notes
  on a hardpoint that a Force cloak leaves its attached model drawn, and `CrossTag36` (`aetswg-007-0036`)
  lists the visible parts and effects whose names contain neither, which stay drawn while the unit is cloaked
  ([#449](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/449))
- **Diagnostic for ion stun effects that are never hidden** - a type without the `ION_STUN_EFFECT` behaviour
  draws the `pi` effects of its model from the start, and the game never hides them. `CrossTag37`
  (`aetswg-007-0037`, information) names those effects on the type's behaviour list
- **Go to Definition on a texture reference** - Go to Definition on the name in a texture tag, or on a texture
  item of a tuple, opens the file the game opens for the name, from the project, a dependency, or a game
  folder. A texture that exists only in an archive opens nothing
  ([#420](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/420))
- **Go to Definition on a model reference** - Go to Definition on the name in a model tag, or on a model item
  of a tuple such as `Land_Terrain_Model_Mapping`, opens the model in the model preview, a name written
  without an extension included. A model that exists only in an archive opens nothing
  ([#185](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/185))
- **Hover descriptions for every `.pgproj` key** - the directory lists, the project references, the modinfo
  fields, and their array entries show a description on hover. `_typeVersion` names the current format,
  `aetswg-1.1.0`, and the format a file without it is read as, `aetswg-1.0.0`
  ([#463](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/463))
- **Default levels and a list of the diagnostic rules** - each diagnostic ID declares the level it is reported
  at, and each of the 16 groups has a one-line description; no reported level changes. A finding of the Lua
  analyzer is reported at the level its ID declares. The server executable run with `--list-rules` writes
  every rule as JSON to standard output: its ID, name, descriptions, default level, whether it is retired, and
  its group ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Server logs outside the project** - the server writes its log under `~/.aetswg/logs/`, in a folder per
  workspace with one file per project and day, and `Copy Bug Report Info` names the folder. A log file is
  removed after 14 days, and a workspace's folder after 30 days without a write. The advanced setting
  `aet-eaw-edit.lsp.debug.fileLogLevel` makes a release build of the server write the file too, and every log
  writes the home directory as `~`
  ([#461](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/461))
- **Versioned objects in saved files** - an object in a file under `.aetswg/` or in a `.pgproj` can have its
  own `_type` and `_typeVersion`, and is brought forward by the steps of its own type. A file at a version
  without a step of its own loads unchanged. A file with an object from a newer version of the extension, or
  of an unknown type, is neither read nor written, and a `.pgproj` with one is reported as needing a newer
  version ([#504](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/504))
- **Panel state in files** - the width of each side panel, the model preview's room, the encyclopedia's
  screen, and the story simulator's speed, auto-resume, and view filters are kept in
  `~/.aetswg/settings/user.state.json`, for every project and window. The placement of the localisation
  dialogs and the model preview's weapon bench and faction are kept per project in
  `.aetswg/local/view.state.json`, which the generated `.aetswg/.gitignore` excludes. Values stored by an
  earlier version are carried over on the first start
  ([#505](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/505))
- **Add a missing `require`** - a global used from a library the script does not require offers Add require,
  which writes the `require` after the script's last one. The name is the spelling the project's scripts
  already require the file by, since the game loads a file once per spelling
  ([#556](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/556))

### Fixes

- **Context menu losing its items in the Mod Browser** - a change of the index while a context menu was open
  or opening, such as the one Export to DAT causes, removed the entry's own actions from it. The menu keeps
  its items
  ([#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **Fixed `F12` in the Mod Browser** - the Mod Browser handled `F12` itself, whatever the editor's keys were
  set to, and Keyboard Shortcuts did not list it. Going to the definition of the selected row is the command
  `EaWEdit: Go to Definition in Mod Browser`, with `F12` as its default key
- **Slow Mod Browser on a large mod** - with a list of thousands of rows open, every click in the tree or the
  list lagged while both drew each of those rows again. The tree and the list draw only the rows in view
- **Mod Browser page waiting for its problems** - an entry's page opened only once every problem in its
  definition's file had been checked. The page opens without them, and its Problems tile fills after it
- **Problem links at the start of the line** - a problem in a Mod Browser page's Problems tile was placed at
  column 1, and its link opened the file at the start of the line. Each problem names its own column, and its
  link opens the file there
- **A referenced project's file checked in the project that opens it** - with several projects open, a file of a
  referenced project opened from another project's Mod Browser, panels or Go to Definition was checked as the
  referenced project on its own, with errors for names only the other project defines. It opens as that
  project's read-only view, named "<project> - <file>", and is checked in that project
- **Blurred story graph cards** - zoomed in, a card's text was a stretched picture of the card drawn at
  another zoom. The cards are drawn again at the zoom the view settles at
  ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **`require` resolved as the game resolves it** - the name is looked for in the game folder and the eleven
  script directories the game searches, `Data/Scripts/Library` first, as `.lua` or `.lc`. A project script in
  another folder was found by its file name alone and is now reported as missing unless the `require` spells
  out its path. Go to Definition, hover, and completion follow the same rule, and completion offers the name
  that loads each script, such as `my-library/Helpers`
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Quick fix splitting a multi-line declaration** - Move local inside function moved only the first line of a
  declaration, which broke a local table written over several lines. It is offered for a one-line declaration
  only; elsewhere the `---@upvalue-ok` mark remains
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **A used `require` reported as unused** - a `require` counted as used only when the script called a function
  of the file. A table or a value the file assigns counts as well
- **Model names without an extension** - a model tag is resolved as the game loads it: the name as written,
  then its stem with `.alo` appended, so `NI_EWOK` loads `NI_EWOK.alo`. Such names were reported as missing.
  The model checks, hover, the preview, and the Mod Browser follow the same rule
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Asset lists checked name by name** - the file type check read a list as one name, so a list ending in a
  comma, such as `Quickmatch_Map_Exclusion_List`, was reported as no map, and only the last name was checked.
  Each name gets its own finding, and the `NOT_USED` placeholder of a list is not a name
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Animation overrides checked as animations** - `Land_Model_Anim_Override_Name` and
  `Space_Model_Anim_Override_Name` were checked as a model to load, so `NI_GMale_Urban_A` was reported as no
  `.alo`. The game loads `<name>_<TYPE>_<NN>.ala` from the folder of the object's own model, for each of its
  119 animation types, and never the model the name stands for. The override is checked against those files
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **`Alternate_Icon_Prefix`, `Tech_Level_Icon_Name`, and `Demo_Attract_Maps` not checked as files** - the
  first two hold the start of icon names, such as `u_`, and the third a `.rec` recording. Each was reported as
  a missing texture or a map of the wrong type
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Letter case of tag names** - the game reads a tag in any letter case, except `Active_Plot` in a plot
  manifest, which needs the exact spelling. A mis-cased `Suspended_Plot` is no longer reported, because every
  element of a manifest other than `Active_Plot` and `Lua_Script` loads a suspended plot. Completion proposes
  the `DynamicTrackFX` tags in title case, such as `Texture_Name`
  ([#458](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/458))
- **Project order in a workspace** - in a workspace whose first folder holds the others, the projects were
  listed in path order, so the main project could land between two of its mods. A project belongs to the
  deepest folder that holds it, and the Mod Browser and the start order of the servers follow the window's
  folder order ([#486](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/486))
- **32-bit DDS without an alpha channel** - a DDS whose fourth byte is padding did not load in the model
  preview. It loads there and in the Mod Browser, fully opaque
  ([#498](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/498))
- **Button missing from a mod's own mega texture** - a project's own command bar mega texture replaces the
  game's, but a reference to a button it lacks passed the check on the game's name. It now warns. Every asset
  lookup, in the XML checks, hover, completion, the previews, and the Mod Browser, follows one set of rules
  ([#498](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/498))
- **Loaded rows lost on a new search** - a changed pattern, filter, or sort, and a refresh, reset a Mod
  Browser list to the row count of the setting and dropped the rows Load more had added. The list loads as
  many rows as it had ([#379](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/379))
- **Narrow highlight in menus** - the highlight of an item in the Mod Browser's context menu was as wide as
  its text, and the story graph's path menu left a margin. A row is highlighted from edge to edge
  ([#387](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/387))
- **Mod Browser icons in one colour** - the icons of Game Data and Schema were orange and the others plain. All
  six are glyphs of the extension's own icon font, drawn in the theme's icon colour, and the view lists Game
  Data, Story, Scripts, Assets, Localisation, and Schema in this order
- **Project file offer gone after ten seconds** - a mod opened without a project file was offered one in a
  notification that left the screen after about ten seconds, and nothing else led to it. The status bar item
  reads No project file for as long as that is so and offers again when pressed, and the command Create
  Project File from Folder writes the file
- **Dock header folded for good** - in the model preview and the story graph, a dock header folded once opened
  folded from then on, even after it was opened again. It opens the way it was left
- **Mod Browser folding on an index change** - a change of the index, such as opening a file from the browser,
  folded the tree and left an open preview on `Loading...`. The tree keeps its rows, and the open previews
  reload in place
- **Plot manifests listed as Lua scripts** - a campaign listed the files of its `*_Story_Name` tags under Lua
  Script, and its `Campaign_Set` among its referenced objects. A plot manifest is listed as the story of its
  faction, and a campaign set is not an object
- **Opens with always binding the newest camera preset** - with more than one camera preset, the buttons under
  Opens with bound the newest. A list next to the buttons picks the preset to bind
  ([#500](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/500))
- **White list fields in dark themes** - a field that searches its own list of options, such as the
  encyclopedia preview's Screen field, was drawn white in a dark theme. It uses the theme's input colours
- **Mode and animation lost on a refresh of the unit preview** - a refresh, after a saved edit or a change of
  the map environment, put the preview back into the Model mode and stopped the animation while the panel
  still named it as playing. The mode stays, and the animation continues on the new model
  ([#294](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/294))
- **Rest pose as a card** - the rest pose in the animation list was a row half as high as the animation cards.
  It is a card of the same shape ([#294](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/294))
- **Error on Lua keyword completions** - in a script that defines a state handler, a task force, or an
  override of a game function, focusing a keyword such as `local` in the completion list failed with
  `Request completionItem/resolve failed`. The item resolves like any other
  ([#489](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/489))
- **Completion not opening on trigger characters** - on about half of the server's starts, typing `.`, `:`, or
  a quote in a Lua script opened no completion list; on the other half, typing `<` or `>` in an XML file
  opened none. Every start registers the trigger characters of both languages
  ([#489](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/489))
- **Game directory set to the `Data` folder** - `aet-eaw-edit.lsp.source.baseGameDirectory` and
  `expansionDirectory` need the folder that holds the game's `Data`. Set to `Data` itself, no archive was
  found and the game's models did not load, without a message. A warning now names the folder above, and
  reports a directory without a `Data` folder
  ([#393](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/393))
- **Flyouts opening in a fixed corner** - the flyouts of the model preview and the story graph opened in a
  fixed corner, and the abilities flyout overlapped the command bar. A flyout opens centred on its button and
  follows it when the panel is resized
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Projectile search overflowing the weapon settings** - the search field in the model preview's weapon
  settings ran past the flyout's right edge
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Rename of a `Campaign_Set` or `Overlap_Test` value changing a dependency** - renaming the value in a
  project that extends another rewrote the members in the referenced project's files too. Only the members of
  the project itself are rewritten
  ([#181](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/181))
- **Rename writing into a comment** - a comment in a list of names, such as `<!--Old_Cruiser,-->`, moved the
  place of every name after it. Rename changed the comment instead of the name, and Go to Definition, hover, and
  the underline of a problem landed beside the name. A name is found where it is written
- **Rename leaving the definition behind** - an object whose definition writes `name=` in lower case, puts
  spaces around the `=` or inside the quotes, or puts the name on a line of its own kept its old name while
  every reference changed. A rename now changes every place or none, and says which line stopped it
- **Numbers in the format of a Windows set to another language** - on a German Windows the preview read a
  damage threshold of `0.66` as 66 and dropped the damage table, on a Swedish Windows a suggested fix wrote
  its minus sign as a character the game cannot read, and on a Thai Windows the bug report dated the
  baseline in the Buddhist era. Numbers are read and written in the game's format on every machine
- **`2.0f` and `Yes` ignored** - a value such as `2.0f` passed the number check and was then skipped by the
  preview, the encyclopedia card, five checks and the story simulator, and `Yes` or `No` in an
  encyclopedia layout switch was ignored. Every reader takes a number and a switch as the game does
- **Story simulator flag rewards** - a `SET_FLAG` or `INCREMENT_FLAG` amount written `5.0` wrote 1, and
  the values offered for a battle read a list of flags as one flag. The run and the offered values read a
  reward the same way
- **A file under another spelling of its path** - a story file opened as `Story_A.xml` while its plot list
  names `story_a.xml` showed no story problems, a story edit that reached one file under both spellings
  wrote it twice and lost one change, and a text folder set in another spelling missed changes to its
  files. A path names one file whatever the case of its letters, as in the game
- **Problems of a deleted file** - a file deleted after a workspace validation kept its problems in the
  Problems view until a restart. They go when the file leaves the project
- **Model checks after a model changed on disk** - bone, part and texture checks kept answering for the
  old file until the project was loaded again. A changed model is read again on its own
- **A deleted enum source file** - deleting a file a list of values comes from, such as a mod's
  `gameconstants.xml`, kept its values until the project was loaded again. They now go with the file
- **A cache shared through version control** - the generated `.aetswg/.gitignore` said to remove a line to
  share that cache, and the next save wrote the line back. A line with `#` in front of it now stays so, and
  a file written by an older version gets the header that says so
- **`gameconstants.xml` changed on disk** - a change made outside the editor, such as a checkout, reached
  the lists of values the file defines but not its other values, such as the encyclopedia offsets, until
  the project was loaded again. Every value of the file now follows the change
- **Lua names in another case** - Lua keeps `foo` and `Foo` apart. Renaming one renamed the other too, a
  local or global `foo` hid a missing `require` for `Foo`, and the captured-local check mixed the two. A
  name in a script is now compared with its case
- **A story event that writes a tag twice** - the checks took the first `Event_Type` and every reader the
  first reward param, where the game keeps the last, and an event param written twice kept only its first
  names, where the game adds both. Every reader now takes what the game keeps, and an empty or `TBD`
  value, an empty `Prereq` included, changes nothing
- **A localisation format the tool does not know** - a project declaring one had its `.csv` files listed
  under that name and read by nothing, and an import from one registered those files or wrote an empty
  file. Nothing of such a project is listed now, and the import refuses the format and names the ones it
  takes
- **A localisation file written while it opens** - the editor took its rows and the check its next save is
  held to from two reads of the file, so a write between the two let a save pass over text the editor
  never showed. Both now come from one read
- **A schema release cached by an older version** - when no schema release this version reads could be
  found, the server took the release cached by an earlier one, refused it and turned XML support off. It
  reads the schema's default branch instead
- **The localisation grid's Columns flyout** - it stayed where it was while the table's rows scrolled
  away under it. Scrolling the rows now closes it, as a press outside it or Escape does
- **A picture or a sound that never arrives** - a Mod Browser tile whose texture or sound the host did
  not send waited for ever. It now shows `No answer in time` once the wait is over
- **Lists of problems** - the story graph drew an information finding as a warning, in its list, on its
  node and at its parameter. Every list of problems now reads as the Problems view does - the level's mark,
  the message, then `source(code)` and the place, under its file, with its filter and its row menu - and
  the cell, field, node or hardpoint a finding is about is squiggled in its level's colour
- **A part of a page that fails** - one failure anywhere took the whole page down: a tile that could not
  be drawn left a blank tab. A tile, a dock section, a story node or a list of problems that fails now
  shows the error in its own place, with Reload, and the page around it stays; the error goes to the log
- **Restarts, stops and late answers** - every server restart left sixteen file watchers running, a declined
  project migration stopped the server without the kill that ends one that will not stop, and a stop
  during the loading after the workspace scan was overwritten. The model preview, the story graph and the
  encyclopedia also showed an older answer that arrived after a newer one; they now show the latest
- **Localisation formats and error messages** - the lists that offer a localisation format described the
  formats in two ways, and seven error messages read `EaWEdit: could not ...`. Every list describes a
  format alike, and the messages start with a capital
- **Fill in a language from the game wrote over translations** - the fill took the game's text for every
  key of the file, though its dialog said the language's existing text was kept, and a Save wrote the
  loss. It fills only empty cells, and a fill that fills nothing says whether the language has no empty
  cells or the source has no text for them
- **A check that failed read as no problems** - when the check of the localisation editor or the story
  graph could not run, its tag turned green over an empty list. The tag stays unchecked and marked, and
  the list says why the check failed, with Try again
- **A dependency's translations lost on export** - a mod's exported DAT files, and the text the
  localisation editor compares a file with and fills it from, held a dependency's text in the configured
  language only: a German DAT lost every German line a translated dependency carries. Both read the
  dependency's files in every language
- **Disabled controls without a reason** - the preview's blast fall-off and its tiers, its list of
  projectiles to fill from and the heat debug view were disabled without saying why, and the fill dialog
  left out a source it could not use. Each now says why, and the fill dialog lists every source it has
- **The preview's reset kept the camera preset** - putting the backdrop, lights, wind and draw distance back
  to their defaults put back every value of the room except the camera preset, which stayed on the last one
  picked. The room is now restored, reset and saved as one
- **The encyclopedia card ignored a mod's positions** - a mod that moves the cost, the portrait or the class
  line in GameConstants, or justifies a row of the card another way, got the base game's places on the card.
  The card follows them, and the cost sits at its own offset on the shipped card too
- **`require` of a script the game ships** - a mod that requires `PGStateMachine` without a copy of its own
  got `Cannot find module 'PGStateMachine'`, because the check looked only at Lua files on disk. A module
  resolves when the game ships a script of that name in a directory it searches, known from the baseline or
  from the archives of a game install
  ([#470](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/470))
- **False note that a unit has no visible mesh** - the Star Destroyer opened with
  `This model has no visible mesh at the current damage and detail level`, because the preview judged the unit
  before its hull had arrived. The mesh and triangle counts in the header no longer include the effects that
  are playing
- **Wrecks drifting the wrong way** - a hardpoint's wreck moved by its `Debris_Movement_Vector` in the model's
  axes, so a Star Destroyer's weapon wrecks slid across the hull, and its pitch and yaw were swapped. The unit
  preview now applies the vector in world axes and `Debris_Facing_Rotate_Vector` as roll, pitch, and yaw, as
  the game does
- **Parts shown that the game hides** - the preview used the first rule that applied to a part, so a playing
  animation showed meshes the model file hides and parts of another damage or detail level. A part is drawn
  only when its bone's track in the animation, its state, the damage level, and the detail level all show it,
  and its tooltip names what hides it
  ([#443](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/443))
- **Parts below a hardpoint's damage bone** - a hardpoint's `Damage_Particles` bone hid only the effects one
  level below it. Every part on that bone or below it is hidden while the hardpoint is intact and shown once
  it is destroyed ([#444](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/444))
- **Parts below a destroyed engine hardpoint** - the preview hid only the effects one level below a
  hardpoint's `Engine_Particles` bone. Once the hardpoint is destroyed, every part on that bone or below it is
  hidden, unless the hardpoint sets `Engine_Death_Hide_Engine_Particles` to no
  ([#443](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/443))
- **Animations hiding the parts of child bones** - an animation that hid a bone also hid every part on the
  bones below it, so a station breaking up lost pieces the game keeps. An animation's track decides only the
  parts on its own bone, and a bone without a track is shown whatever its parent does
  ([#445](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/445))
- **Animation tracks bound by position** - the preview bound each track of an animation to the bone index the
  file stores. The game binds tracks by position, the first track to the first bone after the root, and the
  preview does the same ([#445](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/445))
- **Hidden bones ignored without an animation** - the preview ignored a bone's own visible flag, so a model
  opened on its own drew parts the game hides in its base pose, such as an X-wing's second engine glow. With
  no animation playing, the parts on such a bone are hidden
  ([#446](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/446))
- **Wrong final frame of an animation** - an animation that doesn't loop stopped one frame later than in the
  game, so parts such as an X-wing's engine glow were shown or hidden wrongly. The preview now stops on the
  same frame as the game ([#447](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/447))
- **Attack animations as overlays, and blended animations** - a unit whose type sets
  `Attack_Animation_Is_Overlay`, such as the AT-ST, dropped its idle or walk animation for the attack. The
  attack plays over the running animation, at three times its speed. Switching animations in the unit preview
  blends over the game's blend times, such as `MoveBlendTime` and `IdleWalkBlendTime`
  ([#445](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/445),
  [#447](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/447))
- **Blast ability without its build-up** - the Peacebringer's blast did nothing in the preview, and the
  model's `buildup` and `charged` parts stayed hidden. The ability shows the `buildup` parts for the
  `Charge_Up_Seconds` of its `Blast_Ability`, then the `charged` parts
  ([#443](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/443))
- **Ability keys that started nothing or the wrong clip** - in the unit preview an ability that names an
  effect or a bone had a live key that showed nothing, and every ability of a unit was bound to the first
  clip of the model with `_deploy` in its name. A key starts what the game shows on the unit: the effect of
  a lure or replenished wingmen, the clips of a troop deployment with the troop drop once for each drop, and
  a self-destruct's countdown with its effect, its clip and the model turning red, then its blast and the
  unit's death. An ability that shows nothing on the unit, as concentrate fire with its effect on the
  target, has a disabled key that says so
- **Death clones disappearing at once** - a death clone disappeared when its animation ended. It holds its
  last frame for `Death_Persistence_Duration`, then goes with its `Death_Explosions_End` or fades over
  `Death_Fade_Time` ([#443](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/443))
- **Effects held back in the unit preview** - the unit preview showed only the effects that looked like an
  engine. A unit opens with every effect the model file marks visible, except those the game hides at
  creation, whose names start with `pte`, `pptw`, or `prs`. Abilities and power modes switch effects by the
  start of their name, as turbo swaps `pe` for `pte`
  ([#448](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/448))
- **Stealth and Force cloak** - a cloaked unit drew only its stealth shell. Stealth hides the parts whose name
  contains `BASEMESH` and the attached hardpoint models and shows the parts whose name contains `STEALTH`, and
  a Force cloak leaves the attached models drawn. The unit tints and fades to the cloak's colour over its
  transition time ([#449](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/449))
- **Collision meshes and `_LOD` effects** - the unit preview hid a mesh that a hardpoint names in
  `Collision_Mesh`, and switched effects tagged `_LOD` by the detail level. The game does neither
  ([#450](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/450))
- **Missing damage smoke** - a hit that takes a unit's hull to or below 75% or 50% now adds its
  `Damaged_Smoke_Asset_Name` on the root bone, one smoke per hit
  ([#451](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/451))
- **One note for unread particle data** - a chunk or setting of a particle file that the game does not read is
  reported once per file, with the emitters that have it. It was one note per emitter and damage stage, worded
  as if the whole system were skipped
  ([#394](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/394))
- **Settings needing a manual restart** - a changed shader folder, game folder, string table language, schema
  or baseline source, or startup diagnostics sweep waited for a manual restart. It now restarts the server,
  and open previews reload. `Set Up Base Shader Sources` no longer reports a mod's shader folder as the base
  shader sources ([#395](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/395))
- **Shadows for models without a shadow mesh** - the game draws no shadow for a model without a shadow mesh,
  and Game rendering no longer casts one. The Stand-in shadow switch in Scene settings brings one back for an
  unfinished model ([#412](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/412))
- **Game rendering: textures, heat haze, lights, and bloom** - TGA and uncompressed DDS textures were sampled
  blocky and without mipmaps in both renderers, and are now filtered through a mip chain. In Game rendering,
  the heat haze, the sun's highlight, the fill lights, and bloom follow the game: bloom blurs in four passes
  and takes its cutoff, strength, and size from the bloom effect in the shader folder
  ([#418](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/418))
- **PNG textures, and texture names resolved as in the game** - the game loads a PNG wherever it loads a
  texture. A `.png` reference was a format error and now resolves in hover, Go to Definition, the checks, the
  preview, and the Mod Browser, with an information that recommends DDS (`Assets22`, `aetswg-004-0022`). A
  name is looked up as written, then as its stem up to the first dot with `.dds` appended, so a missing `.dds`
  is reported even when a `.tga` of its stem exists. A name found as written in the base game or a dependency
  before a mod's `.dds` of its stem is a warning that names both files (`Assets23`, `aetswg-004-0023`)
  ([#420](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/420))
- **Camera inside a particle effect** - a particle file has no meshes to frame, so the camera stood one unit
  from the emitter and `P_fire_med00.alo` opened inside its own fire. A subject without meshes is framed by
  the reach of its particle systems
  ([#431](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/431))
- **Unreadable animation files not reported** - without a game folder that holds them, a mod's copy of a
  base-game model opened without animations and without a message. The preview names the files it cannot read
  and where it reads from (`Preview24`, `aetswg-014-0024`), and `Copy Bug Report Info` shows whether each game
  folder is set, detected, or absent
  ([#465](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/465))
- **False errors for hardpoints without an attachment bone** - the preview reported every hardpoint without an
  `Attachment_Bone` (`Preview9`, `aetswg-014-0009`). A hardpoint that cannot be targeted, fires from its
  `Fire_Bone_A`, and attaches no model is no longer reported. The error remains for one that names a model,
  which the game never attaches, and for one without a fire bone, which the game places at the map origin
  ([#466](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/466))
- **Models held twice in the preview** - the preview kept every model as the bytes it arrived as and as vertex
  data, and read a model again for each part that names it. A model is read once and shared by every part that
  uses it, and a refresh after an XML edit reads nothing
  ([#442](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/442))
- **Slow or frozen preview with many effects** - destroying many hardpoints at once froze the unit preview for
  seconds, and spent particle systems kept slowing it down. A unit's explosions, smoke, wrecks, and their
  textures are loaded with the unit, a change of many steps updates the scene once, and an emitter without
  live particles is not drawn and copies nothing to the graphics card
- **Explosions held back when the unit dies** - destroying the last hardpoint kills the unit and hides its
  hull, and an explosion on a hidden hull never played and went off when the unit was repaired. An explosion
  plays at its bone and is removed when it has burnt out
- **File pose flashing when an animation starts** - with the Game renderer, a model stood in the pose of its
  file for one frame each time an animation started, such as an infantry unit with its arms out
  ([#441](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/441))
- **Parts of attached models hidden or shown by the unit's rules** - a rule that names a part, such as a
  hardpoint's `Damage_Decal`, also hid a part of the same name inside an attached model, and a hardpoint's
  death or the end of a cloak showed every part of an attached model. An attached model is hidden or shown
  whole, and its own parts are drawn as its file has them
- **Engine glow after every engine hardpoint is destroyed** - with every engine hardpoint of a unit destroyed,
  its glow stayed on. The game takes the engines offline and hides the `pe` and `pte` effects until one engine
  is back, and the unit preview does the same
- **Ion stun effects shown from the start** - a unit whose type has the `ION_STUN_EFFECT` behaviour hides its
  `pi` effects when it is created. The unit preview showed them from the start
- **Missing information for a texture named by a path** - the information that a particle system names its
  sprite sheet by a path (`Assets21`), announced in 0.5.1, appeared only with an index cached before it. It is
  reported again ([#292](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/292))
- **Turrets swinging back when an animation starts** - starting or stopping an animation reset every bone to
  the pose of the model file, so a turret turned by hand swung back and lost the rest angle its XML declares.
  The rest angle and the aim are applied on top of the file's pose
  ([#437](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/437))
- **Animation card not playing again** - a card in the Animations section still showed as playing after an
  animation that plays once had ended, and pressing it did nothing. A card pauses and resumes its animation
  while it plays, and starts it again once it has ended
  ([#440](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/440))
- **Slow opening of large models** - a model and its textures reached the preview as text inside a JSON reply,
  and the model was converted on every open and on every edit that changed the scene. They now travel as
  bytes, and a converted model is kept in the project's `.aetswg/preview/` folder, which Git ignores, until
  its model or one of its animations changes or is deleted. The project's models are converted in the
  background after the first index, and `EaWEdit: Clear Preview Cache` empties the folder
  ([#436](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/436))
- **Unit opening at the lowest detail level** - a unit whose parts arrive one by one could open at LOD 0, the
  lowest detail in the Alamo engine, and the next open in the window restored that level. The level follows
  the geometry as it arrives until one is picked by hand, and only a picked level is kept
- **Debug setting descriptions** - the descriptions of `aet-eaw-edit.lsp.debug.logLevel` and
  `aet-eaw-edit.lsp.debug.trace.server` name their output channels by title, *Alamo Engine Tools - Empire at
  War Edit* and *EaWEdit Trace*. The log level's description names the log file's own setting and folder,
  no longer a log file in the first workspace folder
  ([#462](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/462))
- **Saves that left files unsaved or could not be undone** - a save in the story graph left every changed
  thread file as an unsaved document, and a save in the localisation grid or the credits editor was written by
  the server, so it could not be undone and overwrote what the file's editor held. A save is one edit applied
  through VS Code and saved at once, so one undo takes it back, and the file keeps its encoding. A
  localisation save is refused, with the file named, when the file's editor has unsaved changes or the file
  belongs to a dependency ([#339](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/339))
- **Localisation saves rewriting the whole file** - a save of a translation XML file wrote the document anew
  and dropped its comments, its last line ending, and its own quoting and spacing. Only the edited values are
  written into the file's text, and a CSV or properties file keeps its blank lines and comments
  ([#339](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/339))
- **Story dialog scripts read as the game reads them** - a script is one stream of words split at space, tab,
  line breaks, and `]`, and a command takes the words after it as its arguments wherever they stand. A word
  that is no command drops the whole script, which the game does without a message. The commands are the
  game's 20: `MUSIC`, `ANIM`, `CLEARTEXT`, `LOADCINEMATIC`, `CLEARIMAGE`, `HIDECINEMATIC`, and `STOPMOVIE` are
  now known, and `CLEAR_TEXT`, `CLEAR_TEXTCOLOR`, `FADE_IN`, and `FADE_OUT`, which the game does not have, are
  unknown. `WAIT` counts milliseconds, and `WAIT SPEECH` is `WAIT` with the argument 0, which does not wait
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Project-wide suppressions ignored in the model preview** - the preview's problem list showed every
  finding, even one suppressed by an `aetswg-014-*` entry in `.aetswg/suppressions.json`. The scene and every
  particle system the panel loads honour the file
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Message texts** - every diagnostic, notification, and error message ends with a full stop. Texts that were
  put together from English pieces, such as the counts under the localisation grids and the model preview's
  weapon and hardpoint facts, are single texts that a translation reaches whole
  ([#530](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/530))
- **Campaign sets lost under another spelling of the project path** - the index cache kept each `Campaign_Set`
  membership under the path it was written with. Opened under a path in another letter case, or after the
  folder was moved, every campaign of the project had no set until its file was edited
- **Blank rows of a credits file missing from the exported DAT** - Export DAT left out the rows that have a
  key and no text, so the exported crawl lost its spacing. The DAT file keeps them
- **Export DAT skipping entries without a message** - an entry the DAT file cannot hold, such as one whose key
  ends in a space, was left out of the exported file. The export stops, names the entry, and writes no file
- **False errors for `Basic_AI` and `Damaged_Smoke_Asset_Name`** - `Basic_AI` reported `BasicEmpire` as an
  object that does not exist, and now has the notice that AI players are not checked yet, as
  `AI_Player_Control` has. `Damaged_Smoke_Asset_Name` was looked up among the objects, and is checked as the
  model file it names ([#141](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/141))
- **Repair of neighbouring elements without end tags** - the repair of two or more neighbouring elements
  without their end tags wrote every end tag before the parent's, so each element ended up inside the one
  before it. Each is closed where its indentation shows it ends, or before the next element of its name
  ([#543](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/543))
- **Animation, bone and armour named one way** - eleven texts of the model preview and one of its problems
  said clip where every other text says animation, the inspector said a mesh and a particle system were
  attached to a bone, and armour was spelled two ways. The playback controls and the ability rows say
  animation, a mesh's row reads Bone and a particle system's reads Anchor bone, and the damage log says
  armour
- **No problems for any file after a failure during the start** - when the handling of a file change or
  of an opened file failed while the project was still loading, the server took every later open and edit
  and checked none of them: no problems for any file, and a status that stayed at indexing until a restart.
  The failure goes to the log, and everything after it is handled
- **A project in a folder without write permission** - a project or a dependency in a folder that refuses
  writes, a read-only share for one, ended its load after indexing, and every asset, enum value and text
  key read as missing. The load goes on, and the log names the folder
- **Failures that left no line in the log** - a server settings file that could not be read became the
  defaults, an icon catalogue that could not be built became a mod without icons, and an unreadable entry
  of an archive was skipped, each without a word. Each is logged with its path
- **A start that stood still on a network without an answer** - a start waited up to 100 seconds for the
  list of releases before it used what it had, fetched the baseline again on every start, and read the
  default branch of the baseline whenever the list could not be had. The list gets 10 seconds, a release
  that was fetched before is read without a request, and a start without the list keeps the release it has
- **A project loaded twice for one change** - converting the localisation format, setting it and creating
  a localisation project each loaded the project a second time for the project file they had written,
  and a checkout could load it once for every file it created or deleted. A change loads the project
  once, and two loads never run at the same time
- **Files outside the project in Find All References** - an XML or script file saved anywhere in the
  folder, an editor's own settings file for one, was read as one of the project's, and its references
  were listed and counted until the server stopped. A saved file is read only where a start reads it
- **Problems that lagged behind a change** - two changes that reached the index at the same moment could
  leave the problems of the older state on screen until the next edit. The problems shown are those of
  the latest state
- **A file listed in a registry stayed unknown** - an XML file that was in the folder before a registry
  listed it went on defining nothing until it was edited or the server restarted, a file taken off a
  registry kept its definitions, and a project that no longer built on a library kept the library's
  files. A change to a registry or to the project file leaves what a start would read
- **Re-validate Workspace showed nothing while it ran** - the command gave no sign of running for as
  long as it took, a check that failed on one file ended it for every file after, and a file edited
  meanwhile could get the problems of its older text back. It shows its progress in the status bar,
  passes over a file that fails, and validates each file as it is when its turn comes
- **Problems that waited for the icons of the game** - while the game's icons were fetched, after a start
  or a reload, no file's problems were updated, and a reload of the project waited as well. Neither
  waits for the icons
- **Checks that ran on values they do not read** - every value of a file went through every check,
  whatever its type, so the problems of a file took longer to find than they had to. A value goes through
  the checks of its type, and the checks of a workspace take about a quarter less time
- **A schema download that could write outside its folder** - a schema's list of files could name a file
  anywhere on the disk, a download that did not match its checksum was loaded all the same, and two
  installed versions of the extension downloaded over each other's schema. Such a list and such a
  download are refused, the kept files are checked again on every start, and each release keeps a folder
  of its own
- **Cache files read without a limit** - a mod's folder can bring cache files along, and one made to
  inflate to gigabytes was read in full. A cache file and a baseline are read up to a limit, and reading
  one takes about a third less memory
- **A mod in a folder named with `#`** - below a folder whose name holds `#` or `%`, a file's problems
  were shown on no file and go to definition opened nothing. A file is found whatever its folders are
  called, and the XML files of a project on a network share are read
- **A settings file that could not be read was replaced** - a suppressions, settings or layout file left
  unreadable, by a merge conflict for one, was written over with defaults and the one new change at the
  next save. Such a file is kept as it is, nothing is saved to it until it is repaired, and a message
  says so once
- **A damaged model file that named no cause** - a model, animation or particle file with a part declared
  close to 2 GB long failed to load with an error that did not say what was wrong with the file. It is
  refused like any other damaged file, with the part and its place in the file
- **The Lua debugger's port was open to the network** - the debugger's connection to the game listened on
  every network interface, though it takes only what the game itself sends. For a game on this machine
  it listens on the loopback address alone
- **The model inspector held up the editor on a large model** - the inspector and each page of a mesh's
  table read the whole model while every other request waited, and a table read it again for every page.
  A table's pages come from one read, and other requests go on in the meantime
- **Many open Lua scripts used up memory** - every open script kept a Lua analyzer running, about 90 MB
  each, however many were open. Eight run at most, and a script that lost its analyzer gets one again
  when it is edited or shown again
- **A failed localisation conversion left files behind** - a conversion to another format that failed
  half-way kept the files it had already written, and the next try was refused because they existed. A
  conversion that fails removes what it wrote
- **Third-party notices named two components** - the notices inside the package covered the Lua analyzer
  and the icon sets alone. They name every bundled library with its licence, and the licence and notices
  of the .NET runtime ship as files of their own
- **Heat distortion, Debug** - the description in the model preview said an all-black picture means no
  distortion. The picture is mid grey there, and the description says so
- **Unused `require` of a library** - a script that requires a library and the files that library requires
  itself, and uses only those files, got no finding on the library, and its own `require` of those files was
  called redundant instead. A used global counts for the `require` that reaches its file in the fewest steps,
  so the library is reported as unused and the other `require` stays. An unused `require` is faded, and
  Remove unused require deletes it
  ([#557](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/557))
- **Needed `require` called unused** - a `require` had a finding although the script needed it: for a function
  named in a string, for what the file adds to another library's table, for a name another required file takes
  from it, or for a game library outside the project that it loads. None of them is reported any more
  ([#557](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/557))
- **Loaded library called not required** - in a mod with its own copy of a game library such as
  `PGCommands`, a script that loads it through a library only the game holds, such as `PGTaskForce`, had a
  finding on every function it used from it
  ([#556](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/556))
- **A library's tables and variables** - a name a file assigns at its top level, such as a library's table,
  was not a global of that file, and using one without its `require` got no finding. A loop variable, a global
  the script assigns itself and a name it checks for first, as in `if Definitions then`, get none
  ([#556](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/556))
- **Tag values reported as too long at 8,192 bytes** - a list or AI equation of 8,192 bytes or more was
  reported as stopping the game from starting, and the game loads it. A value is reported from 65,536 bytes,
  the limit of the game as shipped, and warned about from 58,983
  ([#566](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/566))
- **`Projectile_Combat_Mod` not checked** - a misspelled combat modifier, or `COMBAT_MOD_NONE`, was accepted,
  and the game gives such a projectile no modifier. The first name of the value, the only one the game reads,
  is checked against the 11 combat modifiers, and completion offers them
  ([#568](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/568))
- **Files loaded by a computed `require`** - a file loaded by a `require` whose name the script puts together,
  such as `require(folder .. "/init")`, had a finding on every function of a library the script requires, and
  the script's `require` of that library was called unused. The file runs with the script's globals, and both
  checks count them. A library file of nothing but `require`s has none called unused
  ([#556](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/556))
- **Wrong sprite from a particle texture sheet** - from some camera positions an effect drew the wrong part of
  its texture sheet, such as a whole quarter of the sheet in place of one sprite. The sprite is picked once
  for each particle, no longer for each pixel
- **Turret handles far larger than the turret** - a turret's drag handles were sized from the whole model and
  stood far outside the turrets of a large ship. Each track is drawn just outside what its bone carries as
  the model shows it, without parts it keeps switched off such as a muzzle flash. A model whose turret
  arrived before its hull was also measured as that turret alone, which sized its fire arcs
- **Turret handles on one spot** - on a turret that turns and elevates about one point, such as the AT-AT's
  head, both knobs stood on the same spot and only the traverse could be dragged. The elevation track runs
  outside the traverse track where the two knobs would meet
- **Turret knobs as large as a turret** - a turret whose bone carries most of its model, such as the SPMAT
  walker's, has a track round nearly the whole unit, and its two knobs were drawn as balls up to eight
  hundredths of the model across. A knob is no larger than 3.2 hundredths of the model's span
- **Skinned model opening off-centre** - the preview's camera aimed beside a model whose hull is skinned, so
  a tall one such as the AT-AT opened cut off at the top of the view. The camera frames the model where its
  bones stand it
- **Effect cut off as it is switched off** - an effect that an ability's end, a change of the damage level or
  an animation hides vanished in one frame. It stops emitting and stays drawn until its particles have
  finished
- **Effect drawn only the first time it is shown** - an effect of finite bursts, such as a damage fire, drew
  nothing when its row or its group was switched on a second time. An effect shown again plays from its
  start. A group's switch also left each of its rows set by hand, and writes only what differs from the model
- **Explosions replayed with the effects** - replaying the effects set off the explosions of the destroyed
  hardpoints again. An explosion is played once and leaves the scene with a replay
- **Particle effects drawn in the wrong order** - every emitter of a scene was ordered by its place inside its
  own effect, so the smoke of a near fire was drawn before the flames of a far one. An effect is drawn whole,
  the farthest first, and the particles of a smoke-type emitter are drawn the farthest first as well
- **First particle of an effect one interval late** - a continuous emitter waited one interval of its rate
  before its first particle, a whole second for a one-a-second engine glow. It emits the moment it starts, and
  a new particle stands where the time since its moment puts it, whatever the frame rate
- **Particles of a moving effect in clumps** - a new particle stood where the frame had its emitter, so the
  particles of a moving or turning effect lay a frame's travel apart. Each is born where the emitter was at
  its own moment, and the bursts of a burst emitter are timed the same way
- **Linked effect not turning with its bone** - the particles of an emitter linked to its system went along
  with the bone and stayed unturned as it turned. They go round with it as well
- **Particle moved by the emitter's speed twice** - a particle of a link strength took its share of the
  emitter's speed into its own and was carried by the same share every frame. It is carried, and no more
- **Short-lived particles never drawn** - a particle that lives shorter than a frame was dropped before it
  was drawn. It is drawn for the frame it is emitted in and ends with the next
- **Inward speed and acceleration the wrong way round** - a particle with an inward speed or an inward
  acceleration moved towards its emitter where the game moves it away, and the reverse. The acceleration also
  kept the direction the particle was born in; it acts along the line from the emitter to the particle
- **Trail of an effect in beads** - a trail was emitted where each parent particle stood at the end of a
  frame, a bead a frame behind a fast spark. Its particles lie along the way the parent particle went, and a
  burst emitter named as a trail drags none, as in the game
- **Death effects the game never plays** - an emitter named for a particle's death fired whatever it was. As
  in the game, only a burst emitter without a delay fires, and its burst count is a count of deaths
- **Text selected in trees and tables** - a drag or a shift-click over a tree's rows or a table's cells
  selected their characters, as on a page of text. A row or a cell is selected as one, and a drag over the
  model tree selects the rows it passes
- **Mod Browser tab not naming its mod** - the tab read `Mod Browser` until a second project ran in the
  window, so nothing on it said which mod it shows. It names its project always, as in
  `Mod Browser - Empire at War - Vanilla`

### Diagnostic IDs

A retired number is never reused.

- **Retired** - `Engine3` (`aetswg-011-0003`) and `Engine4` (`aetswg-011-0004`), a behaviour module or ability
  type the schema does not know or marks deprecated. Such a name reports `Enums9` (`aetswg-002-0009`) or
  `Structure14` (`aetswg-006-0014`), as a member of any enum does
  ([#503](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/503))
- **Retired** - `References23` (`aetswg-001-0023`), an unresolved music event in a context pair. Nothing
  reported it ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Retired** - `References1` (`aetswg-001-0001`), `References8` (`aetswg-001-0008`), `References11`
  (`aetswg-001-0011`), `References13` (`aetswg-001-0013`), `Story3` (`aetswg-009-0003`), and `CrossTag7`
  (`aetswg-007-0007`). They were the defaults of checks whose every finding has its own, more specific ID, so
  none of them was ever reported ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Structure21` (`aetswg-006-0021`, hint: a `require` none of whose globals the script uses) and
  `Structure22` (`aetswg-006-0022`, warning: a global function replaces one from a required file without
  `---@Override`). Both were reported without an ID and could not be suppressed
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Moved** - a Lua script that names an object of the wrong type reports `Structure5` (`aetswg-006-0005`), as
  the same name in XML does. It reported `References21` (`aetswg-001-0021`), the ID of a name that resolves to
  nothing ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Retired** - `References29` (`aetswg-001-0029`), a story dialog argument that names a missing localisation
  key or object. A dialog script reports these as XML and Lua do: `Localisation1` (`aetswg-005-0001`, warning)
  for a key, `References21` (`aetswg-001-0021`) for an object. The object is checked against the type the
  command declares, so a sound event given to `DIALOG` reports `Structure5` (`aetswg-006-0005`), and a type
  with nothing indexed reports `References30` (`aetswg-001-0030`, information)
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Wider** - `Enums6` (`aetswg-002-0006`) reports a `Ship_Class` that is no member of `ShipClassType`, and
  `Enums1` (`aetswg-002-0001`) a `Mod_Flag` whose flag is no member of `AbilityFlagType`. Both reported only
  an empty value ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Structure23` (`aetswg-006-0023`, warning: a script whose require chain requires one file under
  two spellings, such as `PGCommands` and `pgcommands`). The game remembers a required file by its name as
  written but finds it in any letter case, so it runs the file once per spelling. `Structure9` and
  `Structure10` (`aetswg-006-0009`, `aetswg-006-0010`) now count the same spelling only
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Enums20` (`aetswg-002-0020`, error: a `Mod_Multiplier` whose name is no member of
  `AbilityMultiplierType`). The name was not checked before, and the rest of the entry stays with `Values1`
  (`aetswg-003-0001`) ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Assets24` to `Assets27` (`aetswg-004-0024` to `aetswg-004-0027`), an animation override whose
  model is missing (warning), that finds no animation (error), that has neither (error), or whose animations
  do not fit the object's model (warning). The game matches an animation's bones to the model's by position
  and compares no name ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Level** - `Assets8` (`aetswg-004-0008`) and `Assets14` (`aetswg-004-0014`), a model name that is no
  `.alo`, are now warnings instead of errors, and name the `.alo` the game loads in its place
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Level** - `Engine5` (`aetswg-011-0005`), a file-level local that a global function uses, is now an error
  instead of a warning. A saved game keeps a Lua function's upvalue count but not the upvalues, so after
  loading the function holds an invalid reference. The ID also covers a file-level `local function` now
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Retired** - `Engine1` (`aetswg-011-0001`) and `Engine2` (`aetswg-011-0002`), which required the built-in
  damage types as the last 20 entries of `Damage_Types`, in order. The game finds a built-in type by its exact
  name wherever it stands, and no list length crashes it. `Engine19` reports a missing type
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Engine19` (`aetswg-011-0019`, warning: a built-in damage type that `Damage_Types` does not hold
  by its exact name, letter case included, so armour does not modify its damage) and `Engine20`
  (`aetswg-011-0020`, warning: a `Damage_Types` or `Armor_Types` list past the 128 entries the game reads).
  The Forces of Corruption types are required in a Forces of Corruption project only
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Retired** - `Values74` (`aetswg-003-0074`), which required `Damage_Default` first in `Damage_Types` and
  `Armor_Default` first in `Armor_Types`. No lookup falls back to the first entry: the game finds the default
  names by name, wherever they stand
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Engine19` (`aetswg-011-0019`) also requires `Damage_Default` in `Damage_Types`, and `Engine21`
  (`aetswg-011-0021`, warning) requires `Armor_Default` and `Shield_Default` in `Armor_Types`. A type that
  names none of its own starts with these, and without them armour does not modify its damage
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Level** - `Values58` (`aetswg-003-0058`), a story dialog number the game reads as another value, is now a
  warning instead of an error, and names the value the game reads. It also covers a chapter number such as
  `[CHAPTER x]`, which reads as 0
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Changed** - `Values57` (`aetswg-003-0057`) reports a story dialog command that reads an argument from a
  later line (warning) or finds none before the end of the file (error), in place of an argument count.
  `Syntax3000` (`aetswg-012-3000`) reports a word starting with `[` that is no keyword, or a command before
  the first chapter, and `Enums16` (`aetswg-002-0016`) any other word that is no command
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Structure24` (`aetswg-006-0024`, warning: a story dialog chapter defined again, whose other
  definition the game plays) and `Syntax3012` (`aetswg-012-3012`, warning: a line the game skips as part of
  the one-word comment before it)
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Level** - `Syntax3002` (`aetswg-012-3002`) and `Syntax3003` (`aetswg-012-3003`), an end tag that does not
  match its start tag, are now warnings instead of errors in an Empire at War project. Empire at War reads the
  file with a message; Forces of Corruption drops it, so they stay errors in a Forces of Corruption project
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Suppression3` (`aetswg-013-0003`, warning: a suppression entry naming no rule, no group, or a
  retired rule, which silences nothing). The rule list of a directive was checked for its form only. Such an
  entry in `.aetswg/suppressions.json` is reported in a notification, with its cause
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Changed** - the messages of `CrossTag10` (`aetswg-007-0010`), `Preview12` (`aetswg-014-0012`), `Preview15`
  (`aetswg-014-0015`), `Preview17` (`aetswg-014-0017`), `Preview18` (`aetswg-014-0018`), and `Preview20`
  (`aetswg-014-0020`) state the finding only, without what the game then does
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Wider** - `Syntax3011` (`aetswg-012-3011`) reports a label, which is Lua 5.2, and a statement after
  `break` or `return`, which Lua 5.0 allows only as a block's last statement. With the Lua analyzer running, a
  label and a statement after `break` went unreported; without it, a statement after `return` did
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Reported** - `LuaAnalyzer7` (`aetswg-016-0007`, error: an assignment to a for loop's control variable,
  whose effect Lua 5.0 leaves undefined) was never raised, because the analyzer leaves the rule off. It is now
  turned on ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Moved** - the hardware figures of the graphics settings, such as `CPUSpeed` and `TextureMemory`, are
  checked as decimals by `Values6` (`aetswg-003-0006`). `Values24` (`aetswg-003-0024`) and `Values54`
  (`aetswg-003-0054`) took them for whole numbers of zero or more. The game reads them as decimals, so `1.5`
  and `-1` are no longer reported
  ([#527](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/527))
- **Wider** - `Values20` (`aetswg-003-0020`), `Values21` (`aetswg-003-0021`), and `Values23`
  (`aetswg-003-0023`) report a `Weather_SFXEvent_Loop`, `Weather_SFXEvent_Intermittent`, or
  `Ambient_SFXEvent_Intermittent` with fewer than its three, five, or four items. They reported only an empty
  one. The game drops such an entry without a message
  ([#527](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/527))
- **New** - `Enums21` (`aetswg-002-0021`, error: a weather in `SFXEvent_Weather_Begin` or
  `SFXEvent_Weather_End` other than `CLEAR`, `RAIN`, `SNOW`, `SANDSTORM`, or `ASH` in that letter case, for
  which the game stores nothing) ([#527](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/527))

## 0.5.2

### Fixes

- **Turrets rest where the model put them** - the assembled-unit preview wrote a turret's rest angle straight
  into the turret bone, which threw the pose the exporter authored away and turned every turret whose bone was
  not axis-aligned, a quarter turn on most. The game composes a turret's turn on top of the bone it computed from
  the file, and the preview now does the same: the rest pose, the sweep and the drag handles all turn the
  authored pose rather than replace it. The rest pose is read as the game reads it - a hardpoint turret rests at
  its `Turret_Rotation_Offset` (Y the pitch, Z the yaw) and a unit's own turret at its `Turret_Rest_Angle`; a
  hardpoint's `Turret_Rest_Angle` is logged by the game and poses nothing
  ([#389](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/389))
- **A sample's references count the SFX events naming it** - an SFXEvent names its samples by their
  game-relative path and the Mod Browser's Audio page lists a file by its name; the lookup between the two took
  the written path as its key, so every sample's References read 0 and an event's Samples relation showed its
  files as missing. Both directions now meet on the file name, as the Textures page already did
  ([#380](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/380))
- **Sorting a Mod Browser column by name gives the order the list opened with** - the list opens in the plain
  character order, case folded, where an underscore sorts after the letters; the sorted column ran through a
  word-aware comparison that let the underscore slide, so `2_Warpod` jumped ahead of `2M_Repulsor_Tank` once
  the header was clicked. Text columns now sort the way the list opens
  ([#382](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/382))
- **Bend the frame no longer moves the whole picture** - the heat pass clears its distortion field to a
  neutral value, and that value reached the canvas colour-converted, so every pixel nothing bent was read from
  2.35% of the frame up and to the right. The model, its firing arcs and its turret handles drew away from the
  bone tags, the targeting reticles and the spot the pointer had to grab. The neutral now lands as itself and
  the frame stays put wherever no heat effect bends it
- **One status bar item while the projects load** - each server reported its own startup as progress, and VS
  Code showed that as a second footer, "Star Wars LSP - starting", beside the EaWEdit LSP item. The EaWEdit LSP
  item is the only one again, every project's state in its tooltip

## 0.5.1

### Fixes

- **A project file inside another project's folder is a project of its own** - a repository holding its
  library's project file at the root and its mods in subfolders showed only the root project: every project
  file under it was taken as the root project's dependency, and the mods' files went to a server that never
  indexed them, with no entry in the views, no findings and no error. A nested project file counts as a
  dependency only when the surrounding project references it or declares the directory it sits in; otherwise
  it runs its own server, and the root project's server serves nothing inside it
- **A story script with two state names differing only in case loads in the Campaign Editor** - a
  `StoryModeEvents` table holding `Story_Enter_1_SECTOR_FORCES` and `Story_Enter_1_Sector_Forces` failed the
  whole campaign list with an internal error. Lua keeps the two apart, and so does the game's state machine
  library, which selects a state by the event's exact name; the graph and the simulator now keep them apart
  too, and an event or a transition links the state spelled like its name. The key no event spells the same
  way keeps its case-only-match warning (`References36`). A name registered twice keeps one state with the
  later function, as the library does
- **`Disregard_Space_Layer_For_Guard_Attack_Move` is a known tag** - the 64-bit game reads this yes/no flag on a
  game object type, and the schema now declares it, so the tag no longer gets an unknown-tag finding
  (`Structure12`)
- **A variant's `Encyclopedia_Text` says what it overrides** - the localisation texts of the keys were anchored
  past the end of the line, which the editor sorts ahead of everything on it, and it cuts a line's hints off
  past a length, so on a line with texts the `overrides ...` marker was the part cut off. The markers now come
  first on every line; a long text is what gets cut. A tag displacing an empty value says `overrides base`, in
  the marker and in the effective object, rather than `overrides ` with nothing after it
- **A mega texture saved as a Windows bitmap under the `.tga` name is read** - two shipped mods keep theirs
  that way, and the game shows their icons; the server read it as a TGA, failed with "Detected invalid targa
  image", fell back to the base game's icons, and every icon only the mod has showed the missing-icon
  placeholder. The content picks the decoder now, for the mega texture and for a loose icon source alike, so
  `.bmp` sources decode too
- **A window with an Empire at War and a Forces of Corruption project loads each game's baseline** - the one
  local baseline setting names one file, and both servers loaded it, so the EaW project knew every FoC-only
  object as the game's. A setting naming one game's file in the baseline layout reads as the other game's
  sibling file for that game's project, when it is there; a folder picked each game's file already
- **A texture named by an absolute path resolves as the game resolves it** - the shipped particle systems name
  their sprite sheets by the art machine's path, `C:\Projects\Starwars\Art\Textures\Game\p_particle_master.tga`
  and two more, in 37 files per game. The game opens the part after the last backslash in its texture
  directories, and they render; the Mod Browser, the particle preview and the XML check reported every one of
  them missing (`Assets12`). All three now look the file name up, as the game does, and the XML check says
  that the texture is named by a path, as an information (`Assets21`): the game keeps the file name, and the
  path belongs to another machine
- **The dedicated story tags attach the sides GameConstants names** - `Rebel_Story_Name`,
  `Empire_Story_Name` and `Underworld_Story_Name` attach their plots to the factions `Good_Side_Name`,
  `Evil_Side_Name` and `Corrupt_Side_Name` name, which is what the game's campaign start does; a mod that
  renames its good side to Republic runs `Rebel_Story_Name` for Republic. The Campaign Editor, the simulator,
  the attachment check (`Story10`, `Story9`) and the attach-plot command follow the renamed side; the shipped
  names stay as they were

### Diagnostic IDs

- **New** - `Assets21` (`aetswg-004-0021`, information: a model or particle system names a texture by a path,
  of which the game keeps the file name)

### Building and releasing

- **The styled-CSS lint covers the shared stylesheet** - a backtick in a CSS comment of `dockChrome.ts` ends the
  template and fails the type check forty lines away under another name; the lint meant to catch it first never
  matched that file, as a stray control character sat in its pattern. It does now, and a test plants the backtick
  to keep it so
- **The pull request build type-checks the client on its own** - `check-types` runs before the lint and the unit
  tests, so a type error is reported as one rather than as a packaging failure

## 0.5.0

### Highlights

#### Simplified Setup

The language server and the Lua analyzer ship inside the extension: nothing is downloaded or configured, and
the analyzer is on from the first start. A mod folder opened without a `.pgproj` project file is offered one.
Eleven settings cover the whole extension; every other feature is on without a switch.

---

#### Mod Browser

One view over everything a project indexes - game objects, models, particle systems, scripts, the schema's
own types and enums - each entry with its origin, references, previews and problems.

![The Mod Browser open on a game object - its origin, references and encyclopedia card - in a window holding both vanilla projects](media/whats-new/0.5.0/mod-browser.png)

#### Multi-root Workspace and Multi-Project Support

Every `.pgproj` under the open folders gets a language server of its own, and every panel and view is filed
under its project.

---

#### Lua Support

Completion, hover, references, rename and diagnostics for every script, each analyzed in a Lua state of its
own, as the game runs it.

![A Lua script with a hover card beside an XML file, their findings listed in Problems](media/whats-new/0.5.0/lua-and-xml.png)

#### Enhanced XML File Loading and Validation

A file the game refuses to load is an error, with a repair offered; XML the game loads but standard tools
reject is a warning, not an error. Format Document re-indents a file without changing a value the game sees.

---

#### Enhanced Particle Support

Frozen asteroid and debris fields, weather around the camera, and bump and depth-sprite emitters, drawn with
the engine's own shaders.

---

### Migration

Settings renamed; a value under the old key is not read:

| Before                                       | Now                                        |
|----------------------------------------------|--------------------------------------------|
| `aet-eaw-edit.features.tools.storyEditing`   | `aet-eaw-edit.experimental.storyEditing`   |
| `aet-eaw-edit.features.tools.storySimulator` | `aet-eaw-edit.experimental.storySimulator` |
| `aet-eaw-edit.lsp.debug.traceServer`         | `aet-eaw-edit.lsp.debug.trace.server`      |

Settings moved out of `settings.json`:

| Before                                                     | Now                                                                         |
|------------------------------------------------------------|-----------------------------------------------------------------------------|
| `aet-eaw-edit.game.executable`                             | `program` in the Lua debugger's `launch.json` configuration                 |
| `aet-eaw-edit.game.luaDebugHost`                           | `host` in `launch.json`                                                     |
| `aet-eaw-edit.game.luaDebugPort`                           | `port` in `launch.json`                                                     |
| `aet-eaw-edit.game.unsafeTableExpansion`                   | `unsafeTableExpansion` in `launch.json`                                     |
| `aet-eaw-edit.game.arguments`                              | `args` in `launch.json`, appended after the mod arguments the debugger adds |
| `aet-eaw-edit.storySimulator.autoResume`                   | *Resume after an answer*, a switch in the story simulator's playback row    |
| `aet-eaw-edit.storySimulator.assumeMediaCompletes`         | *Speech and movies finish on their own*, beside it                          |
| `aet-eaw-edit.encyclopedia.screenWidth` and `screenHeight` | the *Screen* dropdown in the encyclopedia preview                           |

Settings removed, with nothing to set in their place: every `aet-eaw-edit.features.*` key but
`aet-eaw-edit.features.preview.energyPool`, `aet-eaw-edit.lsp.enabled` (the server starts for any folder that
holds a `.pgproj` or a mod; to keep it off, disable the extension for that workspace),
`aet-eaw-edit.lsp.locale`, `aet-eaw-edit.modVerify.enabled`, `aet-eaw-edit.modVerify.executable` and
`aet-eaw-edit.shaders.sourceUrl`. A removed key left in `settings.json` is marked unknown by the settings
editor and does nothing.

In a project's own files:

- `aet-eaw-edit.lsp.executable` pointing at a separately downloaded server: clear it; the server bundled with
  the extension is the one that matches this version
- A `$schema` line in the `.pgproj`: remove it; the extension validates the file with the schema it ships
- `.aetswg/suppressions.json`: brought to the new file shape on the first load, every entry kept; nothing to
  do. An entry for `aetswg-006-0008` silences nothing any more: the structural findings it used to cover
  carry `aetswg-012-3001` to `aetswg-012-3009` and `aetswg-015-0001` to `aetswg-015-0006`, each suppressed on
  its own
- `---@xmlref` in a Lua doc comment: the tag is now `---@aetref`
- A localisation file that belongs to a dependency project opens read-only: copy it into the project's own
  text folder to change it

### Features

- **What's New page** - the release notes of the installed version open in the editor once after an update,
  and on the first start; **EaWEdit: What's New** opens them any time, and
  `aet-eaw-edit.whatsNew.openAfterUpdate` turns the automatic opening off. The page renders the changelog
  that ships inside the extension, the same text the Marketplace and the GitHub release show: the release's
  highlights first, the migration notes as a callout, then the full notes, with the earlier releases folded
  below. A preview build carries the Marketplace's preview mark
- **Localisable texts** - every user-facing string moves into one catalogue per runtime, the start of
  translations and the one place the text rules are checked
  ([#274](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/274))
  - The extension manifest's texts - command titles, setting descriptions, enum labels, view names,
    debugger labels - come from `package.nls.json`; `npm run lint` fails on a text written into
    `package.json` itself or a key the catalogue does not carry
  - The extension host's texts - notifications and their buttons, prompts, quick picks, progress, tree
    items and panel titles - go through `vscode.l10n.t` into `l10n/bundle.l10n.json`; the lint fails on a
    text written in place or a bundle that no longer matches the code. Six texts in second person were
    reworded on the way, and plural messages are whole sentences
  - The webviews' texts - the model preview, story graph, localisation editor, encyclopedia and
    credits - come from the same bundle, which the host hands every page; text interrupted by values is
    one message with placeholders. The page's language follows VS Code's display language. Curly quotes
    in one message became straight ones, and texts in second person were reworded
  - The server's own texts come from one catalogue, `ServerMessages.resx`; English is the only language it holds so
    far; values in a message keep the form the XML holds - `0.5`, never `0,5`. A test ties every key the code asks
    for to the catalogue and back
  - The XML diagnostics read the configured locale; it was fixed to English, so neither the server's
    texts nor the schema's per-language notes ever reached a diagnostic in another language
  - The XML structure findings, the cross-tag rules, every message fragment and every engine-repair
    quick fix come from the catalogue as well. The findings keep the key until they are shown, so a
    changed locale needs no re-parse. Fix titles take a capital after the colon, and the gated-flag
    message no longer says "for you"
  - The Lua analyzers' messages - Lua 5.1 syntax, requires, task forces, pooled state, state machines,
    upvalues - come from the catalogue in the configured locale
  - The story texts come from the catalogue: graph, chain and dialog diagnostics, the simulator's log,
    the story editor's commands and refusals. A dialog command's argument count reads as one sentence
    for any count, and the read-only layer message no longer addresses the reader
  - Hovers, value-format hints, quick fixes, suppression actions, code lenses, inlay hints, the
    effective-object view and the formatter's refusals come from the catalogue, XML and Lua alike
  - The localisation editor's refusals, key and coverage problems and conversion errors come from the
    catalogue; a key with several non-ASCII characters lists them without the English "and"
  - The model preview's problems and refusals come from the catalogue. A model file's own format error
    is quoted as the reader states it, inside a translated sentence
  - Startup, project loading, localisation commands, settings-file notices and the Lua debugger's
    refusals come from the catalogue. The debugger follows the language the debug client reports,
    since it runs outside the language server's settings
  - Every catalogue is held to the text rules by `npm run lint`: ASCII only, no second person, a capital
    after a colon, no full stop on a one-clause label, no counts of the game's own data. The texts that
    broke them were reworded - "Did you mean" suggestions now name the nearest valid value - and a test
    fails any server text written in place where a reader sees it
- **Weather intensity** - a control under Weather sets the share of a weather field drawn, as a weather
  phase's emitter intensity sets it in the game; it reaches weather systems only and is disabled with the
  reason when the scene has none ([#262](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/262))
- **Baseline read from a release** - the server reads the newest release of the baseline repository whose
  baseline it can load, the way it reads the schema since 0.4.1; a merge to that repository's `main` no longer
  reaches installed clients. Before the first release exists the default branch is read as before, and the copy
  cached by an earlier start stands in when neither is reachable
  ([#267](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/267))
  - The icon pack is read from beside the same release
  - A release of the server is gated on a baseline release of the version it reads, beside the schema gate
  - The baseline builder writes the DTO version into the manifest, which the baseline release checks its tag
    against
  - A baseline build is reproducible: every set and map is written in ordinal order, and a rebuild that
    changes nothing keeps the previous file, build time included, so its hash says so
  - The builder takes the game folders as `-e` and `-f` in both verbs, or from `AET_EAW_PATH` and
    `AET_FOC_PATH`, and writes to the repository's baseline folder by default
- **XML structure judged by the game's reader** - a file the game drops is an error, XML the game reads but standard
  tools reject is a warning ([#199](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/199))
  - Comments inside values read as the game reads them: cut out, the text around them joined
  - Where EaW and FoC differ (a mismatched end tag), the stricter FoC rule applies
  - Vanilla: 7 EaW files flagged as dropped under that rule; their FoC copies are clean
  - Comment inside a value off by default, through the project's `.aetswg/suppressions.json`
- **Repairs for structural findings** - a quick fix per category, and **Fix all repairable XML structure problems in
  this file** ([#200](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/200))
  - No repair where the edit would change what the game reads, such as a stray `&`
  - An element left open is closed where the file shows it ends, not by renaming its parent's end tag
- **Folding, expand selection, matching-tag highlight** - for XML, on malformed files too
  ([#201](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/201))
- **XML formatter** - Format Document and Format Selection; re-indents, changes nothing the game reads
  ([#202](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/202))
  - Well-formed files only; a refused file names its line and column
  - Vanilla: 993 well-formed files format with unchanged diagnostics and line endings
- **Ten settings** - everything is on except two experimental modes; the settings page holds what a modder
  decides ([#295](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/295))
  - `aet-eaw-edit.experimental.storyEditing` and `aet-eaw-edit.experimental.storySimulator`, off by default
  - Now on: Lua hover and diagnostics, story discovery, graph diagnostics, symbols and rename, story-dialog
    diagnostics, hints, definition and quick fixes, the story graph in View mode, the localisation editor, the Lua
    debugger
  - The language server starts for a workspace with a `.pgproj`, or a folder laid out like a mod: a `Data` folder
    holding `XML`, `Scripts`, `Art`, `Audio`, `Text` or a MEG archive, or a `modinfo.json`; the game's own folder and
    any other folder get none
  - The game installs are found in the Steam library or the Windows registry;
    `aet-eaw-edit.lsp.source.baseGameDirectory`
    and `aet-eaw-edit.lsp.source.expansionDirectory` override them
  - A mod opened without a `.pgproj` is offered one, once, written from what the folder holds: the directories that
    exist, the text format, the name from `modinfo.json`; nothing created, `modinfo.json` unchanged
  - The settings page groups them under Game, Localisation, Tools, Diagnostics and Experimental
  - Development and troubleshooting settings are hidden from the settings page, under Development; `@tag:advanced`
    in its search shows them, and `settings.json` still completes and describes them
- **Server and Lua analyzer in the extension** - nothing to download or configure; the language server and
  [EmmyLua Analyzer](https://github.com/EmmyLuaLs/emmylua-analyzer-rust) 0.25.1 ship inside a Windows x64 VSIX
  ([#156](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/156))
  - `aet-eaw-edit.lsp.executable` and the new `aet-eaw-edit.lua.analyzerPath` run another copy; empty = bundled
  - Changing either restarts the server
- **Lua analyzer, on by default** - identifier and member completion, hover for the workspace's own functions and
  types, references, symbols, signature help, folding, semantic highlighting, code lenses and inlay hints, merged
  with this server's answers ([#152](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/152),
  [#153](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/153),
  [#154](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/154),
  [#155](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/155))
  - Engine knowledge from the measured `---@meta` stubs; game-object completion, navigation and rename stay this
    server's
- **Lua globals scoped to the script** - references, code lens counts and go to definition stay within the script
  and the libraries it requires, as the game runs every script in a state of its own
  ([#249](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/249))
  - Rename of a global reaches every script sharing a library that defines or calls it
  - Entry points on hover: the functions the game or a library calls by name, per kind of script
  - Hover on a script's own definition of an engine function: the engine's documentation
  - An entry point the game calls is not renamed
- **Lua types per script** - every open script is analyzed in a Lua state of its own, as the game runs it: the
  script, the files it requires and the engine's stubs. A global another script assigns no longer types this one
  ([#278](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/278),
  [#279](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/279))
  - Hover and completion show the stubs' types where they showed `unknown`, also in a mod that ships the
    vanilla libraries: the stub's annotations are written into the analyzer's copy of the library, and a library
    no layer ships is read from its stub
  - Go to definition from a library lists one definition per script requiring it; references and code lenses
    there reach every script requiring it. From a script they stay in the script's state
  - Rename is unchanged: a whole-project analyzer answers it, and nothing else
  - A call that fits none of an engine function's call forms is a warning: `Find_Nearest(obj, player)` searches
    without the player
  - An argument past the parameters of a function defined in Lua is a warning, since Lua drops it. Vanilla: 6
    per game, `SpawnList` handed a callback or a flag it never takes
  - The analyzer's other type rules stay off. Counted over vanilla with every script in a state of its own (FoC
    2692 findings, EaW 1062), they describe the stubs or the analyzer's inference, not the scripts
  - Stubs: `GlobalValue` and `ThreadValue` are called and carry `Get` and `Set`, `ThreadValue` `Reset` as well;
    `Script` and `FreeStore` carry their members (`Script.Debug_Should_Issue_Event_Alert` was an unknown field);
    `Find_All_Objects_Of_Type` takes a player as any filter; `Reinforce_Unit` takes three arguments; animation names
    match without regard to case; `collectgarbage` takes its limit; the libraries' optional parameters and returns
    as their source has them
- **Engine types in a script's own definition of an engine function** - its parameters and return value typed
  from the engine's documentation, in the definition and at its calls
  ([#251](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/251))
  - The script's text is unchanged; an annotation the script already has wins
  - Open scripts only
- **The game's state machine** - scripts held to the contract of its state machine and story libraries
  ([#252](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/252))
  - Hover on a state handler, its message and a state's name; a handler's message typed `OnEnter`, `OnUpdate` or
    `OnExit`
  - State names: go to the handler, completion in `Set_Next_State`, rename; a story event's name is not renamed
  - Diagnostics: a transition to an unregistered state, a registration of a non-function, a story event naming an
    undefined function, a state registered twice, a handler not taking one parameter, a message compared with
    anything else
  - Vanilla: 8 EaW story events name a function defined nowhere and never fire; one handler takes no parameter
  - Silent where a mod ships its own state machine library that changes the contract
- **A script's state reused between instances** - the game hands a script's Lua state to the script's next instance
  unless `ScriptPoolCount = 0`; four diagnostics
  ([#250](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/250))
  - A host global (`Object`, `PlayerObject`, `Target`, ...) read at definition time: nil there, set only after
    `Base_Definitions` returns. Vanilla: 4 plans per game, whose difficulty check always takes the Easy branch
  - A global set at run time, read before it is set and not reset by `Definitions`: the next instance reads the
    value left behind. Vanilla: 9 EaW, 19 FoC; a reset where the state machine calls the handler with `OnUpdate`
    counts as one
  - A reused script whose state holds no `Flush_G`: every global carries over. Vanilla: none
  - A reused script whose release never calls `GetEvent.Reset()`: task force events left in the queue reach the
    next instance. Vanilla: none - the library's `Common_Base_Definitions` does
- **Lua 5.1 syntax the game does not load** - the length operator `#`, the modulo operator `%`, `...` as a value
  and long strings with `=` levels are reported as errors; the game runs Lua 5.0, while this server's parser and
  the Lua analyzer accept 5.1 ([#157](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/157))
  - A long comment with `=` levels over several lines too: Lua 5.0 reads `--[=[` as a line comment, the rest as
    code
  - Vanilla: none; 13 mods: two, in one test file
- **Several projects in one window** - every `.pgproj` under the open folders gets a language server of its own
  ([#228](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/228),
  [#229](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/229),
  [#230](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/230))
  - A file goes to the project whose directory holds it; a dependency outside every folder to the first project
    that references it, so no file is diagnosed twice
  - A `.pgproj` inside another project's directory is served as that project's dependency
  - Folders and project files added or removed start and stop only the servers concerned
  - Commands act on the project of the document in front, else the last picked; **EaWEdit: Select Project**
  - Story and localisation navigators grouped by project; story graphs and model previews filed per project
  - Per project: output channel, protocol trace, log file in the project directory, Lua debug layers
  - A single project behaves as before
- **Hardpoint mode rows against the unit's abilities** - a hardpoint's `*_Mode_Weapon_Delay_Multiplier` or
  `Fire_When_In_*_Mode` row that never applies on a unit attaching it, and a hardpoint whose rocket-attack flags
  leave it no state to fire in ([#140](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/140))
  - A row applies only with the matching ability type in the unit's first or second ability slot
  - Reported in the hardpoint file on the row, and in the unit file on the hardpoint's name
  - Vanilla: no shipped hardpoint file raises either
- **Frozen emitters** - a particle emitter with a freeze time freezes as the game freezes it: on the first tick past
  that time its particles are baked as they stand and never step, spawn, age or fade again
  ([#261](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/261))
  - A frozen emitter drives no trails or death children, and takes nothing more in as a child
  - With the depth-sort flag set and the alpha, depth-sprite-alpha or opaque blend mode, the frozen batch is drawn
    back to front from the camera, re-sorted every frame as the game sorts it; any other mode, or the flag clear,
    keeps bake order. Live particles are never sorted, as before
  - Vanilla: 42 emitters freeze - every asteroid, junk and planet-destruction field, the galaxy's dust and stars -
    and two of them sort
  - A frozen batch is depth-tested whatever the file says: the game reads the no-depth-test flag on the live path only
- **Particles drawn through the engine's own effects** - an emitter whose render mode names a programmable effect
  (`PrimParticleBumpAlpha`, `PrimDecalBumpAlpha`, `PrimModulate`) is drawn through that effect, translated like a
  mesh shader: CPU-built quads with the engine's vertex layout, the rotation tangent packed into the colour for the
  bump effects, the normal map bound, the pass's blend, depth and alpha test applied
  ([#261](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/261))
  - Every asteroid, junk and planet-destruction field is a bump emitter: lit, normal-mapped rocks instead of flat
    cut-outs
  - `PrimAlpha`, `PrimAdditive`, `PrimDiffuseAlpha`, `PrimOpaque` and `PrimAlphaScanlines` ship fixed-function only,
    so they keep the preview's own shader, which is that path; heat sprites keep the distortion pass; tailed
    emitters keep the preview's shader for now
  - A depth sprite (`PrimDepthSprite*`) is drawn through its effect too: the emitter's own depth map, read from
    the same chunk as a bump emitter's normal map, is bound as the effect's second texture, and the pixel
    shader's depth output reaches the depth buffer, so a chunk sinks into or stands off the hull as the game
    draws it; a frozen batch drawn through an effect is depth-tested like any other frozen batch
  - A frozen field whose effect arrives after the freeze - the real order of events, since a field freezes on
    its second frame and the shader comes back from the host later - is written into the effect's fresh buffer
    on the next tick; before, an unsorted frozen bake was never written again and the asteroid field vanished
    the moment its effect was applied
  - Both compile in a real WebGL2 context, which they did not at first: a `mul` of a float3 by a float4x4 now
    narrows the matrix as HLSL does, and a shader handle bound to a block of DX8 assembly is stripped with the
    rest of the effect scaffolding - the bump effect's tangent rotation and the depth sprites' PS1.x fallbacks
    were each a compile error that left the preview's own shader drawing in silence
  - The whole shipped set was then compiled the same way, and the translator learned what the rest of the corpus
    writes: brace initialisers of vectors, flat arrays and matrices, `int4` and `D3DCOLORtoUBYTE4`, a swizzle on
    a literal, a scalar assigned to a vector, an integer compared with a float, `lerp` over mismatched widths, a
    `mul` of a float3 by a float4x4 kept at HLSL's float4 result, a comment inside an expression, a sampler with
    both register and state block or with neither, an annotation block after a semantic, a DX8 `asm` handle, and
    a `//` comment after a scaled integer. 60 of the 69 translatable effects compile, up from 41; the 9 left are
    development effects that name something the shipped set does not define, and fail for an HLSL compiler the
    same way
  - The shader resolver looks in the shaders' `Engine/` folder, where the particle effects live, and a header is
    asked for by its bare name whatever path the include wrote
  - An emitter with a skip time is pre-simulated through it before its first frame, in tenths of a second as the
    game does; every shipped field sets skip equal to freeze, so an asteroid field is a populated scene on its first
    frame and frozen on its second, never a shower filling up
- **Heat haze hidden by what is in front of it** - heat sprites are drawn over the scene's depth and the distortion
  field copied off the canvas afterwards, the sequence the game runs; a flamethrower's haze no longer shows through
  the hull holding it ([#261](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/261))
- **Lua_Script checked against the script the game loads** - a game object's `Lua_Script` resolves the way the
  game finds it: the name as written, every script directory in the game's order, `.lua` then `.lc`, mod folder,
  loose files and MEG archives alike ([#133](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/133))
  - A missing script is an error: the object runs without one
  - A backslash, a `..` segment or a `.lua`/`.lc` extension in the name is an error - each fails to load in at
    least one setup
  - A script loading from outside `Data/Scripts/GameObject` is a warning, naming the GameObject script it
    shadows where there is one
  - A forward-slash sub-path such as `Heroes/Boba_Fett` resolves, as in the game
  - Vanilla and a large total-conversion mod: every reference resolves inside `Data/Scripts/GameObject`
- **Mod Browser** - everything a project indexes, by what it is: game objects and every other XML type, models,
  particle systems, animations, textures, audio, Lua scripts and the schema's types, tags, enums and behaviours,
  each once, as the definition the game uses
  ([#270](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/270))
  - A **Mod Browser** view with the outlines Game Data, Assets, Scripts and Schema; one panel per project
  - A rail drawn as VS Code's tree, with its keys and a picture per kind, of lists, their entries and each entry's
    relations, whose path is the breadcrumb; the rail and the search form are resized by dragging
  - A click on a list's row opens the entry's relations in the rail; the keys select without opening
  - A table paged and sorted on the server, with a search form - name, what it behaves like with its count,
    origin - and a filter in each column header writing into it; column widths and order kept per list, and
    left as they are by filtering and sorting. A line between the columns and a lighter every other row; the
    foot clears every filter at once, and says when there is none to clear
  - An entry's origin names the project or dependency that defines it, or `Game`
  - Previews as tiles on a fixed grid per type: a game object's problems, encyclopedia card and references; a
    model's counts, tree of bones, meshes and effects, textures, particle systems and animations; a script's
    size, lines, loaders and requires; a schema tag's documentation. A type with nothing to show has none
  - Lua scripts in a Scripts outline by their folder under `Data/Scripts`
  - The Schema outline: the types with their tags, a tag's page its documentation; the enums, each built in or
    dynamic, with their values as children - a dynamic enum's from the game's files and the project's, each with
    the objects using it; the behaviours with what decides each and the objects that have it
  - An enum value is a key and a value, each a column: the name XML writes, and what the engine uses for it - for
    an animation type, the name its files are filed under
- **References lens on dynamic enum values** - every value an enum file or `GameConstants.xml` defines counts its
  uses, as an object's definition does ([#270](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/270))
  - A particle system's references include the models whose proxies carry it, from a proxy catalog the model
    scan and the baseline keep
  - An object's relations by what each is - models, particle systems, particles, SFX and speech events,
    hardpoints, textures, its Lua script - with its references and every layer defining it; an empty one
    counted zero, with the reason
  - An asset's relations - a model's animations, particle systems and textures, an animation's model, a script's
    loaders and requires, an enum's tags, the objects referencing an asset
  - An object's page: where the definition the game uses is, what it overrides and is a variant of, and its
    encyclopedia card with the faction switch
  - A click selects an entry; a double click or `Enter` opens it in a tab beside the table's own, one preview
    tab reused until it is pinned; `F12` goes to its definition
  - The context menu lists only what can be done; a row's hover icons and the entry's page carry the code lens
    set - preview unit, encyclopedia card, effective object, preview model - with an animation previewed on its
    model, a file revealed in the file manager and the name copied; an unavailable one disabled with the reason
  - A planet offers no encyclopedia card anywhere, its popup being a preview of its own
  - The Preview Model picker lists models only, without particle systems

### Fixes

- **A Lua reference to a type the workspace never indexes says the check is not possible** - a script's
  `Find_Player("Rebel")` in a project with no faction file of its own was reported as naming an object that
  does not exist. The finding now says the check cannot be made, as the XML side already did, and the error
  stays for a name that is missing where its type is indexed
- **The baseline builder reads the game's factions** - no shipped baseline held a faction, so vanilla's Rebel,
  Empire and Underworld resolved only through a Factions.xml the mod ships itself, and a library project
  whose consumers supply that file saw every faction name as missing. A rebuilt baseline carries the eight
  shipped factions. The shipped index now keeps every type a name is given, as a mod's own index always
  did: Sarlacc is a faction and an indigenous unit, and each is found by the slot that asks for its type
- **A missing story file says where a file of that name sits** - the game opens a listed plot or story file at
  the listed path and nowhere else, so a mission plot filed one folder down never loads. The finding now names
  every file of that name in the project's layers, instead of leaving the author to search the tree
- **Opening the campaign navigator and saving a story file take seconds on a large mod, not minutes** - a
  story model was built per campaign and faction and cached under the campaign's name, so a mod with many
  campaign variants of a few plot sets built over thirteen thousand models, each parsing its story files
  again: 135 seconds for the navigator on start, and the same work again for a story file's diagnostics on
  every save. One build now serves every campaign that lists the same manifests, a story file is parsed once
  per text, and the navigator's feed is built off the request thread, so the localisation views and the Mod
  Browser no longer wait behind it. Measured on that mod: 3.4 seconds and 124 builds for the navigator, 3
  seconds for a save
- **The status bar is ready when the views are** - its check mark appeared the moment the index opened,
  while the campaign navigator, the localisation views and the Mod Browser still said they were loading. The
  bar now reads `Indexing symbols...`, then `Parsing campaigns...`, `Loading translations...` and
  `Cataloguing assets...` as each feed is asked for, and several projects count as `ready` only once their
  last feed has answered
- **A name the TRIGGER_AI reward sets is a symbol** - the reward's first parameter sets an AI story trigger on the
  faction's AI player, and Lua's `Check_Story_Flag` reads those triggers and nothing else; the flags `SET_FLAG`
  creates are a separate store the game never shows that function. The index defined a flag from `SET_FLAG` alone
  and typed `Check_Story_Flag` against it, so every such name read as missing, the shipped campaigns' included.
  TRIGGER_AI now defines an AI story trigger, the Lua reference goes to it and finds it, and a script that checks
  a name only `SET_FLAG` ever sets is still reported, since the game would not see it either
- **A story handler key off by case is reported** - the game matches almost every name regardless of case, a
  story event's included: its lookup uppercases the name first. The one exception is a script's `StoryModeEvents`
  table, which the shipped story-mode library indexes with the event's name as the XML writes it, so a key that
  differs from the event only by case never runs. The index found it anyway and said nothing; it now warns
  (`aetswg-001-0036`), naming the event as written
- **One place for a repeated key in the localisation editor** - the editor counted repeated keys itself and
  showed the count among its actions, beside the header badge and the Problems bar that already report the
  same key with the row it repeats. The count is gone; the badge and the bar remain
- **No warning for the order of an event's tags** - the story graph warned when an event's tags left the
  order of the scripting document, `'Prereq' appears after 'Story_Dialog_Popup'`. The game reads each tag by
  name into its own slot and builds the event from the slots afterwards, so the order in the file changes
  nothing; 216 of Empire at War's 5,390 shipped events and 263 of Forces of Corruption's 9,873 are in another
  order and run as written. The warning is gone; the story editor still inserts a new tag at the documented
  position
- **A texture, model, animation or sound added to the workspace is known at once** - the server re-globs its
  asset catalog when a loose asset appears or goes, but no asset extension was watched, so the file stayed
  unknown until the project was reloaded. The watched globs now carry every extension the catalog records
- **The Mod Browser follows the index** - its tree, table and counts were refreshed on the scan-complete
  signal alone, so an edit, a reload or a texture dropped into the workspace reached it only when a sort or a
  node switch asked the server again. The server now sends one notification per burst of index writes, as it
  does for the preview and the story graph, and every open browser of that project re-reads
- **One name in two types is two objects** - the metafile that lists a file types it, and every type is an
  id space of its own: the shipped game has a Sarlacc faction and a Sarlacc unit, and SFX and speech events
  of one name. Where an id alone was looked up, whichever definition the index listed first answered, and
  that changed from start to start. Find references, rename, go to definition, the references and
  overrides lenses, the model preview, the encyclopedia, the effective-object view and the hardpoint and
  variant checks now each work in the type they are about, and a variant's base is looked up in the
  variant's own type. The Mod Browser lists both objects, one on each type's page; it listed one. A tag
  that names an object kind looks its value up among game objects
- **A faction keeps its colours in the model preview when a unit shares its name** - the shipped game names
  a faction and an indigenous unit Sarlacc, and the preview read whichever of the two the index listed first,
  which changed from start to start, and on some starts the Sarlacc swatch had no colours at
  all. A faction now reads its own definition
  ([#314](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/314))
- **A game file a strict XML parser rejects keeps its facts** - the readers behind the dynamic enum values,
  the group memberships and the object kinds used a strict parser and dropped a whole file over a stray
  ampersand the game reads past; they now parse the way every other XML path does, and find an element
  written in another case. The workspace indexer also reads a registry entry written as
  `<File filename="..."/>`, the form the baseline builder always read, so such a file is validated with
  its type's rules instead of none ([#308](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/308))
- **A server service left out of the wiring stops the server at startup** - every dependency of every
  server service is required and comes from the container; the two shorter constructors the container
  could fall back to are gone. A registration left out used to switch the feature off without a word, or
  build a private second copy of a shared service; now the server stops with the service's name, and a
  test resolves the whole graph and constructs every handler the way the editor does
  ([#305](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/305))
- **A preview scene is built from one index snapshot** - the scene builder captured the game index once and
  then went back to the live index for the hardpoint bones, the clips, the damage and reticle tables, the
  projectile catalog and the faction palette; a re-index landing mid-build could mix two snapshots into one
  scene. Every part of the scene now comes from the snapshot the build started with
  ([#303](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/303))
- **An empty repeated tag leaves the earlier value in place, as the game does** - the game maps nothing from an
  empty value or a value of exactly `TBD`, so a later empty occurrence clears nothing: the earlier value, or the
  one inherited from the variant base, stays. The effective object, the preview and the encyclopedia card follow
  it, so the three shipped objects that repeat `Icon_Name` empty show their icon again. The empty occurrence is
  reported as setting nothing, naming the value that stays; the duplicate-tag warning and its quick fix keep the
  last occurrence with a value rather than the last one written
  ([#290](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/290))
- **A repeated or untrimmed tag reads the same everywhere** - the preview, the encyclopedia and the validation
  rules read a tag through one set of accessors on the effective object: the last occurrence, trimmed, an empty
  element as no value, and a number or a flag read as the game reads it. A `Scale_Factor` written `2.5f` draws
  at 2.5 where the preview drew it at 1.0 ([#301](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/301))
- **Numbers are read the way the game reads them** - one parser serves every validator, rule and the preview.
  The preview and the comparison rules take the number at the front of a value as the game does, so `2.0ff` and
  `2.0 f` read 2.0 where the preview dropped the spin time to its default; a validator accepts a number with at
  most one `f` suffix, so `0.5ff` under a normalised float is reported where one validator let it pass
  ([#302](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/302))
- **Preview project settings per project** - the weapon bench, the faction and its colour are kept per project
  file, not per window; two mods open together no longer share one set, which the move out of the global
  settings had set out to end ([#276](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/276))
- **Preview state per project and subject** - the camera, selection and damage state a preview keeps for a
  subject are filed under its project as well, so two projects holding an object of one name no longer hand
  each other their state ([#276](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/276))
- **New Mod Project in an existing mod** - leaves the mod's `modinfo.json`, dependencies included, as it was; only a
  folder without one gets a new one; a folder that already has the project file is refused with its path, where
  "created" was reported ([#295](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/295))
- **New Mod Project and Adopt Project refuse the same folders** - any project file in the folder, whatever its name,
  and the game's own folder; every refusal is shown, where an empty name or folder returned silently; `modinfo.json` is
  found in any spelling; the not-a-mod refusal names the folders it looked for
  ([#317](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/317))
- **A panel no longer waits out the timeout after a client restart** - every project's gateway hears a route change,
  where only the window's did, so a preview opened while its server restarted sat blank for 30 seconds; a panel opened
  while no project runs binds to the one project that starts, never to the editor in front
  ([#318](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/318))
- **Every status text and every fallback text comes from the catalogue** - the story graph's status slot wrote its
  texts in place, and a text standing in for a missing value (`No model`, `Nothing selected`, `Neutral`) escaped the
  lint everywhere; the lint now checks `setStatus` and `reportStatus` and looks through `??` and `||`, and the
  nineteen texts it found are catalogued ([#319](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/319))
- **Death animations looked up by their file name** - a death animation type's clips are found under the name the
  engine files them under, not the name XML writes; `Choke_Die` is `<model>_CHOKEDEATH_<NN>.ala`, and a model with
  only `_CHOKE_DIE_` files has no death animation
  ([#270](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/270))
- **Diagnostics for a file opened from the server** - a file first opened at a URI the server handed out, such as
  a definition from the Mod Browser, reached no project and got no diagnostics
  ([#291](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/291))
  - The server keeps each file under its spelling on disk; the layered scan lowercased project paths
  - A document reaches its project's server whatever the case of its path
- **Projects without icons** - the encyclopedia's notice names the project first and what it builds on after;
  it listed the lowest dependency first ([#280](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/280))
- **A library's hook** - a library calling a function a requiring script defines (`Definitions()` in
  PGBaseDefinitions) is no longer told the defining script is not required
  ([#279](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/279))
- **Usages of a Lua function** - references and code lens counts leave out the stubs, which declare a function
  and never use it ([#279](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/279))
- **Panels in a window of several projects** - every panel belongs to one project for its whole life
  ([#276](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/276))
  - A panel opened while one project ran kept following the editor in front once a second project
    started, and stopped receiving its project's refreshes; it now stays on the project it opened for
  - The localisation editor filed its tabs by file alone, so a dependency's file opened from a second
    project revealed the first project's tab; every project's index update re-read every tab
  - The encyclopedia was one panel for the window, reloaded through whichever project opened it last;
    the model inspector likewise. Both are one panel per project now
  - The effective-object document was keyed by the object alone, so two projects asking for one object
    shared it; the project now travels in the document, which also keeps it across a window reload
  - Converting or exporting from the localisation editor acted on the remembered project, or asked for
    one; it acts on the editor's own
  - Panel titles name the project once the window runs more than one

- **Project-wide suppression re-analysed the workspace** - adding one from a quick fix revalidated every
  document in every language. It now filters the diagnostics already shown and sends only the documents
  that lose one; nothing is analysed again

- **Command not found from a quick fix** - "Suppress across the project" and "Create localisation key"
  failed with `command 'aet-eaw-edit.lsp...' not found`. The server announces its commands in one batch,
  the batch collided with commands the extension registers itself and was dropped whole; the extension now
  forwards every server command itself

- **Particle energy** - a particle system carries the game's energy setting: an ordinary emitter spawns with
  it as its odds and bears its particles at its share of their speed, a mesh-vertex emitter takes its share
  of the count, and a weather field draws its share of its particles. It is 1.0 for every system the preview
  shows, as in the game, where only weather phases, planet corruption, transport dust and surface effects
  change it ([#262](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/262))
- **Cube-shaped spawn and velocity volumes** - drawn at their full size: the file stores a cube's half-extent,
  and the preview halved it again ([#262](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/262))
- **Streak length** - a tailed particle's streak reaches the tail size times its speed across the view over
  the emitter's ceiling, plus one, as the game draws it; the ceiling is the fastest the emitter's velocity
  can throw a particle plus its gravity and acceleration, or a fixed 1000 for an emitter linked to its
  parent's motion; the previous formula came from an editor's emulation
  ([#262](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/262))
- **Wind controls follow the maps** - the direction control is named for what it sets, the heading the wind
  blows towards, in whole degrees; the speed runs from 0 to 10, the range the shipped maps declare, and starts
  at the game's default of 2 at heading 0
- **Wind on ordinary emitters** - an emitter that declares itself affected by wind accelerates by half the
  viewer's wind every frame, as the game applies it; it used to be thrown by the whole wind once at birth, a
  rule taken from an editor's emulation rather than the engine
  ([#262](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/262))
- **Preview and localisation texts** - tooltips and notes name the state and stop: no corpus counts, no second
  person, no full stop on a one-clause tooltip, straight apostrophes
- **Weather emitters play as the game plays them** - rain, snow, sleet and ash are a field around the camera:
  every particle is born at once inside a cube of the declared size, none ever dies, one that leaves a face
  comes back through the opposite one, and what is drawn is the copy inside the cube around the point the
  declared offset in front of the camera. The fade by distance multiplies the colour of an additive emitter and
  the alpha otherwise, computed as the game computes it. The per-emitter ceiling is the game's 5003. A weather
  system used to emit once at the origin and drift off
  ([#262](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/262))
  - A field that declares itself affected by wind drifts with the viewer's wind at five times its speed, every
    step, as the game applies it; nothing is added at birth, and the streaks tilt along the drift
- **Registry files reported as read by nothing** - `GameObjectFiles.xml`, `CampaignFiles.xml` and every other
  registry the game opens by name are registered under their own name, so the "No registry names ..." warning
  no longer appears on the registry itself; it still appears on a file nothing names
  ([#269](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/269))
- **Shader note on particle systems** - "No shader sources are reachable" is shown only for a scene that asked for
  an effect under the Game renderer; a particle system opened with the note about shaders it was not drawing with
- **Renderer switch on a particle file** - the Effects section withheld its Renderer control from a particle file,
  although its emitters are drawn through the engine's own effects under Game; the control is offered there, and
  its Game tooltip counts the emitters an effect reaches along with the sub-meshes
  ([#261](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/261))
- **Loading cover on a particle file** - a particle system opened on its own is a scene with one part, asked
  for as a particle system rather than as geometry; the cover counted geometry alone and stayed over the field
  for the full idle deadline, hiding the first eight seconds of any effect opened this way
  ([#261](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/261))
- **Frozen field facing the camera** - a frozen particle batch drawn through its engine effect is built again
  whenever the camera turns, as the game rebuilds its corners against the camera at every draw; the asteroid
  field's rocks faced wherever the camera stood when the field froze and showed their edges from anywhere else
  ([#261](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/261))
- **Hardpoint without an Attachment_Bone** - both findings are errors and say what the game does, measured on the
  2024 build: the hardpoint is placed at `Fire_Bone_A`, or at the map origin with that unset too; its
  `Model_To_Attach` is never attached; a targetable one draws its reticle in the screen corner and, at the origin,
  is never hit, so the unit is never destroyed. The "screen root" the message named does not exist
- **Bone names with a dot** - the model tree, the inspector and the preview's own bone lookups read the name the
  exporter wrote; three.js drops `.` from a node name on load and `Weap_Turbo_LS_03_170._FP01` showed as
  `Weap_Turbo_LS_03_170_FP01` ([#265](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/265))
- **Vanilla library documentation** - the schema's stub per vanilla library (PGBase, PGCommands, PGEvents,
  PGStateMachine, PGTaskForce and the rest) is read for hover and parameters, without turning a library's
  functions into engine globals: a call without the library's `require` is still reported, and a library
  function can still be renamed across the library and its callers
- **`<Base>` values** - read; the HTML parser underneath treated `<Base>` as an empty element (2 vanilla files)
- **Panel refreshes during startup** - model preview, story graph and localisation editor refresh once when the scan
  completes, not after every scan stage
- **Lua analyzer and a scripts folder not created yet** - the analyzer's workspace keeps the case on disk of the part
  that exists; it was handed over lower-cased, and no script in it was analyzed
- **A project's packed assets** - read from the archives the game loads: those its `Data\MegaFiles.xml` names, the
  patch and the sound archives, each name taken from the first project folder that has it
  ([#219](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/219),
  [#220](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/220),
  [#221](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/221))
  - A packed texture with no loose copy: no missing-file diagnostic, no missing-texture marker in the model preview
  - A project's own `Data\MegaFiles.xml` replaces the game's list; dependencies count, the leaf project first
  - Model preview with the expansion configured: the base game's loose files rank below every archive, as in the game
- **A particle system saved by the Particle Editor** - opens in the model preview; the editor's own link-group chunk
  was refused as malformed ([#163](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/163), the reader
  half)
  - A chunk or property the game's reader has no case for is skipped as the game skips it, and listed in the
    preview's problems as a warning; known editor data the game leaves unapplied (the link group, property 0x06) is
    listed as information
  - Six properties the game stores and the reference viewer skips are read: colour variation, priority ticket,
    visibility, depth sort, weather cutoff distance, wind disturbance
  - Emitter blocks read in any order, as the game reads them; a chunk that is not an emitter inside the emitter list
    is still refused, as the game refuses it
  - **Re-validate Workspace** reads every loose particle file and lists the same findings in the Problems view, a
    file the game would fail to load as an error; never at startup or on opening a preview
  - A particle's random alpha offset varies both ways, within the declared variation, as the game draws it; it
    only ever added before
  - Emitters update and draw in priority-ticket order, and a spawn link names the emitter whose ticket matches, as
    the game resolves them after loading; every shipped file numbers its tickets in file order, so only a
    reordered file looks different

### Diagnostic IDs

- **New** - `Syntax3001` to `Syntax3009` (files the game drops), `XmlStrictness1` to `XmlStrictness6`
- **New, Lua analyzer** - `Syntax3010` (a Lua syntax error, while the analyzer runs), `LuaAnalyzer1` to
  `LuaAnalyzer10` (one per analyzer rule kept)
- **New, state machine** - `Engine8` to `Engine13` (`aetswg-011-0008` to `aetswg-011-0013`)
- **New, reused script state** - `Engine14` to `Engine17` (`aetswg-011-0014` to `aetswg-011-0017`)
- **New, Lua calls** - `Engine18` (`aetswg-011-0018`, a call fitting none of an engine function's call forms) and
  `LuaAnalyzer11` (`aetswg-016-0011`, an argument past a Lua function's parameters)
- **New, engine members** - `LuaAnalyzer12` (`aetswg-016-0012`, a member an engine type does not have, such as
  `Is_Evil` on a player)
- **New, Lua 5.1 syntax** - `Syntax3011` (`aetswg-012-3011`)
- **New, particle files** - `Preview22` (`aetswg-014-0022`, data the game's reader has no case for) and
  `Preview23` (`aetswg-014-0023`, editor data the game leaves unapplied)
- **New, hardpoint mode rows** - `CrossTag31` (`aetswg-007-0031`, a row that never applies) and `CrossTag32`
  (`aetswg-007-0032`, a hardpoint that never fires)
- **New, Lua_Script** - `Assets16` to `Assets20` (`aetswg-004-0016` to `aetswg-004-0020`: missing, backslash,
  `..`, extension, outside GameObject)
- **New, Lua imports** - `Structure19` (`aetswg-006-0019`, a library global the script does not require) and
  `Structure20` (`aetswg-006-0020`, a cyclic require); both were reported without an id, so they showed no code
  and could not be suppressed
- **New, story handlers** - `References36` (`aetswg-001-0036`, a `StoryModeEvents` key that matches its event only
  by case, which the game never reaches)
- **Retired** - `Structure8` (`aetswg-006-0008`) is no longer emitted; the number is never reused
- **Retired** - `Symbols3` (`aetswg-010-0003`), one name defined in two types: every lookup names its type now,
  so that is two objects, as it is to the game, and nothing to warn about; the number is never reused

### Breaking changes

- **Dependency localisation files are read-only** - saving, adding a language, converting and exporting
  refuse a file of a dependency, as the story editor already did; copy the file into the project's text
  directory to override it ([#276](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/276))
- **Default baseline source** - the default is the newest baseline release, not the repository's `main`.
  `aet-eaw-edit.lsp.source.baseline.url` keeps working as a custom source
  ([#267](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/267))
- **`aetswg-006-0008` suppressions** - silence nothing; structural findings carry the per-category IDs above
- **`.aetswg/suppressions.json`** - document version 2, migrated once on load; the migration adds `aetswg-015-0006`
- **Windows x64 only** - the extension is published for `win32-x64` alone; the separate server archive is gone
- **Lua without the analyzer** - completion covers string arguments only (game objects, text keys, modules); no code
  lenses, no inlay hints, no hover for the workspace's own functions and types
- **Settings removed** - `aet-eaw-edit.features.lua.codeLens`, `aet-eaw-edit.features.lua.inlayHints`; both come
  from the analyzer
- **Feature flags removed** - every `aet-eaw-edit.features.*` setting but `aet-eaw-edit.features.preview.energyPool`;
  a feature cannot be switched off, and a set key shows as unknown
  ([#295](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/295))
  - Renamed: `aet-eaw-edit.features.tools.storyEditing` is `aet-eaw-edit.experimental.storyEditing`,
    `aet-eaw-edit.features.tools.storySimulator` is `aet-eaw-edit.experimental.storySimulator`
- **`aet-eaw-edit.lsp.enabled` removed** - a `.pgproj` or a mod's folder starts the server; *Disable (Workspace)* on
  the extension keeps it off in a workspace
- **More settings removed** - `aet-eaw-edit.lsp.locale` (no translation existed), `aet-eaw-edit.modVerify.enabled` and
  `aet-eaw-edit.modVerify.executable` (read by nothing), `aet-eaw-edit.shaders.sourceUrl`
- **`aet-eaw-edit.lsp.debug.traceServer` is `aet-eaw-edit.lsp.debug.trace.server`** - the trace now covers the
  handshake: `initialize` and its result are traced at the level set, where they were traced as bare message names
  before the level applied; a value under the old name is not read
- **Story simulator options moved into the simulator** - `aet-eaw-edit.storySimulator.autoResume` is *Resume after
  an answer* and `aet-eaw-edit.storySimulator.assumeMediaCompletes` is *Speech and movies finish on their own*, two
  toggles beside *Break on gates* in the transport. Resume is kept per viewer; the media option belongs to the run,
  changes it from the next tick on and holds through Back and Restart
- **Encyclopedia screen moved into the preview** - `aet-eaw-edit.encyclopedia.screenWidth` and
  `aet-eaw-edit.encyclopedia.screenHeight` are the *Screen* dropdown in the encyclopedia preview: the common
  resolutions and the game's own detail presets, 1920x1080 by default, kept per user. A change redraws every
  open card, with no server restart; the Mod Browser's card is drawn for the same screen
- **Lua debugger settings moved to `launch.json`** - `aet-eaw-edit.game.executable` is `program`,
  `aet-eaw-edit.game.luaDebugHost` is `host`, `aet-eaw-edit.game.luaDebugPort` is `port`,
  `aet-eaw-edit.game.unsafeTableExpansion` is `unsafeTableExpansion`; `aet-eaw-edit.game.arguments` is `args`, which
  comes after the mod chain
- **`---@xmlref`** - no longer read; the tag is `---@aetref`
- **Archives no list names** - no longer count as present; an archive under an art or audio folder that no
  `MegaFiles.xml` names is never loaded by the game

## 0.4.1

Requires server 0.4.1. A 0.4.0 server reads schema 2.2.0 without three tags and reports them as unknown.

### Features

- **Schema from releases** - the server reads the newest compatible
  [eaw-schema](https://github.com/AlamoEngine-Tools/eaw-schema/releases) release instead of its `main` branch
  - Cached per release; a release already cached loads without a request
  - Offline start loads the cached release; 0.4.0 loaded no schema at all offline
  - Default branch only when no release is reachable or cached
  - `aet-eaw-edit.lsp.schema.url` still overrides
- **Preview from XML** - lightbulb **Preview model X.ALO** on any value naming a model, multi-line values included
  - A missing model is offered disabled, with the reason
- **Preview by name** - **EaWEdit: Preview Model** without an argument lists every model of the workspace and the game
- **Hand-off by file kind** - **Open in AloViewer** for a model, **Open in the Particle Editor** for a particle system
  - A file packed in a MEG archive is offered disabled
- **Bug report info** - **EaWEdit: Copy Bug Report Info**: versions, flags and counts, never a path or a name
  - Opt-in extended tier: dependency shape, index and bone cache statistics
- **Report a diagnostic** - code action `Report <ID> on GitHub`: the issue form filled with the diagnostic and its
  range
  - Long ranges cut to the first and last 20 lines; lines over 400 characters cut
- **Object name collisions** - `Symbols5` warns on both objects when two GameObjectType names share the engine's
  CRC32 name hash; vanilla has none
- **Typed tuple slots** - hover, completion and checks per slot in tuple lists
  - Per-slot enum, model and asset checks under their own IDs, so a `replace` override of the tag keeps them
  - Music lists take any number of environment and music event pairs; the environment is the new `MapEnvironment`
    enum, also used by `Land_Terrain_Model_Mapping`

### Fixes

- **Type containers** - objects in containers whose element names no schema type (`<GroundInfantry>`, `<Decal>`, 12
  containers in vanilla) validate as the container's type; their `ValidationOverride` entries apply again
- **AnimationType** - the engine's 117 animation names; 55 valid names were false errors, 57 suffixed names false passes
- **Per-faction lists** (`Tactical_Buildable_Objects_Campaign`, `Tactical_Buildable_Objects_Multiplayer`,
  `Presence_Induced_Animations`) - read as the engine reads them: a key, then the items it owns, until the next key
  - New checks: an item continuing a previous key, an item naming a key, a repeated key, a value of the wrong kind,
    a list replaced in a variant
  - A variant replaces the list, as the engine does; 0.4.0 merged it
- **`AI_Player_Control`** - a name reference list
- **Particle Editor on models** - no longer offered for plain models
  ([#163](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/163), the hand-off half)
- **Model inspector** - the Geometry box opens on its vertex table

### Diagnostic IDs

- **Renamed, numbers unchanged** - suppressions keep working
  - `References13` `PerFactionObjectList` -> `ListMap`
  - `References25` `PerFactionObjectListUnknownFaction` -> `ListMapFirstItemNotAKey`
  - `References26` `PerFactionObjectListEmpty` -> `ListMapEmptyValue`
- **New** - `References31` to `References35`, `Enums19`, `Assets13` to `Assets15`, `Symbols5`

### Building and releasing

- **Workspace setup** - `setup-workspace.sh` / `setup-workspace.ps1` clone ModVerify, PetroglyphTools and the schema
  at the commits `workspace.deps` names
- **CI** - builds and tests on Windows and Ubuntu; Ubuntu tests report only, see
  [#169](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/169)
- **Releases** - GitHub Actions: **Prepare Release**, then **Release**

## 0.4.0

### Features

- **Story simulator** - off by default, flag `aet-eaw-edit.features.tools.storySimulator`.
  See [#90](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/90).
  - Runs a campaign forward in 1 s ticks by the engine's event rules, measured from the game binary: push arming,
    campaign-wide trigger rewards, resets, disables, timers, flag defaults, owed speech and movie completions
  - World as a fact table seeded from the campaign XML; every trigger the game decides becomes an author decision -
    capture, build, destroy, battle outcome, script event, or assume met
  - Campaign scripts as their `PGStateMachine`, read statically from each state's `OnEnter`; state nodes and links join
    the graph
  - Dock at three levels: state chip, decision, inventories with flyouts, transport in the foot
  - The decision the story hangs on opens by itself, its node centred
  - Flow along edges, fire counts, gate meters, breakpoints, lenses, filterable trace; rewind replays the same answers
  - **Rule out**: the author's call that a listener will not fire this run - it stays armed but leaves the decisions
  - Settings `aet-eaw-edit.storySimulator.assumeMediaCompletes` and `.autoResume`, both on
  - Not simulated: movement, production, combat, AI

- **Battles as sub-graphs** - a tactical mission is its own story graph behind a portal.
  See [#81](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/81).
  - Galactic graph shows each battle as one portal; the battle graph shows the galactic events that link it in as
    portals back
  - Campaign Editor view: battles in play order with their plot files and script; a battle opens its graph
  - Filters and the reachable-from chain run inside a panel's scope
  - A battle runs as its own session on its own clock, seeded with the galaxy's flags; the galaxy pauses and says so
  - `LINK_TACTICAL` holds gameplay time as the game does - only `STORY_ELAPSED` timers stand still
  - Won or lost from either panel: the battle's listeners fire, flag writes cross, galactic outcome listeners fire, and
    a rewind replays it as one step
  - Galactic session arms galactic listeners only - Underworld starts with 12 decisions instead of 543
  - Saved layout covers every node kind by id; older sidecars read unchanged

- **Engine links** - a new edge kind with its own dash-dot style and colour-key entry.
  - Speech to its `STORY_SPEECH_DONE`, movie to `STORY_MOVIE_DONE`, tutorial dialog to its `Continue_Tutorial`
    listeners, a battle stub to its outcome listeners
  - Never a prerequisite: lifecycle and reachability ignore them
  - Underworld 608 speech links, Rebel 364, Empire 263

- **Lua debugger** - off by default, flag `aet-eaw-edit.features.lua.debugger`.
  See [#142](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/142).
  - With thanks to **EvilBobTheBob** ([@andrewfullard](https://github.com/andrewfullard)), whose [
    `eaw-lua-debugger`](https://github.com/andrewfullard/eaw-lua-debugger) documented the game's Lua debug protocol.
    Built against that description; no code redistributed
  - Debug type **Empire at War Lua** for the game's debug build
  - Breakpoints in project scripts; attach to a running game, or launch it with the mod chain
  - Call stack, locals, watches, hovers, Lua Debug Console
  - **Lua Scripts** view: every running script instance with its coroutine threads
  - Adapter is the language server binary in a second mode, nothing extra to install
  - Settings under `aet-eaw-edit.game.*`
  - Limits inherited from the game, reported as such: no breakpoint conditions, whole game frozen while stopped, pause
    at the next Lua line, locals from the source parse, table expansion only with the unsafe switch
  - Launch refuses a layer outside `Data/` or with a space in its path
    ([#144](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/144))

- **Model preview** - flag `aet-eaw-edit.features.tools.modelPreview`, on by default.
  See [#137](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/137).
  - **Alamo Model Preview** editor for `.alo` and `.ala`
  - **Preview Assembled Unit**: a GameObject as the game builds it - hardpoints on their bones, movable turrets, firing
    arcs, team colour
  - *Model* lens: model tree, LOD and ALT levels, skeleton, cameras, inspector, scene and light settings
  - *Animation* lens: clip library by family, action and take; the game's loop rule; transport; playback speed
  - *Gameplay* lens: weapons and abilities, shields, hardpoint destroy and repair, damage log naming the armour type per
    hit
  - Particle systems: effects, groups, emitters; saved shots
  - Handoff to AloViewer and the Particle Editor via `aet-eaw-edit.tools.*`
  - **Set Up Base Shader Sources**: Petroglyph's published sources into `aet-eaw-edit.shaders.directory`; never
    redistributed
  - Needs `aet-eaw-edit.lsp.source.baseGameDirectory` and `expansionDirectory`
  - Not covered: sounds, animation SFX maps

- **Encyclopedia popup preview** - flag `aet-eaw-edit.features.tools.encyclopedia`, on by default. Read-only.
  - **Preview Encyclopedia Popup**: the in-game tooltip card
  - Icon, name, class line, `Encyclopedia_Text`, ship names, faction switch
  - Body text wraps by CHARACTER BUDGET, as the engine wraps it - not by measured width
  - Card geometry from `CommandBarComponents.xml` and the `Encyclopedia_*_Offset` constants, so a mod that moves them
    moves the card
  - Screen size for the wrap budget: `aet-eaw-edit.encyclopedia.screenWidth` and `.screenHeight`
  - Game language from `aet-eaw-edit.lsp.localisation.language`

- **Mega-texture icons**
  - Game icons baked into the baseline
  - A project's own `mt_commandbar` replaces them wholesale, as in the engine
  - `.pgproj` `icons` node: `megaTexture` (atlas pair, no extension), `sourceRoots` (loose files)
  - Icon sources resolve per layer, so a referenced project's icons are found
  - Diagnostics: missing everywhere = error; in sources but not in the mega texture = warning to rebuild

- **About 45 new XML checks from the engine's own rules.** Schema audited tag by tag against the game's parser over 24
  sweeps; value handlers 105 to 150, cross-tag rules 2 to 14.
  - Unknown or misspelled tags, with a suggestion; unnamed objects; missing required tags
  - Numeric ranges: angles, percentages, counts, durations
  - Tags required or forbidden together; tag comparisons (damage vs chase radius, respawn min vs max)
  - `Land_Damage_*` trio lengths ([#102](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/102)); capture
    clone without eject ([#103](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/103)); death animations
    on the model ([#104](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/104)); absorb settings that
    heal nothing ([#106](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/106))
  - Standalone space-map special weapons
    ([#98](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/98), [#99](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/99));
    attack distance beyond hardpoint range ([#101](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/101))
  - Variant chains too deep, cyclic, or with a missing base; case-sensitive tags; engine text limits
  - Missing or misnamed tactical maps are errors
    ([#132](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/132))
  - `Excluded_Unit_Categories` accepts a list
    ([#123](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/123)); model names with spaces resolve
    ([#124](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/124)); `Debug_Hot_Key_Load_Map_Script` is a
    plot-file reference ([#109](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/109))
  - No `Tactical_Health` rule: the shipped game matches it on no unit and the engine never compares the totals
    ([#100](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/100)). Instead, three hardpoint faults that
    make a unit unkillable: no attachment bone, missing or duplicated collision mesh, collision mesh on no model
  - Model textures checked: a texture named inside an `.alo` that exists nowhere is reported on the tag that pulls the
    model in
  - A reference that cannot be checked (no baseline, no game directory) is reported as such under its own id, not as
    broken

- **Story graph improvements**
  - Colour key flyout for node, border and edge styles
    ([#128](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/128))
  - Reachability filter isolates an event's chain
    ([#126](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/126))
  - Lightweight overview keeps campaigns of 1000+ events responsive
    ([#131](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/131))
  - Branch filter facets ([#130](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/130)); problems bar
    follows the filter ([#129](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/129)); nodes and boxes
    aligned ([#127](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/127))
  - Optional story params no longer demanded
    ([#125](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/125)); `STORY_ELAPSED` accepts
    `Event_Param2` ([#134](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/134))
  - Enum-typed param slots complete; a `Planet` slot proposes planets
  - Every story param has a label: the property view names the slot instead of "Param 3"
  - Diagnostics mark the element that caused them, not the start of the event's line
  - Seven event and reward slots the engine takes empty are no longer demanded, measured against the shipped campaigns

- **Graphs from referenced projects open read-only.** A project reached through `projectReferences` is a library: its
  graphs are inspectable, and Edit mode is disabled with the owning project named.

- **Localisation commands**
  - **Set Localisation Project Format** writes `localisation.type`
    ([#121](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/121))
  - **Open Localisation File as Text**, **Refresh Localisation Files**, **Convert Localisation File to Another Format**,
    **Export Localisation to DAT**

- **Localisation editor in editor tabs**
  - **Localisation Editor** view; **Text files** and **Credits files**; one grid tab per file, splittable
  - Staged edits, explicit **Save** with a count; one all-or-nothing write; refused if the file changed on disk
  - **Validate** without writing, on open and on demand
  - Saves rewrite changed rows only; quoting, comments and line endings preserved
  - Inherited rows hidden by default; **Reset to inherited value**
  - Language columns from a header gear; filter by text, wildcard or regex
  - **Add language** and **Fill language** on the dock
  - Compiled `.dat` files editable for `"type": "DAT"` projects
  - Removed: `aet-eaw-edit.localisation.editorEnabled`

- **Credits files as their own editor**
  - Ordered, position-addressed rows: insert above and below, move, delete
  - Blank spacer rows (`[TBL]`) shown as rules; tile library of the three line kinds
  - Directives `HEADER` and `CENTER` from a dropdown
  - Detection by engine naming (`credits*`) or `localisation.credits` in the `.pgproj`
  - Export writes `CreditsText_LANGUAGE.dat` in file order
  - Preview crawl: staged rows as the game plays them, fixed reading pace, reduced-motion fallback

- **Diagnostic suppression in every language.**
  See [#66](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/66), [#67](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/67), [#69](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/69).
  - Directives: `<!-- aetswg:suppress ... -->` (XML), `-- aetswg:suppress ...` (Lua), `# aetswg:suppress ...` (dialog)
  - Scopes: next item; enclosing declaration (`-object`); file (`-file`); project (`.aetswg/suppressions.json`)
  - Comma lists, `reason::` notes, group wildcards (`aetswg-004-*`)
  - Quick fixes write the directive, narrowest scope first
  - Unreadable directives reported on the comment; good entries in the same list still apply

- **Stable diagnostic ids** `aetswg-<group>-<number>`, shown next to every message.
  See [#68](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/68).
  - Groups classify the problem, not the language; one id per distinct problem
  - Lua parse errors keep Loretta's number: `LUA1003` = `aetswg-012-1003`

- **Shared chrome**
  - Story graph and localisation docks: one tile grid, one section style, one dock width
  - Codicons replace typed glyphs; filter controls share the graph editor's styling
  - Localisation and Story views show "Loading..." before the scan completes

### Improvements

- **Faster startup on layered projects.** Measured on a five-project mod.
  - Model bones and the textures inside each `.alo` are extracted once and cached per project; a restart re-reads only
    what changed (20.0 s to 0.12 s)
  - An edit in a referenced project no longer re-parses every project that references it - staleness is keyed on what a
    document actually reads across a project boundary
  - Opening a story file no longer builds every campaign model in the workspace (7.9 s to 0.6 s)
  - Workspace diagnostics sweep 83.5 s to 22 s
  - A slow document is named in the log with its cost, so a pathological file can be found

- **Watchers cover referenced projects.** An edit in a project reached through `projectReferences` now refreshes the
  workspace; before, only the open folder was watched.

- **Typed project files.** `.pgproj`, `.aetswg/story-layout.json`, `.aetswg/suppressions.json` and workspace settings
  carry `_type` and `_typeVersion` and are migrated on format changes.
  - Sidecars migrate in place
  - A `.pgproj` migration is offered once per project per session, with a note on what changed, and proposes an `icons`
    node where icon sources exist

- **Schema version check.** The schema manifest declares `schemaVersion`.
  - Major version too new: refused with an update message
  - Older schemas: load as before
  - A tag whose value shape the extension cannot interpret: validation withheld, not guessed

- **Fonts name the game's face and degrade.** Text that imitates the game asks for the real font and falls back through
  metric-compatible substitutes, so a machine without it is close rather than wrong. No font is redistributed.

### Bug fixes

- **Re-validate Workspace** covers XML, Lua and dialog; one language failing no longer stops the rest.

- **Campaign story attachments** validated as you type.
  - A `Faction, PlotFile` tuple in a faction-specific tag: error with a quick fix
  - A faction attached twice: warning (same manifest) or error (different manifests)
  - The faction half of a `<Story_Name>` tuple is a real reference: navigation, rename, unknown-faction check
  - Broken story-chain links come from the live chain and update on every edit

- **Metafile override rule.** A registry (`GameObjectFiles.xml`, `CampaignFiles.xml`, ...) shipped by several layers
  resolves to the highest-ranked copy only, as in the engine. Entries a mod's copy omits are no longer indexed from a
  dependency's; expect previously masked unknown-reference reports.

- **Lua annotations survive a warm start.** A script served from the index cache contributed no `@class`, `@param` or
  `@return` to completion and hover until it was next edited.

- **Dropped story events land where they were dropped.** The reserved position was keyed differently from the one the
  graph looked it up by, so the node was placed beside its neighbours instead.

- **Asset references resolve game-relative**, so `Data\...` and `./Data/...` spellings and a workspace's own packed
  assets are found.

### Security

- **Webview image sources validated.** Only `data:image/<subtype>;base64,...` reaches an `<img>`; anything else renders
  nothing rather than being fetched.
- **Workflow token scoped** to `contents: read`.
- **Dependencies patched**: `brace-expansion` (reachable from the shipped language client), `fast-uri`, `js-yaml`,
  `serialize-javascript`.

### Breaking changes

- **Settings moved.** Read by the preview, the encyclopedia card and the asset checks, not ModVerify alone.
  - `aet-eaw-edit.modVerify.baseGameDirectory` -> `aet-eaw-edit.lsp.source.baseGameDirectory`
  - `aet-eaw-edit.modVerify.expansionDirectory` -> `aet-eaw-edit.lsp.source.expansionDirectory`

- **`<!-- lsp:suppress duplicate-symbol -->` is no longer honoured**; replace with
  `<!-- aetswg:suppress aetswg-010-0001 -->`. `<!-- <Override Name="..."/> -->` is unchanged: a declaration of intended
  shadowing, not a suppression.

- **Baseline format 5 and index format 8.** Both are rebuilt automatically; an older cache is discarded rather than
  read.

### Dependencies

React 19; current language client, VS Code typings, ESLint and build tooling. Held back:

- `elkjs` - the auto-arrange plugin supports 0.8.x only
- `typescript` - the ESLint plugin does not accept 7.x
- `@vscode/codicons` - the latest version is a prerelease

## 0.3.1

### Improvements

- **Story graph on very large campaigns.** A campaign with over a thousand events opens near-instantly and stays
  responsive.
  - Zoomed out: a lightweight overview of branch-coloured tiles, titles fading in with zoom
  - Zoomed in: real, interactive nodes for the visible area only
  - Minimap, swimlanes, Fit, Arrange and jump-to-problem work against the overview
  - Edit mode no longer renders the whole graph for a change

### Bug fixes

- **Generic `Story_Name` attachments** are discovered, navigated and validated.
  - The flat `Faction, PlotFile[, Faction, PlotFile ...]` tuple form (used by EaWX, and the only form for non-major
    factions)
  - Merged with `Rebel_Story_Name`, `Empire_Story_Name` and `Underworld_Story_Name` into one (faction, plot) list, as in
    the engine

## 0.3.0

### Features

- **Auto-close XML tags.** Typing the `>` of an opening tag inserts `</Tag>` and places the cursor between the two.
  - Left alone: self-closing tags, closing tags, comments, processing instructions, elements already closed
  - Source casing preserved
  - Opt-out: `aet-eaw-edit.features.xml.autoCloseTag`
  - Needs `editor.formatOnType`; linked editing of tag pairs needs `editor.linkedEditing`; both cross-linked from the
    extension's settings

- **Variant inheritance at a glance.**
  See [#73](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/73), [#63](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/63).
  - Inline marks on overriding tags: `overrides 99`, `adds to 3 inherited`
  - *Show effective object* names the replaced value next to each overridden tag
  - Additive tags (accumulated by the engine, e.g. `Death_Clone`) called out where set

- **Galactic ability lists resolve.** `GameConstants` ability names (`Activated_Sabotage_Ability_Names` and its nine
  siblings) and `BlackMarketItem.Ability_Names` are references: Ctrl+Click navigates, unknown names are flagged. Matched
  across owners, as the engine accepts them.

- **`Campaign.Autoresolve_Exclusion_Locations`** understood as a (planet, mode) pair list.
  - Planets navigable and validated
  - Modes checked against the known battle modes
  - A planet without a mode reported (it throws every following pair out of step)

- **Hardpoint bone validation.** See [#53](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/53).
  - `Is_Destroyable` without `Attachment_Bone`: error - the hardpoint becomes indestructible
  - `Attachment_Bone`, `Collision_Mesh`, `Damage_Decal`, `Damage_Particles` checked against every mounting unit's
    models, through variant inheritance
  - `Turret_Bone_Name`, `Barrel_Bone_Name` checked against the hardpoint's `Model_To_Attach`; `Fire_Bone_A`/`_B` follow
    `Is_Turret`
  - Checked from both the hardpoint file and the unit file
  - Unreadable model bones reported, never silently passed

- **`|` in plain reference lists** flagged: the engine treats it as another separator (AND), not OR. Quick fix rewrites
  with commas; tags documented for OR-expressions (e.g. `Required_Special_Structures`) exempt.
  See [#64](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/64).

- **Story-dialog navigation and hints** for `.txt` scripts under `directories.storyDialog`.
  - Inlay hints (`aet-eaw-edit.features.dialog.inlayHints`): localisation text after `TEXT`/`TITLE` lines, or a MISSING
    marker
  - Go to definition (`aet-eaw-edit.features.dialog.goToDefinition`): from `DIALOG`, `MOVIE`/`MOVIE_ONCE` and `SFX`
    arguments to the XML object

- **Story navigator and read-only graph viewer** (`aet-eaw-edit.features.tools.storyEditor` +
  `aet-eaw-edit.features.story.discovery`).
  See [#87](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/87).
  - *EaWEdit: Story* view: campaign, faction, plot threads, attached Lua scripts; suspended threads marked
  - Graph panel (*EaWEdit: Open Story Graph*): auto-laid-out event flow, AND/OR junctions, cross-file portals, tactical
    plots
  - Node colours by lifecycle; unreachable events dimmed; schema-untested types dashed
  - Toolbar filters: name, branch, lifecycle
  - Event property view with *Open XML* and *Reachable from here*
  - Live refresh on edits

- **Cross-language story rename** (`aet-eaw-edit.features.story.rename`).
  See [#85](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/85).
  - Events, flags and AI-notification ids renamed across threads and scripts in one workspace edit
  - Refused for an event name defined more than once
  - Flag names capped at the engine's 31 characters

- **Cross-language story symbols** (`aet-eaw-edit.features.story.symbols`).
  See [#84](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/84).
  - Event names, flags and AI-notification ids indexed across XML and Lua
  - Go to definition from `Prereq` tokens and `TRIGGER_EVENT` parameters to the event; from `STORY_AI_NOTIFICATION` ids
    to the Lua `Story_Event("...")` call; `StoryModeEvents` keys and `Check_Story_Flag` arguments linked back
  - Typed story parameters (planets, units, factions, speech events) are full references with hover and validation;
    `None`/`null`/`Default` exempt

- **Story campaign graph diagnostics** (`aet-eaw-edit.features.story.graphDiagnostics`).
  See [#83](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/83).
  - Dangling or cyclic prerequisites
  - Duplicate event names in one file
  - Ambiguous campaign-global `TRIGGER_EVENT` targets
  - Events that can never fire
  - Suspended plots nothing activates
  - Deviations from the documented tag order
  - Flag names over 31 characters

- **Campaign story-chain discovery** (`aet-eaw-edit.features.story.discovery`).
  See [#82](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/82).
  - Campaigns, plot manifests and thread files followed from `CampaignFiles.xml` and typed
  - Story event and reward parameter validation and completion
  - Broken links (`*_Story_Name`, plot entries, tactical plots, malformed manifests) reported on the referencing line

- **Story-dialog language service** (`aet-eaw-edit.features.dialog.diagnostics`).
  See [#89](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/89).
  - Unknown commands, wrong argument counts and types, untested-command warnings
  - Reference checks: `TEXT`/`TITLE` keys, `DIALOG` speech events, `MOVIE`/`MOVIE_ONCE`, `SFX`
  - Scope declared in the `.pgproj` `directories.storyDialog` node
  - Story events cross-checked: unresolved `Story_Dialog`, `Story_Chapter` naming an undefined chapter

### Bug fixes

- **Go to definition on 36 more tags**, previously never indexed as references, now navigable and validated. Includes
  skirmish AI force lists, faction `Allies`/`Enemies`, `Preferred_Pathfinder_Types`, random-story unit lists, and bone,
  icon, map and localisation references. See [#77](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/77).

- **Go to definition on the SFX half of tuple sound tags** (`SFXEvent_Hardpoint_Destroyed`, `SFXEvent_Attack_Hardpoint`,
  GUI ability toggles). See [#78](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/78).

- **Inlay hints and code lenses refresh after localisation changes**: edits, added languages and on-disk changes now
  notify the editor. See [#45](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/45).

- **Additive tags keep their entries in *Show effective object***: each `Death_Clone` entry survives as its own element,
  base entries first, instead of a flattened, deduplicated value.

- **Multiple `<Prereq>` lines** on one story event are an OR of AND-groups, no longer reported as duplicates.
  See [#60](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/60).

- **Localisation editor icons** ship in the packaged VSIX; they were loaded from `node_modules`.

- **Hovering an XML comment** no longer logs a warning.
  See [#72](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/72).

## 0.2.0

### Breaking changes

- **`.pgproj` localisation moved out of `directories`.** `directories.text` and `directories.textResourceType` removed;
  new top-level `localisation` node:

  ```jsonc
  // Before (0.1.x)
  "directories": {
    "xml": ["data/xml"],
    "text": ["data/text"],
    "textResourceType": "Csv"
  }

  // After (0.2.0)
  "directories": {
    "xml": ["data/xml"]
  },
  "localisation": {
    "type": "CSV",
    "directory": "data/text"
  }
  ```

  - `type`: `CSV`, `DAT`, `XML` or `NLS` (uppercase)
  - A `.pgproj` in the old shape fails to load with a notification naming the fix
  - Full steps, including clearing cached
    indexes: [Upgrading from 0.1.x](https://aet-sweaw-modding.readthedocs.io/eaw-edit/setup/#upgrading-from-01x)

- **Multiple `.pgproj` files under one workspace root fail startup** with a notification listing them, instead of
  picking one at random. Remove the extras or open the subfolder.

### Features

- **Feature flags** (`aet-eaw-edit.features.*`) for XML, Lua and cross-language tooling; any change restarts the server.
  Off by default while in development: Lua hover, Lua diagnostics, localisation tooling.
- **Text editor overhaul.** See [#55](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/55).
- **Import existing localisation projects** into a `.pgproj`.
  See [#56](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/56).
- **`.pgproj` localisation support for all formats.**
  See [#57](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/57).
- **`.pgproj` localisation merge chains.**
  See [#58](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/58).

### Lua / EmmyLua support

- Layer-ranked `require()` resolution. See [#3](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/3).
- Relative `require()` support. See [#4](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/4).
- Cross-mod tier classification regression test suite.
  See [#5](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/5).
- Doc comment extraction into hover documentation.
  See [#6](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/6).
- Workspace Lua function hover documentation.
  See [#7](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/7).
- EmmyLua annotation parser and data model. See [#8](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/8).
- Workspace type registry (`LuaTypeIndex`). See [#9](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/9).
- `.d.lua` declaration file indexing. See [#10](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/10).
- Member access completion from `LuaTypeIndex`.
  See [#11](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/11).
- Type hover from `LuaTypeIndex`. See [#12](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/12).
- `LuaApiSchemaProvider` parses `@class` and `@field`.
  See [#13](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/13).

### Bug fixes

- `Land_Terrain_Model_Mapping` format. See [#23](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/23).
- `Presence_Induced_Animations` format. See [#24](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/24).
- Valid behaviours no longer flagged. See [#25](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/25).
- `SurfaceFX_Name` content. See [#27](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/27).
- Valid 64-bit category masks no longer flagged.
  See [#28](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/28).
- Valid ability names no longer flagged. See [#30](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/30).
- `Hardpoint::Damage_Particles` no longer flagged.
  See [#38](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/38).
- Min/Max Pitch. See [#40](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/40).
- `MSS_3D_Provider_Name` duplicate-tag flagging.
  See [#41](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/41).
- Multiple "Defaults". See [#42](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/42).
- `Factions.xml` music events. See [#43](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/43).
- `Land_Skirmish_Unit_Cap_By_Player_Count`.
  See [#44](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/44).
- Invalid-but-valid `Damage_To_Armor_Mod`.
  See [#47](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/47).
- Necessary duplicate tags no longer flagged.
  See [#48](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/48).
- Base game `Damage_Type`. See [#49](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/49).
- `TALK` recognised as a valid animation. See [#50](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/50).
- `Map_Load_Spawn_Table` spawn probability.
  See [#51](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/51).

## 0.1.2

- Hotfix for URI encoding and decoding causing cache misses.
  See [#20](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/20).

## 0.1.1

First public preview release.

- XML: completions, hover, diagnostics, go to definition, find all references, rename, code actions, code lens
- Variant inheritance: Show Effective Object resolves `Variant_Of_Existing_Type` chains
- Lua script indexing and diagnostics
- Localisation editor panel (CSV, XML, DAT, Properties)
- Mod project file (`.pgproj`) with multi-project references
- Server version check on startup, with a download prompt on mismatch
