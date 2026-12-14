<svelte:head>
	<title>Admin | Ohio Breweries</title>
</svelte:head>

<!-- A placeholder until managing breweries (OBW-5) and blog posts (OBW-6) arrive. -->
<h1>Admin</h1>
<p>You're signed in. Managing breweries and blog posts is coming soon.</p>
<!-- Ends every sign-in to admin, in every browser, and goes back to the public site. -->
<form method="POST" action="/admin/logout">
	<button>Sign out</button>
</form>

<style>
	button {
		padding: 0.5rem 1.25rem;
		border: 2px solid var(--color-stout);
		border-radius: 0.25rem;
		background: none;
		color: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	button:hover {
		border-color: var(--color-copper);
		color: var(--color-copper);
	}
</style>
