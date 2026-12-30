/* Het boek op de productpagina in echt 3D (three.js): draaien door te slepen, openslaan met een klik
   of de knop. Lukt WebGL niet, dan blijft het CSS-boek staan.
   De gegevens komen uit data-book3d (layouts/partials/shop/products/book-data.html). */

import {
	BoxGeometry, CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, MathUtils, Mesh,
	MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
	PMREMGenerator, Scene, ShadowMaterial, SRGBColorSpace, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { fontsReady, loadImage, spineArt, titlePage } from './book-art.js';

const root = document.querySelector('[data-book3d]');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (root && !navigator.connection?.saveData) {
	start(root).catch(error => console.warn('3D-boek niet beschikbaar:', error));
}

async function start(root) {
	const data     = JSON.parse(root.dataset.book3d);
	const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.outputColorSpace  = SRGBColorSpace;
	renderer.toneMapping       = NeutralToneMapping;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type    = PCFShadowMap;

	const [images] = await Promise.all([loadImages(data), fontsReady()]);

	const scene = new Scene();
	scene.environment          = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
	scene.environmentIntensity = 0.6;
	scene.add(new HemisphereLight(0xffffff, 0xb36500, 0.5));

	const sun = new DirectionalLight(0xfff6ea, 2.1);
	sun.position.set(-2.2, 3.2, 4.5);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	sun.shadow.radius = 6;
	Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 12 });
	scene.add(sun);

	const book = buildBook(data, images, renderer);
	scene.add(book.group);

	/* De "wand": alleen de schaduw, het vel van de site is gewoon CSS achter het canvas. */
	const wall = new Mesh(new PlaneGeometry(12, 12), new ShadowMaterial({ opacity: 0.16, color: 0x5a3300 }));
	wall.position.z    = -book.depth / 2 - 0.22;
	wall.receiveShadow = true;
	scene.add(wall);

	const camera = new PerspectiveCamera(26, 1, 0.1, 50);
	camera.position.set(0.35, 0.25, 5);
	camera.lookAt(0, 0, 0);

	const canvas = renderer.domElement;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', `${data.title} in 3D; sleep om te draaien`);
	root.append(canvas);

	const button = document.createElement('button');
	button.type        = 'button';
	button.className   = 'book3d-open';
	button.textContent = 'Sla open';
	root.append(button);

	/* De afstand waarop het boek past: dicht zo groot mogelijk, open met beide helften in beeld. */
	const distance = { closed: 5, open: 5 };

	function resize() {
		const { clientWidth: width, clientHeight: height } = canvas;
		if (!width || !height) {
			return;
		}

		renderer.setSize(width, height, false);
		camera.aspect = width / height;

		const view = 2 * Math.tan(MathUtils.degToRad(camera.fov / 2));
		distance.closed = Math.max((book.height + 0.7) / view, 1.7 / camera.aspect / view);
		distance.open   = Math.max((book.height + 0.7) / view, 2.35 / camera.aspect / view);

		/* Iets omhoog, zodat onder het boek plaats is voor de schaduw en de knop. */
		camera.setViewOffset(width, height, 0, height * 0.05, width, height);
		wake();
	}

	/* Stand: draaiing door slepen (yaw/pitch) en openheid van de voorkant, met veren naar het doel. */
	const rest   = { yaw: -0.5, pitch: 0.12 };
	const state  = { yaw: rest.yaw + 0.9, pitch: rest.pitch, open: 0 };
	const target = { ...rest, open: 0 };

	let dragging  = null;
	let lastInput = performance.now();
	let running   = false;
	let visible   = true;

	canvas.addEventListener('pointerdown', (event) => {
		dragging = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw: target.yaw, pitch: target.pitch, moved: false };
		canvas.setPointerCapture(event.pointerId);
	});

	canvas.addEventListener('pointermove', (event) => {
		if (!dragging || event.pointerId !== dragging.id) {
			return;
		}

		const dx = event.clientX - dragging.x;
		const dy = event.clientY - dragging.y;
		if (Math.hypot(dx, dy) > 4) {
			dragging.moved = true;
		}

		target.yaw   = dragging.yaw + dx * 0.012;
		target.pitch = MathUtils.clamp(dragging.pitch + dy * 0.008, -0.6, 0.6);
		lastInput    = performance.now();
		wake();
	});

	const release = (event) => {
		if (!dragging || event.pointerId !== dragging.id) {
			return;
		}

		if (!dragging.moved && event.type === 'pointerup') {
			toggle();
		}
		dragging = null;
	};
	canvas.addEventListener('pointerup', release);
	canvas.addEventListener('pointercancel', release);
	button.addEventListener('click', toggle);

	function toggle() {
		target.open = target.open ? 0 : 1;

		/* Open recht ervoor, zodat de titelpagina leesbaar is; dicht terug naar de rusthouding. */
		const turns  = Math.round(target.yaw / (Math.PI * 2)) * Math.PI * 2;
		target.yaw   = turns + (target.open ? -0.12 : rest.yaw);
		target.pitch = target.open ? 0.08 : rest.pitch;

		button.textContent = target.open ? 'Sla dicht' : 'Sla open';
		lastInput = performance.now();
		wake();
	}

	function frame(now) {
		const idle = !dragging && !target.open && !calm && now - lastInput > 2500;
		const sway = idle ? Math.sin(now / 2400) * 0.12 : 0;
		const nod  = idle ? Math.sin(now / 3100) * 0.03 : 0;
		const ease = calm ? 1 : 0.09;

		state.yaw   += (target.yaw + sway - state.yaw) * ease;
		state.pitch += (target.pitch + nod - state.pitch) * ease;
		state.open  += (target.open - state.open) * (calm ? 1 : 0.07);

		book.group.rotation.set(state.pitch, state.yaw, 0);
		book.setOpen(state.open);
		camera.position.setLength(MathUtils.lerp(distance.closed, distance.open, state.open));
		renderer.render(scene, camera);

		const settled = Math.abs(target.yaw - state.yaw) < 1e-4
			&& Math.abs(target.open - state.open) < 1e-4
			&& Math.abs(target.pitch - state.pitch) < 1e-4;

		/* Zonder voorkeur voor minder beweging blijft een dicht boek doorlopen: het gaat zo wiegen. */
		running = visible && (!settled || dragging !== null || (!calm && !target.open));
		if (running) {
			requestAnimationFrame(frame);
		}
	}

	function wake() {
		if (!running && visible) {
			running = true;
			requestAnimationFrame(frame);
		}
	}

	new ResizeObserver(resize).observe(canvas);
	new IntersectionObserver(([entry]) => {
		visible = entry.isIntersecting;
		wake();
	}).observe(root);

	resize();
	root.classList.add('is-3d');
}

async function loadImages(data) {
	const [front, back, spine, pages, paper] = await Promise.all([
		loadImage(data.front),
		loadImage(data.back).catch(() => null),
		loadImage(data.spine).catch(() => null),
		loadImage(data.textures.pages),
		loadImage(data.textures.paper),
	]);

	return { front, back, spine, pages, paper };
}

/* Een paperback met de omslag van het boek, in de verhouding van die omslag (breedte is 1). */
function buildBook(data, images, renderer) {
	const W        = 1;
	const H        = images.front.height / images.front.width;
	const D        = Math.max(0.07, Math.min(0.26, (data.pages || 240) / 2100)) + 0.012;
	const board    = 0.005;
	const overhang = 0.004;

	const anisotropy = renderer.capabilities.getMaxAnisotropy();
	const texture    = (source) => {
		const map = new CanvasTexture(source);
		map.colorSpace = SRGBColorSpace;
		map.anisotropy = anisotropy;

		return map;
	};

	const spine = spineArt(images, data, D / H);
	const color = new Color(spine.color);

	const edge          = new MeshStandardMaterial({ color: color.clone().multiplyScalar(0.8), roughness: 0.55 });
	const frontMaterial = new MeshStandardMaterial({ map: texture(images.front), roughness: 0.38 });
	const spineMaterial = new MeshStandardMaterial({ map: texture(spine.canvas), roughness: 0.45 });
	const backMaterial  = images.back
		? new MeshStandardMaterial({ map: texture(images.back), roughness: 0.42 })
		: new MeshStandardMaterial({ color, roughness: 0.42 });
	const endpaper      = new MeshStandardMaterial({ color: 0xf3ecdc, map: texture(images.paper), roughness: 0.95 });

	/* Papier: opzij de bladrand, boven en onder dezelfde rand een kwartslag gedraaid. */
	const topTexture = texture(images.pages);
	topTexture.center.set(0.5, 0.5);
	topTexture.rotation = Math.PI / 2;

	const side  = new MeshStandardMaterial({ color: 0xf6efdf, map: texture(images.pages), roughness: 1 });
	const top   = new MeshStandardMaterial({ color: 0xf6efdf, map: topTexture, roughness: 1 });
	const title = new MeshStandardMaterial({ map: texture(titlePage(data, images.paper, H)), roughness: 0.95 });

	const box = (w, h, d, materials) => {
		const mesh = new Mesh(new BoxGeometry(w, h, d), materials);
		mesh.castShadow    = true;
		mesh.receiveShadow = true;

		return mesh;
	};

	const group = new Group();

	/* De vlakken van BoxGeometry: +x, -x, +y, -y, +z, -z. */
	const blockWidth = W - board - overhang;
	const block      = box(blockWidth, H - overhang * 2, D - board * 2, [side, edge, top, top, title, endpaper]);
	block.position.x = -W / 2 + board + blockWidth / 2;
	group.add(block);

	const spineBoard = box(board, H, D, [edge, spineMaterial, edge, edge, edge, edge]);
	spineBoard.position.x = -W / 2 + board / 2;
	group.add(spineBoard);

	const backBoard = box(W, H, board, [edge, edge, edge, edge, endpaper, backMaterial]);
	backBoard.position.z = -D / 2 + board / 2;
	group.add(backBoard);

	/* De voorkant scharniert langs de rug. */
	const hinge = new Group();
	hinge.position.set(-W / 2, 0, D / 2 - board / 2);
	const frontBoard = box(W, H, board, [edge, edge, edge, edge, frontMaterial, endpaper]);
	frontBoard.position.x = W / 2;
	hinge.add(frontBoard);
	group.add(hinge);

	const outer = new Group();
	outer.add(group);

	return {
		group:  outer,
		depth:  D,
		height: H,

		/* Opengeslagen schuift het boek op, zodat voorkant en titelpagina samen in het midden staan. */
		setOpen(open) {
			const eased = open * open * (3 - 2 * open);
			hinge.rotation.y = -eased * Math.PI * 0.92;
			group.position.x = eased * W * 0.48;
		},
	};
}
