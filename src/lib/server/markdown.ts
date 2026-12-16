import MarkdownIt from 'markdown-it';

// Blog posts are written in Markdown (AGENTS.md, "Writing blog posts"). markdown-it's defaults show
// HTML written in a post as text, and make links only of addresses that can't run code, so a
// post's HTML is only what its Markdown makes.
const markdown = new MarkdownIt();

/** A post's body, written in Markdown, as HTML */
export function renderMarkdown(text: string): string {
	return markdown.render(text);
}
