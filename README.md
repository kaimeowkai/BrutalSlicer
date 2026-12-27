# Brutal Slicer

Brutal Slicer brings CAD, slicing and toolpath preview to Windows and Android. Design a part, choose a printer profile, and preview the toolpaths before sending a job.

**[Download 0.8.1 for Windows x64](https://github.com/kaimeowkai/BrutalSlicer/releases/download/v0.8.1/Brutal-Slicer-0.8.1-Windows-x64.zip)** · [Release notes and checksums](https://github.com/kaimeowkai/BrutalSlicer/releases/tag/v0.8.1) · [Build from source](Build.txt)

**[Download 2.0.0 Alpha 3 for Android (signed APK)](https://github.com/kaimeowkai/BrutalSlicer/releases/download/android-v2.0.0-alpha3/Brutal-Slicer-2.0.0-alpha3.apk)** · [Android release notes and installation instructions](https://github.com/kaimeowkai/BrutalSlicer/releases/tag/android-v2.0.0-alpha3) · Android 9+ (ARM64 or x86-64)

## Windows

**[Full feature list](#features)** · [New in 0.8.1](#new-in-081) · [All 428 profile controls](#all-428-profile-controls) · [Printer coverage](Printer-coverage.csv)

### New in 0.8.1

- **Easy-release supports** for AD5X PLA with a 0.4 mm nozzle. In Profiles, choose **Easy-release hollow trees** to enable slim trees with one wall, a 0.24 mm contact gap and two rectilinear top interface layers. The preset starts on the bed and covers critical regions. Check overhangs and first-layer clearance in Preview. [See all 35 saved settings](ui/easy-trees.json).
- **Support preview** shows the closest estimated gap between support bases and parts. Adjust base clearance and re-slice when needed. Removable brims can touch.
- **AD5X defaults** include 15% grid infill. Live IFS status, backup spool matches and starred queue items are also included in this release. See [the 0.7.1 changes](#new-in-071).


- **Design & slice** brings 13 Workshop templates to the same plate as sketches, solids and threads. Click a category to enter dimensions and rotate the preview in a pop-up. Choose Add to plate when ready. Trays includes partial dividers, labels and retention clips. Jigs & fixtures has a Full jig options button for the detailed editors. Right-click a tray, organizer or enclosure to make a fitted lid. Regenerate the lid after changing the box.
- **Workshop CAD** opens the full editor. The category menus also open specific tools, including hinges, removable bins, drilling templates and component cutouts. Add parts to the active plate or choose a new plate. Right-click a solid to edit it in Advanced tools and apply the result in place. Converting a native shape replaces its original controls. Save the plates and editable parts together as a .brutal file. The advanced view uses an AD5X reference bed. The active printer profile sets the actual plate limits.
- The offline Workshop tools build on [AD5X Design by OrryZA1](https://github.com/OrryZA1/CrealityPrint-AD5X-Community/tree/820d4226aa95fb45205bd84e8639f27bda3da673/design) and [Sculpo by jwapps-app](https://github.com/jwapps-app/sculpo).
- **My profiles** saves and searches printer, nozzle size and material, filament brand, product, base settings, overrides and calibration notes. Material labels document your setup. Choose the actual base filament and tune settings before saving.
- **Export** offers 3MF, binary and text STL, aligned STL sets, AMF, OBJ, PLY, OFF, GLB, glTF, faceted STEP and SVG or DXF cross sections. Save native projects as .brutal. Preview exports sliced 3MF and G-code.
- **Printer coverage** includes 47 FlashForge machine and nozzle profiles across 13 model families. Only AD5X supports direct print submission. Profile tests are digital.
- **Settings > App updates** is optional and disabled by default. Signed Windows releases can install on exit. Manual checks contact GitHub. The local workflow remains available offline.
- [Attribution and modifications](workshop/NOTICE.md) and [community runtime](community/README.md).

### Help improve Brutal Slicer

**[Leave feedback](https://github.com/kaimeowkai/BrutalSlicer/discussions/1)** · [Share a feature idea](https://github.com/kaimeowkai/BrutalSlicer/discussions/new?category=ideas) · [Report a bug](https://github.com/kaimeowkai/BrutalSlicer/issues/new?template=bug_report.yml) · [Ask a question](https://github.com/kaimeowkai/BrutalSlicer/discussions/new?category=q-a)

What worked well? What got in your way? Sign in to GitHub to comment or [browse existing discussions](https://github.com/kaimeowkai/BrutalSlicer/discussions) and vote on ideas. Posts are public. Please remove printer IDs, serial numbers, network addresses and keys from screenshots.

> **Public preview.** Direct printer uploads are limited to the FlashForge AD5X workflow. Additional profiles support offline slicing and export with varying compatibility. Early color changes are simulated. This release does not enable automatic purge-free printing or install printer firmware.

![Brutal Slicer preview of a four-color AD5X plate and its toolpaths](docs/four-color-preview.png)

## Get started

1. Install the x64 **.NET 10 Desktop Runtime** from [Microsoft](https://dotnet.microsoft.com/en-us/download/dotnet/10.0) and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if missing.
2. Extract the complete Windows ZIP to a writable folder. Keep the **ui** and **Orca** folders next to **Brutal Slicer.exe**. The source archives require a build and a separate slicing engine.
3. Run **Brutal Slicer.exe**. Try **Design & slice → Test plate → Color changes** without pairing a printer. Press **Ctrl+K** to search tools and settings.
4. Open **Profiles** to choose the printer, nozzle, bed, process and material. Select **Use in Design**. Check the preview, material mapping, build area and warnings before sending any job.

Open **Visual guide 0.7.0.html** and **AD5X comparison.html** from the extracted folder to explore the interface and offline experiments. Keep your **Local** folder private.

[User guide](Start%20here.txt) · [Verification](Validation.md) · [Feature comparison](Feature-map.csv) · [Printer coverage](Printer-coverage.csv) · [AD5X experiments](AD5X-experiments.md)

## First-Time Printer Setup

Pair your FlashForge AD5X over Wi-Fi without an Ethernet cable or a FlashForge login. Connect the printer and PC to the same trusted network. If you have multiple printers, pair them one at a time.

1. Wait until the printer is idle. On its touchscreen, open **Settings → Network → Network Mode**.
2. Enable **LAN Only**. This turns off FlashForge cloud and mobile access for that printer until you switch back.
3. Find the **Printer ID** on the LAN Only screen. Keep it private. You'll enter it in Brutal Slicer.
4. In Brutal Slicer, open **Printers → Find printers**. Match the last four digits of the serial number to your printer, then click **Pair printer**.
5. Enter the **Printer ID** exactly as shown, including capital letters and leading zeros. Click **Show** to double-check it, then **Test & save**.
6. Confirm that the printer card shows a live status such as **Ready**. **Discovered** alone means pairing is still incomplete.

If the printer doesn't appear, enter its local IPv4 address and serial number manually. See [Pair over Wi-Fi](Start%20here.txt#L342-L361) for more help.

## Features

This list covers Brutal Slicer through **0.8.1**. See [New in 0.8.1](#new-in-081) for easy-release supports, integrated Workshop CAD, material profiles and export options.

[New in 0.7.1](#new-in-071) · [Printer connectivity and controls](#printer-connectivity-and-controls) · [Built-in CAD and modeling](#built-in-cad-and-modeling) · [Threads and matching hardware](#threads-and-matching-hardware) · [Projects and recovery](#projects-and-recovery)

[Slicing and calibration](#slicing-and-calibration) · [Speed and extrusion](#speed-and-extrusion) · [Multicolor printing](#multicolor-printing) · [Printer compatibility](#printer-compatibility) · [Color changes and waste reduction](#color-changes-and-waste-reduction)

[3D preview and layer analysis](#3d-preview-and-layer-analysis) · [Print queue and production planning](#print-queue-and-production-planning) · [Appearance and shortcuts](#appearance-and-shortcuts) · [Advanced editor tools](#advanced-editor-tools)

### New in 0.7.1

- **Four IFS slots** — See material, color name, swatch and hex code for all four slots. The display distinguishes empty, unknown, available, loading, unloading, selected, loaded and in-use states.
- **Backup matches** — See which spools match the active material and configured color. Review & send excludes slots already assigned elsewhere. The printer controls automatic refill.
- **Keep in queue** — Click the star on a plate, the dashboard or Review & send. A starred job stays after either kind of accepted transfer, even across restarts. Unstar it to clear it on its next successful send.
- **Automatic cleanup** — Unstarred plates leave Queue after an accepted upload or print request. Failed and uncertain transfers stay queued. Your original file remains on disk.
- **Sent history** — See the last 30 distinct accepted plates, including starred ones, with printer, time and transfer mode. An **In queue** label identifies plates that are already available.
- **Restore to queue** — Restore checks that the original file exists and is unchanged. It adds that plate back once for fresh review. It never starts a job. If the file moved or changed, add the current file manually.

> **Reading the indicators** — Selected means the printer picked a slot and its toolhead sensor is clear. Loaded or In use means the sensor also reports filament. Colors come from the IFS settings. Sent confirms file acceptance. Check the printer for actual progress.

### Printer connectivity and controls

- **Wi-Fi setup** — Pair two AD5X printers on a trusted local network. Use Find printers, verify the serial ending and enter the LAN Printer ID. No cable or FlashForge login is required.
- **Pairing options** — Enter an IPv4 address and serial manually if discovery misses a machine. Show or hide the ID, count characters and test the connection before saving. Rename a card or forget a pairing.
- **Live dashboard** — See connection and fault state, current filename, progress, layer count, time remaining, projected finish, nozzle and bed temperatures, and their targets.
- **Camera** — Watch, expand or hide a compatible camera feed. Enable the camera, use the local MJPEG stream or share a local AD5X Watch feed. An age indicator flags delayed frames.
- **Light and accessories** — Switch a controllable chamber light on or off and read its state back. Hide controls for cameras or lamps that are absent on that machine.
- **During a print** — Pause, resume a paused job, cancel, change speed percentage or cooling fan, and adjust nozzle or bed targets within the PLA-oriented ranges. Controls follow the reported job state.
- **More printers** — Monitor compatible local FlashForge, OctoPrint and Moonraker hosts in read-only mode.
- **Activity and privacy** — Filter up to 200 recent local actions and observed state changes. Windows protects stored LAN IDs and host keys for the current user. Use a trusted network for local HTTP.

### Built-in CAD and modeling

- **Basic shapes** — Create boxes with adjustable corner radii, cylinders, spheres, hexagons, rings, cones, holes and sketches. Overlapping solids join. Cut features subtract material.
- **Freehand sketches** — Draw a continuous stroke, click individual corners or combine both. Preview the outline as drawn or smoothed. Set X width, Y depth and Z height, extrude it, then reopen it for edits.
- **Right-click editing** — Right-click a part or its Parts entry. Select from overlapping parts. Move without holding the mouse button, click to place or press Esc to cancel. Clone, copy, paste, rotate, mirror, rename or remove.
- **Precision movement** — Set XYZ location, base height, rotation and size numerically. Constrain moves to XY, XZ, YZ or Z. Place on bed, center on the bed or align with another part.
- **Resize by dragging** — Drag the blue height arrow, pull a supported flat top or stretch a corner. Shift keeps XY proportions. Round features retain a round cross-section. Use numeric sizes for tilted parts.
- **Multiple selection** — Ctrl-click toggles members. Shift-click selects a range in Parts. Move, clone, copy, delete or scale the selection and its spacing by a percentage or target size. Include related cuts.
- **Center and stack** — Add a centered post to a hexagon. Center XY on part preserves height. Center on top also moves the part vertically. These alignments are one-time placements.
- **Holes in any direction** — Drill at a face, move an existing hole to another face or choose X, Y or Z. Set heading and slope for diagonals. Preview the axis and choose a blind depth or a through cut.
- **Repeat and arrange** — Make grids, linear patterns with a Z step or circular patterns with optional rotation. Repeat holes or groups. Arrange independent parts using their rectangular footprints.
- **Mesh tools** — Separate disconnected shells by color when the geometry permits. Review enclosed cavities. Check model footprints, shaped print areas and reserved regions on the chosen bed.
- **Lettering and SVG** — Add up to four lines of editable text. Raise, engrave or inlay it flush in another color. Import filled SVG shapes and paths up to 512 KB. Outline live text and strokes first.
- **Measure** — Pick two surface points for distance in mm and inches, XYZ differences and the acute angle between the surface planes. Snap to vertices or hold Alt to bypass snapping.

### Threads and matching hardware

- **Thread editor** — Create external threads on cylinders or internal threads in holes, cut cylinders and rings. Set diameter, pitch, handedness and radial clearance using metric, printed or custom sizes.
- **Fixed pitch** — Change the threaded height without stretching the threads. Group scaling preserves pitch unless you choose to scale it too.
- **Matching hardware** — Make a matching hex or round nut from a shaft, or a matching post from an internal thread. Adjust the nut height or width across flats.

### Projects and recovery

- **Plate manager** — Add, duplicate, rename, reorder and switch plates. Copy and paste parts between plates. Each plate keeps its own undo history during the session and can use its own printer profile.
- **Drafts and recovery** — Save an editable project, reopen a local draft, undo or redo edits and create manual checkpoints. The last six local copies include automatic backups before replacing or restoring work.
- **STL and OBJ** — Import closed meshes in millimeters, under 64 MB and up to 700,000 triangles. Combine them with editable features. Export a combined STL when you want one mesh.
- **3MF geometry** — Choose plates, parts, instances and supported material channels. Import files up to 32 MB and 700,000 triangles. Review import warnings because some painting and modifiers may be lost.
- **Plane cuts** — Cut on X, Y or Z, choose the side to retain and lay cut faces flat. Preserve colors in the converted meshes.
- **Recovery cuts** — Enter the finished height of a failed print to generate the remaining section for a separate print on an empty bed. Join the pieces afterward.

### Slicing and calibration

- **Quick AD5X** — Start with 0.4 mm, PLA, textured PEI and 0.20 mm layers. Set layer height, wall loops, top and bottom layers, infill percentage, wall speeds, bed and nozzle temperatures and first-layer temperature.
- **Quick slice** — Select a plate in a trusted Orca 3MF with embedded settings. Choose whether to apply the custom AD5X acceleration defaults. Console errors keep a failed slice out of the queue.
- **Machine setup** — Search by maker or model. Choose the nozzle, bed, process and filament. Use in Design applies the selection to the current plate. AD5X lists 0.25, 0.4, 0.6 and 0.8 mm nozzles.
- **Infill and adhesion** — Choose gyroid, grid, rectilinear, honeycomb or cubic infill in quick mode. Enable standard or tree supports and an optional 5 mm outer brim. Profiles exposes more patterns, supports, skirts and adhesion controls.
- **Fine adjustments** — Tune line widths, wall order, seam placement, scarf joints, arc fitting, surface quality, strength, thin details, cooling and temperature. Search by label or key. Filter to show only changed settings.
- **Recipes and comparison** — Save and reload recipes by nozzle. Compare a preset, recipe or .brutalpreset file. Copy only selected differences. Exchange shared settings between matching machine and nozzle catalogs.
- **Local processing** — Slice the current design, all plates or a selection of plates. Stop the active local slice. Finished jobs remain queued. Stopping local processing leaves live print jobs alone.
- **Calibration plates** — Generate color-change samples, pin clearances, thread fits, first-layer patches, bridge spans or a dimensional cube and wall. Each test opens on its own editable plate.

### Speed and extrusion

- **Speed controls** — Set first-layer, wall, small-perimeter, infill, bridge, overhang, gap, support, interface, ironing, skirt, wipe, tower, XY travel and Z travel speeds.
- **Motion limits** — Adjust acceleration and jerk by feature, smooth extrusion rate changes and lower machine limits.
- **Extruder behavior** — Adjust flow ratio, volumetric limits, pressure advance, retraction and return speed, Z hop and cooling. Filament feed during extrusion depends on the requested volume and filament diameter.
- **Custom AD5X acceleration** — Normal printing and travel use 4,500 mm/s², both walls 2,550, internal solid infill 3,500 and the first layer 250. Bridges, sparse infill, first-layer travel and top surfaces use 500. Accel to decel is off.

### Multicolor printing

- **Color assignments** — Select one or more solids, choose a swatch and assign a nozzle. Later solids own overlapping color regions. Holes cut through all colors. Only used channels go into the slice.
- **Paint and erase** — Brush a volume on a solid, fill a slab parallel to a clicked face, or color a band at a chosen height. Adjust brush size, erase to the part color, clear a part or undo a stroke.
- **Color-specific PLA** — Pick a PLA preset, notes and overrides for each color. Save local favorites by nozzle. Per-color settings take precedence over shared values. Check every roll and temperature range.
- **Manage channels** — Replace a color across the plate, including painted areas. Merge channels that match in color, head, nozzle, saved settings and notes. Undo restores the previous assignments.
- **Nozzle planning** — Select AD5X, AMS, Dual, Creator or H2C layouts. Set all planned nozzles to the profile diameter in one step, or retain different sizes for export to a manufacturer editor.
- **AD5X Wi-Fi** — Slice up to four PLA colors through one nozzle. Map tools to loaded slots manually or match unique exact material and color pairs. Review each mapping before starting.

### Printer compatibility

- **Printer catalog** — Browse 1,209 machine and nozzle entries. Of those, 1,075 passed an offline test slice. Only the four AD5X profiles offer direct transfer. Other machines use export or a separate editor.
- **Bambu Lab** — Local H2C slicing supports up to seven PLA colors at a shared nozzle size. Other compatible local Bambu profiles support up to four. H2D, H2D Pro, X2D and H2C have manual routing options.
- **Hardware limits** — The H2C plan assumes one hotend on the first extruder and up to six on the second. Review physical tools and AMS placement in the vendor editor. H3C and P3C are planning and export entries.
- **FlashForge Creator 5** — Compatible Creator 5 family profiles support up to four matched-nozzle PLA colors with automatic routing. The 0.25 mm presets need matching local Flash Studio PLA Basic settings.
- **Handoff formats** — Export multipart 3MF or an STL pack with a tool plan for mixed nozzles, extra spools or unsupported machines. Confirm the receiving editor kept the colors and assignments.

### Color changes and waste reduction

- **Find fewer changes** — Slice the six possible bed faces of an AD5X design. Rank the successful results by switch count, material, time or bed contact. Inspect steep overhang estimates, orientation and warnings.
- **Batch copies** — Compare separate jobs with a shared plate of repeated parts, including a rotated arrangement. Check that each copy has paths for every expected color. Preview contact, height and spacing.
- **One plate per color** — Split an assembly into independent plates that keep their profiles and move each color to channel 1. Preserve the original and slice only the selected plates. Check for zero switches and tower paths.
- **Insert clearance** — Keep the chosen base at full size. Apply an optional XY inset per side to compatible straight extrusions for assembly. Zero keeps the nominal dimensions. Check holes and fine details.
- **Three tower strategies** — Compare a regular tower, towerless printing and towerless with infill first. Inspect actual tool changes, tower use and how many switches lead into sparse infill. Each successful variant enters Queue.
- **Chute waste** — Record measured scraps by printer and nozzle, excluding startup or end waste. Use the weighted grams per switch in review, queue planning and comparisons. Compare the break-even point for a different orientation.
- **Color-pair matrix** — Record old-to-new filament lead in mm and mixed volume in mm³ per material, machine and nozzle. Save the reverse direction separately. One color can take longer to clear than another.
- **Early-change simulation** — Walk backward through outgoing extrusion to estimate a cut position. Check lead uncertainty, adjacent switches and continuous infill before and after a transition. Compare how the three tower strategies change the result.
- **3D inspection** — Jump to Cut, First tint or Clean. Focus on the estimated location in 3D and inspect the corresponding move. An optional internal-solid estimate shows the more optimistic case.
- **Simulation limits** — The early-cut planner models possible timing. It never sends cutter commands. Removing the tower can still leave chute waste, color bleed or gaps.
- **Z-Mod preparation** — Check a local AD5X archive or download the pinned version to a PC on request. Verify release details, size and SHA-256. The helper does not install firmware.

### 3D preview and layer analysis

- **3D navigation** — Orbit, pan and zoom the sliced paths. Use Iso, Front, Top and Right presets or Fit to reframe at the current angle. Switch to the flat 2D view for close inspection.
- **Layer playback** — Drag to a layer, hide all layers above it, isolate just that layer, play in order, jump to the first layer or return to the full plate. Playback advances by layer rather than elapsed print time.
- **Color by property** — View line type, filament or tool color, commanded speed, approximate flow or layer height. Toggle individual path types, including walls, infill, supports and tower paths.
- **Layer graphs** — Compare commanded speed and flow peaks, travel and deposition by layer. Review material in the part, adhesion paths, supports and tower, plus the estimated deposited mass still to come.
- **Height lookup** — Enter a measured height in inches or millimeters. See the nearest layer and the difference from your measurement. Jump to that layer or the next one.
- **Move inspector** — Overlay XY travels, retractions and approximate wall or seam starts. Select a move to read its source line number, feed change and commanded speed. Follow the move sequence within a layer.
- **Transition inspector** — Inspect individual tool switches, find the preceding feed distance and locate incoming infill. Compare measured lead and blend values against the material available at that point.
- **Time, mass and cost** — Review the slicer’s estimated duration, total weight, per-tool amounts and material costs. Use the app-wide price or the prices embedded in the slice.
- **Large-file handling** — Simplified drawing helps rotation and playback. Very large files load in layer ranges. The viewer supports up to 60 million segments. Detailed move inspection covers the first 10 million moves.
- **File output** — Save a sliced 3MF or extract the verified, unmodified G-code stream. Some machines require a packaged format. Open the plate in the editor for further work.

### Print queue and production planning

- **Add and find** — Add sliced 3MF files or collect jobs from local slicing. Search by name, machine, material, color, preset or warning. Filter by warnings or, in 0.7.1, by starred plates.
- **Sort and total** — Sort by newest, oldest, name, duration or weight. The visible totals show plate count, estimated time, grams and material cost for the filtered list.
- **Plan a batch** — Set quantities for the visible plates. Zero skips a job. Add a reserve percentage and optional extra grams per AD5X switch. The reserve affects how much to have ready, independently of print cost.
- **Stock checks** — Group supply by material, color and preset. Enter usable grams and see shortages. Check AD5X slots uses the separate per-printer estimates shared with Review & send. Amounts remain manual.
- **Review & send** — Check destination, readiness, package identity, file and G-code checksums, nozzle, warnings and IFS assignments. A changed slot mapping or disconnected printer prompts another review.
- **Delivery modes** — Upload only is the default. Start printing immediately adds a final confirmation. Request leveling before printing or time-lapse where supported. A cooldown helps prevent rapid duplicate transfers.

### Appearance and shortcuts

- **Appearance** — Choose from 20 theme presets, 20 fonts and 12 button shapes. Edit 12 colors, text scale, button size, transparency and motion. The wireframe logo follows the theme.
- **Custom backgrounds** — Use a local photo, animated GIF or supported silent looping MP4 or WebM up to 200 MB. Keep the image while switching palettes, or restore the theme artwork.
- **Preferences** — Preview changes before saving. Cancel or Esc discards the preview. Reset appearance keeps your material price. Set the per-kilogram price in Themes for queue and preview estimates.
- **Find** — Press Ctrl+K and search for a tool, label or process key. Try “extruder speed”, “pitch” or “tower”. Use arrows and Enter to jump to the result. Find cannot start a print.
- **Editing shortcuts** — M moves, Q measures, Ctrl+D clones and Ctrl+A selects all. Ctrl+C and Ctrl+V copy and paste. Ctrl+Z undoes, Ctrl+Y redoes and Ctrl+S saves a design. Esc cancels the current operation.
- **View shortcuts** — In Design, drag the empty grid to orbit, right-drag to pan and scroll to zoom. Shift-drag moves the selection. During painting and measuring, right-drag orbits.
- **Local operation** — Design, slicing, preview, settings and local pairing work without a FlashForge login. Keep the Local folder private. The dashboard does not automatically install firmware or software updates.

### Advanced editor tools

- **Advanced preparation** — Open the bundled OrcaSlicer editor for STEP and STP, assembly and exploded views, advanced nesting, mesh repair and simplification, connector or dovetail cuts, modifiers and painted supports or seams.
- **Advanced slicing** — OrcaSlicer handles adaptive layer heights, per-object and height-range overrides, advanced painting, custom G-code, transition matrices, sequential order, tower placement and non-PLA tuning.
- **Advanced calibration** — The OrcaSlicer workflow includes temperature, flow, pressure advance, retraction, maximum volumetric speed, cornering and surface-artifact tests. Separate shortcuts target installed Bambu Studio, Flash Studio and FlashPrint.

## All 428 profile controls

Expand a category to see the control names, units and search keys. In Brutal Slicer, press **Ctrl+K** and type a key to find the setting. Availability depends on the printer, nozzle, filament and other enabled settings.

<details>
<summary><strong>Acceleration</strong> (12)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| accel_to_decel | Process | % | `accel_to_decel_factor` |
| Bridge | Process | mm/s² or % | `bridge_acceleration` |
| Enable accel_to_decel | Process | — | `accel_to_decel_enable` |
| First layer | Process | mm/s² | `initial_layer_acceleration` |
| First layer travel | Process | mm/s² or % | `initial_layer_travel_acceleration` |
| Inner wall | Process | mm/s² | `inner_wall_acceleration` |
| Internal solid infill | Process | mm/s² or % | `internal_solid_infill_acceleration` |
| Normal printing | Process | mm/s² | `default_acceleration` |
| Outer wall | Process | mm/s² | `outer_wall_acceleration` |
| Sparse infill | Process | mm/s² or % | `sparse_infill_acceleration` |
| Top surface | Process | mm/s² | `top_surface_acceleration` |
| Travel | Process | mm/s² | `travel_acceleration` |

</details>

<details>
<summary><strong>Adhesion</strong> (19)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Brim ear detection radius | Process | mm | `brim_ears_detection_length` |
| Brim ear max angle | Process | ° | `brim_ears_max_angle` |
| Brim follows compensated outline | Process | — | `brim_use_efc_outline` |
| Brim width | Process | mm | `brim_width` |
| Brim width | Process | mm | `prime_tower_brim_width` |
| Brim-object gap | Process | mm | `brim_object_gap` |
| Draft shield | Process | — | `draft_shield` |
| First layer density | Process | % | `raft_first_layer_density` |
| First layer expansion | Process | mm | `raft_first_layer_expansion` |
| Raft contact Z distance | Process | mm | `raft_contact_distance` |
| Raft expansion | Process | mm | `raft_expansion` |
| Raft layers | Process | layers | `raft_layers` |
| Single loop after first layer | Process | — | `single_loop_draft_shield` |
| Skirt distance | Process | mm | `skirt_distance` |
| Skirt height | Process | layers | `skirt_height` |
| Skirt loops | Process | — | `skirt_loops` |
| Skirt minimum extrusion length | Process | mm | `min_skirt_length` |
| Skirt start point | Process | ° | `skirt_start_angle` |
| Skirt type | Process | — | `skirt_type` |

</details>

<details>
<summary><strong>Advanced</strong> (8)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Interlocking beam layers | Process | — | `interlocking_beam_layer_count` |
| Interlocking beam width | Process | mm | `interlocking_beam_width` |
| Interlocking boundary avoidance | Process | — | `interlocking_boundary_avoidance` |
| Interlocking depth | Process | — | `interlocking_depth` |
| Interlocking depth of a segmented region | Process | mm | `mmu_segmented_region_interlocking_depth` |
| Interlocking direction | Process | ° | `interlocking_orientation` |
| Maximum width of a segmented region | Process | mm | `mmu_segmented_region_max_width` |
| Use beam interlocking | Process | — | `interlocking_beam` |

</details>

<details>
<summary><strong>Cooling</strong> (29)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Don't slow down outer walls | Filament | — | `dont_slow_down_outer_wall` |
| Extruder change | Filament | \u2103 | `filament_pre_cooling_temperature` |
| Fan speed | Filament | % | `during_print_exhaust_fan_speed` |
| Fan speed | Filament | % | `complete_print_exhaust_fan_speed` |
| Fan speed | Filament | % | `fan_max_speed` |
| Fan speed | Filament | % | `fan_min_speed` |
| Fan speed | Filament | % | `additional_cooling_fan_speed` |
| Fan speed | Filament | % | `first_x_layer_fan_speed` |
| Filament dev drying cooling temperature | Filament | — | `filament_dev_drying_cooling_temperature` |
| First layer fan speed | Filament | % | `initial_layer_fan_speed` |
| For the first | Filament | layers | `close_additional_fan_first_x_layers` |
| Force cooling for overhangs and bridges | Filament | — | `enable_overhang_bridge_fan` |
| Full fan speed at layer | Filament | layer | `full_fan_speed_layer` |
| Full fan speed at layer | Filament | — | `additional_fan_full_speed_layer` |
| Hotend change | Filament | \u2103 | `filament_pre_cooling_temperature_nc` |
| Internal bridges fan speed | Filament | % | `internal_bridge_fan_speed` |
| Ironing fan speed | Filament | % | `ironing_fan_speed` |
| Keep fan always on | Filament | — | `reduce_fan_stop_start_freq` |
| Layer time | Filament | — | `fan_cooling_layer_time` |
| Layer time | Filament | — | `slow_down_layer_time` |
| Min print speed | Filament | mm/s | `slow_down_min_speed` |
| No cooling for the first | Filament | layers | `close_fan_the_first_x_layers` |
| Number of cooling moves | Filament | — | `filament_cooling_moves` |
| Overhangs and external bridges fan speed | Filament | % | `overhang_fan_speed` |
| Slow printing down for better layer cooling | Filament | — | `slow_down_for_layer_cooling` |
| Speed of the first cooling move | Filament | mm/s | `filament_cooling_initial_speed` |
| Speed of the last cooling move | Filament | mm/s | `filament_cooling_final_speed` |
| Support interface fan speed | Filament | % | `support_material_interface_fan_speed` |
| Wipe tower cooling | Filament | \u2103 | `filament_cooling_before_tower` |

</details>

<details>
<summary><strong>Extruders</strong> (5)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Bottom surface | Process | — | `bottom_surface_filament_id` |
| Inner walls | Process | — | `inner_wall_filament_id` |
| Internal solid infill | Process | — | `internal_solid_filament_id` |
| Outer walls | Process | — | `outer_wall_filament_id` |
| Top surface | Process | — | `top_surface_filament_id` |

</details>

<details>
<summary><strong>Extrusion</strong> (26)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Adaptive volumetric speed | Filament | — | `filament_adaptive_volumetric_speed` |
| Density | Filament | g/cm³ | `filament_density` |
| Enable adaptive pressure advance (beta) | Filament | — | `adaptive_pressure_advance` |
| Enable adaptive pressure advance within features (beta) | Filament | — | `adaptive_pressure_advance_overhangs` |
| Enable pressure advance | Filament | — | `enable_pressure_advance` |
| Extruder change | Filament | mm³/s | `filament_ramming_volumetric_speed` |
| Flow ratio | Filament | — | `filament_flow_ratio` |
| Flush volumetric speed | Filament | mm³/s | `filament_flush_volumetric_speed` |
| Hotend change | Filament | mm³/s | `filament_ramming_volumetric_speed_nc` |
| Ironing flow | Filament | % | `filament_ironing_flow` |
| Ironing speed | Filament | mm/s | `filament_ironing_speed` |
| length when change hotend | Filament | mm | `filament_retract_length_nc` |
| Loading speed | Filament | mm/s | `filament_loading_speed` |
| Loading speed at the start | Filament | mm/s | `filament_loading_speed_start` |
| Long retraction when extruder change | Filament | — | `long_retractions_when_ec` |
| Max volumetric speed | Filament | mm³/s | `filament_max_volumetric_speed` |
| Minimal purge on wipe tower | Filament | mm³ | `filament_minimal_purge_on_wipe_tower` |
| Multi-tool ramming flow | Filament | mm³/s | `filament_multitool_ramming_flow` |
| Pellet flow coefficient | Filament | — | `pellet_flow_coefficient` |
| Pressure advance | Filament | — | `pressure_advance` |
| Price | Filament | money/kg | `filament_cost` |
| Retraction distance when extruder change | Filament | mm | `retraction_distances_when_ec` |
| Stamping loading speed | Filament | — | `filament_stamping_loading_speed` |
| Static pressure advance for bridges | Filament | — | `adaptive_pressure_advance_bridges` |
| Unloading speed | Filament | mm/s | `filament_unloading_speed` |
| Unloading speed at the start | Filament | mm/s | `filament_unloading_speed_start` |

</details>

<details>
<summary><strong>Flow</strong> (23)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Bottom surface flow ratio | Process | — | `bottom_solid_infill_flow_ratio` |
| Bridge flow ratio | Process | — | `bridge_flow` |
| Calib flowrate topinfill special order | Process | — | `calib_flowrate_topinfill_special_order` |
| Extra flow for purging | Process | % | `wipe_tower_extra_flow` |
| First layer flow ratio | Process | — | `first_layer_flow_ratio` |
| Flow ratio | Process | — | `print_flow_ratio` |
| Gap fill flow ratio | Process | — | `gap_fill_flow_ratio` |
| Inner wall flow ratio | Process | — | `inner_wall_flow_ratio` |
| Internal bridge flow ratio | Process | — | `internal_bridge_flow` |
| Internal solid infill flow ratio | Process | — | `internal_solid_infill_flow_ratio` |
| Ironing flow | Process | % | `ironing_flow` |
| Outer wall flow ratio | Process | — | `outer_wall_flow_ratio` |
| Overhang flow ratio | Process | — | `overhang_flow_ratio` |
| Scarf joint flow ratio | Process | — | `scarf_joint_flow_ratio` |
| Set other flow ratios | Process | — | `set_other_flow_ratios` |
| Small area flow compensation (beta) | Process | — | `small_area_infill_flow_compensation` |
| Sparse infill flow ratio | Process | — | `sparse_infill_flow_ratio` |
| Spiral finishing flow ratio | Process | — | `spiral_finishing_flow_ratio` |
| Spiral starting flow ratio | Process | — | `spiral_starting_flow_ratio` |
| Support flow ratio | Process | — | `support_flow_ratio` |
| Support interface flow ratio | Process | — | `support_interface_flow_ratio` |
| Support Ironing flow | Process | % | `support_ironing_flow` |
| Top surface flow ratio | Process | — | `top_solid_infill_flow_ratio` |

</details>

<details>
<summary><strong>Infill</strong> (23)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Align directions to model | Process | — | `align_infill_direction_to_model` |
| Detect narrow internal solid infills | Process | — | `detect_narrow_internal_solid_infill` |
| Flush into objects' infill | Process | — | `flush_into_infill` |
| Infill | Process | — | `sparse_infill_filament_id` |
| Infill combination | Process | — | `infill_combination` |
| Infill combination - Max layer height | Process | mm or % | `infill_combination_max_layer_height` |
| Infill lock depth | Process | mm | `infill_lock_depth` |
| Infill overhang angle | Process | ° | `infill_overhang_angle` |
| Infill shift step | Process | mm | `infill_shift_step` |
| Infill/wall overlap | Process | % | `infill_wall_overlap` |
| Maximum length of the infill anchor | Process | — | `infill_anchor_max` |
| Minimum sparse infill threshold | Process | mm² | `minimum_sparse_infill_area` |
| Print infill first | Process | — | `is_infill_first` |
| Reduce infill retraction | Process | — | `reduce_infill_retraction` |
| Skeleton infill density | Process | % | `skeleton_infill_density` |
| Skin infill density | Process | % | `skin_infill_density` |
| Skin infill depth | Process | mm | `skin_infill_depth` |
| Solid infill direction | Process | ° | `solid_infill_direction` |
| Sparse infill density | Process | % | `sparse_infill_density` |
| Sparse infill direction | Process | ° | `infill_direction` |
| Sparse infill pattern | Process | — | `sparse_infill_pattern` |
| Symmetric infill Y axis | Process | — | `symmetric_infill_y_axis` |
| Top/Bottom solid infill/wall overlap | Process | % | `top_bottom_infill_wall_overlap` |

</details>

<details>
<summary><strong>Ironing</strong> (7)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Fixed ironing angle | Process | — | `ironing_angle_fixed` |
| Ironing angle offset | Process | ° | `ironing_angle` |
| Ironing inset | Process | mm | `ironing_inset` |
| Ironing line spacing | Process | mm | `ironing_spacing` |
| Ironing Pattern | Process | — | `ironing_pattern` |
| Ironing type | Process | — | `ironing_type` |
| Prime tower flat ironing | Process | — | `prime_tower_flat_ironing` |

</details>

<details>
<summary><strong>Jerk</strong> (8)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Default | Process | mm/s | `default_jerk` |
| First layer | Process | mm/s | `initial_layer_jerk` |
| First layer travel | Process | mm/s or % | `initial_layer_travel_jerk` |
| Infill | Process | mm/s | `infill_jerk` |
| Inner wall | Process | mm/s | `inner_wall_jerk` |
| Outer wall | Process | mm/s | `outer_wall_jerk` |
| Top surface | Process | mm/s | `top_surface_jerk` |
| Travel | Process | mm/s | `travel_jerk` |

</details>

<details>
<summary><strong>Layers &amp; width</strong> (12)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Default | Process | mm or % | `line_width` |
| Filter out tiny gaps | Process | mm | `filter_out_gap_fill` |
| First layer | Process | mm or % | `initial_layer_line_width` |
| First layer height | Process | mm | `initial_layer_print_height` |
| Inner wall | Process | mm or % | `inner_wall_line_width` |
| Internal solid infill | Process | mm or % | `internal_solid_infill_line_width` |
| Layer height | Process | mm | `layer_height` |
| Outer wall | Process | mm or % | `outer_wall_line_width` |
| Skeleton line width | Process | mm | `skeleton_infill_line_width` |
| Skin line width | Process | mm | `skin_infill_line_width` |
| Sparse infill | Process | mm or % | `sparse_infill_line_width` |
| Top surface | Process | mm or % | `top_surface_line_width` |

</details>

<details>
<summary><strong>Machine limits</strong> (12)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Max E acceleration | Machine | mm/s² | `machine_max_acceleration_e` |
| Max E jerk | Machine | mm/s | `machine_max_jerk_e` |
| Max E speed | Machine | mm/s | `machine_max_speed_e` |
| Max X acceleration | Machine | mm/s² | `machine_max_acceleration_x` |
| Max X jerk | Machine | mm/s | `machine_max_jerk_x` |
| Max X speed | Machine | mm/s | `machine_max_speed_x` |
| Max Y acceleration | Machine | mm/s² | `machine_max_acceleration_y` |
| Max Y jerk | Machine | mm/s | `machine_max_jerk_y` |
| Max Y speed | Machine | mm/s | `machine_max_speed_y` |
| Max Z acceleration | Machine | mm/s² | `machine_max_acceleration_z` |
| Max Z jerk | Machine | mm/s | `machine_max_jerk_z` |
| Max Z speed | Machine | mm/s | `machine_max_speed_z` |

</details>

<details>
<summary><strong>Other</strong> (29)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Apply fuzzy skin to first layer | Process | — | `fuzzy_skin_first_layer` |
| Apply only on external features | Process | — | `extrusion_rate_smoothing_external_perimeter_only` |
| Arc fitting | Process | — | `enable_arc_fitting` |
| Cool down from interface boost during prime tower | Process | — | `enable_tower_interface_cooldown_during_tower` |
| Enable | Process | — | `ooze_prevention` |
| Enable clumping detection | Process | — | `enable_wrapping_detection` |
| Enable tower interface features | Process | — | `enable_tower_interface_features` |
| Exclude objects | Process | — | `exclude_object` |
| Extrusion rate smoothing | Process | mm³/s² | `max_volumetric_extrusion_rate_slope` |
| Fuzzy skin | Process | — | `fuzzy_skin` |
| Fuzzy skin feature size | Process | mm | `fuzzy_skin_scale` |
| Fuzzy skin generator mode | Process | — | `fuzzy_skin_mode` |
| Fuzzy Skin Noise Octaves | Process | — | `fuzzy_skin_octaves` |
| Fuzzy skin noise persistence | Process | — | `fuzzy_skin_persistence` |
| Fuzzy skin noise type | Process | — | `fuzzy_skin_noise_type` |
| Fuzzy skin point distance | Process | mm | `fuzzy_skin_point_distance` |
| Fuzzy skin thickness | Process | mm | `fuzzy_skin_thickness` |
| Intra-layer order | Process | — | `print_order` |
| Max XY Smoothing | Process | mm or % | `spiral_mode_max_xy_smoothing` |
| Outline tolerance | Process | mm | `exclude_object_tolerance` |
| Preheat steps | Process | — | `preheat_steps` |
| Preheat time | Process | — | `preheat_time` |
| Prime volume | Process | mm³ | `prime_volume` |
| Resolution | Process | mm | `resolution` |
| Slicing Mode | Process | — | `slicing_mode` |
| Smooth Spiral | Process | — | `spiral_mode_smooth` |
| Smoothing segment length | Process | mm | `max_volumetric_extrusion_rate_slope_segment_length` |
| Spiral vase | Process | — | `spiral_mode` |
| Temperature variation | Process | \u2206\u2103 | `standby_temperature_delta` |

</details>

<details>
<summary><strong>Quality</strong> (41)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Avoid crossing walls | Process | — | `reduce_crossing_wall` |
| Avoid crossing walls - Max detour length | Process | mm or % | `max_travel_detour_distance` |
| Convert holes to polyholes | Process | — | `hole_to_polyhole` |
| Detect overhang walls | Process | — | `detect_overhang_wall` |
| Elephant foot compensation | Process | mm | `elefant_foot_compensation` |
| Elephant foot compensation layers | Process | layers | `elefant_foot_compensation_layers` |
| Extra bridge layers (beta) | Process | — | `enable_extra_bridge_layer` |
| Extra perimeters on overhangs | Process | — | `extra_perimeters_on_overhangs` |
| Filter out small internal bridges | Process | — | `dont_filter_internal_bridges` |
| First layer minimum wall width | Process | % | `initial_layer_min_bead_width` |
| Interface shells | Process | — | `interface_shells` |
| Make overhangs printable | Process | — | `make_overhang_printable` |
| Make overhangs printable - Hole area | Process | mm² | `make_overhang_printable_hole_size` |
| Make overhangs printable - Maximum angle | Process | ° | `make_overhang_printable_angle` |
| Minimum feature size | Process | % | `min_feature_size` |
| Minimum wall length | Process | — | `min_length_factor` |
| Minimum wall width | Process | % | `min_bead_width` |
| One wall threshold | Process | mm or % | `min_width_top_surface` |
| Only one wall on first layer | Process | — | `only_one_wall_first_layer` |
| Only one wall on top surfaces | Process | — | `only_one_wall_top` |
| Overhang reversal | Process | — | `overhang_reverse` |
| Overhang reversal threshold | Process | mm or % | `overhang_reverse_threshold` |
| Polyhole detection margin | Process | mm or % | `hole_to_polyhole_threshold` |
| Polyhole twist | Process | — | `hole_to_polyhole_twisted` |
| Precise wall | Process | — | `precise_outer_wall` |
| Precise Z height | Process | — | `precise_z_height` |
| Reverse only internal perimeters | Process | — | `overhang_reverse_internal_only` |
| Slice gap closing radius | Process | mm | `slice_closing_radius` |
| Thick external bridges | Process | — | `thick_bridges` |
| Thick internal bridges | Process | — | `thick_internal_bridges` |
| Wall distribution count | Process | — | `wall_distribution_count` |
| Wall generator | Process | — | `wall_generator` |
| Wall loop direction | Process | — | `wall_direction` |
| Wall transition length | Process | % | `wall_transition_length` |
| Wall transitioning filter margin | Process | % | `wall_transition_filter_deviation` |
| Wall transitioning threshold angle | Process | ° | `wall_transition_angle` |
| Walls printing order | Process | — | `wall_sequence` |
| Wipe before external loop | Process | — | `wipe_before_external_loop` |
| Wipe on loops | Process | — | `wipe_on_loops` |
| X-Y contour compensation | Process | mm | `xy_contour_compensation` |
| X-Y hole compensation | Process | mm | `xy_hole_compensation` |

</details>

<details>
<summary><strong>Retraction &amp; Z hop</strong> (25)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Cooling tube position | Machine | mm | `cooling_tube_retraction` |
| Deretraction speed | Machine | mm/s | `deretraction_speed` |
| Enable long retraction when cut | Machine | — | `enable_long_retraction_when_cut` |
| Extra length on restart | Machine | mm | `retract_restart_extra` |
| Extra length on restart (Toolchange) | Machine | mm | `retract_restart_extra_toolchange` |
| Fan speed-up time | Machine | — | `fan_speedup_time` |
| Filament parking position | Machine | mm | `parking_pos_retraction` |
| Long retraction when cut (beta) | Machine | — | `long_retractions_when_cut` |
| Max | Machine | mm/s | `max_resonance_avoidance_speed` |
| Min | Machine | mm/s | `min_resonance_avoidance_speed` |
| Only lift Z above | Machine | mm | `retract_lift_above` |
| Only lift Z below | Machine | mm | `retract_lift_below` |
| Only overhangs | Machine | — | `fan_speedup_overhangs` |
| Resonance avoidance | Machine | — | `resonance_avoidance` |
| Retract amount before wipe | Machine | % | `retract_before_wipe` |
| Retract on layer change | Machine | — | `retract_when_changing_layer` |
| Retraction Length | Machine | mm | `retraction_length` |
| Retraction Length (Toolchange) | Machine | mm | `retract_length_toolchange` |
| Retraction speed | Machine | mm/s | `retraction_speed` |
| Travel distance threshold | Machine | mm | `retraction_minimum_travel` |
| Use firmware retraction | Machine | — | `use_firmware_retraction` |
| Wait for temperature on wipe tower | Machine | — | `wait_for_temp_on_wipe_tower` |
| Wipe distance | Machine | mm | `wipe_distance` |
| Wipe while retracting | Machine | — | `wipe` |
| Z-hop height | Machine | mm | `z_hop` |

</details>

<details>
<summary><strong>Seams</strong> (12)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Conditional angle threshold | Process | ° | `scarf_angle_threshold` |
| Conditional overhang threshold | Process | % | `scarf_overhang_threshold` |
| Conditional scarf joint | Process | — | `seam_slope_conditional` |
| Scarf around entire wall | Process | — | `seam_slope_entire_loop` |
| Scarf joint for inner walls | Process | — | `seam_slope_inner_walls` |
| Scarf joint seam (beta) | Process | — | `seam_slope_type` |
| Scarf length | Process | mm | `seam_slope_min_length` |
| Scarf start height | Process | mm or % | `seam_slope_start_height` |
| Scarf steps | Process | — | `seam_slope_steps` |
| Seam gap | Process | mm or % | `seam_gap` |
| Seam position | Process | — | `seam_position` |
| Staggered inner seams | Process | — | `staggered_inner_seams` |

</details>

<details>
<summary><strong>Speed</strong> (32)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| External bridge speed | Process | mm/s | `bridge_speed` |
| First layer | Process | mm/s | `initial_layer_speed` |
| First layer infill | Process | mm/s | `initial_layer_infill_speed` |
| First layer travel speed | Process | mm/s or % | `initial_layer_travel_speed` |
| Gap infill | Process | mm/s | `gap_infill_speed` |
| Inner wall | Process | mm/s | `inner_wall_speed` |
| Internal bridge speed | Process | mm/s or % | `internal_bridge_speed` |
| Internal solid infill | Process | mm/s | `internal_solid_infill_speed` |
| Ironing speed | Process | mm/s | `ironing_speed` |
| Junction Deviation | Process | mm | `default_junction_deviation` |
| Maximum wipe tower print speed | Process | mm/s | `wipe_tower_max_purge_speed` |
| Number of slow layers | Process | layers | `slow_down_layers` |
| Outer wall | Process | mm/s | `outer_wall_speed` |
| Overhang speed at 10% | Process | mm/s or % | `overhang_1_4_speed` |
| Overhang speed at 25% | Process | mm/s or % | `overhang_2_4_speed` |
| Overhang speed at 50% | Process | mm/s or % | `overhang_3_4_speed` |
| Overhang speed at 75% | Process | mm/s or % | `overhang_4_4_speed` |
| Role based wipe speed | Process | — | `role_based_wipe_speed` |
| Scarf joint speed | Process | mm/s or % | `scarf_joint_speed` |
| Skirt speed | Process | mm/s | `skirt_speed` |
| Slow down for curled perimeters | Process | — | `slowdown_for_curled_perimeters` |
| Slow down for overhangs | Process | — | `enable_overhang_speed` |
| Small perimeters | Process | mm/s or % | `small_perimeter_speed` |
| Small perimeters threshold | Process | mm | `small_perimeter_threshold` |
| Small support perimeters | Process | mm/s or % | `small_support_perimeter_speed` |
| Sparse infill | Process | mm/s | `sparse_infill_speed` |
| Support | Process | mm/s | `support_speed` |
| Support interface | Process | mm/s | `support_interface_speed` |
| Top surface | Process | mm/s | `top_surface_speed` |
| Travel | Process | mm/s | `travel_speed` |
| Wipe speed | Process | mm/s or % | `wipe_speed` |
| Z travel | Process | mm/s | `travel_speed_z` |

</details>

<details>
<summary><strong>Strength</strong> (20)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Alternate extra wall | Process | — | `alternate_extra_wall` |
| Apply gap fill | Process | — | `gap_fill_target` |
| Bottom paint penetration layers | Process | layers | `bottom_color_penetration_layers` |
| Bottom shell layers | Process | layers | `bottom_shell_layers` |
| Bottom shell thickness | Process | mm | `bottom_shell_thickness` |
| Bottom surface density | Process | — | `bottom_surface_density` |
| Detect thin walls | Process | — | `detect_thin_wall` |
| Ensure vertical shell thickness | Process | — | `ensure_vertical_shell_thickness` |
| External bridge density | Process | % | `bridge_density` |
| External bridge infill direction | Process | ° | `bridge_angle` |
| Fill Multiline | Process | — | `fill_multiline` |
| Internal bridge density | Process | % | `internal_bridge_density` |
| Internal bridge infill direction | Process | ° | `internal_bridge_angle` |
| Lateral lattice angle 1 | Process | ° | `lateral_lattice_angle_1` |
| Lateral lattice angle 2 | Process | ° | `lateral_lattice_angle_2` |
| Top paint penetration layers | Process | layers | `top_color_penetration_layers` |
| Top shell thickness | Process | mm | `top_shell_thickness` |
| Top solid layers | Process | layers | `top_shell_layers` |
| Top surface density | Process | — | `top_surface_density` |
| Wall loops | Process | — | `wall_loops` |

</details>

<details>
<summary><strong>Support</strong> (45)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Auto brim width | Process | — | `tree_support_auto_brim` |
| Avoid interface filament for base | Process | — | `support_interface_not_for_body` |
| Base pattern | Process | — | `support_base_pattern` |
| Base pattern spacing | Process | mm | `support_base_pattern_spacing` |
| Bottom interface layers | Process | layers | `support_interface_bottom_layers` |
| Bottom interface spacing | Process | mm | `support_bottom_interface_spacing` |
| Bottom Z distance | Process | mm | `support_bottom_z_distance` |
| Branch Density | Process | % | `tree_support_top_rate` |
| Branch Diameter Angle | Process | ° | `tree_support_branch_diameter_angle` |
| Don't support bridges | Process | — | `bridge_no_support` |
| Enable support | Process | — | `enable_support` |
| Enforce support for the first n layers | Process | layers | `enforce_support_layers` |
| Flush into objects' support | Process | — | `flush_into_support` |
| Ignore small overhangs | Process | — | `support_remove_small_overhang` |
| Independent support layer height | Process | — | `independent_support_layer_height` |
| Interface pattern | Process | — | `support_interface_pattern` |
| Ironing Support Interface | Process | — | `support_ironing` |
| Loop pattern interface | Process | — | `support_interface_loop_pattern` |
| Max bridge length | Process | mm | `max_bridge_length` |
| Normal support expansion | Process | mm | `support_expansion` |
| On build plate only | Process | — | `support_on_build_plate_only` |
| Pattern angle | Process | ° | `support_angle` |
| Preferred Branch Angle | Process | ° | `tree_support_angle_slow` |
| Style | Process | — | `support_style` |
| Support | Process | mm or % | `support_line_width` |
| Support critical regions only | Process | — | `support_critical_regions_only` |
| Support Ironing line spacing | Process | mm | `support_ironing_spacing` |
| Support Ironing Pattern | Process | — | `support_ironing_pattern` |
| Support wall loops | Process | — | `tree_support_wall_count` |
| Support/object first layer gap | Process | mm | `support_object_first_layer_gap` |
| Support/object XY distance | Process | mm | `support_object_xy_distance` |
| Threshold angle | Process | ° | `support_threshold_angle` |
| Threshold overlap | Process | mm or % | `support_threshold_overlap` |
| Tip Diameter | Process | mm | `tree_support_tip_diameter` |
| Top interface layers | Process | layers | `support_interface_top_layers` |
| Top interface spacing | Process | mm | `support_interface_spacing` |
| Top Z distance | Process | mm | `support_top_z_distance` |
| Tree support branch angle | Process | ° | `tree_support_branch_angle` |
| Tree support branch angle | Process | ° | `tree_support_branch_angle_organic` |
| Tree support branch diameter | Process | mm | `tree_support_branch_diameter` |
| Tree support branch diameter | Process | mm | `tree_support_branch_diameter_organic` |
| Tree support branch distance | Process | mm | `tree_support_branch_distance` |
| Tree support branch distance | Process | mm | `tree_support_branch_distance_organic` |
| Tree support brim width | Process | — | `tree_support_brim_width` |
| Type | Process | — | `support_type` |

</details>

<details>
<summary><strong>Temperature</strong> (27)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Activate temperature control | Filament | — | `activate_chamber_temp_control` |
| Bed temperature | Filament | \u2103 | `supertack_plate_temp` |
| Bed temperature | Filament | \u2103 | `cool_plate_temp` |
| Bed temperature | Filament | \u2103 | `textured_cool_plate_temp` |
| Bed temperature | Filament | \u2103 | `eng_plate_temp` |
| Bed temperature | Filament | \u2103 | `hot_plate_temp` |
| Bed temperature | Filament | \u2103 | `textured_plate_temp` |
| Chamber minimal temperature | Filament | \u2103 | `chamber_minimal_temperature` |
| Chamber temperature | Filament | \u2103 | `chamber_temperature` |
| Filament dev ams drying heat distortion temperature | Filament | — | `filament_dev_ams_drying_heat_distortion_temperature` |
| Filament dev ams drying temperature | Filament | — | `filament_dev_ams_drying_temperature` |
| Filament dev chamber drying bed temperature | Filament | — | `filament_dev_chamber_drying_bed_temperature` |
| Filament dev drying softening temperature | Filament | — | `filament_dev_drying_softening_temperature` |
| First layer bed temperature | Filament | \u2103 | `supertack_plate_temp_initial_layer` |
| First layer bed temperature | Filament | \u2103 | `cool_plate_temp_initial_layer` |
| First layer bed temperature | Filament | \u2103 | `textured_cool_plate_temp_initial_layer` |
| First layer bed temperature | Filament | \u2103 | `eng_plate_temp_initial_layer` |
| First layer bed temperature | Filament | \u2103 | `hot_plate_temp_initial_layer` |
| First layer bed temperature | Filament | \u2103 | `textured_plate_temp_initial_layer` |
| First layer nozzle temperature | Filament | \u2103 | `nozzle_temperature_initial_layer` |
| Flush temperature | Filament | \u2103 | `filament_flush_temp` |
| Flush temperature | Filament | \u2103 | `filament_flush_temp_fast` |
| Idle temperature | Filament | \u2103 | `idle_temperature` |
| Interface layer print temperature | Filament | \u2103 | `filament_tower_interface_print_temp` |
| Nozzle temperature | Filament | \u2103 | `nozzle_temperature` |
| Preheat temperature delta | Filament | \u2103 | `filament_preheat_temperature_delta` |
| Softening temperature | Filament | \u2103 | `temperature_vitrification` |

</details>

<details>
<summary><strong>Tower</strong> (13)</summary>

| Control | Profile | Unit | Search key |
| --- | --- | --- | --- |
| Extra rib length | Process | mm | `wipe_tower_extra_rib_length` |
| Fillet wall | Process | — | `wipe_tower_fillet_wall` |
| Infill gap | Process | % | `prime_tower_infill_gap` |
| Internal ribs | Process | — | `prime_tower_enable_framework` |
| Maximal bridging distance | Process | mm | `wipe_tower_bridging` |
| No sparse layers (beta) | Process | — | `wipe_tower_no_sparse_layers` |
| Rib width | Process | mm | `wipe_tower_rib_width` |
| Skip points | Process | — | `prime_tower_skip_points` |
| Stabilization cone apex angle | Process | ° | `wipe_tower_cone_angle` |
| Width | Process | mm | `prime_tower_width` |
| Wipe tower | Process | — | `wipe_tower_filament` |
| Wipe tower purge lines spacing | Process | % | `wipe_tower_extra_spacing` |
| Wipe tower rotation angle | Process | ° | `wipe_tower_rotation_angle` |

</details>

## AD5X on stock firmware

- Use **Profiles → Find fewer color changes** to compare six bed faces. Check the estimated contact patch, tall parts and overhangs. Use **Batch top row** to compare repeated prints with a single shared plate. The slicer checks the color paths in each copy.
- Use **One plate per color** for pieces suitable for assembly. Each color gets a separate plate. Keep the checked selection and choose **Slice selected** to verify there are no in-job switches or tower paths. The original design stays editable. Loading and startup can still consume filament.
- Use **Manage colors** to combine identical channel assignments or deliberately reassign a color. Filament settings and notes must match for the automatic match. Undo restores the old assignments.
- Use **Preview → Color change planner → Measure chute waste** to track unreported waste per printer and nozzle. The allowance is separate from your timing measurements.
- **Preview → Test early changes** estimates where a cut could fall, where the new tint would begin and where it would finish. The default counts contiguous sparse infill only. Internal solid infill is an optimistic, optional scenario. The visualizer never rewrites a tool selection or sends an early cut.
- **Z-Mod preparation** can check the standard AD5X archive or download it to a fixed local PC drive on request. It checks release metadata, size and SHA-256. No firmware is distributed. First installation still requires hands-on work, including a reset and USB media. The helper cannot establish printer compatibility.

The extra [576 bed-face slices](AD5X-Face-Tests.csv) and [324 batch slices](AD5X-Group-Tests.csv) verify sliced results. Neither the stock AD5X nor Z-Mod has been physically verified for purge-free switching. See the [Z-Mod setup guide](https://github.com/ghzserg/zmod/blob/main/docs/en/Setup.md), [AD5X options](https://github.com/ghzserg/zmod/blob/main/docs/en/AD5X.md) and [reviewed release](https://github.com/ghzserg/zmod/releases/tag/1.7.8).

## Offline coverage

The searchable report covers 333 workflows, 1,382 distinct configuration keys, 1,209 machine and nozzle entries and 3,134 four-color PLA trials. Profiles exposes 428 configurable keys. Some settings are conditional. The tests use a pinned OrcaSlicer 2.5.4 engine, simulated devices and local fixtures. All 630 AD5X trials passed. The mixed Bambu and Creator 5 trials recorded 445 incompatible temperature combinations and three rejected nozzle assignments. All 336 same-preset tests passed. See the [validation notes](Validation.md) for the separate paired flush experiment.

The profile library contains 1,201 Orca machine/nozzle entries and eight Bambu handoff entries. Of 1,125 earlier offline test slices, 1,075 passed across 423 distinct model strings. The reader rechecked those 1,075 fixtures. Extra Creator 5 series 0.25 mm tests require matching local Flash Studio presets. The app does not distribute those manufacturer files.

## Limits

Direct uploads remain scoped to the AD5X workflow. Bambu and other exported jobs need the appropriate manufacturer's tool and device checks. Cloud services, complete AMS/IFS control, live checks on every printer, unrestricted material support and full feature parity remain open. A profile name or passing slice does not verify hardware compatibility. Check bed shape, excluded regions, nozzle, filament and tool mapping. Profile slicing can recenter geometry. Check the final sliced preview and any warnings.

## Distribution

The [Windows preview](https://github.com/kaimeowkai/BrutalSlicer/releases/tag/v0.8.1) bundles the unmodified [OrcaSlicer 2.5.4 portable engine](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.4). Its [corresponding source](https://github.com/OrcaSlicer/OrcaSlicer/tree/v2.5.4) and the [third-party notices](Notices) are available separately. Live device data, pairing details, camera feeds, and personal models are excluded.

The packaged presets and setting definitions derive from [OrcaSlicer 2.5.4](https://github.com/OrcaSlicer/OrcaSlicer/tree/v2.5.4) under its included AGPL license. Software and documentation from [Bambu Studio](https://github.com/bambulab/BambuStudio/tree/e80c5de18619d4a242c687fe2684c53fe4501ed9) informed the compatibility comparison. No Flash Studio binary or Bambu networking plugin is included.
