// The changelog of a release, kept by hand and cut by rule: unreleased entries stand under `## [next]`, in sections
// (`### 🚀 Features` …); a merge request brings its entries as a fragment, so two never conflict in one file.

const NEXT = "## [next]";

/** The sections in the order they are written; any other follows, in the order it first appeared. */
export const SECTION_ORDER = ["🚀 Features", "🛠️ Fixes", "⚙️ Chores", "📋 Deployment checklist"];

/**
 * @param {string[]} lines
 * @returns {string[]} without the empty lines at both ends
 */
function trimmed(lines) {
	let start = 0;
	let end = lines.length;
	while (start < end && lines[start].trim() === "") start++;
	while (end > start && lines[end - 1].trim() === "") end--;
	return lines.slice(start, end);
}

/**
 * Which lines are headings of a level ("## " or "### "): not those inside a fenced code block, where a line may
 * start with anything.
 * @param {string[]} lines
 * @param {string} marker
 * @returns {boolean[]}
 */
function headings(lines, marker) {
	/** @type {string | null} */
	let fence = null;
	return lines.map((line) => {
		const opened = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
		if (fence === null) {
			if (opened) fence = opened[1];
			return !opened && line.startsWith(marker);
		}
		// Closed by a fence of the same character, at least as long, with nothing after it
		if (opened && opened[1][0] === fence[0] && opened[1].length >= fence.length && line.trim() === opened[1]) fence = null;
		return false;
	});
}

/**
 * The `### ` sections of a text. What stands before the first heading comes under the heading `null`.
 * @param {string} text
 * @returns {{ heading: string | null, lines: string[] }[]}
 */
function sectionsOf(text) {
	/** @type {{ heading: string | null, lines: string[] }[]} */
	const sections = [{ heading: null, lines: [] }];
	const lines = text.split(/\r?\n/);
	const isHeading = headings(lines, "### ");
	lines.forEach((line, i) => {
		if (isHeading[i]) sections.push({ heading: line.slice(4).trim(), lines: [] });
		else sections[sections.length - 1].lines.push(line);
	});
	return sections.map((section) => ({ ...section, lines: trimmed(section.lines) }));
}

/**
 * A changelog as what stands before `## [next]`, under it, and from the next `## ` heading on. Without the heading it
 * is put before the first release (or at the end).
 * @param {string} changelog
 */
function parts(changelog) {
	const lines = changelog.split(/\r?\n/);
	let isRelease = headings(lines, "## ");
	let start = lines.findIndex((line, i) => isRelease[i] && line.trim() === NEXT);
	if (start === -1) {
		const firstRelease = isRelease.indexOf(true);
		start = firstRelease === -1 ? lines.length : firstRelease;
		lines.splice(start, 0, NEXT);
		isRelease = headings(lines, "## ");
	}
	let end = isRelease.findIndex((is, i) => i > start && is);
	if (end === -1) end = lines.length;
	return { before: trimmed(lines.slice(0, start)), next: lines.slice(start + 1, end).join("\n"), after: trimmed(lines.slice(end)) };
}

/**
 * @param {{ heading: string | null, lines: string[] }[]} sections
 * @returns {string} the sections with entries, in order, an empty line between them
 */
function written(sections) {
	const rank = (/** @type {string | null} */ heading) => {
		if (heading === null) return -1;
		const i = SECTION_ORDER.indexOf(heading);
		return i === -1 ? SECTION_ORDER.length : i;
	};
	return sections
		.map((section, i) => ({ ...section, i }))
		.filter((section) => section.lines.length > 0)
		.sort((a, b) => rank(a.heading) - rank(b.heading) || a.i - b.i)
		.map((section) => [...(section.heading === null ? [] : [`### ${section.heading}`]), ...section.lines].join("\n"))
		.join("\n\n");
}

/**
 * @param {string[]} before
 * @param {string[]} blocks what follows, each already written
 * @param {string[]} after
 */
function joined(before, blocks, after) {
	return `${[before.join("\n"), ...blocks, after.join("\n")].filter((block) => block !== "").join("\n\n")}\n`;
}

/**
 * Sorts the entries of changelog fragments into `## [next]`, each under its section; a section the changelog does not
 * have yet is added. Throws for a fragment with text outside a `### ` section: nobody could say where it belongs.
 * @param {string} changelog
 * @param {{ name: string, text: string }[]} fragments
 * @returns {string} the changelog with the entries folded in
 */
export function foldFragments(changelog, fragments) {
	const { before, next, after } = parts(changelog);
	const sections = sectionsOf(next);
	for (const fragment of fragments) {
		// A "## " heading would end "## [next]" there, and what follows it would fall out of the release
		if (headings(fragment.text.split(/\r?\n/), "## ").includes(true)) throw new Error(`${fragment.name}: a fragment has "### " sections only, no "## " heading`);
		for (const { heading, lines } of sectionsOf(fragment.text)) {
			if (lines.length === 0) continue;
			if (heading === null) throw new Error(`${fragment.name}: its entries need a section (a "### " heading) above them`);
			const section = sections.find((s) => s.heading === heading);
			if (section) section.lines.push(...lines);
			else sections.push({ heading, lines: [...lines] });
		}
	}
	const body = written(sections);
	return joined(before, [body === "" ? NEXT : `${NEXT}\n${body}`], after);
}

/**
 * Turns `## [next]` into the release: `## [<version>] - <date>` with its sections (empty ones left out), and a new,
 * empty `## [next]` above it. Throws when there is nothing to release, or the version already has a section.
 * @param {string} changelog
 * @param {string} version with its `v`, e.g. v1.4.0
 * @param {string} date YYYY-MM-DD
 * @returns {{ changelog: string, notes: string }} the new changelog, and the release's section without its heading
 */
export function cutRelease(changelog, version, date) {
	if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error(`A version looks like v1.4.0, got "${version}"`);
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`A date looks like 2026-01-31, got "${date}"`);
	if (changelog.split(/\r?\n/).some((line) => line.startsWith(`## [${version}]`))) throw new Error(`The changelog already has a section "## [${version}]"`);
	const { before, next, after } = parts(changelog);
	const notes = written(sectionsOf(next));
	if (notes === "") throw new Error(`Nothing to release: "${NEXT}" is empty`);
	return { changelog: joined(before, [NEXT, `## [${version}] - ${date}\n${notes}`], after), notes };
}

/**
 * A package.json with its own version set, in place, so the file keeps its formatting. Unchanged when it has no
 * version of its own: a script or a dependency named "version" is none.
 * @param {string} manifest the file's text
 * @param {string} version without a v
 */
export function withVersion(manifest, version) {
	let depth = 0;
	for (let i = 0; i < manifest.length; i++) {
		const char = manifest[i];
		if (char === "{" || char === "[") depth++;
		else if (char === "}" || char === "]") depth--;
		else if (char === '"') {
			let end = i + 1;
			while (end < manifest.length && manifest[end] !== '"') end += manifest[end] === "\\" ? 2 : 1;
			const value = /^\s*:\s*"[^"\\]*"/.exec(manifest.slice(end + 1));
			if (depth === 1 && manifest.slice(i, end + 1) === '"version"' && value) {
				const from = end + 1 + value[0].indexOf('"') + 1;
				return `${manifest.slice(0, from)}${version}${manifest.slice(end + 1 + value[0].length - 1)}`;
			}
			i = end;
		}
	}
	return manifest;
}

/**
 * The version after the last one: the next minor when `## [next]` has a feature and `features` says "minor", else the
 * next patch; `first` when there was no release yet.
 * @param {string | null | undefined} last the last tag, e.g. v0.3.2
 * @param {string} changelog
 * @param {{ features?: "minor" | "patch", first?: string }} [options]
 */
export function nextVersion(last, changelog, { features = "patch", first = "v0.1.0" } = {}) {
	if (!last) return first;
	const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(last.trim());
	if (!match) throw new Error(`The last tag "${last}" is no version like v1.4.0`);
	const [major, minor, patch] = match.slice(1).map(Number);
	const hasFeature = sectionsOf(parts(changelog).next).some((section) => section.heading === SECTION_ORDER[0] && section.lines.length > 0);
	return features === "minor" && hasFeature ? `v${major}.${minor + 1}.0` : `v${major}.${minor}.${patch + 1}`;
}
