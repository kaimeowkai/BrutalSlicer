//#region src/lib/id.ts
function newId() {
	if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
	const bytes = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16));
	bytes[6] = bytes[6] & 15 | 64;
	bytes[8] = bytes[8] & 63 | 128;
	const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
//#endregion
//#region src/lib/plateNodes.ts
function makeShape(kind) {
	return {
		id: newId(),
		kind,
		params: {},
		position: [
			0,
			0,
			0
		],
		rotation: [
			0,
			0,
			0
		],
		scale: [
			1,
			1,
			1
		],
		role: "solid",
		color: "#e98745"
	};
}
//#endregion
//#region src/types/scene.ts
function isGroup(node) {
	return node.type === "group";
}
//#endregion
//#region src/lib/advancedModels.ts
function requireNum(v, name, min, max) {
	if (!Number.isFinite(v) || v < min || v > max) throw new Error(name + " must be between " + min + " and " + max + " mm.");
	return v;
}
function box(w, d, h, x = 0, y = 0, z = h / 2, role = "solid") {
	const s = makeShape("box");
	s.params = {
		w,
		d,
		h,
		radius: 0
	};
	s.position = [
		x,
		y,
		z
	];
	s.role = role;
	return s;
}
function shellParts(w, d, h, t, b) {
	requireNum(w, "Width", 5, 300);
	requireNum(d, "Depth", 5, 300);
	requireNum(h, "Height", 3, 300);
	requireNum(t, "Wall", .6, 30);
	requireNum(b, "Base", .6, 30);
	if (t * 2 >= Math.min(w, d) || b >= h) throw new Error("The specified wall or base leaves no cavity.");
	const cavityH = h - b + 2;
	return [box(w, d, h), box(w - 2 * t, d - 2 * t, cavityH, 0, 0, b + cavityH / 2, "hole")];
}
//#endregion
//#region src/lib/rounding/picks.ts
var LEGACY_KEY = {
	box: "radius",
	cylinder: "bevel"
};
function legacyRadius(kind, params) {
	const key = LEGACY_KEY[kind];
	const v = key ? params[key] : void 0;
	return typeof v === "number" && Number.isFinite(v) ? v : 0;
}
function parsePicks(kind, params) {
	const out = /* @__PURE__ */ new Map();
	const shared = legacyRadius(kind, params);
	const raw = params.edges;
	if (typeof raw !== "string") {
		if (shared > .01) {
			if (kind === "box") for (let i = 0; i < 12; i++) out.set(String(i), shared);
			if (kind === "cylinder") {
				out.set("c1", shared);
				out.set("c2", shared);
			}
		}
		return out;
	}
	for (const token of raw.split(",")) {
		const t = token.trim();
		if (!t) continue;
		const at = t.indexOf("@");
		const id = at < 0 ? t : t.slice(0, at);
		const r = at < 0 ? shared : parseFloat(t.slice(at + 1));
		if (id && Number.isFinite(r) && r > .01) out.set(id, r);
	}
	return out;
}
function formatPicks(picks, sinks = /* @__PURE__ */ new Map()) {
	return [...picks].sort(([a], [b]) => a.localeCompare(b, void 0, { numeric: true })).map(([id, r]) => {
		const angle = sinks.get(id);
		return `${id}@${Number(r.toFixed(4))}${angle !== void 0 ? `v${Number(angle.toFixed(1))}` : ""}`;
	}).join(",");
}
//#endregion
//#region src/lib/boxEdges.ts
var OTHERS = {
	0: [1, 2],
	1: [0, 2],
	2: [0, 1]
};
[
	0,
	1,
	2
].flatMap((axis) => [
	0,
	1,
	2,
	3
].map((k) => ({
	id: axis * 4 + k,
	axis,
	others: OTHERS[axis],
	signs: [k & 1 ? 1 : -1, k & 2 ? 1 : -1]
})));
/** Maximum fillet for an edge parallel to Z. The thickness (Z dimension)
* does NOT bound the radius of a rounded plan-view corner: a 2mm-thin lid
* can legitimately have an 8mm corner radius. */
function maxUprightBoxRadius(w, d) {
	return Math.max(0, Math.min(w, d) / 2 - .01);
}
//#endregion
//#region src/lib/matchedLidCorners.ts
var CORNER_EDGE_IDS = [
	"8",
	"9",
	"10",
	"11"
];
/** Read the four Z-upright corner radii, retaining individual values. */
function uprightCornerRadii(node) {
	const picks = parsePicks("box", node.params);
	return {
		"8": picks.get("8") ?? 0,
		"9": picks.get("9") ?? 0,
		"10": picks.get("10") ?? 0,
		"11": picks.get("11") ?? 0
	};
}
/** Build a rectangular part with independent upright fillets. No top/bottom rounding. */
function independentUprightFillets(node, corners) {
	const w = Number(node.params.w), d = Number(node.params.d);
	const max = maxUprightBoxRadius(w, d);
	const raw = CORNER_EDGE_IDS.map((id) => corners[id]);
	if (raw.some((r) => !Number.isFinite(r) || r < 0 || r > max + 1e-5)) throw new Error("Corner radius exceeds the compatible lid or lip size.");
	const [bl, br, tl, tr] = raw;
	if (bl + br > w - .01 || tl + tr > w - .01 || bl + tl > d - .01 || br + tr > d - .01) throw new Error("Matching lid corner fillets overlap; adjust the box or lid.");
	const picks = /* @__PURE__ */ new Map();
	for (const id of CORNER_EDGE_IDS) if (corners[id] >= .05) picks.set(id, corners[id]);
	return {
		...node,
		params: {
			...node.params,
			radius: 0,
			edges: formatPicks(picks)
		}
	};
}
function offsetCornerRadii(corners, amount) {
	return {
		"8": Math.max(0, corners["8"] + amount),
		"9": Math.max(0, corners["9"] + amount),
		"10": Math.max(0, corners["10"] + amount),
		"11": Math.max(0, corners["11"] + amount)
	};
}
//#endregion
//#region src/lib/boxFitTools.ts
var limits = (v, name, min, max) => {
	if (!Number.isFinite(v) || v < min || v > max) throw new Error(name + " must be " + min + "â€“" + max + " mm.");
	return v;
};
var basicBox = (w, d, h, x, y, z, role = "solid") => {
	const n = makeShape("box");
	n.params = {
		w,
		d,
		h,
		radius: 0
	};
	n.position = [
		x,
		y,
		z
	];
	n.role = role;
	return n;
};
var same = (a, b) => Math.abs(a - b) < .02;
var cleanGroup = (root) => root.rotation.every((a) => Math.abs(a) < 1e-5) && root.scale.every((a) => same(a, 1));
function identifyShell(id, project) {
	const topRoot = project.nodes[id];
	if (!topRoot || !isGroup(topRoot) || !project.rootOrder.includes(id) || topRoot.hidden || topRoot.locked || !cleanGroup(topRoot)) throw new Error("Select a visible, unlocked, unrotated hollow box group.");
	let root = topRoot;
	const parentOffset = [
		0,
		0,
		0
	];
	for (let nesting = 0; nesting < 6; nesting++) {
		const candidate = root.childIds.map((x) => project.nodes[x]);
		if (candidate.length === 2 && candidate.every((x) => x && !isGroup(x))) break;
		const nested = candidate[0];
		if (!nested || !isGroup(nested) || !cleanGroup(nested) || nested.hidden || nested.locked) throw new Error("Choose a shell or a shell with added dividers/tabs.");
		for (let axis = 0; axis < 3; axis++) parentOffset[axis] += root.position[axis];
		root = nested;
	}
	const children = root.childIds.map((x) => project.nodes[x]);
	if (children.length !== 2 || children.some((x) => !x || isGroup(x))) throw new Error("A simple rectangular hollow shell was not found.");
	const shapes = children;
	const outer = shapes.find((n) => n.kind === "box" && n.role === "solid");
	const cavity = shapes.find((n) => n.kind === "box" && n.role === "hole");
	if (!outer || !cavity || outer.scale.some((x) => !same(x, 1)) || cavity.scale.some((x) => !same(x, 1)) || outer.rotation.some((x) => Math.abs(x) > 1e-5) || cavity.rotation.some((x) => Math.abs(x) > 1e-5)) throw new Error("Selected group is not an axis-aligned hollow box.");
	const width = Number(outer.params.w), depth = Number(outer.params.d), height = Number(outer.params.h);
	const iw = Number(cavity.params.w), idp = Number(cavity.params.d), ih = Number(cavity.params.h);
	const wallX = (width - iw) / 2, wallY = (depth - idp) / 2;
	const bottom = parentOffset[2] + root.position[2] + outer.position[2] - height / 2;
	const top = bottom + height;
	const floor = parentOffset[2] + root.position[2] + cavity.position[2] - ih / 2 - bottom;
	const cx = parentOffset[0] + root.position[0] + outer.position[0], cy = parentOffset[1] + root.position[1] + outer.position[1];
	if (![
		width,
		depth,
		height,
		iw,
		idp,
		ih,
		wallX,
		wallY,
		floor,
		cx,
		cy,
		bottom
	].every(Number.isFinite) || width <= 0 || depth <= 0 || height <= 0 || wallX < .5 || wallY < .5 || floor < .5 || floor >= height || !same(outer.position[0], cavity.position[0]) || !same(outer.position[1], cavity.position[1]) || root.childIds[0] !== outer.id || root.childIds[1] !== cavity.id || cavity.position[2] + ih / 2 < outer.position[2] + height / 2 + .5) throw new Error("Selected group has a different cavity layout; no automatic edits were made.");
	return {
		root,
		outer,
		cavity,
		width,
		depth,
		height,
		wallX,
		wallY,
		floor,
		cx,
		cy,
		bottom,
		top
	};
}
function lidParts(shell, o, bed = [220, 220]) {
	limits(o.clearance, "Clearance per side", .1, 2);
	limits(o.thickness, "Lid thickness", 1, 12);
	limits(o.lipDepth, "Insertion lip depth", 1, 20);
	limits(o.lipWall, "Insertion lip wall", .8, 6);
	limits(o.overhang, "Overhang", 0, 6);
	limits(o.bedGap, "Bed gap", 3, 35);
	const lipW = Number(shell.cavity.params.w) - 2 * o.clearance;
	const lipD = Number(shell.cavity.params.d) - 2 * o.clearance;
	if (lipW <= 2 * o.lipWall + 2 || lipD <= 2 * o.lipWall + 2) throw new Error("Clearance or lip wall leaves no space for a lip.");
	if (o.lipDepth > shell.height - shell.floor - .8) throw new Error("Insertion lip is deeper than the box interior.");
	const lidW = shell.width + 2 * o.overhang, lidD = shell.depth + 2 * o.overhang;
	const candidates = [
		[shell.cx, shell.cy + shell.depth / 2 + lidD / 2 + o.bedGap],
		[shell.cx, shell.cy - shell.depth / 2 - lidD / 2 - o.bedGap],
		[shell.cx + shell.width / 2 + lidW / 2 + o.bedGap, shell.cy],
		[shell.cx - shell.width / 2 - lidW / 2 - o.bedGap, shell.cy]
	];
	const fits = (x, y, w, d) => x - w / 2 >= -bed[0] / 2 + .01 && x + w / 2 <= bed[0] / 2 - .01 && y - d / 2 >= -bed[1] / 2 + .01 && y + d / 2 <= bed[1] / 2 - .01;
	if (!fits(shell.cx, shell.cy, shell.width, shell.depth)) throw new Error("The original box already extends outside the current build plate.");
	const placement = candidates.find(([x, y]) => fits(x, y, lidW, lidD));
	if (!placement) throw new Error("No space for a separate lid beside this box on the current plate. Move the box or design the lid separately.");
	const [cx, cy] = placement;
	const lid = basicBox(lidW, lidD, o.thickness, cx, cy, o.thickness / 2);
	const ring = basicBox(lipW, lipD, o.lipDepth + .3, cx, cy, o.thickness + o.lipDepth / 2 - .15);
	const opening = basicBox(lipW - 2 * o.lipWall, lipD - 2 * o.lipWall, o.lipDepth + .8, cx, cy, o.thickness + o.lipDepth / 2 + .4, "hole");
	const outerCorners = uprightCornerRadii(shell.outer);
	const cavityCorners = uprightCornerRadii(shell.cavity);
	if (Object.values(outerCorners).every((r) => r < .05) && Object.values(cavityCorners).every((r) => r < .05)) return [
		lid,
		ring,
		opening
	];
	const lidCorners = offsetCornerRadii(outerCorners, o.overhang);
	const ringCorners = offsetCornerRadii(cavityCorners, -o.clearance);
	const openingCorners = offsetCornerRadii(ringCorners, -o.lipWall);
	return [
		independentUprightFillets(lid, lidCorners),
		independentUprightFillets(ring, ringCorners),
		independentUprightFillets(opening, openingCorners)
	];
}
function dividerParts(shell, cols, rows, wall, topGap) {
	if (!Number.isInteger(cols) || cols < 1 || cols > 8 || !Number.isInteger(rows) || rows < 1 || rows > 8 || cols * rows > 32) throw new Error("Compartments must be 1â€“8 each, maximum 32.");
	limits(wall, "Divider thickness", .8, 6);
	limits(topGap, "Top gap", .5, 12);
	const iw = Number(shell.cavity.params.w), idp = Number(shell.cavity.params.d);
	const height = shell.height - shell.floor - topGap + .5;
	if (height <= 1.5 || cols === 1 && rows === 1) throw new Error("No room for these dividers.");
	if (iw / cols < wall + 2 || idp / rows < wall + 2) throw new Error("Compartments are too narrow.");
	const z = shell.bottom + shell.floor - .5 + height / 2;
	const parts = [];
	for (let i = 1; i < cols; i++) parts.push(basicBox(wall, idp + .65, height, shell.cx - iw / 2 + i * iw / cols, shell.cy, z));
	for (let j = 1; j < rows; j++) parts.push(basicBox(iw + .65, wall, height, shell.cx, shell.cy - idp / 2 + j * idp / rows, z));
	return parts;
}
//#endregion
//#region src/lib/generatedFeatures.ts
/** Stable provenance for generated geometry.
* Names are user-editable DISPLAY TEXT and must never be used as CAD identities.
* This module has NO dependencies on the store, so it is safe in models,
* serialisation, context menus and Undo/Redo.
*/
var legal = (s) => {
	if (isGroup(s)) {
		if (s.label === "Box with dividers" || s.label === "Box (dividers removed)") return "divider-layer";
		if (s.label === "Box with removable-pin hinge") return "hinge-box";
		if (s.label === "Lid with removable-pin hinge") return "hinge-lid";
	} else {
		if (s.label === "Partial lengthwise divider") return "partial-divider-x";
		if (s.label === "Partial widthwise divider") return "partial-divider-y";
	}
};
var generatedFeature = (node) => node?.feature ?? (node ? legal(node) : void 0);
var near$1 = (a, b, tolerance = .035) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tolerance;
/** Conservative backwards compatibility with pre-metadata scenes where the
* wrapper was already renamed: only recognise actual Boolean hollow shells
* wrapped with FULL-LENGTH thin, solid divider walls. Do NOT guess arbitrary
* partial dividers, unrelated mounting tabs or edited custom assemblies.
*/
function legacyDividerShape(project, root) {
	if (root.childIds.length < 2) return false;
	const additions = root.childIds.slice(1).map((id) => project.nodes[id]);
	if (!additions.length || additions.some((node) => !node || isGroup(node))) return false;
	const walls = additions;
	if (walls.some((n) => n.kind !== "box" || n.role !== "solid" || n.hidden || n.locked || n.rotation.some((v) => !near$1(v, 0, 1e-5)) || n.scale.some((v) => !near$1(v, 1, 1e-5)))) return false;
	let id = root.childIds[0];
	const seen = /* @__PURE__ */ new Set();
	for (let depth = 0; depth < 12; depth++) {
		if (seen.has(id)) return false;
		seen.add(id);
		const node = project.nodes[id];
		if (!node || !isGroup(node)) return false;
		if (node.childIds.length === 2) {
			const a = project.nodes[node.childIds[0]], b = project.nodes[node.childIds[1]];
			if (a && b && !isGroup(a) && !isGroup(b) && a.role === "solid" && b.role === "hole" && a.kind === "box" && b.kind === "box") {
				const w = Number(b.params.w), d = Number(b.params.d);
				if (!(w > 0 && d > 0) || !(Number(a.params.w) > w && Number(a.params.d) > d)) return false;
				return walls.every((v) => {
					const vw = Number(v.params.w), vd = Number(v.params.d);
					return (vw > 0 && vw <= 6 && near$1(vd, d + .65, .15)) !== (vd > 0 && vd <= 6 && near$1(vw, w + .65, .15));
				});
			}
		}
		const next = project.nodes[node.childIds[0]];
		if (!next || !isGroup(next)) return false;
		id = next.id;
	}
	return false;
}
function isGeneratedDividerLayer(node, project) {
	if (!node || !isGroup(node)) return false;
	return generatedFeature(node) === "divider-layer" || !!project && legacyDividerShape(project, node);
}
function partialDividerAxis(node) {
	if (!node || isGroup(node)) return null;
	const f = generatedFeature(node);
	return f === "partial-divider-x" ? "x" : f === "partial-divider-y" ? "y" : null;
}
//#endregion
//#region src/lib/workshopTools.ts
var near = (a, b, e = 1e-5) => Math.abs(a - b) <= e;
var maxZ = 18;
function rootShell(project, rootId) {
	return identifyShell(rootId, project);
}
function identity(n) {
	return !n.locked && !n.hidden && n.rotation.every((v) => near(v, 0)) && n.scale.every((v) => near(v, 1)) && n.position.every((v) => near(v, 0));
}
/** Only recognise explicit auto divider children on the shell's first-child chain.
* Never reinterpret a label/cavity cutter as a wall or descend into unrelated user groups.
*/
function collectTrayWalls(project, rootId) {
	rootShell(project, rootId);
	const out = [];
	let id = rootId;
	const visited = /* @__PURE__ */ new Set();
	for (let nesting = 0; nesting < maxZ; nesting++) {
		if (visited.has(id)) throw new Error("Cyclic group hierarchy.");
		visited.add(id);
		const n = project.nodes[id];
		if (!n || !isGroup(n) || !identity(n)) throw new Error("Transformed or locked tray cannot be edited automatically.");
		if (isGeneratedDividerLayer(n, project)) for (const wallId of n.childIds.slice(1)) {
			const v = project.nodes[wallId];
			if (!v || isGroup(v) || v.role !== "solid" || v.kind !== "box" || v.locked || v.hidden || v.rotation.some((x) => !near(x, 0)) || v.scale.some((x) => !near(x, 1))) throw new Error("This divider layer contains an incompatible part; edit it manually.");
			const w = Number(v.params.w), d = Number(v.params.d);
			if (!Number.isFinite(w) || !Number.isFinite(d) || !v.position.every(Number.isFinite)) throw new Error("Invalid divider shape.");
			const ax = w <= 6 && w < d ? "x" : d <= 6 && d < w ? "y" : null;
			if (!ax) throw new Error("A custom solid is mixed into the divider group.");
			const [x, y] = v.position;
			const partial = partialDividerAxis(v) !== null;
			out.push(ax === "x" ? {
				id: wallId,
				axis: ax,
				cross: x,
				lo: y - d / 2,
				hi: y + d / 2,
				thickness: w,
				partial
			} : {
				id: wallId,
				axis: ax,
				cross: y,
				lo: x - w / 2,
				hi: x + w / 2,
				thickness: d,
				partial
			});
		}
		const next = project.nodes[n.childIds[0]];
		if (!next || !isGroup(next)) break;
		id = next.id;
	}
	return out;
}
var cylinder = (dia, height, x, y, z, role) => {
	const s = makeShape("cylinder");
	s.params = {
		r: dia / 2,
		h: height,
		segments: 64,
		bevel: 0
	};
	s.position = [
		x,
		y,
		z
	];
	s.role = role;
	return s;
};
/** Four blind-bored posts rooted into the original floor. The bore stops 1 mm
* above the inner floor. These are nominal dimensions, not a promise of fit.
*/
function enclosurePosts(project, rootId, diameter = 8, bore = 3.2, height = 10) {
	const sh = rootShell(project, rootId);
	limits(diameter, "Post diameter", 4, 16);
	limits(bore, "Bore", 1, diameter - 1.5);
	limits(height, "Post height", 3, 60);
	if (height > sh.height - sh.floor + 15) throw new Error("Posts are too tall for this enclosure.");
	const w = Number(sh.cavity.params.w), d = Number(sh.cavity.params.d), r = diameter / 2;
	if (w < diameter * 2 + 2 || d < diameter * 2 + 2) throw new Error("The cavity is too small for four posts.");
	const inset = r + .5;
	const xs = [sh.cx - w / 2 + inset, sh.cx + w / 2 - inset];
	const ys = [sh.cy - d / 2 + inset, sh.cy + d / 2 - inset];
	const floor = sh.bottom + sh.floor;
	const existing = collectTrayWalls(project, rootId);
	const parts = [];
	for (const x of xs) for (const y of ys) {
		if (existing.some((v) => v.axis === "x" ? Math.abs(x - v.cross) < r + v.thickness / 2 && y >= v.lo - r && y <= v.hi + r : Math.abs(y - v.cross) < r + v.thickness / 2 && x >= v.lo - r && x <= v.hi + r)) throw new Error("A divider intersects the proposed post location.");
		const solid = cylinder(diameter, height + .5, x, y, floor - .5 + (height + .5) / 2, "solid");
		solid.label = "Corner mounting post";
		const cutHeight = height - .6;
		const hole = cylinder(bore, cutHeight, x, y, floor + 1 + cutHeight / 2, "hole");
		hole.label = "Blind mounting bore";
		parts.push(solid, hole);
	}
	return parts;
}
/** Through-wall cable rectangle, leaving positive clearance to rim and floor. */
function cableOpening(project, rootId, side, width = 12, height = 6, offset = 0, clearBottom = 4) {
	const sh = rootShell(project, rootId);
	if (![
		"front",
		"back",
		"left",
		"right"
	].includes(side)) throw new Error("Choose an enclosure side.");
	limits(width, "Opening width", 2, 100);
	limits(height, "Opening height", 2, 40);
	limits(clearBottom, "Bottom clearance", 1, 100);
	const long = side === "front" || side === "back" ? Number(sh.cavity.params.w) : Number(sh.cavity.params.d);
	const wall = side === "front" || side === "back" ? sh.wallY : sh.wallX;
	if (!Number.isFinite(offset) || Math.abs(offset) + width / 2 > long / 2 - 2) throw new Error("The opening needs 2 mm clearance from the corners.");
	if (clearBottom + height > sh.height - sh.floor - 1) throw new Error("The cable opening crosses the rim or base.");
	const z = sh.bottom + sh.floor + clearBottom + height / 2;
	const xSide = side === "right" ? 1 : side === "left" ? -1 : 0;
	const ySide = side === "back" ? 1 : side === "front" ? -1 : 0;
	const x = sh.cx + (xSide ? xSide * sh.width / 2 : offset);
	const y = sh.cy + (ySide ? ySide * sh.depth / 2 : offset);
	const n = xSide ? basicBox(wall + 2, width, height, x, y, z, "hole") : basicBox(width, wall + 2, height, x, y, z, "hole");
	n.label = side + " cable pass-through";
	return [n];
}
var strictlyPositive = (v, name, min, max) => limits(v, name, min, max);
/** Nominal drilling jig: one plate, grid of through holes and optional back
* locating fence fused to the plate with overlap; all cutters stay editable.
*/
function drillJigParts(o) {
	const { width, depth, height, diameter, columns, rows, pitchX, pitchY, fence } = o;
	strictlyPositive(width, "Plate width", 20, 220);
	strictlyPositive(depth, "Plate depth", 20, 220);
	strictlyPositive(height, "Plate thickness", 3, 40);
	strictlyPositive(diameter, "Drill hole", 1, 25);
	if (!Number.isInteger(columns) || columns < 1 || columns > 8 || !Number.isInteger(rows) || rows < 1 || rows > 8 || columns * rows > 32) throw new Error("Use 1–8 holes per direction, up to 32 holes.");
	if (!Number.isFinite(pitchX) || pitchX < 0 || !Number.isFinite(pitchY) || pitchY < 0 || columns > 1 && pitchX < diameter + 2 || rows > 1 && pitchY < diameter + 2) throw new Error("Hole pitch must leave at least 2 mm between holes.");
	const rangeX = (columns - 1) * pitchX, rangeY = (rows - 1) * pitchY;
	const offsetX = o.offsetX ?? 0, offsetY = o.offsetY ?? 0;
	if (!Number.isFinite(offsetX) || !Number.isFinite(offsetY)) throw new Error("Enter finite X/Y grid offsets in millimetres.");
	const gridY = offsetY + (fence ? -3 : 0), radius = diameter / 2;
	const minX = offsetX - rangeX / 2 - radius, maxX = offsetX + rangeX / 2 + radius;
	const minY = gridY - rangeY / 2 - radius, maxY = gridY + rangeY / 2 + radius;
	const epsilon = 1e-9;
	if (minX < 4 - width / 2 - epsilon || maxX > width / 2 - 4 + epsilon || minY < 4 - depth / 2 - epsilon || maxY > depth / 2 - (fence ? 10 : 4) + epsilon) throw new Error("Hole boundaries need 4 mm plate edge clearance and the original fence clearance.");
	const base = basicBox(width, depth, height, 0, 0, height / 2);
	base.label = "Jig base plate";
	const parts = [base];
	if (fence) {
		const f = basicBox(width, 3, 12, 0, depth / 2 - 1.5, height + 5.75);
		f.label = "Back locating fence";
		parts.push(f);
	}
	for (let ix = 0; ix < columns; ix++) for (let iy = 0; iy < rows; iy++) {
		const x = offsetX + (ix - (columns - 1) / 2) * pitchX;
		const y = gridY + (iy - (rows - 1) / 2) * pitchY;
		const cut = cylinder(diameter, height + 2, x, y, height / 2, "hole");
		cut.label = "Drill guide hole";
		parts.push(cut);
	}
	return parts;
}
var rearStopCentre = (depth, clearance, thickness) => depth / 2 + clearance + thickness / 2;
function pcbHolderParts(o) {
	const { boardWidth, boardDepth, clearance, baseThickness, railWidth, railHeight, backStopThickness, backStopHeight, margin } = o;
	limits(boardWidth, "PCB width", 10, 190);
	limits(boardDepth, "PCB depth", 10, 190);
	limits(clearance, "PCB side clearance", .1, 5);
	limits(baseThickness, "Base thickness", 2, 20);
	limits(railWidth, "Guide rail width", 2, 20);
	limits(railHeight, "Guide rail height", 1, 25);
	limits(backStopThickness, "Back stop thickness", 2, 20);
	limits(backStopHeight, "Back stop height", 1, 25);
	limits(margin, "Outside margin", 3, 20);
	const width = boardWidth + 2 * (clearance + railWidth + margin);
	const depth = boardDepth + 2 * (clearance + margin) + backStopThickness;
	if (width > 220 || depth > 220) throw new Error("PCB fixture footprint exceeds the 220 x 220 mm AD5X build plate.");
	const plate = basicBox(width, depth, baseThickness, 0, backStopThickness / 2, baseThickness / 2);
	plate.label = "PCB fixture base";
	const rails = [];
	for (const sign of [-1, 1]) {
		const rail = basicBox(railWidth, boardDepth + 2 * clearance + .4, railHeight + .35, sign * (boardWidth / 2 + clearance + railWidth / 2), 0, baseThickness - .35 + (railHeight + .35) / 2);
		rail.label = sign < 0 ? "PCB left locating rail" : "PCB right locating rail";
		rails.push(rail);
	}
	const back = basicBox(boardWidth + 2 * (clearance + railWidth), backStopThickness, backStopHeight + .35, 0, rearStopCentre(boardDepth, clearance, backStopThickness), baseThickness - .35 + (backStopHeight + .35) / 2);
	back.label = "PCB rear locating stop";
	return [
		plate,
		...rails,
		back
	];
}
function connectorPanelParts(o) {
	const parts = drillJigParts({
		...o,
		fence: false
	});
	parts[0].label = "Connector mounting panel";
	for (const part of parts.slice(1)) part.label = "Connector mounting hole";
	return parts;
}
function spacedBananaHoles(count, spacing) {
	if (!Number.isInteger(count) || count < 2 || count > 16) throw new Error("Choose 2 to 16 banana plugs.");
	if (!Number.isFinite(spacing) || spacing <= 0) throw new Error("Enter a positive spacing between plugs.");
	return Array.from({ length: count }, (_, i) => [(i - (count - 1) / 2) * spacing, 0]);
}
/** Plain-language live validation that cannot silently clip bores. */
function bananaPlugHolderIssues(o) {
	const issues = [];
	const { width, depth, height, diameter, points } = o;
	if (!Number.isFinite(width) || width < 20 || width > 220) issues.push("Plate width must be 20 to 220 mm.");
	if (!Number.isFinite(depth) || depth < 20 || depth > 220) issues.push("Plate depth must be 20 to 220 mm.");
	if (!Number.isFinite(height) || height < 3 || height > 30) issues.push("Plate thickness must be 3 to 30 mm.");
	if (!Number.isFinite(diameter) || diameter < 1 || diameter > 35) issues.push("Measure your banana plug body and enter a hole diameter between 1 and 35 mm.");
	if (!Array.isArray(points) || points.length < 2 || points.length > 16) {
		issues.push("Choose between 2 and 16 banana-plug holes.");
		return issues;
	}
	if (![
		width,
		depth,
		diameter
	].every(Number.isFinite) || width <= 0 || depth <= 0 || diameter <= 0) return issues;
	for (let i = 0; i < points.length; i++) {
		const v = points[i];
		if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)) {
			issues.push("Hole " + (i + 1) + " needs valid X and Y coordinates.");
			continue;
		}
		const [x, y] = v;
		const mx = width / 2 - Math.abs(x) - diameter / 2;
		const my = depth / 2 - Math.abs(y) - diameter / 2;
		if (mx < 3.99999999 || my < 3.99999999) issues.push("Hole " + (i + 1) + " is too close to the plate edge. Leave at least 4 mm of material.");
		for (let j = 0; j < i; j++) {
			const other = points[j];
			if (!Array.isArray(other) || other.length !== 2 || !other.every(Number.isFinite)) continue;
			if (Math.hypot(x - other[0], y - other[1]) - diameter < 1.99999999) issues.push("Holes " + (j + 1) + " and " + (i + 1) + " are too close. Increase spacing to leave at least 2 mm between holes.");
		}
	}
	return issues;
}
function bananaPlugHolderParts(o) {
	const issues = bananaPlugHolderIssues(o);
	if (issues.length) throw new Error(issues.join(" "));
	const plate = basicBox(o.width, o.depth, o.height, 0, 0, o.height / 2);
	plate.label = "Banana-plug holding plate";
	const parts = [plate];
	for (let i = 0; i < o.points.length; i++) {
		const [x, y] = o.points[i];
		const bore = cylinder(o.diameter, o.height + 2, x, y, o.height / 2, "hole");
		bore.label = "Banana plug " + (i + 1) + " holder opening";
		parts.push(bore);
	}
	return parts;
}
function pogoPinGuideParts(o) {
	const parts = drillJigParts({
		...o,
		fence: false
	});
	parts[0].label = "Pogo-pin test guide plate";
	for (const part of parts.slice(1)) part.label = "Pogo-pin guide bore";
	return parts;
}
function wireCombParts(o) {
	const { count, pitch, slotWidth, slotDepth, plateDepth, baseThickness, ridgeThickness, ridgeHeight, endMargin } = o;
	if (!Number.isInteger(count) || count < 1 || count > 16) throw new Error("Wire count must be 1 to 16.");
	limits(slotWidth, "Wire slot width", .8, 12);
	limits(slotDepth, "Wire slot depth", 1, 20);
	limits(plateDepth, "Wire comb plate depth", 18, 180);
	limits(baseThickness, "Wire comb base", 2, 15);
	limits(ridgeThickness, "Wire comb ridge thickness", 3, 16);
	limits(ridgeHeight, "Wire comb ridge height", 3, 30);
	limits(endMargin, "Wire comb end margin", 4, 20);
	if (!Number.isFinite(pitch) || pitch < 0 || count > 1 && pitch < slotWidth + 2) throw new Error("Wire slots need at least 2 mm of material between them.");
	if (slotDepth > ridgeHeight - 1.5) throw new Error("Wire groove depth must leave at least 1.5 mm in the ridge.");
	if (plateDepth < ridgeThickness + 8) throw new Error("Wire comb ridge must have 4 mm of base plate ahead and behind.");
	const width = (count - 1) * pitch + slotWidth + 2 * endMargin;
	if (width > 220) throw new Error("Wire comb is too wide for the 220 mm AD5X build plate.");
	const base = basicBox(width, plateDepth, baseThickness, 0, 0, baseThickness / 2);
	base.label = "Wire comb base plate";
	const ridge = basicBox(width - 2, ridgeThickness, ridgeHeight + .4, 0, 0, baseThickness - .4 + (ridgeHeight + .4) / 2);
	ridge.label = "Wire comb raised guide";
	const parts = [base, ridge];
	const cutterHeight = slotDepth + 1;
	for (let index = 0; index < count; index++) {
		const x = (index - (count - 1) / 2) * pitch;
		const cut = basicBox(slotWidth, ridgeThickness + 2, cutterHeight, x, 0, baseThickness + ridgeHeight - slotDepth + cutterHeight / 2, "hole");
		cut.label = "Open wire slot " + (index + 1);
		parts.push(cut);
	}
	return parts;
}
function connectorCradleParts(o) {
	const { bodyWidth, bodyDepth, clearance, baseThickness, railWidth, railHeight, backStopThickness, backStopHeight, margin } = o;
	limits(bodyWidth, "Connector body width", 4, 190);
	limits(bodyDepth, "Connector body depth", 4, 190);
	limits(clearance, "Connector clearance", .1, 5);
	limits(baseThickness, "Cradle base thickness", 2, 20);
	limits(railWidth, "Cradle rail width", 2, 20);
	limits(railHeight, "Cradle rail height", 2, 25);
	limits(backStopThickness, "Cradle rear stop thickness", 2, 20);
	limits(backStopHeight, "Cradle rear stop height", 2, 25);
	limits(margin, "Cradle outer margin", 3, 20);
	const plateWidth = bodyWidth + 2 * (clearance + railWidth + margin);
	const plateDepth = bodyDepth + 2 * (clearance + margin) + backStopThickness;
	if (plateWidth > 220 || plateDepth > 220) throw new Error("Connector cradle footprint exceeds the AD5X build plate.");
	const plate = basicBox(plateWidth, plateDepth, baseThickness, 0, backStopThickness / 2, baseThickness / 2);
	plate.label = "Connector soldering cradle base";
	const parts = [plate];
	for (const sign of [-1, 1]) {
		const rail = basicBox(railWidth, bodyDepth + 2 * clearance + .4, railHeight + .35, sign * (bodyWidth / 2 + clearance + railWidth / 2), 0, baseThickness - .35 + (railHeight + .35) / 2);
		rail.label = sign < 0 ? "Connector left guide" : "Connector right guide";
		parts.push(rail);
	}
	const stop = basicBox(bodyWidth + 2 * (clearance + railWidth), backStopThickness, backStopHeight + .35, 0, rearStopCentre(bodyDepth, clearance, backStopThickness), baseThickness - .35 + (backStopHeight + .35) / 2);
	stop.label = "Connector rear locating stop";
	parts.push(stop);
	return parts;
}
function indexedClampParts(o) {
	const { workWidth, workDepth, minOpening, maxOpening, step, pegDiameter, clearance } = o;
	limits(workWidth, "Clamp base width", 50, 180);
	limits(workDepth, "Clamp depth", 25, 100);
	limits(minOpening, "Minimum jaw opening", 8, 80);
	limits(maxOpening, "Maximum jaw opening", 10, 150);
	limits(step, "Clamp indexing step", 4, 20);
	limits(pegDiameter, "Clamp peg diameter", 3, 10);
	limits(clearance, "Clamp peg clearance", .15, 1);
	if (maxOpening <= minOpening || maxOpening + 16 > workWidth) throw new Error("Clamp opening range exceeds base width.");
	if (Math.abs((maxOpening - minOpening) / step - Math.round((maxOpening - minOpening) / step)) > 1e-6) throw new Error("Opening range must be an exact multiple of indexing step.");
	const count = Math.round((maxOpening - minOpening) / step) + 1;
	if (count < 2 || count > 20) throw new Error("Clamp requires 2 to 20 indexed jaw positions.");
	if (step < pegDiameter + clearance + 2) throw new Error("Clamp index holes require 2 mm material between bores.");
	const thickness = 6, jawWidth = 8, jawHeight = 12;
	const lastBoreRight = -workWidth / 2 + 12 + maxOpening + jawWidth / 2 + (pegDiameter + clearance) / 2;
	if (workWidth / 2 - lastBoreRight < 4) throw new Error("Clamp final index bore requires at least 4 mm base material at the right edge.");
	const base = basicBox(workWidth, workDepth, thickness, 0, 0, thickness / 2);
	base.label = "Indexed clamp base";
	const stop = basicBox(8, workDepth - 8, 12.4, -workWidth / 2 + 8, 0, 11.8);
	stop.label = "Fixed clamp jaw";
	const parts = [base, stop];
	const fixedFace = -workWidth / 2 + 12;
	for (let i = 0; i < count; i++) {
		const x = fixedFace + minOpening + i * step + jawWidth / 2;
		const cut = cylinder(pegDiameter + clearance, 8, x, 0, thickness / 2, "hole");
		cut.label = `Clamp index bore ${i + 1}`;
		parts.push(cut);
	}
	const parkedX = workWidth / 2 + 12;
	const jaw = basicBox(jawWidth, workDepth - 12, jawHeight, parkedX, 0, 12);
	jaw.label = "Removable indexed jaw (print separately)";
	const peg = cylinder(pegDiameter, 6.4, parkedX, 0, 3.2, "solid");
	peg.label = "Removable jaw locating peg";
	parts.push(jaw, peg);
	if (parkedX + jawWidth / 2 > 110 || workDepth > 220) throw new Error("Clamp and parked jaw exceed AD5X plate bounds.");
	return parts;
}
//#endregion
//#region src/lib/plateParts.ts
function planFeature(kind, p) {
	const { width, depth, height, wall, floor, columns, rows, diameter, pitchX, pitchY, clearance, baseThickness, railWidth, railHeight, backStopThickness, backStopHeight, margin } = p;
	const grid = {
		width,
		depth,
		height,
		diameter,
		columns,
		rows,
		pitchX,
		pitchY,
		fence: !!p.fence,
		offsetX: p.offsetX,
		offsetY: p.offsetY
	};
	const rails = {
		clearance,
		baseThickness,
		railWidth,
		railHeight,
		backStopThickness,
		backStopHeight,
		margin
	};
	switch (kind) {
		case "tray":
		case "organizer":
		case "enclosure":
		case "lid": {
			const parts = shellParts(width, depth, height, wall, floor);
			const project = {
				id: "plate",
				version: 1,
				name: "Box",
				rootOrder: ["box"],
				nodes: {
					box: {
						type: "group",
						id: "box",
						childIds: parts.map((n) => n.id),
						position: [
							0,
							0,
							0
						],
						rotation: [
							0,
							0,
							0
						],
						scale: [
							1,
							1,
							1
						]
					},
					...Object.fromEntries(parts.map((n) => [n.id, n]))
				}
			};
			const info = identifyShell("box", project);
			if (kind === "tray") return [parts];
			if (kind === "organizer") return [parts, dividerParts(info, columns, rows, p.divider, p.topGap)];
			if (kind === "lid") {
				const lid = lidParts(info, {
					thickness: p.thickness,
					clearance,
					lipDepth: p.lipDepth,
					lipWall: p.lipWall,
					overhang: p.overhang,
					bedGap: 4
				}, [1200, 1200]);
				const [x, y] = lid[0].position;
				for (const n of lid) {
					n.position[0] -= x;
					n.position[1] -= y;
				}
				return [lid];
			}
			const extra = [];
			if (p.posts) extra.push(...enclosurePosts(project, "box", p.postDiameter, p.bore, p.postHeight));
			if (p.side) {
				const side = [
					"front",
					"back",
					"left",
					"right"
				][p.side - 1];
				if (!side) throw Error("Choose a wall.");
				if (p.posts && Math.abs(p.offset) + p.openWidth / 2 > (p.side < 3 ? width : depth) / 2 - wall - p.postDiameter - 1) throw Error("The cable opening needs more clearance from the mounting posts.");
				extra.push(...cableOpening(project, "box", side, p.openWidth, p.openHeight, p.offset, p.bottom));
			}
			return extra.length ? [parts, extra] : [parts];
		}
		case "drill": return [drillJigParts(grid)];
		case "panel": return [connectorPanelParts(grid)];
		case "pogo": return [pogoPinGuideParts(grid)];
		case "pcb": return [pcbHolderParts({
			...rails,
			boardWidth: width,
			boardDepth: depth
		})];
		case "cradle": return [connectorCradleParts({
			...rails,
			bodyWidth: width,
			bodyDepth: depth
		})];
		case "plug": return [bananaPlugHolderParts({
			width,
			depth,
			height,
			diameter,
			points: spacedBananaHoles(p.count, p.pitch)
		})];
		case "comb": return [wireCombParts({
			count: p.count,
			pitch: p.pitch,
			slotWidth: p.slotWidth,
			slotDepth: p.slotDepth,
			plateDepth: depth,
			baseThickness,
			ridgeThickness: p.ridgeThickness,
			ridgeHeight: p.ridgeHeight,
			endMargin: margin
		})];
		case "clamp": return [indexedClampParts({
			workWidth: width,
			workDepth: depth,
			minOpening: p.minOpening,
			maxOpening: p.maxOpening,
			step: p.step,
			pegDiameter: p.pegDiameter,
			clearance
		})];
		case "guide":
			if (width <= wall * 2 || height <= floor || Math.min(width, depth, height, floor, wall) < .5) throw Error("Check the wall and floor thickness.");
			return [[basicBox(width, depth, height, 0, 0, height / 2), basicBox(width - 2 * wall, depth + 2, height + 1, 0, 0, floor + (height + 1) / 2, "hole")]];
		default: throw Error("Choose a Workshop tool.");
	}
}
//#endregion
export { planFeature };
