import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutosaveForm } from "./autosave-form.svelte.js";
import { fillFormOnce } from "./fill-form-once.svelte.js";

describe("AutosaveForm", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	/** A form that counts how often it was asked to submit */
	function formOf(autosave: AutosaveForm) {
		const requestSubmit = vi.fn();
		autosave.element = { requestSubmit } as unknown as HTMLFormElement;
		return requestSubmit;
	}

	it("saves once typing pauses, not on every key", () => {
		const autosave = new AutosaveForm(600);
		const submit = formOf(autosave);
		autosave.typed();
		expect(autosave.status).toBe("waiting");
		vi.advanceTimersByTime(500);
		autosave.typed();
		vi.advanceTimersByTime(500);
		expect(submit).not.toHaveBeenCalled();
		vi.advanceTimersByTime(100);
		expect(submit).toHaveBeenCalledOnce();
	});

	it("saves at once when a field is left with something waiting, and not when nothing is", () => {
		const autosave = new AutosaveForm();
		const submit = formOf(autosave);
		autosave.left();
		expect(submit).not.toHaveBeenCalled();
		autosave.typed();
		autosave.left();
		expect(submit).toHaveBeenCalledOnce();
		vi.runAllTimers();
		expect(submit).toHaveBeenCalledOnce();
	});

	it("follows a submission: saving, then saved, idle when the server refused a field, failed when it threw", async () => {
		const autosave = new AutosaveForm();
		formOf(autosave);
		let done!: () => void;
		const running = autosave.run(() => new Promise<void>((resolve) => (done = resolve)), () => false);
		expect(autosave.status).toBe("saving");
		done();
		expect(await running).toBe(true);
		expect(autosave.status).toBe("saved");

		expect(await autosave.run(async () => {}, () => true)).toBe(false);
		expect(autosave.status).toBe("idle");

		expect(await autosave.run(async () => Promise.reject(new Error("offline")), () => false)).toBe(false);
		expect(autosave.status).toBe("failed");
	});

	it("keeps waiting when it was typed on while saving", async () => {
		const autosave = new AutosaveForm();
		const submit = formOf(autosave);
		let done!: () => void;
		const running = autosave.run(() => new Promise<void>((resolve) => (done = resolve)), () => false);
		autosave.typed();
		done();
		await running;
		expect(autosave.status).toBe("waiting");
		vi.runAllTimers();
		expect(submit).toHaveBeenCalledOnce();
	});

	it("saves what still waits when the form goes away", () => {
		const autosave = new AutosaveForm();
		const submit = formOf(autosave);
		const destroy = $effect.root(() => autosave.saveOnDestroy());
		flushSync();
		autosave.typed();
		destroy();
		expect(submit).toHaveBeenCalledOnce();

		const idle = new AutosaveForm();
		const idleSubmit = formOf(idle);
		const destroyIdle = $effect.root(() => idle.saveOnDestroy());
		flushSync();
		destroyIdle();
		expect(idleSubmit).not.toHaveBeenCalled();
	});
});

describe("fillFormOnce", () => {
	it("fills for a record once, not again when the record is refreshed, again for another record", () => {
		let record = $state({ id: 1, name: "first" });
		const fill = vi.fn(() => record.name);
		const destroy = $effect.root(() => fillFormOnce(() => record.id, fill));
		flushSync();
		expect(fill).toHaveBeenCalledOnce();

		// The same record, loaded again: what is being typed stays
		record = { id: 1, name: "first, refreshed" };
		flushSync();
		expect(fill).toHaveBeenCalledOnce();

		record = { id: 2, name: "second" };
		flushSync();
		expect(fill).toHaveBeenCalledTimes(2);
		destroy();
	});
});
