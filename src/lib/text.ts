/**
 * Wraps dialogue text into pixel-measured lines for the Cutscene canvas panel.
 * Respects manual newlines and hard-breaks overly long tokens if needed.
 */
export function wrapText(
	text: string,
	maxWidth: number,
	measureWidth: (candidate: string) => number,
	maxLines = 3
): string[] {
	const cleaned = text.replace(/\r\n/g, '\n').trim();
	if (!cleaned) return [];

	const paragraphs = cleaned.split('\n');
	const lines: string[] = [];

	for (const paragraph of paragraphs) {
		const words = paragraph.trim().split(/\s+/).filter(Boolean);
		if (words.length === 0) continue;

		let current = '';

		for (const word of words) {
			const candidate = current ? `${current} ${word}` : word;
			if (measureWidth(candidate) <= maxWidth) {
				current = candidate;
				continue;
			}

			if (current) {
				lines.push(current);
				if (lines.length >= maxLines) return lines;
				current = '';
			}

			if (measureWidth(word) <= maxWidth) {
				current = word;
			} else {
				// Hard-wrap a single long word that exceeds maxWidth
				let chunk = '';
				for (const char of word) {
					if (measureWidth(chunk + char) <= maxWidth) {
						chunk += char;
					} else {
						if (chunk) {
							lines.push(chunk);
							if (lines.length >= maxLines) return lines;
						}
						chunk = char;
					}
				}
				current = chunk;
			}
		}

		if (current && lines.length < maxLines) {
			lines.push(current);
		}
		if (lines.length >= maxLines) return lines;
	}

	return lines;
}
