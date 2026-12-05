# Creature Forge

Browser 3D creature blockout tool (three.js 0.147 from jsdelivr). Same idea as UltiBuild's CREATURE window, without Studio's part limits: real bevels (chamfer or round), lofted blocks with rings, bent horns, chains for necks / tails / legs, and repeat copies for spines, teeth and claws.

Used for: Ice Rescue creature silhouettes (Wyrm and Deer starters built from `IceRescue_Exports`).

## Run

- Live site (what people use): https://johnbagel89-ai.github.io/creature-forge/ (repo `creature-forge`, git remote `origin`).
- Test site: https://johnbagel89-ai.github.io/creature-forge-test/ (repo `creature-forge-test`, git remote `test`). New changes go here first: `git push test main`. When they are good, `git push origin main` puts them live. The test site keeps its own browser save (shows TEST BUILD).
- Also published as a private artifact "Creature Forge" (link in the Tools CLAUDE.md index).
- Local: `python -m http.server 8790 --bind 127.0.0.1` in this folder, then open http://127.0.0.1:8790/. Needs internet for the three.js scripts.

## Use

- VFX panel: pick ON (WHOLE CREATURE or the selected part), click an effect card (SPARKLES, FIRE, SMOKE, AURA, FROST, EMBERS, BLOCKS, DRIP, ZAP). Click an effect in the list to change COLOURS, LOOK, GOES (up / down / out / front / back), AMOUNT, SIZE, SPEED, LIFE, FLOAT / FALL, GLOW, LIGHT (+ ADVANCED: end size, spread, see-through, spin, drag). PUFF! = a burst, SURPRISE ME = random colours. Shown in RENDERED shading (VIEW > VFX preview). Studio: SEND TO STUDIO, then the COLOUR LINE adds one ParticleEmitter per mesh (AMOUNT split by size; built-in rbxasset textures, nothing to upload; LightInfluence 0) and a PointLight for LIGHT. Re-running it replaces them. Emitters do not run in Edit mode: press Play.
- QUICK BAR: select a part and round icons pop up over it (COLOUR, MATERIAL, SHAPE, SIZE, RINGS, MIRROR, VFX). Click one: the PART PANEL opens there, scrolls to it and flashes it. VIEW menu > Quick bar turns it off.
- First look: rarely used panels (HISTORY, POSES, COMPARE, COLORS, PATTERNS, REFERENCE) start folded; every panel title has a small colour icon. An older saved layout is kept once as WINDOW > Workspace > My old layout.
- Panels: click a box title to fold it (remembered). ADVANCED OPTIONS in each box holds the extra settings. HIDE TOOLS / HIDE PARTS (top bar) widens the view.
- SELECT: click a part. Drag a part = it slides over its parent. Drag a link's end block = the link swings and follows. Drag a joint dot = the link bends.
- SILHOUETTE (top bar): flat black on light grey, to judge the outline. ? TIPS: the first-visit tips again.
- PAINT mode: click parts to paint with the brush colour; Shift + click takes a part's colour.
- Alt + drag a part = copy it (an end block copies its whole limb). Double-click a part = camera focuses on it.
- LOOP CUT: clicking an existing ring opens it in RINGS.
- Camera: right drag = turn, middle drag = move (or drag the root part), wheel = zoom. WASD move, Q / E down / up, Shift = faster (Roblox Studio style). In FRONT / SIDE / BACK / TOP, WASD pans and Q / E zoom.
- Gizmo keys: G move, R rotate, T size. SIZE moves only the end you grab (Ctrl = both ends; Y from the middle). ROTATE: X / Y / Z rings only, the part turns with the mouse around the ring (Shift = no snap). A part on the middle line stays single when dragged off it (SYMMETRY X ON gives it a twin). L = AUTO LINK on / off. THEME (top bar): SLATE, ICE, EMBER, MOSS, ROSE, MONO, LIGHT or CUSTOM colours, remembered. Ctrl+C / Ctrl+V / Ctrl+X (paste lands in the same place), Ctrl+D (duplicate in place), Del, Ctrl+Z / Ctrl+Y, F (frame).
- SNAP TO: GRID (world grid at the SNAP step), EDGE (block edges; corners and edge middles win).
- JOINTS: pick a link, drag its dots or use the gizmo (MOVE bends, SIZE thickens). ADD JOINT / REMOVE JOINT / UNLINK in the panel. LINK ON = the root slides over the parent to the spot closest to the first joint. LINK TO PARENT on a block makes a new link.
- Every number has a slider.
- ADD > LIBRARY: folders of parts with 3D thumbnails. Built in: BASIC (BLOCK), LEGS (WALKER, RUNNER, PILLAR, SPIDER), ARMS, NECKS, TAILS (linked chains with joints and an end block; legs reach the ground), WINGS. Saved parts: NOSE, EARS, EYES, HANDS, FEET (starter parts inside) + your own folders (+ FOLDER; an empty one of yours can be deleted). Click a tile, hover a part (blue preview), click: the part grows out of the surface, UP pointing out, with a mirror twin off the middle. SIZE scales it. EDIT / DELETE on a saved part. The library is kept in the browser (separate on the test site).
- Drag a library tile onto the creature = add it right there (blue preview while dragging).
- ADD > ADVANCED OPTIONS > LIBRARY EXPORT / IMPORT: the saved parts + folders as `CreatureForge_library.json`. Back it up: the library lives in the browser. Import adds parts (same part = replaced).
- COLORS + VARIANTS (left panel): PALETTE = every colour in the creature; change one and every part, wing layer and pattern with that colour follows. + SAVE VARIANT remembers all colours under a name (Ice, Lava...); click a variant to put it on; UPDATE / DELETE. EXPORT ZIP adds `<Name>_<Variant>_colors.json` per variant (same mesh names).
- WALK (top bar): preview only. IK legs (KNEE IK + LOCK LEN) step in a trot, plain legs (parts hanging to the ground) swing from the hip; the mirror twin is half a step behind. WALK again or any edit stops it.
- Triangle check: top right turns red when one mesh is over 20,000 tris (Roblox MeshPart import limit, Roblox docs as of October 2026: recheck). EXPORT warns too.
- PART CREATOR: + NEW PART (ADD box) opens an empty grid with one block; EDIT ALONE (part panel) opens any part + its children there. Every tool works. NAME, pick a folder, SAVE TO LIBRARY (UPDATE IN LIBRARY for one already saved). APPLY TO CREATURE puts an EDIT ALONE part back where it was (one undo step). BACK TO CREATURE leaves (asks if not saved); the camera goes back to where it was.
- ROTATE on an end block (foot, head, tail tip) turns only that block and its children, about the point where the link meets it; the link keeps its curve. Stored as TURN (part panel, advanced). To swing the whole link, drag the end block instead.
- KNEE IK (JOINTS panel of a link): move the end block, the joints bend like a knee toward BEND TO (FRONT / BACK / UP / DOWN / OUT / IN). Drag a joint to aim the knee. LOCK LEN ON = bones keep their length and the end stops at full reach; OFF = the limb stretches. SET BONES = take bone lengths from the current pose. Limb presets come with IK on (legs and arms locked, necks and tails stretch). An IK link's root stays put on the parent surface.
- Scroll on a dot: joint = thicker / thinner, root dot = link width, end dot = end size. One undo step per scroll.
- AUTO LINK (CREATURE box) turns link sliding off for the whole creature. During a gizmo drag the links re-seat live on screen; the saved numbers update once when you let go.
- WINGS (ADD box): BIRD, BLOCKY, ANGEL (feathers), BAT, DRAGON (skin over finger bones), BEE, DRAGONFLY, BUTTERFLY (insect panes with veins). Click a part: the wing grows out sideways with its mirror twin; SIZE scales it. WING SHAPE panel: STYLE (switch any time, size kept), TYPE, SPAN, CHORD, SWEEP, ARCH (advanced: THICK, BONE, SIDE). FEATHER LAYERS: add / delete layers, each with COUNT, ALONG, LENGTH, WIDTH, FAN, TIP, COLOR, STACK. SKIN + FINGERS: FINGERS, FINGER LEN, SPREAD, SCALLOP, skin colour. PANES: colour, CLEAR (see-through, exported as `transparency` in `_colors.json`), HIND SIZE / TURN, VEINS, POINT. Gizmo ROTATE tilts the wing, SIZE sets span / chord. Exports as `<Wing>_Arm`, `_Primaries`, `_Skin`, `_Bones`, `_Panes`, `_Veins` (+ `_L` / `_R`).
- EDIT AS SHAPES (WING SHAPE box): opens the wing in the PART CREATOR; every feather, finger, pane and the arm become single pieces. Click a piece, G / R / T or the MOVE / TURN / SIZE fields, Del hides it, RESET PIECE / RESET ALL / SHOW ALL. DONE or Esc = whole wing again; APPLY TO CREATURE puts it back (or SAVE TO LIBRARY).
- ADD: hover a part, click: the block lands right on that spot. ADD panel jumps under TOOLS and flashes. LINK ON (ADD advanced) = a CHAIN joins them; it shows once you pull the new block away. A part selected before you add becomes the parent of every new part (it still lands where you click).
- SNAP (TOOLS): with the ROTATE gizmo the row turns into SNAP ° (OFF / 5° / 15° / 45° / 90°) and snaps the turn; MOVE / SIZE use the distance steps. Shift while turning = no snap.
- GIZMO SPACE (TOOLS, under GIZMO): LOCAL = the gizmo follows the part's own turn; GLOBAL = it lines up with the world (X right, Y up, Z back). SIZE is always local.
- RINGS gizmo: MOVE slides / offsets a ring (BASE or TIP along the length = longer / shorter block; the other rings and the children stay put), ROTATE tilts / twists it (TURN ° in the panel), SIZE resizes it.
- LOOP CUT: click a block to add a cut. The loop crosses the edge the mouse is nearest (like Blender): near a side edge = a ring along the length, near an end edge = a SIDE CUT across X or Z. RINGS: pick a ring (BASE, R1.., TIP) or side cut (X1, Z1..), MOVE / SIZE it with the gizmo or the panel (ring size 0 = a point; side cut SIZE / OFFSET: LEN stretches / shifts the block lengthwise there, X or Z thickens / pushes it out there, fading to the sides).
- Right panel: size, bevel (EDGE BEV, END BEV, SEGMENTS), BEND, shape presets, chain sections, REPEAT.
- SYMMETRY X (per part, in its panel): ON = a part off the middle gets a live mirror twin (`_L` / `_R` on export). Children follow their parent; setting it on a parent resets its children to follow.
- PATTERNS (left panel) > PATTERN EDITOR: a square tile editor. DRAW (click corners), RECT, SHAPE (n-sided or star), SELECT (drag to move, drag red corners, wheel = turn, Shift + wheel = size, Del, Ctrl+D). Grid snap (Shift = free). Whole-pattern MIRROR X / Y and RADIAL copies. Presets: STRIPES, SPOTS, DIAMONDS, CHEVRON, TIGER, SCALES, STARS. Patterns are saved in the project and kept when loading a starter.
- Put a pattern ON SELECTED PART or ON WHOLE CREATURE. Each use (layer) has: parts list (+ SELECTED PART, + CHILDREN), FROM (ALL SIDES / FRONT / SIDE / BACK / TOP / MY VIEW = the current camera), SIZE, TURN, RAISE (plate height), COLOR, TILE / ONCE; advanced: SLIDE, JITTER, THROUGH (both sides). The pattern is real raised geometry clipped to the part surface; it follows the part, its mirror twin and its repeat copies, and exports as `<Part>_Pattern<n>` meshes.
- REFERENCE IMAGE: load a sheet for FRONT / SIDE / TOP. Set SIZE to the length in studs.
- BODY starters (FILE box): QUAD, BIPED, SERPENT, BIRD, FISH, INSECT, SPIDER, CUBE (all blocky: FLAT with bevels, no BLOB surface). Their parts carry a BLOCK TYPE (part panel, under NAME: BASIC / BODY / HEAD / NECK / LEG / ARM / TAIL / EYE). Setting it also sets sub-parts that had no type; PROPORTIONS, AGE and blinking use it.
- PROPORTIONS (CREATURE box): HEAD, BODY, LEGS, ARMS, NECK, TAIL sliders scale every part with that role. LEGS lifts the body so the feet stay on the ground.
- PLANT ON GROUND (CREATURE box): moves the whole creature up or down so its lowest point (the feet) sits on the grid. One undo step.
- MUTATE (CREATURE box): 6 random takes on the creature (AMOUNT SMALL / MEDIUM / WILD, CHANGE SHAPE + COLOR / SHAPE / COLOR). Click one to use it (Ctrl+Z goes back), AGAIN = 6 new ones.
- FINS (ADD library): DORSAL, CREST, SIDE FIN, FISH TAIL, FRILL, WEBBING: skin between rays. FIN SHAPE panel: STYLE, SHAPE (SAIL / POINTED / FORK / FAN), ROOT, HEIGHT and more.
- MOUTHS (ADD library): BEAST JAW, CROC JAW, BEAK. Select the lower jaw: OPEN ° opens the mouth. Any part can hinge (HINGE ° in advanced).
- CURLS (ADD library): TENTACLE, RAM HORN, CURLY TAIL, SHELL, ANTENNA. Any chain: CURL ° (360 = one turn), SPIRAL (tighter at the tip), CURL DIR.
- SURFACE (part panel): FLAT, SOFT (smooth shading), BLOB (fully rounded). CROSS: BOX, TRI, HEX, ROUND, STAR (+ SIDES, STAR DEPTH).
- Ring corners: in RINGS mode a BOX ring shows 4 green dots; drag one to pull that corner (peaks, ridges). Shift + click dots picks several (white): dragging one moves them all. MIRROR (RINGS panel: OFF / X / Z / BOTH, default BOTH) moves the corners across the ring middle the mirrored way. RESET CORNERS clears them.
- REPEAT > AROUND X / Y / Z: COUNT copies spread evenly around the parent's axis (starfish arms, tentacle rings, spider legs).
- SCATTER (part panel): COUNT spikes, crystals, scales, bumps or tufts over the surface. SIZE, LENGTH, JITTER, SEED, FROM (ALL / TOP / SIDES / FRONT / BACK / BOTTOM), colour. Exports as `<Part>_Scatter`.
- FUR / HAIR: SCATTER shapes HAIR, CLUMP and CARD (cheap 3-sided strands), LEAN combs them down and back. FUR presets: MANE, BEARD, SHAGGY, TUFTY. Watch the triangle count.
- MATERIAL (part panel): PLASTIC, SMOOTH, NEON, GLASS, METAL, FOIL, ICE, FORCE (ForceField). Goes into the GLB and `_colors.json` (`material`). Neon gets no shadow in Studio.
- EYES (ADD library, EYES folder): ROUND, CUTE, SLIT, GOAT, GLOW, BUG, ANGRY. Eye parts get BLOCK TYPE EYE and blink every few seconds in the preview (the blink is not exported).
- AGE (CREATURE box): BABY / YOUNG / TEEN / ADULT. Younger = bigger head and eyes, shorter legs, neck and tail.
- ATTACH POINT (ADD > BASIC): a small marker. Exports as `<Name>_Att` (mirror twins `_L_Att` / `_R_Att`); Roblox turns `_Att` meshes into Attachments on import (for weapons, hats, VFX). Listed in `_colors.json` under `attachments`.
- POSES box: POSE MODE, move parts, SAVE POSE. CLIPS: + KEY adds a pose at a time, PLAY / STOP previews. With BONES IN GLB on, every clip goes into the GLB as an animation. Start each clip with REST: Roblox uses the first frame as the rest pose.
- BOX SELECT (SELECT tool): left drag on empty space draws a box; the parts in it get selected (Shift = add to the selection). SOLID / RENDERED: only the parts you can see. WIREFRAME: everything in the box, the parts behind too. A click on empty space clears the selection.
- SHADING: hold Z, move the mouse toward one, let go (or tap Z and click). RENDERED = colours, SOLID = grey shape only (selected = orange), WIREFRAME = triangle edges (box select goes through), SILHOUETTE = flat black outline. Also VIEW > SHADING.
- MENU BAR (top): FILE, EDIT, VIEW, WINDOW, PREFERENCES, HELP. Every button of the panels is also there; checkmarks show what is on.
- LAYOUT: drag a panel by its title; a bright line shows where it lands. Docks on all four sides of the 3D view: left and right hold COLUMNS, top and bottom hold ROWS (panels side by side). Drop a panel:
  - into a column or row: it joins it at that spot;
  - on the outer strip of a column or row (its edge): a NEW column / row beside it, with just that panel (full height);
  - near an edge of the 3D view (left, right, top, bottom): a new column / row on that side, next to the view;
  - in the middle of the 3D view: it floats (drag its corner to resize, click it to bring it to front).
  Empty columns and rows disappear. Drag the thin bar on a column / row's view side to size it. A plain click on a title still folds the panel. WINDOW menu: show / hide each panel, left / right / top / bottom dock, SHOW ALL PANELS, DOCK ALL FLOATING PANELS, RESET LAYOUT. WINDOW > WORKSPACE: save the layout under a name (e.g. Modeling, Painting) and switch between them. The layout is remembered in this browser.
- CLIP PRESETS (POSES box, PRESET row): IDLE (breathe + nod), WALK (4 step poses, loops in 1.25 s), ATTACK (wind up, strike, jaws open). Each makes its poses + a clip from the rest pose; pressing it again replaces them. WALK needs legs; mirror twins step together (turn SYM off on the legs for a real gait).
- RANDOM CREATURE (CREATURE box): a random body starter, mutated, new colours (whites and blacks stay), new name. One undo step.
- COLOUR boxes (every tool): click one = a colour popup: a colour square to click or drag in (side = colour strength, up = brighter), EYEDROP (pick any colour on the screen), HUE / SATURATION / LIGHTNESS sliders (with colour bars) and a HEX box. The part's blue selection tint hides while it is open, so you see the true colour. DONE, Esc or a click outside closes it; one undo step per popup.
- PARTS list: SEARCH box filters by name. Eye icon = HIDE (not drawn, not clickable); lock = LOCK (can't be picked or dragged in the view; ADD and LOOP CUT still work on it). Shift + click (view or list) = MULTI-SELECT: gizmo moves / turns them all, Del deletes all, and every PART PANEL change (material, shape, surface, size, rings...) is copied to all of them (only what you changed; each keeps its place and name). Each part shows a small icon for its role (head, eye, leg, arm, tail, neck, body, chain, wing, fin) in its own colour.
- PARTS list drag + drop: drag a part onto another = it becomes that part's child (stays where it is in the view); onto the top / bottom edge of a part = next to it; onto empty list space = a part on its own. Picked parts (Shift + click) move together. LINK ON DROP (under the list): dropping onto a part also adds a link from that part to the dropped one (its root slides over the parent to the closest spot).
- HISTORY box: every undo step by name; click one to jump there.
- SAVES (FILE box): + SAVE POINT (named), SNAPSHOTS lists them with LOAD / DELETE. An automatic one every 3 minutes of work. Kept in this browser only (20 named + 10 automatic).
- RESET row (part panel): TURN, SIZE (back to the size it was made with), POINT OUT (turns the part straight out of its parent's surface).
- `?` (or KEYS in the top bar): every shortcut.
- FADE TO (link panel): the link runs from its COLOR at the root to this colour at the end. NONE turns it off. Smooth links are cut into 8 colour bands (Roblox: one colour per mesh).
- CROSS > DRAW (part panel): your own cross-section. Drag a corner (click picks it), click an edge for a new corner, right-click removes one. POINT: + ADD (after the picked corner), DELETE, MAKE EVEN (mirror the right / front half over). MIRROR OFF / X / Z / BOTH (default X): a corner's twins across the dashed line(s) move, appear and go with it. Shapes: LEAF, DROP, HEART, D, BLADE.
- SOFT (RINGS panel): OFF / SMALL / MED / BIG. Moving or sizing a ring with the gizmo pulls the nearby rings too (sculpt). LOOP CUT more rings first.
- DECALS (part panel): + LOAD PICTURE or + DRAW (brush, eraser, see-through background), then click the part. SIZE, TURN, MOVE, DELETE per decal. Exports as `<Part>_Decal<n>` with the picture inside the GLB. Flat: keep it small on round parts. Not shown in PICTURE / TURNTABLE / COMPARE, and not carried by copy / paste or the library.
- SHARE (FILE box): COPY CODE puts the whole creature in one line of text (copied). PASTE CODE loads one. COPY PART CODE (part panel, next to EDIT ALONE) shares one part + its children; pasting it adds it to the library folder SHARED.
- COMPARE box: + THIS CREATURE puts it on a shelf (max 12, kept in the browser; + FROM FILE takes a `.forge.json`). SHOW ROW lines them up next to the creature with name labels, for size checks.

## Export

EXPORT ZIP gives `<Name>.glb` (one mesh per part, 1 unit = 1 stud, front = -Z), `<Name>_colors.json` (Ice Rescue colors.json format, plus `parent`) and `<Name>.forge.json` (the project, OPEN loads it). The project autosaves in the browser.

DETAIL (FILE > ADVANCED OPTIONS): FULL / MED / LOW = fewer rings, segments and scatter. LOD FILES ON = EXPORT also writes `<Name>_LOD1.glb` (half) and `<Name>_LOD2.glb` (quarter). Roblox RenderFidelity Automatic already makes LODs; own LOD files only for big creatures.

PNG (FILE box): PICTURE = 1024 x 1024 `<Name>.png`. TURNTABLE = 8 angles on one sheet, `<Name>_turntable.png`.

SEND TO STUDIO (FILE box): needs Studio Sync running (`studio-sync\sync.py`, port 8777). Writes the export into `creature-forge\inbox\<Name>\` (gitignored). Then in Studio: File > Import 3D the GLB from that folder, select the model, run COLOUR LINE (the button copies it) in the command bar. HttpService must be on. The GLB import itself stays manual: a script cannot make lasting MeshParts from raw geometry.

BONES IN GLB (FILE > ADVANCED OPTIONS): the GLB also gets a skeleton. A `Root` bone at the origin, one bone per part (and per mirror side), chain joints get their own bones; chain vertices blend 2 bones, other parts follow 1. Off by default (plain meshes). Checked in Blender 5.3 (bones, skin, clips, `_Att`); not yet checked in Roblox import.
