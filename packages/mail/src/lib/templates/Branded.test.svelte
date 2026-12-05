<script lang="ts">
	// A template with a Product's own logo, colours and footer, for EmailLayout's test
	import EmailLayout from "./EmailLayout.svelte";

	let { link }: { link: string } = $props();
</script>

<EmailLayout title="Test" {link} buttonLabel="Go" appName="Blueprint" appLink="https://example.org" colors={{ primary: "#697d90" }}>
	{#snippet header()}
		<img src="cid:logo@app" alt="Blueprint" width="130" />
	{/snippet}
	<p>Hallo</p>
	{#snippet footer(colors)}
		<p>Ihr Team, <a href="https://example.org/about" style="color: {colors.primary};">mehr</a></p>
	{/snippet}
</EmailLayout>
