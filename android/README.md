# Brutal Slicer for Android · 0.1.0 preview

This Android build runs the geometry editor, Workshop, slicing and toolpath review locally. A PC is unnecessary after installation. The APK targets 64-bit ARM phones and x86-64 emulators with Android 9 or newer. Use a current Android System WebView with WebGL 2 and WebAssembly. The editor and slicer share phone memory. Large plates can exceed device limits.

## First plate

1. Install the signed APK from the release assets. Compare its SHA-256 to the checksum for that release. Android may ask for permission to install apps from the browser or file manager you used.
2. Read the setup guide. Tap **?** in the header to reopen it. To use the AD5X, connect both devices to the same trusted network. While idle, choose **Settings → Network → Network Mode → LAN Only** on its touchscreen. Cloud access pauses. Use **Find printers → Pair printer**, choose the discovered unit or enter its IP and serial, then enter the separate Printer ID and tap **Test & save**. The app stores the ID with Android Keystore. The printer's LAN protocol uses local HTTP. Wi-Fi broadcast discovery depends on your router and Android version.
3. Choose **Open file**. Use **New** or replace the sample part when prompted. Confirm the units, dimensions, face on the bed and nozzle. The quick AD5X profile is 0.4 mm PLA. Choose **Profiles** for other nozzles and materials. Profile test badges refer to desktop tests.
4. Enable supports where needed. New profiles default to hollow, bed-only trees across materials, with a 0.24 mm contact gap. Check the gap, unsupported regions and base clearance in Preview. Different materials and layer heights can require tuning. Saved overrides can change support style.
5. Slice and review the first layer, temperatures, travel, supports, tool assignments and dimensions. Keep 3 mm at the front of an AD5X bed free for the prime line. Use **Export 3MF** or **G-code** to save a copy. Direct transfer requires an AD5X, an idle printer, a confirmed slot mapping and a clear bed. This preview has not been validated with a physical print. Verify a small test first.

## Formats and limits

- The standard picker routes STL, OBJ, unsliced 3MF, SVG profiles and Brutal designs to the editor. STEP/STP, IGES/IGS and BREP are tessellated on the device. PLY, AMF, OFF, self-contained glTF/GLB, 3DS, DAE and VRML have geometry import paths. Check scale and color assignments after conversion. External dependencies, point clouds, parametric feature histories and proprietary native CAD formats are outside this build.
- A sliced single-plate Orca 3MF with project metadata and checksum opens for review. **Quick slice** uses a trusted Orca 3MF with embedded settings. Use **Open file** for unsliced geometry. G-code text has a read-only linear move viewer. Raw G-code, binary G-code and resin machine files cannot be sent directly.
- The 3MF geometry reader accepts up to 32 MB. The editor limits ordinary meshes to 64 MB and 700,000 triangles. The mobile file picker limits imports to 128 MB. Large files can reach device memory limits earlier.
- AD5X multicolor settings retain the desktop PLA channel restriction. Newly assembled multicolor slices start with a uniform 280 mm³ off-diagonal flush matrix. Verify transitions and tower position before use. Project-specific native matrices are retained by Quick slice. Manually assigned multi-head jobs, desktop editor launches, Windows updates and PC firmware preparation are outside this port.
- This preview uses OrcaWasm 2.4.2 with desktop 2.5.4 presets. Not every combination has been verified. The app stays in the foreground while slicing. Cutting power or closing it mid-transfer can leave the job status uncertain.

## Source build

Use .NET 10 with the Android workload, Android SDK 36, JDK 21, Python 3 and Node 22 or newer. From the android directory run the following commands. Ensure the SDK build tools, Java, Node and Python are on PATH.

```powershell
npm ci
npm run bundle
python -B prepare.py
dotnet build -c Release
```

The preparation script pins and checks the two OrcaWasm binaries and generates Android host fragments and web assets under obj. Keep the parent source tree alongside android. The desktop executable and its local settings are never packaged. For distribution set BS_PASS in the signing process only, then run Sign.ps1 with -Keystore and -Alias. Keep the keystore outside the checkout and preserve it for updates. Only distribute the verified file from bin/distribution.

## Components and notices

- [OrcaWasm patch 24](https://github.com/Hiosdra/OrcaWasm/tree/f59f6da546dc00893c3955f8139ad7068086a5fd) provides the single-threaded OrcaSlicer 2.4.2 engine. [Corresponding engine sources and build steps](https://github.com/Hiosdra/OrcaWasm/tree/wasm-v2.4.2-patch24) and [third-party notices](https://github.com/Hiosdra/OrcaWasm/blob/wasm-v2.4.2-patch24/NOTICE.md) are available upstream. See the AGPLv3 text in the Notices directory.
- [OCCT import](https://github.com/kovacsv/occt-import-js) is distributed as separate JS and WASM files under LGPL 2.1. Its two license files are bundled. To relink, substitute a compatible distribution in node_modules/occt-import-js/dist before running prepare.py and rebuild with your own key.
- Three.js and fflate use the MIT license. See the bundled notices and [Workshop attribution](../workshop/NOTICE.md). Android changes include touch layout, setup guide, file routing, CAD conversion, WebView hosting, Android Keystore, document access, local slicing and plate packaging.

## Verification record

The signed Android package was installed on an Android API 37 x86-64 emulator. A 12 × 12 × 4 mm unsliced binary STL produced 20 layers. Its exported 3MF passed ZIP and G-code checksum checks, contained both front prime passes and preserved all 35 easy-tree settings with supports enabled.

Development tests also covered an unsliced 3MF, a STEP solid, PLA and PETG jobs, the preview layer stack and printer pairing against a loopback simulator. A two-color fixture required explicit flush matrix sizing. Treat multi-color routing as experimental. Real hardware, ARM64 performance, camera streams, larger projects and the full profile and format catalog remain unverified.
