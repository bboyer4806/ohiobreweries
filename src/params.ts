import { defineParams } from '@sveltejs/kit/params';

// What a route's [name=matcher] parameters match
// (https://svelte.dev/docs/kit/advanced-routing#Matching).
export const params = defineParams({
	// A row's id, such as a brewery's, as a number: a positive integer that fits the column.
	id: (param) => (/^[1-9]\d{0,8}$/.test(param) ? Number(param) : undefined)
});
