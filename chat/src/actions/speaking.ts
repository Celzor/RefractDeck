import streamDeck, { action } from "@elgato/streamdeck";

import { refract, type RefractPerson, type RefractState } from "../refract";
import { SpeakingTracker, speakingImage, speakingTitle, talkers, type SpeakingSettings } from "../refract/speaking";
import { RefractKey, type KeyView } from "./refract-key";

const logger = streamDeck.logger.createScope("Who's Talking");

/**
 * Shows who is talking in the call: their profile pictures, overlapping when
 * several talk at once, with their name or how many there are. It covers the
 * call the app is in, the only one whose voices the app hears, and is there to
 * be looked at: pressing it does nothing.
 */
@action({ UUID: "plugins.refract.chat.speaking" })
export class Speaking extends RefractKey<SpeakingSettings> {
	protected readonly image = "speaking";

	private readonly tracker = new SpeakingTracker();
	/** what the tracker was last told, so it hears each report once however many of these keys there are */
	private followed: { state: RefractState; people: readonly RefractPerson[] } | null = null;
	/** wakes the keys when someone who has gone quiet is due to leave them */
	private timer: NodeJS.Timeout | null = null;
	/** the last picture drawn, and of whom: who is talking is reported far more often than it changes */
	private drawn: { people: readonly RefractPerson[]; image: string } | null = null;
	private toldOld = false;

	protected view(settings: SpeakingSettings): KeyView {
		const now = Date.now();
		this.follow(now);
		const { call } = refract.state;
		if (call?.status !== "connected") return { available: false, title: null };
		if (!refract.reportsPeople) {
			if (!this.toldOld) logger.warn("This Refract does not say who is talking; Who's Talking needs a newer Refract");
			this.toldOld = true;
			return { available: false, title: null };
		}
		this.toldOld = false;
		const shown = talkers(this.tracker.current(now), refract.people, settings);
		this.wake(now);
		if (shown.length === 0) return { available: true, title: null };
		return { available: true, picture: this.picture(shown), title: speakingTitle(shown) };
	}

	/** tell the tracker what the app reports, once for each report */
	private follow(now: number): void {
		const { state, people } = refract;
		if (this.followed?.state === state && this.followed.people === people) return;
		this.followed = { state, people };
		if (state.call?.status !== "connected") this.tracker.clear();
		else this.tracker.update(state.speaking, new Set(people.map((person) => person.id)), now);
	}

	/** someone who has gone quiet leaves the keys when their moment is up, with no report to say so */
	private wake(now: number): void {
		if (this.timer) clearTimeout(this.timer);
		const next = this.tracker.nextChange();
		this.timer =
			next === null
				? null
				: setTimeout(
						() => {
							this.timer = null;
							this.refresh();
						},
						Math.max(0, next - now) + 10,
					);
	}

	private picture(people: readonly RefractPerson[]): string {
		const drawn = this.drawn;
		if (drawn && drawn.people.length === people.length && drawn.people.every((person, index) => person === people[index])) {
			return drawn.image;
		}
		const image = speakingImage(people);
		this.drawn = { people, image };
		return image;
	}
}
