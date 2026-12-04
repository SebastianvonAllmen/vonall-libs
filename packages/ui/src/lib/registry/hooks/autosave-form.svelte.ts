/**
 * An edit form that saves as it is filled in, instead of a "Save" button: shortly after
 * typing stops, at once when a field is left or a choice is made, and when the form goes away
 * (a popover closed with Escape or a click outside) with something still waiting.
 *
 *   const autosave = new AutosaveForm();
 *   <div oninput={autosave.typed} onchange={autosave.left}>
 *     <form bind:this={autosave.element} {...form.enhance(({ submit }) => autosave.run(submit, hasIssues))}>
 *
 * `status` says what to show next to the close button. Call `saveOnDestroy()` during component
 * initialisation.
 */
export class AutosaveForm {
	element = $state<HTMLFormElement | null>(null);
	status = $state<"idle" | "waiting" | "saving" | "saved" | "failed">("idle");
	#timer: ReturnType<typeof setTimeout> | undefined;
	#delay: number;

	constructor(delayMs = 600) {
		this.#delay = delayMs;
	}

	/** Saves now what the form holds */
	save = () => {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.element?.requestSubmit();
	};

	/** A field was typed in: saved once typing pauses */
	typed = () => {
		this.status = "waiting";
		clearTimeout(this.#timer);
		this.#timer = setTimeout(this.save, this.#delay);
	};

	/** A field was left or a choice made: what waits is saved at once */
	left = () => {
		if (this.#timer !== undefined) this.save();
	};

	/**
	 * Runs one submission of the form and follows it in `status`. `hasIssues` says afterwards
	 * whether the server refused a field. Rethrows nothing: a failure is the status "failed".
	 */
	run = async (submit: () => Promise<unknown>, hasIssues: () => boolean): Promise<boolean> => {
		this.status = "saving";
		try {
			await submit();
			// Typed on while it was saving: that is saved next
			if (this.#timer !== undefined) this.status = "waiting";
			else this.status = hasIssues() ? "idle" : "saved";
			return !hasIssues();
		} catch {
			this.status = "failed";
			return false;
		}
	};

	saveOnDestroy = () => {
		$effect(() => () => {
			if (this.#timer !== undefined) this.save();
		});
	};
}
