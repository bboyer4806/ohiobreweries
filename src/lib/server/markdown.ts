import MarkdownIt, { type Token } from 'markdown-it';

// Blog posts are written in Markdown (AGENTS.md, "Writing blog posts"). markdown-it's defaults show
// HTML written in a post as text, and make links only of addresses that can't run code, so a
// post's HTML is only what its Markdown makes.
const markdown = new MarkdownIt();

/** A post's body, written in Markdown, as HTML */
export function renderMarkdown(text: string): string {
	return markdown.render(text);
}

/** The most characters a post's excerpt has, before its ellipsis: a few lines in the blog's list */
const EXCERPT_LENGTH = 160;

/**
 * The start of a post's body, written in Markdown, as plain text, for the blog's list: the words of
 * its paragraphs, up to the last whole word that fits in EXCERPT_LENGTH characters, and an
 * ellipsis if there's more. Headings, code blocks and images aren't paragraphs, so they're left
 * out.
 */
export function excerpt(text: string): string {
	const tokens = markdown.parse(text, {});
	const words = tokens
		.filter(
			(token, index) => token.type === 'inline' && tokens[index - 1]?.type === 'paragraph_open'
		)
		.map((paragraph) => plainText(paragraph.children ?? []))
		.join(' ')
		.replace(/\s+/g, ' ')
		.trim();
	if (words.length <= EXCERPT_LENGTH) return words;
	// The character after the cut too, in case it's the space that ends the last word.
	const cut = words.slice(0, EXCERPT_LENGTH + 1);
	const lastSpace = cut.lastIndexOf(' ');
	const start = cut.slice(0, lastSpace > 0 ? lastSpace : EXCERPT_LENGTH);
	return `${start.replace(/[\s,.;:]+$/, '')}…`;
}

/** A paragraph's text without its Markdown: with no images, and spaces for its line breaks */
function plainText(tokens: Token[]): string {
	return tokens
		.map((token) => {
			if (token.type === 'text' || token.type === 'code_inline') return token.content;
			if (token.type === 'softbreak' || token.type === 'hardbreak') return ' ';
			return '';
		})
		.join('');
}
