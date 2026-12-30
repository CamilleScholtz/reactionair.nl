import * as params from '@params';

import Alpine from 'alpinejs';
import persist from '@alpinejs/persist';
import mask from '@alpinejs/mask';
import collapse from '@alpinejs/collapse';
import anchor from '@alpinejs/anchor'
import focus from '@alpinejs/focus'

import wavesurfer from 'wavesurfer.js';
import currency from 'currency.js';

import { initTilt } from './book-tilt.js';

initTilt();

Alpine.plugin(persist);
Alpine.plugin(mask);
Alpine.plugin(collapse);
Alpine.plugin(anchor);
Alpine.plugin(focus);

document.addEventListener('alpine:init', async () => {
	Alpine.store('mobile', window.matchMedia('(max-width: 1024px)'));

	Alpine.store('wavesurfer', wavesurfer);

	/* De Merchantmeister storefront-API. Fouten komen als problem+json; `message` maakt er
	   een leesbare melding van. */
	Alpine.store('shop', {
		async request(method, path, body = null, headers = {}) {
			const response = await fetch(params.shop.api + path, {
				method:  method,
				headers: {
					'Accept':     'application/json',
					'X-Site-Key': params.shop.key,
					...(body ? { 'Content-Type': 'application/json' } : {}),
					...headers,
				},
				body: body ? JSON.stringify(body) : undefined,
			});

			const data = await response.json().catch(() => null);

			if (!response.ok) {
				const error  = new Error(data?.detail || response.statusText);
				error.status = response.status;
				error.data   = data || {};

				throw error;
			}

			return data;
		},

		message(error) {
			const errors = Object.values(error?.data?.errors || {}).flat();

			return errors[0] || error?.data?.detail || 'Er is een fout opgetreden.';
		},

		/* Statistieken voor de winkel (productweergaven, winkelwagen). Mag stil mislukken. */
		track(type, data = {}) {
			fetch(params.shop.api + '/events', {
				method:    'POST',
				keepalive: true,
				headers:   {
					'Content-Type': 'application/json',
					'X-Site-Key':   params.shop.key,
				},
				body: JSON.stringify({
					cart_token: Alpine.store('cart').token || undefined,
					events:     [{
						type:     type,
						url:      window.location.href,
						referrer: document.referrer || undefined,
						...data,
					}],
				}),
			}).catch(() => {});
		},
	});

	/* De winkelwagen. `contents` is een lokale spiegel van de regels voor een directe
	   weergave; de wagen zelf (prijzen, verzending, totalen) staat in de API onder `token`. */
	Alpine.store('cart', {
		contents: Alpine.$persist([]).as('cart'),
		token:    Alpine.$persist(null).as('cart-token'),

		remote:  null,
		rates:   [],
		order:   null,
		error:   '',
		pending: 0,
		queue:   Promise.resolve(),

		init() {
			/* Regels uit de oude winkel hebben numerieke variant-ids. */
			if (this.contents.some((i) => typeof i.variant !== 'string')) {
				this.contents = this.contents.filter((i) => typeof i.variant === 'string');
				this.token    = null;
			}
		},

		currency(value) {
			return currency(value, {
				symbol:    '€ ',
				decimal:   '.',
				separator: ' ',
			});
		},

		find(variant) {
			return this.contents.find((i) => i.variant === variant);
		},

		lines() {
			return this.contents.map((i) => ({ variant_id: i.variant, quantity: i.quantity }));
		},

		/* Wijzigingen gaan een voor een naar de API, in de volgorde waarin ze gedaan zijn. */
		enqueue(task) {
			this.pending++;
			this.error = '';

			this.queue = this.queue
				.then(() => task())
				.catch((error) => {
					this.error = Alpine.store('shop').message(error);
				})
				.finally(() => {
					this.pending--;
				});

			return this.queue;
		},

		apply(cart) {
			this.token  = cart.token;
			this.remote = cart;

			cart.lines.forEach((line) => {
				const current = this.find(line.variant_id);
				if (current) {
					current.price = line.unit_price;
				}
			});
		},

		/* Een onbekende, verlopen of al afgerekende wagen: begin opnieuw. */
		expired(error) {
			const code = error.data?.code;

			return ['cart_not_found', 'cart_closed'].includes(code)
				|| error.status === 410
				|| (error.status === 404 && !code);
		},

		/* Een regel die niet (meer) te koop is of te weinig voorraad heeft: pas de spiegel aan. */
		unavailable(error) {
			const variant = error.data?.variant_id;
			const current = variant && this.find(variant);
			if (!current) {
				return false;
			}

			if (error.data.code === 'out_of_stock' && error.data.available > 0) {
				current.quantity = error.data.available;
			} else {
				this.contents = this.contents.filter((i) => i.variant !== variant);
			}

			this.error = Alpine.store('shop').message(error);

			return true;
		},

		/* Zet alle regels van de spiegel in de API, en maak zo nodig een nieuwe wagen. */
		async replace() {
			const shop = Alpine.store('shop');

			for (let attempt = 0; attempt < 10; attempt++) {
				try {
					if (!this.token) {
						if (!this.contents.length) {
							this.remote = null;
							return;
						}

						return this.apply(await shop.request('POST', '/carts', { lines: this.lines() }));
					}

					return this.apply(await shop.request('PUT', `/carts/${this.token}/lines`, { lines: this.lines() }));
				} catch (error) {
					if (this.expired(error)) {
						this.token = null;
						continue;
					}

					if (this.unavailable(error)) {
						continue;
					}

					throw error;
				}
			}
		},

		/* Een gewijzigde regel; waar verzendopties getoond worden, worden die bijgewerkt. */
		async change(variant) {
			await this.push(variant);

			if (this.rates.length) {
				await this.shipping();
			}
		},

		/* Breng één variant in de API op het aantal van de spiegel. */
		async push(variant) {
			if (!this.token || !this.remote) {
				return this.replace();
			}

			const shop     = Alpine.store('shop');
			const quantity = this.find(variant)?.quantity || 0;
			const line     = this.remote.lines.find((l) => l.variant_id === variant);

			try {
				if (!line && quantity > 0) {
					this.apply(await shop.request('POST', `/carts/${this.token}/lines`, { variant_id: variant, quantity: quantity }));
				} else if (line && quantity === 0) {
					this.apply(await shop.request('DELETE', `/carts/${this.token}/lines/${line.id}`));
				} else if (line && line.quantity !== quantity) {
					this.apply(await shop.request('PATCH', `/carts/${this.token}/lines/${line.id}`, { quantity: quantity }));
				}
			} catch (error) {
				if (this.expired(error)) {
					this.token = null;
					return this.replace();
				}

				if (this.unavailable(error) || error.data?.code === 'line_not_found') {
					return this.replace();
				}

				throw error;
			}
		},

		/* De wagen opnieuw ophalen; wijkt hij af van de spiegel, dan wint de spiegel. Daarna de
		   verzendopties, voor de levertijd in het overzicht. */
		refresh() {
			return this.enqueue(async () => {
				await this.sync();
				await this.shipping();
			});
		},

		async sync() {
			if (!this.token) {
				return this.replace();
			}

			try {
				const cart = await Alpine.store('shop').request('GET', `/carts/${this.token}`);
				const same = cart.lines.length === this.contents.length
					&& cart.lines.every((l) => this.find(l.variant_id)?.quantity === l.quantity);

				if (cart.status !== 'active') {
					this.token = null;
					return this.replace();
				}

				if (!same) {
					this.remote = cart;
					return this.replace();
				}

				this.apply(cart);
			} catch (error) {
				if (this.expired(error)) {
					this.token = null;
					return this.replace();
				}

				throw error;
			}
		},

		/* Verzendopties. Zonder adres een indicatie voor Nederland (de goedkoopste optie staat
		   dan in het overzicht); met adres de echte opties, en zonder gekozen optie wordt de
		   goedkoopste gekozen. Is er al een optie gekozen, dan is een nieuwe vraag alleen nodig
		   om te kunnen kiezen (`choose`, op de afrekenpagina). */
		async shipping(choose = false) {
			if (!this.token || !this.remote?.lines.length) {
				this.rates = [];
				return;
			}

			const address = this.remote.shipping_address;
			const chosen  = this.remote.shipping_rate?.id;

			if (address && chosen && !choose) {
				return;
			}

			const shop  = Alpine.store('shop');
			const query = address ? '' : '?country=NL';
			this.rates  = (await shop.request('GET', `/carts/${this.token}/shipping-rates${query}`)).data;

			if (address && this.rates.length && !this.rates.some((r) => r.id === chosen)) {
				await this.rate(this.rates[0].id);
			}
		},

		async rate(id) {
			this.apply(await Alpine.store('shop').request('PUT', `/carts/${this.token}/shipping-rate`, { rate_id: id }));
		},

		/* Bedragen voor het overzicht: van de API zodra die bij is, anders uit de spiegel. */
		get summary() {
			if (this.order) {
				const totals = this.order.totals;

				return {
					items:    this.currency(totals.subtotal),
					discount: this.currency(totals.discount),
					shipping: this.currency(totals.shipping),
					total:    this.currency(totals.total),
					estimate: null,
				};
			}

			let items = this.currency(0);
			this.contents.forEach((i) => {
				items = items.add(this.currency(i.price).multiply(i.quantity));
			});

			if (!this.remote || this.pending) {
				return { items: items, discount: this.currency(0), shipping: null, total: items, estimate: null };
			}

			const totals = this.remote.totals;
			const rate   = this.remote.shipping_rate;

			if (rate) {
				return {
					items:    this.currency(totals.subtotal),
					discount: this.currency(totals.discount),
					shipping: this.currency(totals.shipping),
					total:    this.currency(totals.total),
					estimate: rate.delivery_estimate,
				};
			}

			/* Nog geen adres: de goedkoopste optie als indicatie bij het totaal. */
			const cheapest = this.remote.shipping_address ? null : this.rates[0];

			return {
				items:    this.currency(totals.subtotal),
				discount: this.currency(totals.discount),
				shipping: cheapest ? this.currency(cheapest.price) : null,
				total:    cheapest ? this.currency(totals.total).add(cheapest.price) : this.currency(totals.total),
				estimate: cheapest ? cheapest.delivery_estimate : null,
			};
		},

		add(variant, price) {
			const current = this.find(variant);

			if (current) {
				current.quantity++;
			} else {
				this.contents.push({
					variant:  variant,
					quantity: 1,
					price:    price,
				});
			}

			Alpine.store('shop').track('add_to_cart', { variant_id: variant, quantity: 1 });

			return this.enqueue(() => this.change(variant));
		},

		remove(variant) {
			const current = this.find(variant);

			if (current) {
				current.quantity--;
				if (current.quantity === 0) {
					this.contents = this.contents.filter((i) => i.variant !== variant);
				}

				Alpine.store('shop').track('remove_from_cart', { variant_id: variant, quantity: 1 });
			}

			return this.enqueue(() => this.change(variant));
		},

		set(variant, quantity) {
			quantity = Math.max(parseInt(quantity) || 0, 0);

			const current = this.find(variant);
			if (!current) {
				return;
			}

			if (quantity === 0) {
				this.contents = this.contents.filter((i) => i.variant !== variant);
			} else {
				current.quantity = quantity;
			}

			return this.enqueue(() => this.change(variant));
		},

		/* Na een geslaagde betaling. */
		clear() {
			this.contents = [];
			this.token    = null;
			this.remote   = null;
			this.rates    = [];
			this.order    = null;
		},
	});
});

Alpine.start();

/* Donker/lichte modus. Een inline-script in <head> zet de bewaarde
   `data-theme` al vóór de CSS; zonder attribuut volgt het thema het systeem. */
const themeToggles = document.querySelectorAll('.theme-toggle');
const themes = ['auto', 'light', 'dark'];
const themeLabels = {
	auto:  'Automatische modus actief; lichte modus inschakelen',
	light: 'Lichte modus actief; donkere modus inschakelen',
	dark:  'Donkere modus actief; automatische modus inschakelen',
};

function currentTheme() {
	return document.documentElement.getAttribute('data-theme') || 'auto';
}

function syncThemeToggles() {
	const label = themeLabels[currentTheme()];

	themeToggles.forEach(function (toggle) {
		toggle.setAttribute('aria-label', label);
		toggle.setAttribute('title', label);
	});
}

themeToggles.forEach(function (toggle) {
	toggle.addEventListener('click', function () {
		const current = currentTheme();
		const next = themes[(themes.indexOf(current) + 1) % themes.length];

		if (next === 'auto') {
			document.documentElement.removeAttribute('data-theme');
		} else {
			document.documentElement.setAttribute('data-theme', next);
		}

		try {
			if (next === 'auto') {
				localStorage.removeItem('theme');
			} else {
				localStorage.setItem('theme', next);
			}
		} catch (e) {
			/* Privémodus e.d.: de keuze geldt dan alleen voor deze pagina. */
		}

		syncThemeToggles();
	});
});

syncThemeToggles();
