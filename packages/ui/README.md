# @vonall/ui

A registry of UI pieces for projects that use [shadcn-svelte](https://shadcn-svelte.com). A piece is copied into your
project with the shadcn-svelte CLI and is yours from then on; nothing is installed as a dependency. Its imports are
rewritten to your `components.json` aliases, and the shadcn-svelte components it builds on are added with it.

```sh
npx shadcn-svelte@latest add https://raw.githubusercontent.com/SebastianvonAllmen/vonall-libs/main/packages/ui/r/autosave-footer.json
```

| Piece | What it is | Lands in |
| --- | --- | --- |
| `autosave-form` | `AutosaveForm`: an edit form that saves as it is filled in. Shortly after typing stops, at once when a field is left, and when the form goes away with something still waiting; `status` says what to show | hooks |
| `autosave-footer` | The last row of an edit popover that saves by itself: the status and the close button. Brings `autosave-form`, `button`, `popover` | components |
| `fill-form-once` | `fillFormOnce(key, fill)`: fills an edit form from its record once per record, so a refresh of the record never replaces what is being typed | hooks |
| `password-input` | A password field whose text can be shown; the toggle stays out of the Tab order and keeps the caret in the field. Brings `input` | components |

Texts are props with English defaults (`labels` of the footer, `showLabel`/`hideLabel` of the password field).

## Autosave

```svelte
<script lang="ts">
	const autosave = new AutosaveForm();
	autosave.saveOnDestroy();
</script>

<div oninput={autosave.typed} onchange={autosave.left}>
	<form bind:this={autosave.element} {...form.enhance(({ submit }) => autosave.run(submit, hasIssues))}>
		…
		<AutosaveFooter {autosave} labels={{ saving: "Wird gespeichert …", saved: "Gespeichert", failed: "Nicht gespeichert", close: "Schliessen" }} />
	</form>
</div>
```

## Changing the registry

The sources are in `src/lib/registry`; `registry.json` lists the pieces. After a change run `pnpm registry:build` and
commit `r/`: a test fails when `r/` is not what the sources build. The hooks have unit tests; a component is checked by
adding it to a project and running that project's type check. The CLI asks before it overwrites a file that exists.
shadcn-svelte calls its registry feature experimental; the CLI version the registry is built with is pinned.
