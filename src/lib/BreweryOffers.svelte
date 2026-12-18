<script lang="ts">
	interface Props {
		/** The brewery, for what it offers */
		brewery: { has_food: boolean; dog_friendly: boolean; kid_friendly: boolean };
	}

	let { brewery }: Props = $props();
</script>

<!-- An icon for each of food, dogs and kids that a brewery welcomes, each named for screen readers.
	A brewery that welcomes none shows nothing. -->
{#if brewery.has_food || brewery.dog_friendly || brewery.kid_friendly}
	<ul>
		{#if brewery.has_food}
			<li>
				<svg viewBox="0 0 24 24" role="img">
					<title>Has food</title>
					<path d="M5 3v5M8 3v5M11 3v5M5 8a3 3 0 0 0 6 0M8 11v10" />
					<path d="M18 21V3c-2.5 1.5-3.5 4.5-3.5 9H18" />
				</svg>
			</li>
		{/if}
		{#if brewery.dog_friendly}
			<li>
				<svg viewBox="0 0 24 24" role="img">
					<title>Dog friendly</title>
					<path
						d="M12 13.5c-2.6 0-4.8 2.9-4.8 4.9 0 1.5 1.1 2.6 2.6 2.6.9 0 1.5-.4 2.2-.4s1.3.4 2.2.4c1.5 0 2.6-1.1 2.6-2.6 0-2-2.2-4.9-4.8-4.9Z"
					/>
					<circle cx="5" cy="11" r="1.6" />
					<circle cx="9" cy="6.5" r="1.6" />
					<circle cx="15" cy="6.5" r="1.6" />
					<circle cx="19" cy="11" r="1.6" />
				</svg>
			</li>
		{/if}
		{#if brewery.kid_friendly}
			<li>
				<svg viewBox="0 0 24 24" role="img">
					<title>Kid friendly</title>
					<circle cx="12" cy="5" r="2.5" />
					<path d="M6 8.5l6 2.5 6-2.5M12 11v4.5M12 15.5 9 21M12 15.5l3 5.5" />
				</svg>
			</li>
		{/if}
	</ul>
{/if}

<style>
	ul {
		display: flex;
		gap: 0.5rem;
		margin: 0.125rem 0;
		padding: 0;
		list-style: none;
		color: var(--color-copper);
	}

	svg {
		display: block;
		width: 1.5rem;
		height: 1.5rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
