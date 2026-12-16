<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { IMAGE_SIZE, shrink } from '#lib/images.ts';
	import { coverUrl, statusNames, type PostFormValues } from '#lib/posts.ts';

	interface Props {
		/** What the form's fields hold */
		values: PostFormValues;
		/** Why the server couldn't save the form, if it couldn't */
		error?: string;
		/** Whether the server just saved the form */
		saved?: boolean;
		/** The post as it's saved, for its cover image. A new one has none yet. */
		post?: { id: number; cover_hash: string | null };
		/** The submit button's text */
		submit: string;
	}

	let { values, error, saved = false, post, submit }: Props = $props();

	let coverInput: HTMLInputElement;
	let coverError = $state<string>();
	let sending = $state(false);

	const send: SubmitFunction = async ({ formData, cancel }) => {
		sending = true;
		coverError = undefined;
		const cover = formData.get('cover');
		if (cover instanceof File && cover.size > 0) {
			try {
				formData.set('cover', await shrink(cover));
			} catch {
				coverError = "This browser can't read that image. Choose a JPEG, PNG or WebP image.";
				sending = false;
				cancel();
				return;
			}
		}
		return async ({ result, update }) => {
			// Not reset: Svelte removes the fields' default values once the page starts, so a reset
			// would empty them. The cover image is saved, so its field is emptied.
			await update({ reset: false });
			if (result.type === 'success') coverInput.value = '';
			sending = false;
		};
	};
</script>

<form method="POST" enctype="multipart/form-data" use:enhance={send}>
	<label class="field">
		Title
		<input name="title" value={values.title} required />
	</label>
	<label class="field">
		Body
		<textarea name="body" rows="16" value={values.body}></textarea>
	</label>
	<p class="hint">
		Written in <a href="https://commonmark.org/help/">Markdown</a>, such as
		<code>## A heading</code>, <code>**bold**</code> and <code>[a link](https://…)</code>, with a
		blank line between paragraphs.
	</p>

	<fieldset>
		<legend>Cover image</legend>
		{#if post?.cover_hash}
			<img src={coverUrl(post.id, post.cover_hash)} alt="Current cover" />
			<label class="check">
				<input name="remove_cover" type="checkbox" />
				Remove the cover image
			</label>
		{/if}
		<label class="field">
			{post?.cover_hash ? 'Upload a new cover image' : 'Upload a cover image'}
			<input name="cover" type="file" accept="image/*" bind:this={coverInput} />
		</label>
		<p class="hint">It's sent as a JPEG of at most {IMAGE_SIZE} pixels on its longest side.</p>
	</fieldset>

	<fieldset>
		<legend>Publishing</legend>
		<label class="field">
			Status
			<!-- The select's value, rather than each option's selected, which the browser can let move
				the selection when a save fails. -->
			<select name="status" value={values.status}>
				{#each Object.entries(statusNames) as [status, name] (status)}
					<option value={status}>{name}</option>
				{/each}
			</select>
		</label>
		<label class="field">
			Publish date
			<input name="published_on" type="date" value={values.published_on} />
		</label>
		<p class="hint">
			A draft is only here in admin. Publishing puts the post on the blog, under its publish date,
			or today's if it has none.
		</p>
	</fieldset>

	{#if coverError ?? error}
		<p class="error" role="alert">{coverError ?? error}</p>
	{:else if saved}
		<p role="status">Saved.</p>
	{/if}
	<button disabled={sending}>{submit}</button>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		max-width: 40rem;
	}

	fieldset {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		margin: 0;
		padding: 0.75rem 1rem 1rem;
		border: 1px solid var(--color-malt);
		border-radius: 0.25rem;
	}

	legend {
		padding: 0 0.25rem;
		font-family: var(--font-display);
		font-weight: 700;
	}

	.field {
		display: flex;
		flex-direction: column;
		font-weight: 600;
	}

	.field input,
	select,
	textarea {
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--color-stout);
		border-radius: 0.25rem;
		background: white;
		font-weight: normal;
	}

	input[type='file'] {
		padding: 0;
		border: none;
		background: none;
	}

	.check {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}

	.hint,
	fieldset p {
		margin: 0;
		font-size: 1rem;
	}

	img {
		max-width: 20rem;
		height: auto;
		border-radius: 0.25rem;
	}

	.error {
		margin: 0;
		padding: 0.5rem 1rem;
		border-left: 0.25rem solid var(--color-copper);
		background: var(--color-malt);
	}

	[role='status'] {
		margin: 0;
		font-weight: 600;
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
