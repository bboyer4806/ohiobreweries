// The images the owner uploads in admin: a brewery's (BreweryForm.svelte) and a blog post's cover
// (PostForm.svelte). The browser shrinks each before sending it.

// The browser sends an image as a JPEG at most this many pixels on its longest side, at this
// quality: under 300 KB for a detailed photo. That's well under the 512 KB a request can be on the
// server (adapter-node's BODY_SIZE_LIMIT), and quick to load on the site's pages.
export const IMAGE_SIZE = 1000;
const IMAGE_QUALITY = 0.8;

/** The image as a JPEG of at most IMAGE_SIZE pixels on its longest side, on white */
export async function shrink(file: File): Promise<File> {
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
