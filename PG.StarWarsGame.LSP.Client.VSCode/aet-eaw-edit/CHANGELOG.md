# Changelog

## 0.6.0

### Features

- **A preview page per kind of game object** - planets, upgrades, teams and squadrons, units, and every
  other game object open on a page of their own in the Mod Browser, picked by the kinds the object has. A
  fighter or an infantry unit is a unit by the squadron or company that lists it, the game's own included:
  the baseline now records every squadron's and company's unit list. Every tile stays in its place for every
  entry, and one with nothing to show says why, such as No problems, Not in this project or Not a unit. The
  Relations tile lists everything the entry names, grouped by relation, and a unit's page adds its
  hardpoints, its active and passive abilities, its models and its SFX events. A tab too narrow for the
  columns stacks the tiles one to a row. Each page's default layout sizes its tiles to what they hold in
  the shipped games: Problems takes two thirds of a game object page's width, a long list is four or five
  rows tall, and a tile of one to three lines takes one or two. The Planet page leaves the Encyclopedia
  tile out until planet cards are drawn
  ([#347](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/347))
- **Preview pages arranged by hand** - Arrange tiles at the end of the breadcrumb bar turns a preview page
  into its own editor. A tile moves by its grip or the arrow keys, takes a size from its corner or its size
  menu, and hides by its eye. Add tile brings any tile of the page back, and a spacer keeps cells empty. The
  column count runs from 1 to 12, and lowering it places every tile again in reading order. The layout is
  kept per page, for every entry of the page in every project, in `~/.aetswg/settings/user.state.json`, and
  Reset to default deletes it. A tile a release adds is reported in the header and marked New in Add tile,
  never placed. A tile a release removes keeps its cells until it is removed from the layout. Every page has
  a layout, a story's and a battle's included, and a tile that does not apply says so: SFX Events on a
  planet, Active abilities on a planet or an upgrade, Hardpoints on an object without any that is not a unit
  ([#347](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/347))
- **A camera preset updated to the current view** - each camera preset row in the model preview carries an
  Update button that takes the camera's current position and angle into the preset, where it had to be
  deleted and made again. The preset keeps its name, so Opens with still applies it to everything bound to it.
  New camera preset is a `+` glyph under the rows' own actions
  ([#501](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/501))
- **Turret handles on hover, in every lens** - pointing at a turret in the model preview draws its yaw and pitch
  handles in Model, Animation and Gameplay, a skinned turret included, and every turret that turns gets them,
  one whose weapon declares no range too. A knob is taken anywhere inside it as drawn, never less than 14px,
  and the cursor shows when a knob can be taken and while it is held. With the arcs on in Gameplay the handles
  stay drawn as before. While a clip runs, the rest angle, the sweep and the aim turn on top of the pose the
  clip gives the turret, so a knob works during every clip
  ([#437](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/437))
- **Reset all turrets** - the model preview's Model state group on the stage carries one button that puts
  every turned turret back at the pose the model authored, in every lens, with the number of turned turrets
  inside it; it is disabled while none is turned and left out for a subject with no turret that turns
  ([#438](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/438))
- **A land unit on each map environment in the unit preview** - the Model state group on the stage carries a
  map environment pill for a unit. Its list offers the default model and each environment the unit's
  `Land_Terrain_Model_Mapping` names, with the model it gives; picking one assembles the unit on that model,
  by the first pair for the environment. The pick resets when the preview opens. A unit that maps no
  environment shows the pill disabled, with the reason
  ([#294](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/294))
- **Damage state and detail level as pills with a list** - the two sliders on the stage's bottom edge are
  pills: the glyph, the level and the mark of a list. The list's rows say what each level is - the health
  band a damage state covers, the meshes and triangles a detail level draws - and the pill's tooltip says it
  for the level shown, where a slider wrote it out beside itself. In Gameplay the damage state stays on
  screen, disabled, while the hull drives it
- **A ship's speed, an ion stun and disabled engines in the unit preview** - the right end of the stage's
  bottom edge carries a speed slider and two toggles for a unit, in every lens. The engine effects are drawn
  as bright as the game draws them at that speed: a fifth at rest, rising to full at `Max_Speed`.
  `Engines disabled` flickers them at up to a fifth, as a hit from a projectile that disables engines does,
  and `Ion stun` shows the `pi` effects of a unit for as long as it is on. The slider and `Engines disabled`
  are disabled, with the reason, for a type without the `SIMPLE_SPACE_LOCOMOTOR` behaviour, and `Ion stun`
  for one without `ION_STUN_EFFECT`. A model opened as a file has none of the three
- **A diagnostic for ion stun effects that never go out** - the game hides a unit's `pi` effects until it is
  ion stunned only for a type with the `ION_STUN_EFFECT` behaviour; a type without it draws the ones its
  model file shows from the start, and nothing ever hides them. `CrossTag37` (`aetswg-007-0037`) names those
  effects on such a type, on its behaviour list. Information, since a wreck that sparks for as long as it
  lies there is the same finding as a ship meant to spark only while stunned
- **The model preview shows the model file as it is** - a model file opened on its own shows every part the
  file marks visible, a stealth shell and a shield mesh included, runs every effect the file leaves on and
  stands in the file's own pose until a clip is played. The game's rules - hardpoints, abilities, cloaks, the
  XML gates and the state a unit is created in - apply only in the unit preview, a game object opened from its
  XML. A wrong default in a model file shows in the model preview, and what the game draws in the unit preview
  ([#452](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/452))
- **Diagnostics for a cloak that misses its parts** - the game decides what a stealth or Force cloak hides by
  part names, so a unit whose model has no `BASEMESH` part hides nothing when it cloaks, and one with no
  `STEALTH` part shows no shell: `CrossTag33` (`aetswg-007-0033`) and `CrossTag34` (`aetswg-007-0034`), a
  warning when the cloak's colour also leaves the look unchanged, information otherwise. `CrossTag35`
  (`aetswg-007-0035`) notes on a hardpoint that a Force cloak leaves its attached model drawn, and
  `CrossTag36` (`aetswg-007-0036`) lists the visible parts and effects whose names say neither, which stay
  drawn while the unit is cloaked
  ([#449](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/449))
- **A player for particle files** - a particle file's dock foot holds play, pause, stop and restart
  for its systems and a speed slider, where a unit has its animation player. Stop lets the particles
  already in the air finish their lives; play after a stop starts from the top. The Skeleton control
  is disabled, with its reason, for a subject without bones
  ([#289](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/289))
- **Server logs in the user's own store** - the server's log file no longer lands in the project. Every
  server of a workspace writes into that workspace's folder under `~/.aetswg/logs/`, one file per project
  and day, and `Copy Bug Report Info` names the folder. A log file older than 14 days is removed, and so is
  the folder of a workspace nothing wrote to for 30 days. The advanced setting
  `aet-eaw-edit.lsp.debug.fileLogLevel` has a release build of the server write the file too, at the level
  it names. Every output channel and the log file write the home directory as `~`. The `aetswg-*.log`
  files left in a project by an earlier version can be deleted
  ([#461](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/461))
- **A version for every object in a saved file** - any object inside a file under `.aetswg/` or in a
  `.pgproj` may carry its own `_type` and `_typeVersion`, and is brought forward by the steps of its own
  type wherever it sits in the file. A file at a version with no step of its own loads as it is and
  waits for the next step, where it used to fall back to the defaults. A file holding an object newer
  than this version of the extension, or of a type it does not know, is not read and not written; a
  `.pgproj` holding one is reported as needing a newer version of the extension, as a newer `.pgproj` is
  ([#504](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/504))
- **Panel state in versioned files** - each dock's width, the model preview's room, the encyclopedia's
  screen and the story simulator's speed, auto-resume and lenses are kept in
  `~/.aetswg/settings/user.state.json`, shared by every project and every window.
  Where each localisation dialog was placed and the model preview's weapon bench and faction are kept per
  project in `.aetswg/local/view.state.json`, which the generated `.aetswg/.gitignore` keeps out of
  version control. The values an earlier version stored are carried over on the first start; the old
  dialog placements belonged to the whole window, so every project of the window takes them over the
  first time it opens. The chosen project, the declined project file offers and the last What's New
  page stay where they were: they are read before any project exists
  ([#505](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/505))
- **A battle's play order on the campaign graph** - a battle's stand-in on the galactic story graph says
  where the battle comes in the order of play, `Battle 2 of 9`, in the words the Story navigator uses. The
  automatic layout puts the stand-ins in that order, an earlier battle's left of a later one's, on the first
  open of a campaign and on Arrange; a stored arrangement stays as it is until Arrange. A pair is left as
  the story's flow puts it when the story leads from the later battle back to the earlier one
  ([#180](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/180))
- **Rename set in the campaign list** - the context menu of a `Campaign_Set` in the Mod Browser's campaign list
  renames the set: every campaign of the project that names it is rewritten in its `Campaign_Set` value and in
  nothing else, and one undo takes it back in all of them. A dependency's campaign keeps the name it writes.
  The entry is disabled, with the reason, for a set with no campaign of the project and for the campaigns of no
  set
  ([#181](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/181),
  [#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **A localisation file's actions in the Mod Browser** - the context menu of a localisation file opens it as
  text, exports it to DAT and converts it to another format, and the Text and Credits lists carry New
  localisation project and Set localisation project format. A dependency's file offers its text alone, a
  compiled DAT its conversion. Open Localisation File as Text and Export Localisation to DAT ask for the file
  when they are run from the command palette, where they said that none was selected
  ([#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **A page toolbar above the editor and its dock** - the story graph, the localisation and credits editors,
  the model preview and the encyclopedia preview carry one bar across the top of the page. Save is its first
  control on the left and the validation tag its last on the right, on every page that has them. The
  model preview's hand-off to AloViewer or the Particle Editor stands in the bar as well. In the story graph
  Save stays in view outside Edit mode, disabled, with the reason. The dock's header keeps the mode dial and
  the state of what is open ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **A fold for the dock header** - the header that holds the mode dial folds away with the chevron in its
  top-right corner and opens with it again. The dock of each editor keeps its own fold between sessions
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Discard beside Save** - the page toolbar of the story graph, the localisation editor and the credits
  editor carries Discard next to Save. It drops every staged change and shows what is saved again, and writes
  nothing. It asks first; *Discard & Don't Ask Again* answers for good, and the new setting
  `aet-eaw-edit.editors.confirmDiscard` turns the question back on
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Scene reset, Destroy all and Repair all on the preview's dial** - the dial of the model preview carries
  what a lens does to everything it shows. Scene reset stands in the same place in every lens and puts the
  subject back as it loaded, without loading it again: the rest pose, every part and effect as it opened,
  the damage state and the detail level, the hardpoints, hull and shield, the turrets, speed, ion stun and
  engines, the abilities, the selection and the damage log. The camera, the overlays, the lens, the attacker
  and the tree's filter and folded rows stay as set. In Gameplay, Destroy all hardpoints and Repair all
  hardpoints stand at the dial's other end; they left the title of the Hardpoints section
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **A tail from a stage flyout to its pill** - each flyout on the stage of the model preview and of the story
  graph carries a point on its edge that ends at the pill that opened it, as a speech bubble points at its
  speaker. Weapon settings and Damage log stop at the same edge of the stage, and the tail shows which pill
  each belongs to ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Display names for story types** - the story graph's palette names an event or reward type in words, such
  as *Seconds Elapsed* for `STORY_ELAPSED`, on a smaller tile, and an event's tile carries a glyph of its own.
  The tile's tooltip holds the technical name, and the palette's search finds a type by either name; a tile
  found by its technical name alone shows that name while the search is set. The new setting
  `aet-eaw-edit.editors.storyTypeNames` switches the tiles to the technical names, in a graph that is open
  too ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Documentation on a story type's tile** - each event and reward tile in the story graph's palette carries
  an info pill that opens the type's documentation beside the dock: both names, what the type does, the
  schema's notes and every parameter with what it holds. The pill is red on a type the engine does not run
  and yellow on one nobody has verified. The flyouts an info pill opens, here and on a hardpoint or ability
  card in the model preview, carry a tail that points at the pill
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **One search plate for the lists in a dock** - the story graph's palette is searched from a plate at the
  foot of the dock, as the model tree is: a magnifier, the palette's two kinds, event types and rewards,
  and a filter icon. The field opens beside the plate, over the stage, to the left of icons that do not
  move, and holds the three ways of reading a pattern - plain text, wildcard and regular expression,
  written as `ab`, `*?` and `.*`. A narrowed group says so in its title, such as `1 of 64`, and a kind
  switched off takes its group away.
  Escape and the magnifier close the field and leave the pattern in force. The filter icon becomes the
  reset once a pattern or a switched-off kind narrows the list, and names the pattern in its tooltip.
  The model tree's and the hardpoint list's searches are the same plate, the hardpoint list's on the
  lower right corner of the list as the others are
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **The localisation editors' search on the grid** - the translation and credits editors are searched
  from the same plate, on the grid's lower right corner, and the dock keeps no search. The field holds
  the three ways of reading a pattern; which column the pattern is read in is a pill on the line above
  it, and a regular expression that does not compile says why on that line. The translation editor's
  quick filter beside the magnifier, Hide identical parent translations, rests pressed and carries the
  count of entries it hides. The filter icon clears the pattern, the column and that filter together
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **The story graph's event filter on the canvas** - the event filter is the same plate, on the
  canvas's lower right corner beside the colour key, and the dock's foot keeps no filter. The event
  name is read as plain text, with wildcards or as a regular expression, and the server matches it in
  that mode, so the graph shows the events the pattern means. The branch, the lifecycle and the plot
  state are pills on the line above the field. The filter icon clears all four and keeps the mode
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **View controls only in the dock's foot** - the story graph's foot holds the minimap and the canvas
  tools, and nothing else; the zoom follows the wheel and zooms about the middle of the view. The
  encyclopedia card's zoom is a slider, its size in percent where it read `Zoom 3.00x`
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **The simulation trace's search on the plate** - the story simulation's trace is searched from the
  same plate, on the trace panel's lower right corner, and its copy button stands in the panel's bar.
  Plain text keeps the tick shorthand, `t12` for tick 12; wildcards and regular expressions read a row
  with its tick first, so `^t12 ` asks for that tick
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **Localisation and Story in the Mod Browser** - the Mod Browser view lists two more outlines. Localisation
  has two lists, Text and Credits, each with a row per language and the files that hold it. A language
  unfolds to its files, the project's own before those of its dependencies, each with its project beside it;
  the language files of one set are one file. A file opens as the translation grid or the credits editor, in
  the browser's own tab, and a language with one file opens that file. A text file opened beneath a language
  shows that language's column alone, and the same file picked beneath another language shows that one in
  the grid that is open. Open file on the Text list opens the file itself, with every language. Edits are
  staged and saved there, and
  leaving the file with staged changes offers to save them. While a credits file is open, the editor title
  bar carries the credits preview and the full-screen crawl. Story opens the Campaign list of Game Data
  ([#383](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/383),
  [#384](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/384),
  [#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **A campaign's story, map and events in the Mod Browser** - the Campaign list of Game Data is grouped by
  campaign set, in the shape of the Campaign Editor view: a set says how many factions or campaigns it holds,
  and a campaign under it is named by the faction it is played as. A campaign lists its stories directly
  beneath it, each as its faction with who plays it; a story lists its plot files, a suspended one marked,
  its battles in play order, each numbered, and its Lua scripts. A campaign also has its map, with its
  planets and trade routes. A planet lists the trade routes that end on it; reached through a campaign, that
  campaign's routes and its starting forces there. A plot file lists its events, and an event what it waits
  for, what waits for it and the flags, notifications, AI triggers and objects it names. A story lists its
  flags, notifications and AI triggers, each with the events that set it, read it or listen for it. A faction
  lists its campaigns, and a campaign reached that way lists that faction's story alone. Story events, flags,
  notifications and AI triggers are no lists of Game Data any more: a name means one thing per story. The tree
  is recursive: an entry has the same pages wherever it is reached - an animation beneath its model lists its
  model, a trade route beneath a planet its two planets - and stops at 50 levels, where an entry stays and
  does not unfold. A kind's list shows the same columns at the top and beneath an entry, and keeps one column
  arrangement for both: the Trade Routes list shows each route's two ends, and a planet's starting forces show
  a unit's type as every list of game objects does. An entry lists its own pages and what it names first, and
  what every entry has - Referenced objects, References, Loaded by and Overrides - last, folded under
  Relations. A list of an outline is a band of its own, a size up, and the rail's rows are taller and indented
  further. The path of the topmost row stays in view while the tree scrolls, as in VS Code's own trees, and
  Reveal in tree, before the breadcrumb, goes to the open entry in the tree
  ([#497](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/497))
- **A story's graph from the Mod Browser** - a story and a battle open as a preview page like every other
  entry: the entry's own tile, its plot files and, for a story, its battles. Beside Go to definition the page
  has the action Open story graph, which opens the story graph on that story or battle
  ([#385](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/385))
- **The Mod Browser is the one way in** - breaking: the Localisation Editor and Campaign Editor views are gone
  from the side bar, with their refresh buttons, since the Mod Browser lists and does what they did. A view
  that was moved to another place in the window goes with them. Open Localisation Editor opens the picked
  file beneath its language in the project's Mod Browser; a language file of a set opens the whole set, with
  every language. Open Story Graph opens the story's or the battle's page beneath its campaign, whose action
  opens the graph. The localisation editor's own tab is gone, and the credits preview commands are offered on
  the Mod Browser alone
  ([#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **One search for every list, and column filters on the table alone** - a Mod Browser list is searched with
  the search plate of the translation grid and the story graph, on the table's lower right corner, in place of
  the form below the table. It reads a pattern as plain text, with wildcards or as a regular expression,
  applies it once typing settles, and holds Behaves like and Origin as pills that take several values. The
  search limits what the list holds. A column's filter narrows the rows the table has loaded, without loading
  the list again: the foot says how many rows are shown, loaded and listed, and clears the column filters,
  and the plate clears the search. Every filter pill, those of the translation grid, the credits editor and
  the story graph too, has a button of its own that clears it alone. The pills have a band of their own over
  the field, in three slots of one size, and an open plate is widened by its left edge, from 440 to 880 pixels;
  each editor keeps its width
  ([#387](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/387))
- **Pinned search filters** - every pill on a search plate ends its list in a row that pins the pick for the
  project: Origin and Behaves like in the Mod Browser, Branch, Lifecycle and Plot state in the story graph,
  and Search in in the translation and credits grids, for example the mod's own origin without the game.
  Every list, graph or file without a pick of its own starts at the pin, in this session and the next; a pin
  of a value the view does not have, such as another story's branch, is left out there and kept for the
  views that have it. A list without a game object is not narrowed by a pinned Behaves like, and no pin narrows
  a list beneath an entry, which shows all the entry holds. The pill carries
  a pin mark, its clear button goes back to the pin and the plate's reset does too. Unpin clears it. The pins
  are kept in `.aetswg/settings/view.state.json`, a project by its name
  ([#381](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/381))
- **A texture opens as its picture in the Mod Browser** - a texture entry opens into a page with its picture
  down the right, fitted, over a checkered ground where it is transparent. Beside it, the Texture tile gives
  what the decoded file says: its dimensions, its format with a DDS file's compression, its mip levels and
  whether it has an alpha channel. A DDS, TGA or PNG file opens, loose or packed in the game's archives, and
  one that no decoder reads says why in the picture's place and keeps the size and the format its header gives.
  A unit's button the command bar's mega texture
  packs, such as `i_button_a_wing.tga`, has no file of its own and opens as the icon the mega texture holds,
  with Reveal in File Explorer disabled as packed in the mega texture; a project that ships its own mega
  texture lists its own buttons, and not the game's it replaces
  ([#498](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/498))
- **Texture viewer** - `EaWEdit: View Texture` opens a texture in a panel of its own: every mip level the file
  ships listed in the dock, the red, green, blue and alpha channels switched on and off, alpha alone drawn as
  grey, a checkered, black or white ground, the picture tiled two by two, and a stage that zooms with the wheel,
  pans by dragging and fits on a double click. The texel under the pointer reads out its place, colour and
  alpha in hex. In the Mod Browser it is a texture's first action and the first item of its context menu
  ([#498](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/498))
- **A sound or an SFX event plays in the sound player** - a WAV or MP3 entry, loose or packed in the game's
  archives, opens into a page with its waveform across the top and, under it, the Sound tile with what the
  decoded file says: its length, sample rate, channels, encoding and file size. A file no decoder plays opens
  with its facts and the reason in the waveform's place. `EaWEdit: Play Sound` opens the sound player for a
  sound or an SFX event; in the Mod Browser it is the first action of both and the first item of their context
  menu. The stage stacks a clip a sound, each with an overview of the whole sound whose window is dragged to
  scroll and by its edges to zoom, its own time ruler and its own zoom; Reset view shows every clip whole on one
  time axis. Several clips keep one fixed height each under their list's heading - Pre samples, Samples, Post
  samples - and the stage scrolls through them. The dock holds a card a sound with its facts, in the shape of
  the animation cards, and the animation player's transport with a volume slider. Pressing a clip, or a card
  anywhere but its play button, selects the sound without playing it; the stage and the dock then scroll to
  it. An SFX event's lists are read with its `Use_Preset`
  applied as the game applies it, and its Event card plays it as the game picks: one pre sample, one sample and
  one post sample in turn, drawn at random each play or, with `Play_Sequentially`, in order. For a localized
  event the text its `Text_ID` entry names stands under each sample's clip, labelled as the event's text: the
  game shows no subtitle for it. The sound stops when the player
  shows another subject or its tab closes. The game's own SFX events do not play: the baseline holds their names
  only. Show Effective Object shows an SFX event with its preset applied, and a code lens on an event that
  copies a preset opens it
  ([#499](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/499))
- **Load all in the Mod Browser's lists** - next to Load more, a button loads what is left of the list. The
  setting `aet-eaw-edit.editors.modBrowserMaxRows` is the number of rows a list opens with and Load more adds,
  5000 by default; emptied, every list loads whole, without the two buttons
  ([#378](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/378))
- **The localisation and credits editors on the shared table and toolbar** - Add language, Fill language,
  Convert and Export DAT are buttons of the page toolbar, after Save and Discard; one the file cannot take
  stays in place, disabled, with the reason. The translation grid has no dock, and the credits editor's dock
  keeps the content elements. The reason a file is not edited stands on the line under the table. The grid
  is the table the Mod Browser's lists use, and the credits crawl played full screen covers the whole tab
  ([#384](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/384))
- **Every tag naming an engine list is completed and checked by name** - the behaviour modules, ability types
  and ability classes are enums of the schema like every other list compiled into the engine. Every tag that
  names members of such a list, one or several, gets what the behaviour tags had: completion narrowed to the
  tag's group, and each name checked on its own and marked where it stands. `Render_Mode`, `Terrain`, a
  hardpoint's `Type`, `Activation_Style` and the random story lists gain both; none of their values in the
  shipped games is off the list ([#503](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/503))
- **A game object's affiliation in the Mod Browser** - the Game Objects list has an Affiliation column with
  the factions each object's `Affiliation` names, each once, and the search plate an Affiliation pill that
  keeps the objects of any faction picked, with a pin like the other two. A variant without an affiliation of
  its own shows its base's, the game's own variants included. The column's filter narrows the loaded rows
  ([#286](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/286))
- **A story event card with a headband and a reward strip** - an event's card opens with a band in its
  trigger's colour: the trigger's glyph and type over the event's name, the type named in the form the
  `aet-eaw-edit.editors.storyTypeNames` setting picks and the other form in its tooltip. The trigger's
  parameters follow, then the reward as a strip in its own colour with its glyph, its name and its remove
  button, then General. Every reward type has a glyph, and the palette's reward tiles show it. The schema's
  display names are the reviewed ones ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **Dots on the card, and square-cornered edges** - a requirement leaves and enters an event at the dots on
  its band. A reward that names an event, a branch, a flag or a plot file, or plays a speech or a movie
  someone waits for, has a dot on its strip, and its edges leave from there; the dot is hollow while nothing
  is at the other end. Every edge runs square-cornered, at every zoom, with its kind's colour and dash, and
  from 12% zoom up with its arrowhead. Edges of one kind that meet at one event without a junction join at a hollow dot in front
  of it ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **Waypoints on an edge** - in Edit mode a double-click on an edge adds a corner where it was clicked; a
  corner drags, and a double-click on it or Delete removes it, on a graph of any size and from 12% zoom up.
  The corners are saved with the layout, per edge, in `.aetswg/story-layout.json`, and Arrange keeps them
  ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **Linking a reward from its dot** - in Edit mode a wire drawn from a reward's dot lights the events and
  battles the reward can reach, by the rules its edges follow, and dims the rest. Let go on one, the reward's
  parameter names it; on one that cannot take it, nothing changes and a note on the canvas's lower edge says
  why, until the next action. Let go on empty canvas, a list opens there with a filter: New - an event that reads the reward's flag, an untyped
  event named in the parameter, a battle through the tactical link form - and Existing, with the targets out
  of reach counted on one row with their reasons. A reward's edge is not pulled off on the canvas: it changes
  through the reward's parameter ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **Thread and chapter regions, and a dotted grid** - a thread or a chapter is a tinted region without a
  border, titled above it in its colour; with both on, the thread is the region and the chapter a dashed
  outline over it, titled at its foot. The canvas draws a dotted grid behind the nodes, on until it is turned
  off; the choice is kept per person in `~/.aetswg/settings/user.state.json`
  ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **Plates and blocks zoomed out, and the minimap in colour** - between 12% and 32% an event is a plate: its
  outline, the band in the trigger's colour with the name, the reward strip and the dots. Below 12% it is a
  block in the trigger's colour with a line in the reward's colour, in the lifecycle colour while a
  simulation runs. The minimap draws the same blocks and, with the thread lanes on, the thread regions
  ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **The canvas tools as pills over the minimap** - the minimap takes the whole of the story graph's foot,
  centred. The thread lanes, chapter lanes and dotted grid stand in a pill on its right edge; zoom out, the
  zoom in percent, zoom in, fit and arrange in a pill on its lower-right corner. The zoom slider is gone from
  the story graph ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **Every `.pgproj` key described on hover** - the directory lists, the project references, the modinfo fields,
  and the array entries under them show a description in the editor, where 27 keys showed none.
  `_typeVersion` names the current format, `aetswg-1.1.0`, and the format a file without it is read as,
  `aetswg-1.0.0` ([#463](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/463))
- **A default level for every diagnostic rule, and a description for every group** - each diagnostic ID
  declares the level it is reported at, and a check reports at another level only where it raises or lowers
  it on purpose. Every level reported stays as it was. A finding of the Lua analyzer is reported at the level
  its ID declares, whatever the analyzer says. Each of the 16 groups carries a one-line description
  of what it covers ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **The diagnostic rules as a list** - the server executable run with `--list-rules` writes every rule as JSON
  to standard output and exits: its ID, its name, a short and a full description, its default level, whether
  it is retired, and the ID, name and description of its group
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Go to definition on a texture reference** - Go to Definition on the name in a texture tag, or on a texture
  item of a tuple, opens the file the game opens for the name, when it is a file of the project, a dependency or
  a game folder. A texture that exists only in an archive, and one that is not found, open nothing
  ([#420](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/420))
- **Go to definition on a model reference** - Go to Definition on the name in a model tag, or on a model
  item of a tuple such as `Land_Terrain_Model_Mapping`, opens the model in the model preview. It opens the
  file the game opens for the name, a name written without an extension included, from the project, a
  dependency or a game folder. A model that exists only in an archive, and one that is not found, open nothing
  ([#185](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/185))
- **An animation's usage in the Mod Browser** - an animation lists the objects that play it: those that
  play it as the clip of a model they name in any model tag, a planet's galactic model and a hardpoint's
  attached one included, and those that borrow it through `Land_Model_Anim_Override_Name` or
  `Space_Model_Anim_Override_Name`, each with the models of its own that the clip moves, those of
  `Land_Terrain_Model_Mapping` included. An object is listed
  only where the game loads the clip for it, so an object with an override is not listed under its own
  model's clips. An animation opens a preview page with its model and both lists. A clip the game never
  opens, by a name that holds none of the game's animation types or by a take after a missing one, says so
  under Problems ([#293](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/293))
- **Another model's animations in the preview** - the Animations title of the model preview names the
  animation set the scene plays: the one an object's `Land_Model_Anim_Override_Name` or
  `Space_Model_Anim_Override_Name` hands its model, or the model's own. Its list offers both, and every other
  model that has animations, searched by name. A set picked there plays on the model on stage and is marked
  as not the one the game plays; it lasts until the preview is opened again. A unit's override is taken with
  its own model, the land one with the land model and the space one with the space model, as the game does
  ([#164](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/164))
- **Every panel readable in every default theme** - in each of the ten colour themes of VS Code's default
  set, the two high-contrast themes included, every text in the extension's panels stands at least 4.5:1
  against its ground, and every icon and focus mark at least 3:1. Measured in the open panels, 246 places
  fell short before. The controls on the model preview's stage sit on a solid plate. A selected or hovered
  row draws everything inside it in a colour that reads on that row, and text that was dimmed by opacity
  takes a colour of its own. What is switched on carries an edge: the theme's active border in the
  high-contrast themes, its focus colour in every other theme. The sound player's waveform and the story
  graph's far view, lanes and flow take the new colours when the theme changes while the panel is open. The
  nine further themes VS Code bundles are measured as well, and named where their own colours fall short
  ([#488](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/488))

### Fixes

- **An open context menu keeps its items in the Mod Browser** - a change of the index while the menu was
  open, such as the one Export to DAT causes, took the entry's own actions out of it and left Open and Copy
  name ([#386](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/386))
- **The key for going to a definition in the Mod Browser can be changed** - the Mod Browser read `F12` for
  itself, whatever the editor's keys were set to, and Keyboard Shortcuts did not list it. Going to the
  definition of the row the keys are on is the command `EaWEdit: Go to Definition in Mod Browser`, with
  `F12` as its default key. An entry's context menu names no key for it
- **The story graph is sharp at every zoom** - zoomed in to edit a field, a card's text was a stretched
  picture of the card drawn at another zoom. The cards are drawn again at the zoom the view settles at
  ([#223](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/223))
- **A `require` is resolved the way the game resolves it** - the name as written is looked for in the game folder
  and the eleven script directories the game searches, `Data/Scripts/Library` first, as `.lua` or `.lc`. A
  project script in any other folder was reached by its file name alone and is now reported as missing unless the
  `require` spells out its path. A dot stays a dot, a `./` or `../` joins the script directories rather than the
  requiring script and reaches only a loose file, and a relative `require` that reaches nothing is reported. Go to
  definition, hover, and the require completion follow the same rule; completion offers the name that loads each
  script, such as `eawx-std/ModContentLoader`
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **An upvalue's quick fix no longer cuts a declaration in half** - **Move local inside function** moved the
  declaration's first line only, so a local table written over several lines was split and the file broken. It
  is offered for a declaration on one line only; elsewhere the `---@upvalue-ok` mark remains
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **A model tag is resolved the way the game loads it** - the name as written, then its stem with `.alo`
  appended, so `NI_EWOK` loads `NI_EWOK.alo`. The shipped models named without an extension were reported as
  missing and as no `.alo`. The model checks, hover, the preview, and the Mod Browser follow the same rule
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Each name of an asset list is checked for its file type** - the type check read a list as one name, so a list
  ending in a comma, such as the shipped `Quickmatch_Map_Exclusion_List`, was reported as no map, and only the
  last name was checked. Each name now carries its own finding, and a list's `NOT_USED` slot filler is no name
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **An animation override is checked against the animations the game loads** - `Land_Model_Anim_Override_Name`
  and `Space_Model_Anim_Override_Name` were checked as a model to load, so the shipped `NI_GMale_Urban_A` was
  reported as no `.alo`. The game reads only the name: it loads `<name>_<TYPE>_<NN>.ala` from the folder of the
  object's own model, for each of its 119 animation types. The model the name stands for is not loaded. The
  override is now checked against those files ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **`Alternate_Icon_Prefix`, `Tech_Level_Icon_Name`, and `Demo_Attract_Maps` are not checked as files** - the first
  two hold the start of icon names, such as `u_`, and the third a `.rec` recording. Each was reported as a
  missing texture or map of the wrong type ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Tag names follow the game's own matching** - the game reads a tag in any letter case, except `Active_Plot`
  in a plot manifest, which only an exact spelling makes active. A mis-cased `Suspended_Plot` is no longer
  reported: the game never reads that name, and every element of a manifest other than `Active_Plot` and
  `Lua_Script` loads a suspended plot. Completion proposes the `DynamicTrackFX` tags in title case
  (`Texture_Name`, `Width`), the same spelling the trade route and lightning tags use
  ([#458](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/458))
- **Projects follow the workspace's folder order** - a workspace whose first folder holds the others listed
  every project in path order inside that folder, so the main project could land between two of its mods. A
  project now counts under the deepest folder that holds it, and the Mod Browser and the order the servers
  start in follow the window's folder order. Within one folder a project comes before the projects in its
  subfolders
  ([#486](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/486))
- **A 32-bit DDS without an alpha channel loads** - a DDS whose fourth byte is padding, as two of FoC's
  shipped screens are, did not load in the model preview. It loads there and in the Mod Browser, every texel
  opaque ([#498](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/498))
- **A button a mod's own mega texture lacks is reported missing** - a project's own command bar mega texture
  replaces the game's, so the game's buttons are not there for it. A reference to one it lacks passed the check
  on the game's name all the same, while the encyclopedia drew it as missing; it now warns. Every lookup of an
  asset - the XML checks, hover, completion, the previews, the encyclopedia and the Mod Browser - answers by
  one set of rules ([#498](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/498))
- **A new search keeps the rows a list has loaded** - a changed pattern, pill or sort, and a refresh, loaded a
  Mod Browser list back to the setting's rows and dropped those Load more had added. As many rows as the list
  has had loaded are loaded again, once a search that held fewer is cleared too ([#379](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/379))
- **A menu's highlight fills the menu** - the highlight of an item in the Mod Browser's context menu was as
  wide as the item's text, and the story graph's path menu left a margin beside it. A row is highlighted from
  edge to edge ([#387](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/387))
- **The Mod Browser keeps its place when the index changes** - any change of the index, opening a file from
  the browser among them, folded the tree back and left an open preview on `Loading...`. The rows the tree
  shows and the previews that are open are asked for again in place
- **A campaign's plot manifests are no Lua scripts in the Mod Browser** - a campaign listed the files of its
  `*_Story_Name` tags under Lua Script, as scripts nothing defines, and its `Campaign_Set` among its
  referenced objects, as a campaign nothing defines. A plot manifest is the story of its faction and is
  listed as that; a campaign set is no object
- **Opens with binds the camera preset picked** - with more than one camera preset, the bind buttons under
  Opens with always bound the newest, so a unit could only open with the last preset made. A list beside the
  buttons picks the preset to bind; it shows the preset the subject already opens with, or else the newest.
  The list is disabled, with the reason, when there is no preset or nothing to bind one to. The camera
  flyout is drawn tighter: smaller buttons, the row actions side by side, less space between controls
  ([#500](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/500))
- **A field with a list in the theme's colours** - a field that searches its own list of options, such as the
  encyclopedia preview's Screen field, drew white in a dark theme. It takes the theme's input colours
- **A clip and the lens survive a refresh of the unit preview** - a refresh, after a saved edit or a
  switch of the map environment, put the preview back in the Model lens and stopped the clip: the model
  stood in its file pose while the panel went on naming the clip as playing. The lens stays, and the clip
  plays on from where it was on the model that arrives. On a model that does not carry the clip, nothing
  plays and the panel names no clip.
  A clip kept from earlier in the session starts once the model is loaded
  ([#294](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/294))
- **The rest pose is a card like the clips** - in the clip library the rest pose was a row half the height
  of the clip cards, its glyph beside its name. It is a card of the same shape, its stop where a clip has
  its play
  ([#294](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/294))
- **Lua keyword completions resolve in every script** - in a script that defines a state handler, a task
  force or an override of a game function, focusing a keyword such as `local` in the completion list failed
  with `Request completionItem/resolve failed` and an internal error. The item now resolves like any other
  ([#489](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/489))
- **Completion opens on every trigger character, in XML and Lua alike** - on about half of the server's
  starts, typing `.`, `:` or a quote in a Lua script opened no completion list and the list's items never
  showed their details; on the other half, typing `<` or `>` in an XML file opened none. Each start now
  takes the trigger characters of both languages and resolves the Lua items
  ([#489](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/489))
- **A game directory that names no game is reported** - `aet-eaw-edit.lsp.source.baseGameDirectory` and
  `expansionDirectory` ask for the folder that holds the game's `Data`. Set to `Data` itself, the game's
  archives were looked for one folder too deep, none were found, and models that ship with the game did
  not load without a word. A warning now names the folder above a directory that is a `Data` folder, and
  reports one that holds no `Data` folder at all
  ([#393](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/393))
- **A stage flyout opens at the pill that opens it** - the flyouts on the stage of the model preview and of
  the story graph hung from a fixed corner of the stage, whichever pill had opened them. The abilities flyout
  sat off its pill and overlapped the command bar that holds the pill. Each flyout now opens centred on its
  pill, below a pill on the top edge and above one on the bottom edge, clear of the pill's plate, and follows
  the pill when the panel is resized. The stage's side edge still stops it
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **The projectile search stays inside the weapon flyout** - the search field in the model preview's weapon
  settings ran past the flyout's right edge, and the flyout scrolled sideways
  ([#222](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/222))
- **A rename of a `Campaign_Set` or `Overlap_Test` value leaves a dependency's files alone** - renaming
  the value in a project that extends another rewrote the members in the referenced project's files too,
  which no other rename does. Only the members the project owns are rewritten now, and a value none of
  them carries offers no rename ([#181](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/181))
- **A `require` of a script the game ships is no missing module** (#470) - a mod that requires
  `PGStateMachine` and carries no copy of it got `Cannot find module 'PGStateMachine'`: the game packs its Lua
  libraries into its archives, and the check looked only at Lua files read from disk. A module now resolves
  when the game ships a script of that name in one of the directories it searches, known from the baseline or
  from a game install's archives; a module nobody ships is still an error, and its text names the project, its
  dependencies and the game as the places searched
- **A unit whose hull is drawn opens with no note that nothing is drawn** - the Star Destroyer opened with
  `This model has no visible mesh at the current damage and detail level`: its eight hardpoint models arrive
  before its hull, a model that has arrived hangs nowhere until the hull is there, and the preview judged the
  unit at that moment and kept the note. It is judged once all its geometry has arrived. The mesh and
  triangle counts in the dock header are the model's own as well: the quads of the effects playing were
  counted in, so the Star Destroyer's 17 meshes read as 18 at rest and as 145 for a moment of its load
- **A hardpoint's wreck drifts and turns as the game moves it** - the preview applied a prop's
  `Debris_Movement_Vector` in the model's own axes, so the four weapon wrecks of the Star Destroyer all slid
  across the hull towards its centreline. The game adds the vector to the wreck's position in world axes every
  logic frame, whatever way the ship heads, so the same prop leaves a ship outwards at one heading and inwards
  at the opposite one; the previewed ship stands at facing 0, heading along world +X, and a wreck drifts from
  it as it does from such a ship in the game. `Debris_Facing_Rotate_Vector` is added to the wreck's three
  facing angles - a roll about the heading, a pitch, a yaw - where the preview had the pitch and the yaw
  changed places, and a wreck starts standing as the ship does, not as the bone its hardpoint hung on
- **A part is drawn only when everything that decides it shows it** - the preview took the first rule with an
  opinion on a part, so a playing clip showed a mesh the model file hides, marker plates included, and a part
  of another damage or detail level, and a clip that hid a bone took every part below it along. The game asks
  four things of every part - its own bone's track in the clip, its state, the damage level and the detail
  level - and draws it only when all four show it; the preview now does the same, and a part's tooltip names
  the one that hides it
  ([#443](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/443))
- **A hardpoint's damage bone hides everything below it** - a hardpoint's `Damage_Particles` bone hid only the
  effects one level below it, so a mesh on that bone or deeper stayed drawn on an undamaged unit, and an effect
  further down never appeared when the hardpoint was destroyed. In the unit preview every part on that bone or
  at any depth below it - meshes, lights, attached models and effects - is now hidden while the hardpoint
  stands and shown once it is destroyed, whatever the model file says
  ([#444](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/444))
- **A destroyed engine hardpoint puts out everything below its engine bone** - the preview put out only the
  effects one level below a hardpoint's `Engine_Particles` bone. Once the hardpoint is destroyed, every part on
  that bone or at any depth below it is hidden, as in the game, unless the hardpoint sets
  `Engine_Death_Hide_Engine_Particles` to no
  ([#443](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/443))
- **A clip hides a bone's own parts, and nothing below it** - a clip that hid a bone also hid every part on the
  bones below it, a death clone's and a wreck's included, so a station breaking up lost pieces the game keeps
  drawn. A clip's track now decides only the parts on its own bone, a skinned mesh follows the first bone after
  the root in its skin list, a shadow volume casts only while its own bone shows it, and a bone with no track in
  the clip is shown whatever its parent does
  ([#445](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/445))
- **A clip's tracks drive the bones at their position** - the preview bound each track of a clip to the bone
  index the clip stores. The game binds them by position, the first track to the first bone after the root,
  whatever the clip names or stores; the preview now does the same. Every shipped clip stores the position, so
  nothing changes for them; a clip written with other indices now moves and hides the bones it does in the game
  ([#445](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/445))
- **A bone the model file hides counts while no clip runs** - the preview ignored a bone's own visible flag, so
  a model opened on its own drew parts the game keeps hidden in its base pose, an X-wing's second engine glow
  among them. With no clip running, the parts on such a bone are now hidden; a running clip, the idle a unit
  stands in included, decides instead. A unit whose idle clip hides nothing now stands in that idle rather
  than in its base pose. The idle holds back effects as it hides meshes, and a hardpoint's model hides the parts
  its own file hides
  ([#446](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/446))
- **A clip played once holds its second-to-last frame** - a clip that does not loop ran to its last frame and
  stopped there, so a part the clip shows or hides on that frame looked different from the game, an X-wing's
  engine glow after its deploy clip among them. The game stops one frame earlier and holds it; the preview,
  its scrubber and its "Last frame" button now do the same, death clones included. A looping clip still wraps
  at its last frame
  ([#447](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/447))
- **An attack plays over the running clip, and clips blend** - a unit whose type sets
  `Attack_Animation_Is_Overlay`, such as the AT-ST, dropped its idle or walk for the attack. Pressing an attack
  while another clip runs now plays it over that clip as the game does: at three times its speed, on the bones
  it takes over, and gone once it is done. With no clip running it plays by itself. Switching clips in a unit
  preview blends from one to the next over the time the game takes, from `MoveBlendTime`, `IdleWalkBlendTime`
  and the other blend times, and a part is shown while either clip shows it. A model opened as a file switches
  at once
  ([#445](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/445),
  [#447](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/447))
- **The blast ability shows its build-up and its charged weapon** - the Peacebringer's blast was a switch that
  did nothing, and the model's `buildup` and `charged` parts stayed hidden for good. Switched on, the ability
  now shows the `buildup` parts for the `Charge_Up_Seconds` of its `Blast_Ability`, then the `charged` ones in
  their place. The game hides them with the last shot of the unit's special weapons; the previewed unit fires
  nothing, so they stay until the ability is switched off
  ([#443](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/443))
- **A death clone stays for its persistence** - a death clone disappeared the moment its clip ended. It now
  holds its last frame for `Death_Persistence_Duration`, then goes with its `Death_Explosions_End`, or fades
  over `Death_Fade_Time` (0.25 seconds when unset) when it names none. A type that never sets the persistence
  keeps its clone, as the game does, and an infantry unit's clone stays for the GameConstants
  `Override_Death_Persistence_Duration` instead
  ([#443](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/443))
- **A unit opens with its effects running, and abilities switch them by name** - the unit preview held back
  every effect that did not look like an engine. A unit now opens with every effect the model file marks
  visible, except those whose name starts with `pte`, `pptw` or `prs`, which the game hides at creation (a type
  with a `Passive_Missile_Shield_Radius` shows its `prs`). Abilities and power modes switch the effects by the
  start of their name - turbo and the S-foil lock swap `pe` for `pte`, power to weapons and shield leech show
  `pptw`, and so on - and a hardpoint's death and an ability switched on or off count in the order they
  happened. A death clone draws nothing and runs no effect before it is spawned
  ([#448](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/448))
- **Stealth and Force cloak hide and fade as in the game** - a cloaked unit drew its stealth shell and nothing
  else. Stealth now hides the parts whose name contains `BASEMESH` and the attached hardpoint models and shows
  the parts whose name contains `STEALTH`; a Force cloak leaves the attached models drawn; every other part
  stays as it was. The whole unit, its effects included, tints and fades towards the cloak's colour over its
  transition time and back, and its shadow volumes go off while it is cloaked - after a stealth they stay off
  until the detail level changes, as in the game. A death clone now fades out the same way
  ([#449](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/449))
- **No check the game does not make** - the unit preview hid a mesh a hardpoint names in `Collision_Mesh`,
  and switched effects tagged `_LOD` by the detail level. The game does neither: the model file alone decides
  whether a collision mesh is drawn, and the detail level switches meshes only
  ([#450](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/450))
- **Damage smoke at 75 % and 50 % hull** - a hit that takes the unit's hull to or below 75 % or 50 % now
  adds its `Damaged_Smoke_Asset_Name` on the root bone, as in the game: one smoke per hit, even through
  both lines, none for the killing hit, none taken away by a repair. The smokes go with the unit when it
  dies
  ([#451](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/451))
- **A particle file's unread data said once, and plainly** - a chunk or setting the game does not read
  in a particle file is one note per file, naming the emitters that carry it and saying it has no effect
  in game. It used to be one note per emitter and per damage stage, worded as if the whole system were
  skipped
  ([#394](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/394))
- **Shader and startup settings take effect when changed** - `Set Up Base Shader Sources` said "Base
  shader sources found" for a mod's shader folder; it now looks for the base set and says when a folder
  holds a mod's or the game's shaders. A changed shader folder, game folder, string table language,
  schema or baseline source, or startup diagnostics sweep used to wait for a manual restart; it now
  restarts the server, open previews reload their effects, and a changed game folder also reloads their
  models and textures. A setting left incomplete keeps the running server, changes in quick
  succession restart it once, and a project folder or project file added during a restart waits for it
  ([#395](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/395))
- **No shadow the game does not draw** - in Game rendering a model without a shadow mesh no longer
  casts a shadow, as in the game; a note says so and the shadow colour is disabled with its reason. A
  Stand-in shadow switch in Scene settings brings one back for an unfinished model, marked as a
  stand-in in the header
  ([#412](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/412))
- **Game rendering lights, bends and blooms as the game does** - TGA and uncompressed DDS textures were
  sampled blocky and unmipmapped in both renderers; they are now filtered smoothly through a mip chain, an
  uncompressed DDS keeping the levels it ships. In Game rendering the heat haze bends by the strength the
  heat effect in the shader folder declares, the sun's highlight is twice its specular times its intensity,
  the fill lights hand the shaders no light values of their own, the sun direction no longer changes with
  the model's distance from the origin, bloom blurs in the game's four passes and takes its cutoff, strength and
  size from the bloom effect in the shader folder, and the screen resolution the
  shaders read is the drawing buffer's with its half-texel terms. The shadow colour is disabled with its
  reason while a cloak, a clip or the detail level switches the shadow mesh off
  ([#418](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/418))
- **PNG textures, and texture names looked up as the game looks them up** - the game loads a PNG wherever it
  loads a texture and decodes every texture by its content, not its extension. A `.png` reference was a format
  error, a model's PNG drew untextured and the Mod Browser listed none. A `.png` now resolves in hover, Go to
  Definition, the existence checks, both of the preview's renderers and the Mod Browser, filtered and mipmapped like a TGA, with
  an information recommending DDS (`Assets22`, `aetswg-004-0022`). A name is looked up as written, then as its
  stem up to the first dot with `.dds` appended, and nothing else: a missing `.dds` is reported missing even
  when a `.tga` of its stem exists, with a hint that the game does not look for it, a two-dot name is cut at
  its first dot, and a name as written is found in the base game or a dependency before a mod's `.dds` of its
  stem is - the game searches mod folders, loose files and archives for the name as written before it tries
  the `.dds` anywhere. That last case is a warning naming both files (`Assets23`, `aetswg-004-0023`), since
  the mod's file is never opened for that name. The preview decodes a file by its bytes, so a PNG saved as
  `.tga` draws, with a note on the mismatch
  ([#420](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/420))
- **A particle file opens from outside the effect** - a particle file draws no meshes, so the camera had
  nothing to measure and stood one unit from the emitter: `P_fire_med00.alo` opened inside its own fire, the
  stage flat yellow. A subject with no drawn geometry is now framed by the reach of its particle systems, and
  the camera presets, the grid and the draw distance go by the same sphere. A model with meshes is framed by
  its meshes as before
  ([#431](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/431))
- **Animation files that cannot be read are said** - a model's animations are listed from the game data,
  which names the shipped game's files whether or not they can be reached. With no game folder set or found,
  or one that does not hold them, a mod's copy of a base-game model opened with no animations and not a word.
  The preview now names the files it lists and cannot read, and where files are read from (`Preview24`,
  `aetswg-014-0024`). `Copy Bug Report Info` says whether each game folder is set, detected or absent, and how
  many archives are read
  ([#465](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/465))
- **A hardpoint without an attachment bone is an error only where it loses something** - the preview
  reported every hardpoint that names no `Attachment_Bone` (`Preview9`, `aetswg-014-0009`), the shipped
  corvette's guns included: 45 hardpoints of the base game and 88 of the expansion, none of them wrong. One
  that cannot be targeted, fires from its `Fire_Bone_A` and attaches no model is no longer reported. The
  error stays for one that names a model, which the game never attaches, and for one with no fire bone
  either, which the game places at the map origin; each message now says which of the two it is
  ([#466](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/466))
- **The preview holds each model once** - once a unit was drawn, its preview kept every model twice: the
  bytes it arrived as, for a refresh, and the vertex data read from them. A model named by several parts -
  twenty turrets of one file - was read and held once more for each of them, and every refresh read all of
  it again. A model is now read once and its bytes are let go; the hull, each hardpoint's model and each
  wreck of that file draw from the one reading, and a refresh after an XML edit reads nothing. Measured on
  two mod models of 149 MB and 193 MB, the preview's memory after the load fell from 250 MB to 188 MB and
  from 258 MB to 177 MB
  ([#442](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/442))
- **Spent particle systems no longer slow the preview** - every particle emitter copied room for 5,003
  particles to the graphics card on every frame, whatever was alive. Measured on a mod's capital ship with
  every hardpoint destroyed - 4,840 emitters and nothing alive - the preview drew at 9 frames a second and
  now draws at 53. An emitter copies the particles it has, and nothing when it has none
- **A unit's effects and wrecks are loaded with the unit** - a hardpoint's death explosion, the hull's damage
  smoke, the unit's death blast, a wreck's model and the fire it trails were each asked for at the moment they
  were started - an explosion once per destroyed hardpoint - and their textures only after that. Each is now
  asked for once while the unit loads, with its textures and shaders, and a texture is copied to the graphics
  card as it arrives; none of them runs before it is started. Measured on a mod's capital ship with 145
  hardpoints destroyed at once: 145 requests and 15.6 MB of textures after the press became none, and the
  explosions were in the scene after 5.4 seconds instead of 13.3. An explosion answered more than once no
  longer leaves a copy of itself at the centre of the scene
- **A hardpoint's explosion plays when the unit dies with it** - destroying the last hardpoint kills the unit
  and hides its hull, and an explosion on a hidden hull was held: it never played, never left the scene, and
  went off when the unit was repaired. Measured on a mod's capital ship with 145 hardpoints destroyed at once:
  no explosion played, all 145 went off together on the repair, and destroying them a second time added 145
  more - the preview's memory grew from 1.4 GB to 2.4 GB. An explosion now plays where its bone is and leaves
  when it has burnt out, and a second round holds no more than the first
- **Destroying every hardpoint no longer freezes the preview for seconds** - every explosion put in the scene,
  and every effect of the unit the rules wrote after it, decided again what each row of the model draws and
  measured the whole model again. A change of many steps now does both once, and so does a unit attaching its
  effects as it loads. Measured on a mod's capital ship with 145 hardpoints destroyed at once: the frozen frame
  at the press fell from 5.9 seconds to 1.4, the one at `Repair all hardpoints` from 1.6 seconds to 0.15, and
  the longest frame while the unit loads from 3.7 seconds to 0.35
- **An effect holds room for the particles it has** - every emitter kept room for 5,003 particles, the game's
  ceiling, in each of two vertex streams: 1.2 MB an emitter, with nothing alive. An emitter is now given the
  room it is expected to need when its first particle is born, and more when it comes to hold more. Measured
  on a mod's capital ship with 145 hardpoints destroyed at once: the preview's memory after the press fell from
  1.35 GB to 0.4 GB and with the unit just loaded from 512 MB to 308 MB, the frozen frame at the press from
  1.4 seconds to 0.44, and a frame while the explosions burn from 57 milliseconds to 38
- **An emitter costs the graphics card one buffer, and nothing while it holds no particle** - every emitter
  kept seven buffers of its own beside a quad and an index that are every emitter's alike, copied six of them
  each frame it held a particle, and was drawn each frame it held none. Its particles are now in one buffer,
  the quad and the index are shared by all, and an emitter with nothing in the air is left out of the frame.
  Measured on a mod's capital ship with 145 hardpoints destroyed at once: the buffers made at the press fell
  from 43,920 to 5,025 and the copies a frame while it burns from 16,167 to 2,656, the frozen frame at the
  press from 0.44 seconds to 0.25, and the frame rate two seconds in rose from 27 a second to 71
- **No frame of the file pose when a clip starts** (#441) - under the Game renderer a model stood in its file
  pose for one frame each time a clip started: an infantry unit with its arms out, each time its Idle card
  drew another take. A clip starts from the file pose, and the game's shaders were handed the bones' place in
  the world as the frame before had left it. They are handed where the bones stand in the frame being drawn.
  Measured on the Ewok: 7 frames of the file pose in 2,986 for 7 takes started, now none in 2,983 for 9
- **A model a hardpoint attaches keeps its own parts** - a unit's rule that names a part, a hardpoint's
  `Damage_Decal`, reached inside the models its hardpoints attach: an attached weapon whose mesh is named like
  the decal on the hull was hidden with it. And a hardpoint's death or a cloak ending wrote every part of an
  attached model shown, the ones its own file hides among them. An attached model is one part of the unit, as
  in the game: a rule that reaches it hides or shows it whole, a rule that names a part looks at the unit's own
  model, and inside the attached model each part is drawn as its file has it. Reported on a mod's star
  destroyer, which stood without its two bow weapons
- **A ship's engine glow goes out when its engines go offline** - with every engine hardpoint of a unit
  destroyed its glow burned on. In the game an engine hardpoint's death takes the engines offline when the
  unit has none left undestroyed, and the ship then keeps its `pe` and `pte` effects hidden until one is back;
  a hardpoint's `Engine_Particles` hides only what is on or below the bone it names, which on most ships is
  not the glow. The unit preview does the same. Reported on a mod's star destroyer with seven engine
  hardpoints, whose seven glows stayed on with all of them destroyed
- **Ion stun effects are off until a unit is ion stunned** - a unit whose type has the `ION_STUN_EFFECT`
  behaviour hides its `pi` effects when it is created, as the game does; the unit preview showed them from the
  start wherever the model file does not hide them itself. A type without the behaviour keeps them as its
  model has them, in the game and in the preview. Reported on a mod's star destroyer, which opened with its
  ion sparks running
- **A texture named by a path is said again** - the information that a particle system names its sprite sheet
  by the art machine's path (`Assets21`), promised in 0.5.1, appeared only while an index built before it was
  still cached: the texture names were cut to the file name as they were read, so the XML check never saw the
  path. The names are kept as written and cut where they are looked up
  ([#292](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/292))
- **A clip leaves the turrets where they were pointed** - starting or stopping a clip, an ability's deploy
  included, wrote the model file's pose back into every bone, turret bones too: a turret turned by hand swung
  back to where it was exported while its weapon row went on reading out the aim, and the rest angle the XML
  declares was lost with it. The rest angle and the aim are now turned on again on top of the file's pose
  ([#437](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/437))
- **An animation card plays its clip again** - a card in the model preview's Animations section went on
  reading as playing after a clip that plays once had ended, and pressing it again did nothing; only the
  scrubber could start the clip again. A card now reads as playing only while its clip runs, pauses it when
  pressed then, resumes it when pressed while paused, and plays it again from the start once it has ended; a
  take pressed after it ended plays again too
  ([#440](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/440))
- **A large model opens in the preview without the wait, and an edit no longer loads it again** - a model
  and its textures reached the preview as base64 text inside a JSON reply, and the model was converted from
  the game's format on every open and on every edit that changed the scene: on a mod's model above 100 MB
  that was 8 to 11 seconds for a first open and 5 to 7 for each such edit. They now travel as bytes, a
  converted model is kept in the project's `.aetswg/preview/` folder across sessions - git-ignored, and
  models that are byte-for-byte copies of one another share one entry - and a refresh sends only what
  changed on disk. The project's models are converted in the background once its first index is complete,
  shown as a notification that can be cancelled; a subject opened meanwhile goes to the front of the
  queue, and a model, a clip or a `.meg` archive written to disk is converted again. A subject no longer
  shown releases its textures, and a particle system saved under several names is prepared once, its materials
  included.
  `EaWEdit: Clear Preview Cache` empties the folder
  ([#436](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/436))
- **A unit or model opens at its highest detail level** - a unit whose parts arrive one by one opened at
  LOD 0, in Alamo the lowest detail, when a hardpoint's model that tags no detail level arrived before the
  hull: the level was chosen on the first arrival and kept. A preview closed while its geometry was still
  loading also recorded LOD 0, and the next open of the same unit or model in the window restored it. The
  level now follows the geometry as it arrives until one is picked by hand, and only a level picked by hand
  is kept for the next open
- **Debug settings say where the lines land** - the descriptions of `aet-eaw-edit.lsp.debug.logLevel` and
  `aet-eaw-edit.lsp.debug.trace.server` name their output channels by title, *Alamo Engine Tools - Empire
  at War Edit* and *EaWEdit LSP Trace*, and the one per project when several are open. The log level's no
  longer sends the reader to a log file in the first workspace folder: it names the log file's own setting
  and its folder
  ([#462](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/462))
- **Save in the story graph writes the thread files** - a save of the staged changes left every changed
  thread as an unsaved document, which had to be saved by hand before the game or a build saw it. The
  changes are now applied through VS Code and the files they touched are saved at once, so one undo in a
  thread still takes the whole save back. A save writes a thread as the window holds it, unsaved edits
  included, and with the editor's own save settings: with `files.trimTrailingWhitespace` on, a save trims
  the whole file as a save by hand does. When a file cannot be written, a warning names it
  ([#339](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/339))
- **A localisation save changes the edited lines and nothing else** - a save of a translation XML file
  wrote the whole document anew: the comments before and after the root and the last line ending were
  dropped, the declaration and every attribute's quotes rewritten and the spacing inside a tag
  normalised. The edited values are now written into the file's own text. A CSV or properties file
  keeps its blank lines, the comments after its last entry and its missing final line ending, and a
  line of a properties file that is no entry no longer gives every entry below it the key of the next
  ([#339](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/339))
- **A save in the localisation grid and the credits editor goes through VS Code** - the server wrote the
  file itself, so a save could not be undone and overwrote whatever the file's own editor held. A save
  is now one edit applied through VS Code and saved at once: one undo in the file takes it back, the
  file keeps its encoding and byte order mark, and a set of single-language files is written whole or
  not at all - one undo in any of its files takes the save back in all of them. A save is refused, with
  the file named, when the file's editor holds unsaved changes or the file belongs to a dependency
  ([#339](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/339))
- **A compiled DAT is no longer edited in the grid** - breaking for a `"type": "DAT"` localisation
  project, whose `.dat` files were rewritten on every save. A DAT is a build output: the way to edit
  its texts is to convert the project to CSV or XML with **Set Localisation Project Format** and build
  the DAT with **Export to DAT**. A `.dat` still opens, shows its rows and is validated; its cells, row
  actions, line kinds, **Add language**, **Fill language** and **Save** are disabled and say
  `Convert to CSV or XML to edit`, and the dock's header says it once in full
  ([#339](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/339))
- **Story dialog scripts are read as the game reads them** - one stream of words split at space, tab, CR, LF,
  and `]`. A line break only separates words. A command takes the words after it as its arguments wherever they stand, a word too
  many is read as the next command, and any word that is no command drops the whole script, which the game
  does without a message. `[CHAPTER 3` is a header and `[ CHAPTER 3]` is not. The commands are the game's 20:
  `MUSIC`, `ANIM`, `CLEARTEXT`, `LOADCINEMATIC`, `CLEARIMAGE`, `HIDECINEMATIC`, and `STOPMOVIE` are known now,
  and `CLEAR_TEXT`, `CLEAR_TEXTCOLOR`, `FADE_IN`, and `FADE_OUT`, which the game does not have, are unknown.
  `WAIT SPEECH` is `WAIT` with the argument 0, which does not wait, and `WAIT` counts milliseconds
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Project-wide suppressions reach the model preview** - the preview's problem list showed every finding, an
  `aetswg-014-*` entry in `.aetswg/suppressions.json` included; only particle files in the Problems view
  honoured it. The scene and every particle system the panel loads now leave out what the file suppresses
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **A full stop after every sentence of a message** - a diagnostic, a notification, and an error message end
  with a full stop, a one-sentence message included. 105 server messages, 21 client messages, and 8 debugger
  setting descriptions were missing theirs, and so were the reasons under an input box, the debugger's refusal
  of a mod path with a space and of a break, and the preview's note on a missing shadow mesh. The story
  graph's note on a drop beside a referenced project's events had two stops in a row. A suppression with an
  unknown rule ID names the two expected forms in quotes. A project file with a nested object from a newer
  version reports it as a sentence with its stop
  ([#530](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/530))
- **Every sentence is one text in the catalogue** - some texts were put together from English pieces, so a
  translation would have reached only part of them: the notice after a change of the localisation project
  format, a refused save, the older project format prompt, the counts under the localisation grids, the model
  preview's levels, weapon and hardpoint facts, damage log and lens chips, the simulator's status, and the
  story graph's parameter tooltips. Three server messages, the Lua usage count, and a state's detail in the
  completion list were the same. The format picker's descriptions were read before the translations loaded and
  stayed English
  ([#530](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/530))
- **A campaign keeps its set when the project folder is opened under another spelling of its path** - the
  index cache kept each `Campaign_Set` membership at the path it was written under. Read under a path in
  another letter case, or after the folder was moved, every campaign of the project had no set in the
  Mod Browser and in the campaign list until its file was edited
- **A blank row of a credits file kept in the exported DAT** - a credits crawl spaces its blocks with rows
  that have a key and no text. Export DAT left those rows out, and the exported crawl lost its spacing. The
  DAT file now holds them
- **Export DAT names the entry it cannot write** - an entry the DAT file cannot hold, one whose key ends in
  a space for example, was left out of the exported file without a message. The export now stops, names
  the entry and writes no file
- **A faction's AI player and a unit's damage smoke are no errors** - `Basic_AI` reported `BasicEmpire` as an object
  that does not exist. It carries the notice that checking AI players is not supported yet, as `AI_Player_Control`
  does. `Damaged_Smoke_Asset_Name` was looked up among the objects and reported for every shipped value; it is
  checked as the model file it names
  ([#141](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/141))
- **Neighbouring elements left open are closed side by side** - the repair of two or more neighbours without
  their end tags wrote every end tag before the parent's, so each element ended up inside the one before it.
  Each is now closed where its indentation shows it ends, or before the next element of its name. A root
  element named like its children is no longer closed before the first of them
  ([#543](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/543))

### Diagnostic IDs

- **Retired** - `Engine3` (`aetswg-011-0003`) and `Engine4` (`aetswg-011-0004`), a behaviour module or ability
  type the schema does not know or marks deprecated: such a name reports `Enums9` (`aetswg-002-0009`) or
  `Structure14` (`aetswg-006-0014`), as a member of any enum does. The numbers are never reused
  ([#503](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/503))
- **Retired** - `References23` (`aetswg-001-0023`), an unresolved music event in a context pair: nothing reports
  it. The number is never reused
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Retired** - `References1` (`aetswg-001-0001`), `References8` (`aetswg-001-0008`), `References11`
  (`aetswg-001-0011`), `References13` (`aetswg-001-0013`), `Story3` (`aetswg-009-0003`), and `CrossTag7`
  (`aetswg-007-0007`): defaults of checks
  whose every finding carries its own, more specific ID, so none of them was ever reported. The numbers are
  never reused ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Structure21` (`aetswg-006-0021`, hint: a `require` none of whose globals the script uses) and
  `Structure22` (`aetswg-006-0022`, warning: a global function replaces one from a required file without
  `---@Override`). Both were reported without an ID and could not be suppressed
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Moved** - a Lua script naming an object of the wrong type reports `Structure5` (`aetswg-006-0005`), as the
  same name in XML does, where it reported `References21` (`aetswg-001-0021`), the ID of a name that resolves
  to nothing ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Retired** - `References29` (`aetswg-001-0029`), a story dialog argument naming a missing localisation key or
  object. A dialog script reports these as XML and Lua do: `Localisation1` (`aetswg-005-0001`, warning) for a
  key, `References21` (`aetswg-001-0021`) for an object. The object is now checked against the type the command
  declares, so a sound event given to `DIALOG` reports `Structure5` (`aetswg-006-0005`), and a type with nothing
  indexed reports `References30` (`aetswg-001-0030`, information). The number is never reused
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Wider** - `Enums6` (`aetswg-002-0006`) reports a `Ship_Class` that is no member of `ShipClassType`, and
  `Enums1` (`aetswg-002-0001`) a `Mod_Flag` whose flag is no member of `AbilityFlagType`. Both reported an
  empty value only. Every shipped value is a member
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Structure23` (`aetswg-006-0023`, warning: a script whose require chain requires one file under two
  spellings, such as `PGCommands` and `pgcommands`). The game remembers a required file by its name exactly as
  written but finds it in any letter case, so it runs the file once per spelling. `Structure9` and `Structure10`
  (`aetswg-006-0009`, `aetswg-006-0010`) now count the same spelling only
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Enums20` (`aetswg-002-0020`, error: a `Mod_Multiplier` whose name is no member of
  `AbilityMultiplierType`). The name was not checked before; the rest of the entry stays with `Values1`
  (`aetswg-003-0001`). Every shipped name is a member
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Assets24` to `Assets27` (`aetswg-004-0024` to `aetswg-004-0027`), an animation override whose
  model is missing (warning), that finds no animation (error), that has neither (error), or whose animations do
  not fit the object's model (warning). The game matches an animation's bones to the model's by position and compares no
  name. Every shipped override passes ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Level** - `Assets8` (`aetswg-004-0008`) and `Assets14` (`aetswg-004-0014`), a model name that is no `.alo`,
  are warnings and name the `.alo` the game loads in its place, where they were errors ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Level** - `Engine5` (`aetswg-011-0005`), a file-level local that a global function uses, is an error, where
  it was a warning. A saved game keeps a Lua function's upvalue count but not the upvalues, so after loading the
  function holds an invalid reference. It also covers a file-level `local function` now. One shipped script does
  this ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Retired** - `Engine1` (`aetswg-011-0001`) and `Engine2` (`aetswg-011-0002`), which required the built-in damage
  types as the last 20 entries of `Damage_Types`, in order, and claimed the game crashed otherwise. They reported
  the shipped Empire at War file, which lacks the three Forces of Corruption types. The game finds a built-in type's row by its exact name,
  wherever it stands, and no list length crashes. The numbers are never reused
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Engine19` (`aetswg-011-0019`, warning: a built-in damage type that `Damage_Types` does not hold by its
  exact name, letter case included, so armour does not modify its damage) and `Engine20` (`aetswg-011-0020`,
  warning: a `Damage_Types` or `Armor_Types` list past the 128 entries the game reads). The Forces of Corruption types are required
  in a Forces of Corruption project only. Every shipped list passes
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Retired** - `Values74` (`aetswg-003-0074`), which required `Damage_Default` first in `Damage_Types` and
  `Armor_Default` first in `Armor_Types`, claiming that a lookup that misses falls back to the first entry. No
  lookup does: the game finds the default names by name, wherever they stand. The number is never reused
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Engine19` (`aetswg-011-0019`) also requires `Damage_Default` in `Damage_Types`, and `Engine21`
  (`aetswg-011-0021`, warning) requires `Armor_Default` and `Shield_Default` in `Armor_Types`. A type that names
  none of its own starts with these, and without them armour does not modify its damage. Every shipped list passes
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Level** - `Values58` (`aetswg-003-0058`), a story dialog number the game reads as another value, is a warning
  and names the value the game reads, where it was an error. It also covers a chapter number such as
  `[CHAPTER x]`, which reads as 0 ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Changed** - `Values57` (`aetswg-003-0057`) reports a story dialog command that reads an argument from a
  later line (warning) or finds none before the end of the file (error), in place of an argument count. `Syntax3000` (`aetswg-012-3000`) reports a word starting with `[` that is no
  keyword, or a command before the first chapter, and `Enums16` (`aetswg-002-0016`) any other word that is no
  command ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Structure24` (`aetswg-006-0024`, warning: a story dialog chapter defined again, whose other
  definition the game plays) and `Syntax3012` (`aetswg-012-3012`, warning: a line the game skips as part of the
  one-word comment before it) ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Level** - `Syntax3002` (`aetswg-012-3002`) and `Syntax3003` (`aetswg-012-3003`), an end tag that does not
  match its start tag, are warnings in an Empire at War project, where they were errors. Empire at War reads the file with a
  message; Forces of Corruption drops it, so they stay errors in a Forces of Corruption project. Six shipped
  Empire at War files have a mismatched end tag, and one an
  end tag in another letter case ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **New** - `Suppression3` (`aetswg-013-0003`, warning: a suppression entry naming no rule, no group, or a retired
  rule, which silences nothing). The rule list of a directive was checked for its form only. Such an entry in
  `.aetswg/suppressions.json` is reported in a notification, with its cause ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Changed** - the messages of `CrossTag10` (`aetswg-007-0010`), `Preview12` (`aetswg-014-0012`), `Preview15`
  (`aetswg-014-0015`), `Preview17` (`aetswg-014-0017`), `Preview18` (`aetswg-014-0018`), and `Preview20`
  (`aetswg-014-0020`) state the finding only, without what the game then does
  ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Wider** - `Syntax3011` (`aetswg-012-3011`) reports a label, which is Lua 5.2, and a statement after `break` or
  `return`, which Lua 5.0 allows only as a block's last statement. With the Lua analyzer running, a label and a
  statement after `break` went unreported; without it, a statement after `return` did. None of the shipped scripts
  has one ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Reported** - `LuaAnalyzer7` (`aetswg-016-0007`, error: an assignment to a for loop's control variable, whose
  effect Lua 5.0 leaves undefined) was never raised: the analyzer leaves the rule off, and it is now turned on. None
  of the shipped scripts has one ([#464](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/464))
- **Moved** - the hardware figures of the graphics settings, such as `CPUSpeed` and `TextureMemory`, are checked as
  decimals by `Values6` (`aetswg-003-0006`), where `Values24` (`aetswg-003-0024`) and `Values54`
  (`aetswg-003-0054`) took them for whole numbers of zero or more. The game reads them as decimals, so `1.5` and
  `-1` are no longer reported ([#527](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/527))
- **Wider** - `Values20` (`aetswg-003-0020`), `Values21` (`aetswg-003-0021`), and `Values23` (`aetswg-003-0023`)
  report a `Weather_SFXEvent_Loop`, `Weather_SFXEvent_Intermittent`, or `Ambient_SFXEvent_Intermittent` with fewer
  than its three, five, or four items, where they reported an empty one only. The game drops such an
  entry without a message. None of the shipped files has one
  ([#527](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/527))
- **New** - `Enums21` (`aetswg-002-0021`, error: a weather in `SFXEvent_Weather_Begin` or `SFXEvent_Weather_End`
  other than `CLEAR`, `RAIN`, `SNOW`, `SANDSTORM`, or `ASH` in that letter case, for which the game stores
  nothing) ([#527](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/527))

### Breaking changes

- **Value types named** - the schema's value types `Type11`, `Type24`, `Type25`, `Type26`, `Type35` to `Type38`,
  `Type46`, `Type49`, `Type51`, and `HardwareUInt` are now `NormalizedDouble`, `StringList`, `IntVector`,
  `HexUIntList`, `WeatherSfxEventLoop`, `WeatherSfxEventIntermittent`, `SfxEventPerWeatherMap`,
  `AmbientSfxEventIntermittent`, `QuadraticCurve`, `FloatPairList`, `Ignored`, and `Double`, each measured in the
  game. A schema file naming an old type no longer loads
  ([#527](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/527))

- **Schema 3.0.0** - the server reads schema 3.x only. The hardcoded sets are enums, and the `hardcodedSet`
  reference kind is gone ([#503](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/503))
- **`aetswg-011-0003` and `aetswg-011-0004` suppressions** - silence nothing; the findings show under the enum IDs
  above
- **`aetswg-001-0021` suppressions in Lua** - no longer silence a name of the wrong type, which reports
  `aetswg-006-0005`
- **`aetswg-011-0001` and `aetswg-011-0002` suppressions** - silence nothing; a built-in damage type missing
  from `Damage_Types` reports `aetswg-011-0019`
- **`aetswg-003-0074` suppressions** - silence nothing; a default name missing from `Damage_Types` reports
  `aetswg-011-0019`, and one missing from `Armor_Types` reports `aetswg-011-0021`
- **`aetswg-001-0029` suppressions** - silence nothing; story dialog arguments report under the IDs above
- **A hardpoint reticle replaced by a `.tga`** - is no longer drawn in the preview. The game opens the `.dds` of
  a reticle's name and nothing else ([#420](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/420))
- **No bloom without shader sources** - the preview's bloom draws with the values the game's own effect declares,
  so without the .fx sources there is none, and its checkbox is disabled with the reason
  ([#418](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues/418))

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
    indexes: [Upgrading from 0.1.x](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/blob/master/PG.StarWarsGame.LSP.Client.VSCode/aet-eaw-edit/README.md#upgrading-from-01x)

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
