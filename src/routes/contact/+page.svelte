<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { notSendingYet } from '#lib/contact.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	// What the form's fields hold: empty, or what was entered if the server couldn't send it.
	const values = $derived(form?.values ?? { name: '', email: '', message: '' });
	let sending = $state(false);

	// The button waits for the server's answer, so a second click doesn't send the message twice.
	const send: SubmitFunction = () => {
		sending = true;
		return async ({ update }) => {
			await update();
			sending = false;
		};
	};
</script>

<svelte:head>
	<title>Contact | Ohio Breweries</title>
</svelte:head>

<h1>Contact</h1>
<p>Send the site's owner a message: a question, a correction, or news from your brewery.</p>
<!-- The server says so again, in place of a thank-you, when a message passes the checks. -->
<p class="note">{notSendingYet}</p>

<!-- The browser checks the fields before it sends the form: each is required, and the email must
	be a whole address. The server checks them again (contact-form.ts). -->
<form method="POST" use:enhance={send}>
	<label class="field">
		Name
		<input name="name" autocomplete="name" value={values.name} required />
	</label>
	<label class="field">
		Email
		<input name="email" type="email" autocomplete="email" value={values.email} required />
	</label>
	<label class="field">
		Message
		<textarea name="message" rows="8" value={values.message} required></textarea>
	</label>
	{#if form?.error}
		<p class="error" role="alert">{form.error}</p>
	{/if}
	<button disabled={sending}>Send message</button>
</form>

<style>
	form,
	.note {
		max-width: 40rem;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		font-weight: 600;
	}

	input,
	textarea {
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--color-stout);
		border-radius: 0.25rem;
		background: white;
		font-weight: normal;
	}

	/* A field the browser found missing or badly formed, once the visitor has tried to send the
		form, or has changed the field and left it. */
	input:user-invalid,
	textarea:user-invalid {
		border-color: var(--color-copper);
		box-shadow: 0 0 0 1px var(--color-copper);
	}

	.note,
	.error {
		padding: 0.5rem 1rem;
		border-left: 0.25rem solid var(--color-copper);
		background: var(--color-malt);
	}

	.error {
		margin: 0;
	}

	button {
		align-self: flex-start;
		padding: 0.5rem 1.25rem;
		border: none;
		border-radius: 0.25rem;
		background: var(--color-stout);
		color: var(--color-foam);
		font-weight: 600;
		cursor: pointer;
	}

	button:hover {
		color: var(--color-amber);
	}

	button:disabled {
		opacity: 0.6;
		cursor: wait;
	}
</style>
