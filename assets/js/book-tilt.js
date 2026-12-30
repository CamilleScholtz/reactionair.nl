/* Een CSS-boek (layouts/partials/shop/products/book.html) kantelt mee met de muis, met het licht dat
   meebeweegt. Alleen met een echte muis en zonder voorkeur voor minder beweging; daarbuiten blijft
   het boek in zijn rusthouding. */
export function initTilt() {
	const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
	if (!fine.matches || calm.matches) {
		return;
	}

	let frame = 0;

	document.addEventListener('pointermove', (event) => {
		const host = event.target.closest?.('.book-container');
		const book = host?.querySelector('.book3d');
		if (!book) {
			return;
		}

		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			const box = host.getBoundingClientRect();
			const x   = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1) - 0.5;
			const y   = Math.min(Math.max((event.clientY - box.top) / box.height, 0), 1) - 0.5;

			book.classList.add('is-tilting');
			book.style.setProperty('--ry', `${(-18 + x * 34).toFixed(1)}deg`);
			book.style.setProperty('--rx', `${(4 - y * 16).toFixed(1)}deg`);
			book.style.setProperty('--lx', `${(50 - x * 90).toFixed(0)}%`);
			book.style.setProperty('--ly', `${(40 - y * 80).toFixed(0)}%`);
		});
	}, { passive: true });

	/* Bij het verlaten veert het boek terug naar de rusthouding uit de CSS. */
	document.addEventListener('pointerout', (event) => {
		const host = event.target.closest?.('.book-container');
		if (!host || host.contains(event.relatedTarget)) {
			return;
		}

		cancelAnimationFrame(frame);

		const book = host.querySelector('.book3d');
		if (!book) {
			return;
		}

		book.classList.remove('is-tilting');
		for (const property of ['--ry', '--rx', '--lx', '--ly']) {
			book.style.removeProperty(property);
		}
	});
}
