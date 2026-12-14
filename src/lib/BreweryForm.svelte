<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import {
		FIRST_YEAR_OPENED,
		imageUrl,
		statusNames,
		type BreweryFormValues
	} from '#lib/breweries.ts';

	interface Props {
		/** What the form's fields hold */
		values: BreweryFormValues;
		/** Why the server couldn't save the form, if it couldn't */
		error?: string;
		/** Whether the server just saved the form */
		saved?: boolean;
		/** The brewery as it's saved, for its county, region and image. A new one has none yet. */
		brewery?: {
			id: number;
			name: string;
			county: string | null;
			region: string | null;
			image_hash: string | null;
		};
		/** The submit button's text */
		submit: string;
	}

	let { values, error, saved = false, brewery, submit }: Props = $props();

	// The browser sends a new image as a JPEG at most this many pixels on its longest side, at this
	// quality: under 300 KB for a detailed photo. That's well under the 512 KB a request can be on
	// the server (adapter-node's BODY_SIZE_LIMIT), and quick to load on the map card and the list.
	const IMAGE_SIZE = 1000;
	const IMAGE_QUALITY = 0.8;

	let imageInput: HTMLInputElement;
	let imageError = $state<string>();
	let sending = $state(false);

	const send: SubmitFunction = async ({ formData, cancel }) => {
		sending = true;
		imageError = undefined;
		const image = formData.get('image');
		if (image instanceof File && image.size > 0) {
			try {
				formData.set('image', await shrink(image));
			} catch {
				imageError = "This browser can't read that image. Choose a JPEG, PNG or WebP image.";
				sending = false;
				cancel();
				return;
			}
		}
		return async ({ result, update }) => {
			// Not reset: Svelte removes the fields' default values once the page starts, so a reset
			// would empty them. The image is saved, so its field is emptied.
			await update({ reset: false });
			if (result.type === 'success') imageInput.value = '';
			sending = false;
		};
	};

	/** The image as a JPEG of at most IMAGE_SIZE pixels on its longest side, on white */
	async function shrink(file: File): Promise<File> {
		const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
		const scale = Math.min(1, IMAGE_SIZE / Math.max(bitmap.width, bitmap.height));
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(bitmap.width * scale);
		canvas.height = Math.round(bitmap.height * scale);
		const context = canvas.getContext('2d');
		if (!context) throw new Error('The browser has no 2D canvas');
		// A JPEG can't be transparent, so a transparent image, such as a logo, goes on white.
		context.fillStyle = 'white';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.imageSmoothingQuality = 'high';
		context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		bitmap.close();
		const jpeg = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, 'image/jpeg', IMAGE_QUALITY)
		);
		if (!jpeg) throw new Error("The browser couldn't make a JPEG");
		return new File([jpeg], 'image.jpg', { type: 'image/jpeg' });
	}
</script>

<form method="POST" enctype="multipart/form-data" use:enhance={send}>
	<label class="field">
		Name
		<input name="name" value={values.name} required />
	</label>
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

	<fieldset>
		<legend>Location</legend>
		<label class="field">
			Street address
			<input name="street" value={values.street} />
		</label>
		<label class="field">
			City
			<input name="city" value={values.city} required />
		</label>
		<div class="position">
			<label class="field">
				Latitude
				<input name="latitude" inputmode="decimal" value={values.latitude} />
			</label>
			<label class="field">
				Longitude
				<input name="longitude" inputmode="decimal" value={values.longitude} />
			</label>
		</div>
		<p class="hint">
			The pin goes to the street address, which the Census geocoder finds, when you add a brewery,
			change its address or clear its map position. If the geocoder can't find the address, or puts
			the pin in the wrong place, enter the map position yourself: right-clicking a place in Google
			Maps shows its latitude and longitude.
		</p>
		{#if brewery?.county}
			<p>{brewery.county} County, in {brewery.region} Ohio</p>
		{/if}
	</fieldset>

	<fieldset>
		<legend>Details</legend>
		<label class="field">
			Website
			<input name="website" type="url" placeholder="https://" value={values.website} />
		</label>
		<label class="field">
			Phone
			<input name="phone" type="tel" value={values.phone} />
		</label>
		<label class="field">
			Year opened
			<input
				name="year_opened"
				type="number"
				min={FIRST_YEAR_OPENED}
				max={new Date().getFullYear()}
				value={values.year_opened}
			/>
		</label>
		<label class="check">
			<input name="has_food" type="checkbox" checked={values.has_food} />
			Has food
		</label>
		<label class="check">
			<input name="dog_friendly" type="checkbox" checked={values.dog_friendly} />
			Dog friendly
		</label>
		<label class="check">
			<input name="kid_friendly" type="checkbox" checked={values.kid_friendly} />
			Kid friendly
		</label>
		<label class="field">
			Short description
			<textarea name="description" rows="3" value={values.description}></textarea>
		</label>
	</fieldset>

	<fieldset>
		<legend>Image</legend>
		{#if brewery?.image_hash}
			<img src={imageUrl(brewery.id, brewery.image_hash)} alt={brewery.name} />
			<label class="check">
				<input name="remove_image" type="checkbox" />
				Remove the image
			</label>
		{/if}
		<label class="field">
			{brewery?.image_hash ? 'Upload a new image' : 'Upload an image'}
			<input name="image" type="file" accept="image/*" bind:this={imageInput} />
		</label>
		<p class="hint">It's sent as a JPEG of at most {IMAGE_SIZE} pixels on its longest side.</p>
	</fieldset>

	{#if imageError ?? error}
		<p class="error" role="alert">{imageError ?? error}</p>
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

	.position {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
	}

	.position .field {
		flex: 1 1 10rem;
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
