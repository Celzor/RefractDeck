/**
 * Builds the briefs for whoever works on Refract's side of local control, each
 * with the protocol appended so it stands alone when pasted somewhere that
 * cannot read this folder:
 *
 *   docs/REFRACT_PROMPT.md               adding local control to the app (refract-prompt.head.md)
 *   docs/REFRACT_PROMPT_WHOS_TALKING.md  adding who is talking to it (refract-prompt-whos-talking.head.md)
 *
 *   npm run prompt
 *
 * Run it again after changing docs/PROTOCOL.md or a brief's head.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs");
// the protocol's headings sit one level down, under the appendix's own
const protocol = readFileSync(path.join(docs, "PROTOCOL.md"), "utf8")
	.trim()
	.replace(/^(#{1,5}) /gm, "#$1 ");

for (const [headFile, briefFile] of [
	["refract-prompt.head.md", "REFRACT_PROMPT.md"],
	["refract-prompt-whos-talking.head.md", "REFRACT_PROMPT_WHOS_TALKING.md"],
]) {
	const head = readFileSync(path.join(docs, headFile), "utf8").trimEnd();
	writeFileSync(path.join(docs, briefFile), `${head}\n\n${protocol}\n`);
	console.log(`Wrote docs/${briefFile}`);
}
