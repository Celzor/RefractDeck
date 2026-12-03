/**
 * The Who's Talking key: who it shows, and the picture of them it draws. Kept
 * free of the Stream Deck SDK so it can be tested on its own.
 *
 * The app reports who is talking (`state.speaking`) and, separately and far
 * less often, who is in the call with their pictures (`people`). The key keeps
 * everyone who talks for a moment after they stop, so it does not flicker
 * with every pause between words, and shows them in the order they began, so
 * faces do not swap places while people talk over each other.
 */
import type { AvatarShape, RefractPerson } from "./protocol";

export type SpeakingSettings = {
	/** leave this user out, so the key only ever shows the others */
	hideSelf?: boolean;
};

/** how long someone stays on the key after they stop talking */
export const SPEAKING_HOLD_MS = 1000;

/**
 * Who has been talking lately, first to begin first. Each stays for `holdMs`
 * after going quiet, and keeps their place if they talk again within it.
 */
export class SpeakingTracker {
	/** by id, in the order they began (a Map keeps the order things were added in); `until` once they are quiet */
	private readonly talkers = new Map<string, { until: number | null }>();

	constructor(private readonly holdMs = SPEAKING_HOLD_MS) {}

	/** what the app reports now: who is talking, and who is in the call at all; someone who has left goes at once */
	update(speaking: readonly string[], present: ReadonlySet<string>, now: number): void {
		const talking = new Set(speaking);
		for (const [id, talker] of this.talkers) {
			if (!present.has(id)) this.talkers.delete(id);
			else if (talking.has(id)) talker.until = null;
			else talker.until ??= now + this.holdMs;
		}
		for (const id of talking) {
			if (present.has(id) && !this.talkers.has(id)) this.talkers.set(id, { until: null });
		}
	}

	/** who to show at `now`, first to begin first */
	current(now: number): string[] {
		for (const [id, talker] of this.talkers) {
			if (talker.until !== null && talker.until <= now) this.talkers.delete(id);
		}
		return [...this.talkers.keys()];
	}

	/** when the next of those who have gone quiet is due to go, or null while none has */
	nextChange(): number | null {
		let next: number | null = null;
		for (const { until } of this.talkers.values()) {
			if (until !== null && (next === null || until < next)) next = until;
		}
		return next;
	}

	clear(): void {
		this.talkers.clear();
	}
}

/** the people a key shows, by the ids the tracker gives, as the app last listed them */
export function talkers(
	ids: readonly string[],
	people: readonly RefractPerson[],
	settings: SpeakingSettings,
): RefractPerson[] {
	const byId = new Map(people.map((person) => [person.id, person]));
	return ids
		.map((id) => byId.get(id))
		.filter((person): person is RefractPerson => !!person && !(settings.hideSelf && person.self));
}

/** the key's title: one name, or how many when there are several */
export function speakingTitle(people: readonly RefractPerson[]): string | null {
	if (people.length === 0) return null;
	if (people.length > 1) return `${people.length} talking`;
	const name = Array.from(people[0].name.trim());
	const LINE = 12;
	return name.length > LINE ? `${name.slice(0, LINE - 1).join("")}…` : name.join("");
}

// ---- the picture ----

const KEY = 144;
/** the plugin's own colours (scripts/generate-icons.mjs): the key's background, and green for "on" */
const BACKGROUND = "#1c1e27";
const RING = "#1f9d55";
const CHIP = "#3a3f52";
/** the middle of the space above a one-line title */
const MIDDLE = 58;
/** how many faces fit; past that the last place says how many more there are */
const MOST = 3;

/**
 * Each shape as the app draws it, filling a 100 by 100 box: `AVATAR_SHAPE_PATHS`
 * in the app's SDK (sdk/src/avatarShapes.ts), copied as it is.
 */
const SHAPE_PATHS: Record<AvatarShape, string> = {
	circle: "M0 50 A50 50 0 1 0 100 50 A50 50 0 1 0 0 50 Z",
	square: "M0 0 H100 V100 H0 Z",
	squircle:
		"M100 50 L99.9 68.8 L99.7 74.8 L99.3 79.1 L98.8 82.6 L98.1 85.4 L97.2 87.9 L96.2 90 L94.9 91.9 L93.5 93.5 L91.9 94.9 L90 96.2 L87.9 97.2 L85.4 98.1 L82.6 98.8 L79.1 99.3 L74.8 99.7 L68.8 99.9 L50 100 L31.2 99.9 L25.2 99.7 L20.9 99.3 L17.4 98.8 L14.6 98.1 L12.1 97.2 L10 96.2 L8.1 94.9 L6.5 93.5 L5.1 91.9 L3.8 90 L2.8 87.9 L1.9 85.4 L1.2 82.6 L0.7 79.1 L0.3 74.8 L0.1 68.8 L0 50 L0.1 31.2 L0.3 25.2 L0.7 20.9 L1.2 17.4 L1.9 14.6 L2.8 12.1 L3.8 10 L5.1 8.1 L6.5 6.5 L8.1 5.1 L10 3.8 L12.1 2.8 L14.6 1.9 L17.4 1.2 L20.9 0.7 L25.2 0.3 L31.2 0.1 L50 0 L68.8 0.1 L74.8 0.3 L79.1 0.7 L82.6 1.2 L85.4 1.9 L87.9 2.8 L90 3.8 L91.9 5.1 L93.5 6.5 L94.9 8.1 L96.2 10 L97.2 12.1 L98.1 14.6 L98.8 17.4 L99.3 20.9 L99.7 25.2 L99.9 31.2 Z",
	hexagon:
		"M58.05,4.02 L91.95,20.98 Q100,25 100,34 L100,66 Q100,75 91.95,79.02 L58.05,95.98 Q50,100 41.95,95.98 L8.05,79.02 Q0,75 0,66 L0,34 Q0,25 8.05,20.98 L41.95,4.02 Q50,0 58.05,4.02 Z",
};

/** by how many places are drawn: how big each picture is, and how far apart their middles are */
const LAYOUTS = [
	{ size: 88, step: 0 },
	{ size: 68, step: 52 },
	{ size: 54, step: 35 },
];

const FONT = `font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" text-anchor="middle" fill="#FFFFFF"`;

const round = (value: number): number => Math.round(value * 100) / 100;

const escapeXml = (text: string): string =>
	text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** a shape `across` wide with its middle at (x, y), and the scale its path was drawn at */
function placed(shape: AvatarShape, x: number, y: number, across: number, paint: (scale: number) => string): string {
	const scale = across / 100;
	return (
		`<path transform="translate(${round(x - across / 2)} ${round(y - across / 2)}) scale(${round(scale * 1000) / 1000})" ` +
		`d="${SHAPE_PATHS[shape]}" ${paint(scale)}/>`
	);
}

/** the app's stand-in for someone with no picture: their initials on its blue */
function initials(name: string): string {
	return Array.from(name.trim()).slice(0, 2).join("").toUpperCase() || "?";
}

/**
 * One place in the row: the background cut around it, so it stands clear of
 * the face it overlaps, then a talking ring in its shape, then the face.
 */
function face(person: RefractPerson | { more: number }, x: number, size: number): string {
	const gap = size * 0.035;
	const ring = size * 0.06;
	const shape: AvatarShape = "more" in person ? "circle" : person.shape;
	let drawn =
		placed(shape, x, MIDDLE, size + 2 * (gap + ring + size * 0.05), () => `fill="${BACKGROUND}"`) +
		("more" in person
			? ""
			: placed(shape, x, MIDDLE, size + 2 * (gap + ring / 2), (scale) =>
					`fill="none" stroke="${RING}" stroke-width="${round(ring / scale)}" stroke-linejoin="round"`,
				));
	if ("more" in person) {
		const text = person.more > 99 ? "99+" : `+${person.more}`;
		drawn +=
			placed("circle", x, MIDDLE, size, () => `fill="${CHIP}"`) +
			`<text x="${round(x)}" y="${round(MIDDLE + size * 0.12)}" ${FONT} font-size="${round(size * 0.34)}" font-weight="700">${text}</text>`;
	} else if (person.avatar) {
		const corner = (value: number) => round(value - size / 2);
		drawn += `<image x="${corner(x)}" y="${corner(MIDDLE)}" width="${size}" height="${size}" preserveAspectRatio="none" xlink:href="${person.avatar}"/>`;
	} else {
		drawn +=
			placed(person.shape, x, MIDDLE, size, () => `fill="url(#initials)"`) +
			`<text x="${round(x)}" y="${round(MIDDLE + size * 0.13)}" ${FONT} font-size="${round(size * 0.36)}" font-weight="600">${escapeXml(initials(person.name))}</text>`;
	}
	return drawn;
}

/**
 * The key's picture of the people talking: their faces side by side, each
 * overlapping the one before, ringed as the app rings someone talking. Past
 * three, the last place says how many more there are.
 *
 * The pictures come already cut to shape (the protocol's `avatar`), so the
 * key only places them: no clipping or masking, which not every SVG renderer
 * does.
 */
export function speakingSvg(people: readonly RefractPerson[]): string {
	const places: (RefractPerson | { more: number })[] =
		people.length > MOST ? [...people.slice(0, MOST - 1), { more: people.length - (MOST - 1) }] : [...people];
	const { size, step } = LAYOUTS[Math.max(0, Math.min(places.length, MOST) - 1)];
	const faces = places.map((person, index) => face(person, KEY / 2 + (index - (places.length - 1) / 2) * step, size)).join("");
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${KEY}" height="${KEY}" viewBox="0 0 ${KEY} ${KEY}">` +
		`<defs><linearGradient id="initials" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#4338ca"/></linearGradient></defs>` +
		`<rect width="${KEY}" height="${KEY}" fill="${BACKGROUND}"/>` +
		faces +
		`</svg>`
	);
}

/** the same, as the image a key is given */
export function speakingImage(people: readonly RefractPerson[]): string {
	return `data:image/svg+xml,${encodeURIComponent(speakingSvg(people))}`;
}
