<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';

	// The site's pages, in header order. Breweries, Blog and Contact answer 404 until OBW-11, OBW-12
	// and OBW-13 build them.
	const links = [
		{ href: '/', label: 'Home' },
		{ href: '/breweries', label: 'Breweries' },
		{ href: '/blog', label: 'Blog' },
		{ href: '/contact', label: 'Contact' }
	];

	// At phone width the links collapse behind the Menu button. Going to a page closes them again.
	let menuOpen = $state(false);
	afterNavigate(() => {
		menuOpen = false;
	});
</script>

<header>
	<nav>
		<a class="name" href="/">Ohio Breweries</a>
		<button
			type="button"
			class="menu"
			aria-expanded={menuOpen}
			aria-controls="site-links"
			onclick={() => (menuOpen = !menuOpen)}
		>
			Menu
		</button>
		<ul id="site-links" class:open={menuOpen}>
			{#each links as link (link.href)}
				<li>
					<a href={link.href} aria-current={page.url.pathname === link.href ? 'page' : undefined}>
						{link.label}
					</a>
				</li>
			{/each}
		</ul>
	</nav>
</header>

<style>
	header {
		background: var(--color-stout);
		color: var(--color-foam);
		border-bottom: 0.25rem solid var(--color-amber);
	}

	nav {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		max-width: var(--page-width);
		margin: 0 auto;
		padding: 0.75rem 1rem;
	}

	.name {
		margin-right: auto;
		color: inherit;
		font-family: var(--font-display);
		font-size: 1.5rem;
		font-weight: 700;
		text-decoration: none;
	}

	.menu {
		padding: 0.25rem 0.75rem;
		border: 2px solid var(--color-malt);
		border-radius: 0.25rem;
		background: none;
		color: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	.menu[aria-expanded='true'] {
		border-color: var(--color-amber);
		color: var(--color-amber);
	}

	/* Phone width: the links stack under the name, shown only while the menu is open. */
	ul {
		display: none;
		flex-basis: 100%;
		flex-direction: column;
		margin: 0.5rem 0 0;
		padding: 0;
		list-style: none;
	}

	ul.open {
		display: flex;
	}

	ul a {
		display: block;
		padding: 0.5rem 0;
		color: inherit;
		font-weight: 600;
		text-decoration: none;
	}

	ul a:hover {
		color: var(--color-amber);
	}

	ul a[aria-current='page'] {
		color: var(--color-amber);
		text-decoration: underline;
		text-decoration-thickness: 0.15em;
		text-underline-offset: 0.35em;
	}

	/* Wider than a phone: the links sit in a row beside the name, and there's no menu. */
	@media (width >= 40rem) {
		.menu {
			display: none;
		}

		ul {
			display: flex;
			flex-basis: auto;
			flex-direction: row;
			gap: 1.5rem;
			margin: 0;
		}

		ul a {
			padding: 0;
		}
	}
</style>
