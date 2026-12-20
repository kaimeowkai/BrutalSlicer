# Brutal Slicer

Windows desktop CAD, slicing and toolpath preview for multicolor 3D printing. Design a part, choose a printer profile, and inspect each color change before sending a job.

**[Download 0.7.0 for Windows x64](https://github.com/kaimeowkai/BrutalSlicer/releases/download/v0.7.0/Brutal-Slicer-0.7.0-Windows-x64.zip)** · [Release notes and checksums](https://github.com/kaimeowkai/BrutalSlicer/releases/tag/v0.7.0) · [Build from source](Build.txt)

> **Public preview.** Direct printer uploads are limited to the FlashForge AD5X workflow. Additional profiles support offline slicing and export with varying compatibility. Early color changes are simulated. This release does not enable automatic purge-free printing or install printer firmware.

![Brutal Slicer preview of a four-color AD5X plate and its toolpaths](docs/four-color-preview.png)

## Get started

1. Install the x64 **.NET 10 Desktop Runtime** from [Microsoft](https://dotnet.microsoft.com/en-us/download/dotnet/10.0) and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if missing.
2. Extract the complete Windows ZIP to a writable folder. Keep the **ui** and **Orca** folders next to **Brutal Slicer.exe**. The source archives require a build and a separate slicing engine.
3. Run **Brutal Slicer.exe**. Try **Design & slice → Test plate → Color changes** without pairing a printer. Press **Ctrl+K** to search tools and settings.
4. Open **Profiles** to choose the printer, nozzle, bed, process and material. Select **Use in Design**. Check the preview, material mapping, build area and warnings before sending any job.

Open **Visual guide 0.7.0.html** and **AD5X comparison.html** from the extracted folder to explore the interface and offline experiments. Keep your **Local** folder private.

[User guide](Start%20here.txt) · [Verification](Validation.md) · [Feature list](Feature-map.csv) · [Printer coverage](Printer-coverage.csv) · [AD5X experiments](AD5X-experiments.md)

## First-Time Printer Setup

Pair your FlashForge AD5X over Wi-Fi without an Ethernet cable or a FlashForge login. Connect the printer and PC to the same trusted network. If you have multiple printers, pair them one at a time.

1. Wait until the printer is idle. On its touchscreen, open **Settings → Network → Network Mode**.
2. Enable **LAN Only**. This turns off FlashForge cloud and mobile access for that printer until you switch back.
3. Find the **Printer ID** on the LAN Only screen. Keep it private. You'll enter it in Brutal Slicer.
4. In Brutal Slicer, open **Printers → Find printers**. Match the last four digits of the serial number to your printer, then click **Pair printer**.
5. Enter the **Printer ID** exactly as shown, including capital letters and leading zeros. Click **Show** to double-check it, then **Test & save**.
6. Confirm that the printer card shows a live status such as **Ready**. **Discovered** alone means pairing is still incomplete.

If the printer doesn't appear, enter its local IPv4 address and serial number manually. See [Pair over Wi-Fi](Start%20here.txt#L342-L361) for more help.

## Live filament and reusable plates (0.7.1 source build)

- **Printers** shows the material, configured color, and status for each IFS slot. **Selected** means the head sensor is still clear. **Backup** marks spools that match the selected material and color code. The printer controls automatic refill. Check its settings and the actual spools.
- Click the **star** in **Queue** or **Review & send** to keep a plate after sending. Stars persist across restarts. Both upload modes remove unstarred plates only after acceptance. If a reply is missing, check the printer before trying again.
- **Queue → Sent** lists up to 30 distinct accepted plates. **Restore to queue** verifies the original file and adds it back for review. It never sends a print.

## AD5X on stock firmware

- Use **Profiles → Find fewer color changes** to compare six bed faces. Check the estimated contact patch, tall parts and overhangs. Use **Batch top row** to compare repeated prints with a single shared plate. The slicer checks the color paths in each copy.
- Use **One plate per color** for pieces suitable for assembly. Each color gets a separate plate. Keep the checked selection and choose **Slice selected** to verify there are no in-job switches or tower paths. The original design stays editable. Loading and startup can still consume filament.
- Use **Manage colors** to combine identical channel assignments or deliberately reassign a color. Filament settings and notes must match for the automatic match. Undo restores the old assignments.
- Use **Preview → Color change planner → Measure chute waste** to track unreported waste per printer and nozzle. The allowance is separate from your timing measurements.
- **Preview → Test early changes** estimates where a cut could fall, where the new tint would begin and where it would finish. The default counts contiguous sparse infill only. Internal solid infill is an optimistic, optional scenario. The visualizer never rewrites a tool selection or sends an early cut.
- **Z-Mod preparation** can check the standard AD5X archive or download it to a fixed local PC drive on request. It checks release metadata, size and SHA-256. No firmware is distributed. First installation still requires hands-on work, including a reset and USB media. The helper cannot establish printer compatibility.

The extra [576 bed-face slices](AD5X-Face-Tests.csv) and [324 batch slices](AD5X-Group-Tests.csv) verify sliced results. Neither the stock AD5X nor Z-Mod has been physically verified for purge-free switching. See the [Z-Mod setup guide](https://github.com/ghzserg/zmod/blob/main/docs/en/Setup.md), [AD5X options](https://github.com/ghzserg/zmod/blob/main/docs/en/AD5X.md) and [reviewed release](https://github.com/ghzserg/zmod/releases/tag/1.7.8).


## Highlights

- Projects hold up to 20 build plates with independent profiles. Slice all plates into a local queue. Cancellation targets the active local slice.
- Import 3MF geometry and colors, measure in millimeters and inches, cut a remainder at a known height, separate shells by color, repeat a selection and arrange independent parts. Use lettering and filled SVG paths for raised details, cuts and inlays.
- Create a color, clearance, thread, dimension, first layer or bridge test plate. Keep the original project open.
- Override a PLA profile for each color. Compare shared settings, copy selected differences or exchange validated settings with another installation using the same preset catalog.
- Inspect real G-code paths and layer metrics. Compare AD5X tower, towerless and infill-first variants against measured direction-specific color changes. The early-cut analysis never rewrites the tool commands. Stock firmware controls cutting and internal purging.
- Plan quantities, reserves, color-specific stock and material costs in Queue. Each physical print still requires review.

## Offline coverage

The searchable report covers 333 workflows, 1,382 distinct configuration keys, 1,209 machine and nozzle entries and 3,134 four-color PLA trials. Profiles exposes 427 configurable keys. Some settings are conditional. The tests use a pinned OrcaSlicer 2.5.4 engine, simulated devices and local fixtures. All 630 AD5X trials passed. The mixed Bambu and Creator 5 trials recorded 445 incompatible temperature combinations and three rejected nozzle assignments. All 336 same-preset tests passed. See the [validation notes](Validation.md) for the separate paired flush experiment.

The profile library contains 1,201 Orca machine/nozzle entries and eight Bambu handoff entries. Of 1,125 earlier offline test slices, 1,075 passed across 423 distinct model strings. The reader rechecked those 1,075 fixtures. Extra Creator 5 series 0.25 mm tests require matching local Flash Studio presets. The app does not distribute those manufacturer files.

## Limits

Direct uploads remain scoped to the AD5X workflow. Bambu and other exported jobs need the appropriate manufacturer's tool and device checks. Cloud services, complete AMS/IFS control, live checks on every printer, unrestricted material support and full feature parity remain open. A profile name or passing slice does not verify hardware compatibility. Check bed shape, excluded regions, nozzle, filament and tool mapping. Profile slicing can recenter geometry. Check the final sliced preview and any warnings.

## Distribution

The [Windows preview](https://github.com/kaimeowkai/BrutalSlicer/releases/tag/v0.7.0) bundles the unmodified [OrcaSlicer 2.5.4 portable engine](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.4). Its [corresponding source](https://github.com/OrcaSlicer/OrcaSlicer/tree/v2.5.4) and the [third-party notices](Notices) are available separately. Live device data, pairing details, camera feeds, and personal models are excluded.

The packaged presets and setting definitions derive from [OrcaSlicer 2.5.4](https://github.com/OrcaSlicer/OrcaSlicer/tree/v2.5.4) under its included AGPL license. Software and documentation from [Bambu Studio](https://github.com/bambulab/BambuStudio/tree/e80c5de18619d4a242c687fe2684c53fe4501ed9) informed the compatibility comparison. No Flash Studio binary or Bambu networking plugin is included.
