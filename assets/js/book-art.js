/* Tekenwerk op canvas voor het boek in 3D (book3d.js): de rug en de titelpagina. */

const SERIF = '"IM FELL English", Georgia, serif';
const CAPS  = '"IM FELL English SC", "IM FELL English", Georgia, serif';

const PAPER  = '#F8F5EE';
const INK    = '#060B11';
const ACCENT = '#B41E1D';

export function sheet(w, h) {
	const element  = document.createElement('canvas');
	element.width  = Math.round(w);
	element.height = Math.round(h);

	return element;
}

export function loadImage(url) {
	return url ? new Promise((resolve, reject) => {
		const img   = new Image();
		img.onload  = () => resolve(img);
		img.onerror = reject;
		img.src     = url;
	}) : Promise.resolve(null);
}

/* Canvas wacht niet zelf op webfonts. Na een paar seconden tekenen we met wat er is. */
export async function fontsReady() {
	await Promise.race([
		Promise.all([`40px ${SERIF}`, `italic 40px ${SERIF}`, `40px ${CAPS}`].map(font => document.fonts.load(font).catch(() => []))),
		new Promise(resolve => setTimeout(resolve, 2500)),
	]);
}

function wrapLines(ctx, text, maxWidth) {
	const lines = [];
	let line = '';

	for (const word of text.split(/\s+/)) {
		const attempt = line ? `${line} ${word}` : word;
		if (line && ctx.measureText(attempt).width > maxWidth) {
			lines.push(line);
			line = word;
		} else {
			line = attempt;
		}
	}
	lines.push(line);

	return lines;
}

/* Zo groot als past: hoogstens `maxLines` regels en geen woord breder dan het vlak. */
function fitText(ctx, text, maxWidth, start, font, maxLines = 4, min = 28) {
	let size = start;

	for (;;) {
		ctx.font = font(size);
		const lines = wrapLines(ctx, text, maxWidth);
		if (size <= min || (lines.length <= maxLines && lines.every(line => ctx.measureText(line).width <= maxWidth))) {
			return { size, lines };
		}
		size -= 4;
	}
}

/* Gemiddelde kleur van een strook van een beeld (`from` en `width` als deel van de breedte). */
function average(image, from, width) {
	const dot = sheet(1, 1).getContext('2d', { willReadFrequently: true });
	dot.imageSmoothingQuality = 'high';
	dot.drawImage(image, image.width * from, 0, image.width * width, image.height, 0, 0, 1, 1);

	return [...dot.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}

/* De rug op de maat van dit boek (`ratio` is dikte gedeeld door hoogte). Met een foto van de rug is
   dat de rug; anders een egale rug in de kleur waar de omslag om de vouw gaat, met titel en schrijver
   in de inkt die het best afsteekt. Geeft ook de kleur voor de randen van het karton. */
export function spineArt({ front, back, spine }, book, ratio, h = 1536) {
	const w       = Math.max(72, Math.round(h * ratio));
	const element = sheet(w, h);
	const ctx     = element.getContext('2d');

	let color;
	if (spine) {
		color = average(spine, 0, 1);
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(spine, 0, 0, w, h);
	} else {
		/* Rechts op de rug zit de voorkant, links de achterkant. */
		const edges = [average(front, 0, 0.04)];
		if (back) {
			edges.push(average(back, 0.96, 0.04));
		}
		color = [0, 1, 2].map(channel => Math.round(edges.reduce((sum, edge) => sum + edge[channel], 0) / edges.length));

		ctx.fillStyle = `rgb(${color.join(', ')})`;
		ctx.fillRect(0, 0, w, h);

		const light = (0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]) / 255 > 0.55;
		spineText(ctx, w, h, book, light ? INK : PAPER);
	}

	/* De ronding van de rug: iets donkerder naar de vouwen. */
	const shade = ctx.createLinearGradient(0, 0, w, 0);
	shade.addColorStop(0, 'rgba(0, 0, 0, .12)');
	shade.addColorStop(0.25, 'rgba(0, 0, 0, 0)');
	shade.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
	shade.addColorStop(1, 'rgba(0, 0, 0, .12)');
	ctx.fillStyle = shade;
	ctx.fillRect(0, 0, w, h);

	return { canvas: element, color: `rgb(${color.join(', ')})` };
}

function spineText(ctx, w, h, book, ink) {
	ctx.save();
	ctx.translate(w / 2, 0);
	ctx.rotate(Math.PI / 2);
	ctx.fillStyle    = ink;
	ctx.textBaseline = 'middle';
	ctx.textAlign    = 'left';

	let size = Math.min(w * 0.6, h * 0.06);
	ctx.font = `${size}px ${SERIF}`;
	while (ctx.measureText(book.title).width > h * 0.5 && size > h * 0.018) {
		size -= 2;
		ctx.font = `${size}px ${SERIF}`;
	}
	ctx.fillText(book.title, h * 0.07, size * 0.06);

	ctx.font      = `${Math.max(h * 0.018, size * 0.6)}px ${CAPS}`;
	ctx.textAlign = 'right';
	ctx.fillText(book.writers.join(' & ').toLowerCase(), h * 0.93, 2, h * 0.3);
	ctx.restore();
}

/* Een kant van de omslag met de groef waar het karton langs de rug scharniert, zoals bij het CSS-boek:
   schaduw en licht in `color`, dezelfde groef als reliëf in `bump`. `source` is een beeld of een
   kleur; bij de achterkant (`mirror`) zit de rug rechts. */
export function coverArt(source, ratio, mirror = false, w = 1024) {
	const h     = Math.round(w * ratio);
	const color = sheet(w, h);
	const bump  = sheet(w, 4);

	const groove = (ctx, height, stops) => {
		const fill = mirror ? ctx.createLinearGradient(w, 0, 0, 0) : ctx.createLinearGradient(0, 0, w, 0);
		stops.forEach(([at, value]) => fill.addColorStop(at, value));
		ctx.fillStyle = fill;
		ctx.fillRect(0, 0, w, height);
	};

	let ctx = color.getContext('2d');
	if (typeof source === 'string') {
		ctx.fillStyle = source;
		ctx.fillRect(0, 0, w, h);
	} else {
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(source, 0, 0, w, h);
	}
	ctx.globalCompositeOperation = 'hard-light';
	groove(ctx, h, [
		[0, 'rgba(0, 0, 0, .26)'], [0.022, 'rgba(255, 255, 255, .2)'], [0.04, 'rgba(0, 0, 0, .3)'],
		[0.06, 'rgba(255, 255, 255, .12)'], [0.09, 'rgba(255, 255, 255, 0)'],
	]);

	ctx = bump.getContext('2d');
	groove(ctx, 4, [[0, '#bbb'], [0.022, '#fff'], [0.04, '#555'], [0.062, '#fff'], [1, '#fff']]);

	return { color, bump };
}

/* De titelpagina: schrijver, titel, ondertitel en jaar, gecentreerd zoals in een oud boek. */
export function titlePage(book, paper, ratio, w = 1024) {
	const h       = Math.round(w * ratio);
	const element = sheet(w, h);
	const ctx     = element.getContext('2d');

	ctx.fillStyle = PAPER;
	ctx.fillRect(0, 0, w, h);
	if (paper) {
		ctx.globalCompositeOperation = 'multiply';
		ctx.drawImage(paper, 0, 0, w, h);
		ctx.globalCompositeOperation = 'source-over';
	}

	ctx.textAlign    = 'center';
	ctx.textBaseline = 'alphabetic';

	ctx.fillStyle = ACCENT;
	ctx.font      = `48px ${CAPS}`;
	ctx.fillText(book.writers.join(' & ').toLowerCase(), w / 2, h * 0.17, w * 0.76);

	ctx.fillStyle = INK;
	const title = fitText(ctx, book.title, w * 0.76, 128, size => `${size}px ${SERIF}`, 4, 48);
	let y = h * 0.36;
	for (const line of title.lines) {
		ctx.fillText(line, w / 2, y);
		y += title.size * 1.08;
	}

	if (book.subtitle) {
		ctx.font = `italic 50px ${SERIF}`;
		for (const line of wrapLines(ctx, book.subtitle, w * 0.7).slice(0, 3)) {
			ctx.fillText(line, w / 2, y);
			y += 62;
		}
	}

	ctx.strokeStyle = ACCENT;
	ctx.lineWidth   = 3;
	ctx.setLineDash([12, 9]);
	ctx.beginPath();
	ctx.moveTo(w * 0.36, h * 0.84);
	ctx.lineTo(w * 0.64, h * 0.84);
	ctx.stroke();

	ctx.font = `46px ${SERIF}`;
	ctx.fillText(book.year, w / 2, h * 0.89);

	return element;
}
