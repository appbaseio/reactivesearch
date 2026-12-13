import { Actions, helper } from '@appbaseio/reactivecore';
import VueTypes from 'vue-types';

import { connect } from '../utils/index';
import types from '../utils/vueTypes';
import Base from '../styles/Base';

const { setHeaders, setValue } = Actions;
const { isEqual } = helper;

// History entries are written on a trailing debounce. Typing a word (or
// dragging a slider) produces a change per keystroke/frame; writing each
// one with `pushState` floods the browser history, so pressing the back
// button only rewinds a single character at a time. Coalescing changes
// that arrive within this window into a single history entry means a
// burst of typing creates one entry with the final value, and the back
// button returns to the state from before the burst started.
export const URL_PARAMS_HISTORY_UPDATE_DELAY = 500;

const URLParamsProvider = {
	name: 'URLParamsProvider',

	props: {
		className: types.string,
		headers: types.headers,
		getSearchParams: types.func,
		setSearchParams: types.func,
		as: VueTypes.string.def('div'),
		userThemeProp: VueTypes.oneOf([VueTypes.bool, VueTypes.object.def({})]),
	},
	mounted() {
		this.init();

		window.onpopstate = () => {
			// A pending debounced push must not fire after navigation,
			// otherwise it would overwrite the entry just navigated to.
			this.clearPendingHistoryPush();
			this.init();
			const activeComponents = Array.from(this.params.keys());
			// remove inactive components from selectedValues
			Object.keys(this.currentSelectedState)
				.filter((item) => !activeComponents.includes(item))
				.forEach((component) => {
					this.setValue(
						component,
						null,
						undefined,
						undefined,
						undefined,
						undefined,
						undefined,
						undefined,
						'URL',
					);
				});
			// update active components in selectedValues
			Array.from(this.params.entries()).forEach((item) => {
				try {
					const [component, value] = item;
					const { label, showFilter, URLParams } = this.selectedValues[component] || {
						label: component,
					};
					this.setValue(
						component,
						JSON.parse(value),
						label,
						showFilter,
						URLParams,
						undefined,
						undefined,
						undefined,
						'URL',
					);
				} catch (e) {
					// Do not set value if JSON parsing fails.
				}
			});
		};
	},
	beforeUnmount() {
		this.clearPendingHistoryPush();
	},
	beforeDestroy() {
		this.clearPendingHistoryPush();
	},
	watch: {
		$route() {
			// this ensures the url params change are handled
			// when the url changes, which enables us to
			// make `onpopstate` event handler work with history.pushState updates
			this.checkForURLParamsChange();
		},
		selectedValues(newVal, oldVal) {
			if (!isEqual(newVal, oldVal)) {
				// While a debounced history push is pending, `window.location`
				// still holds the previous URL. Rebuilding `this.params` from
				// it would drop the changes accumulated in the pending push,
				// so keep mutating the pending params until it is flushed.
				if (!this.hasPendingHistoryPush) {
					this.searchString = this.$props.getSearchParams
						? this.$props.getSearchParams()
						: window.location.search;
					this.params = new URLSearchParams(this.searchString);
				}
				const currentComponents = Object.keys(newVal);
				const urlComponents = Array.from(this.params.keys());
				let shouldPushHistory = false;
				currentComponents
					.filter((component) => newVal[component].URLParams)
					.forEach((component) => {
						const selectedValues = newVal[component];
						// prevents empty history pollution on initial load
						if (
							this.hasValidValue(newVal[component])
							|| this.hasValidValue(oldVal[component])
						) {
							if (selectedValues.URLParams) {
								if (selectedValues.category) {
									const shouldUpdateHistory = this.setURL(
										component,
										this.getValue({
											category: selectedValues.category,
											value: selectedValues.value,
										}),
									);
									if (shouldUpdateHistory) {
										shouldPushHistory = true;
									}
								} else {
									const shouldUpdateHistory = this.setURL(
										component,
										this.getValue(selectedValues.value),
									);
									if (shouldUpdateHistory) {
										shouldPushHistory = true;
									}
								}
							} else {
								this.params.delete(component);
								shouldPushHistory = true;
							}
						} else if (
							!this.hasValidValue(newVal[component])
							&& urlComponents.includes(component)
						) {
							// doesn't have a valid value, but the url has a (stale) valid value set
							this.params.delete(component);
							shouldPushHistory = true;
						}
					});

				// remove unmounted components
				Object.keys(newVal)
					.filter((component) => !currentComponents.includes(component))
					.forEach((component) => {
						this.params.delete(component);
						shouldPushHistory = true;
					});

				if (!currentComponents.length) {
					Array.from(this.params.keys()).forEach((item) => {
						if (this.searchComponents && this.searchComponents.includes(item)) {
							this.params.delete(item);
							shouldPushHistory = true;
						}
					});
				}

				if (shouldPushHistory) {
					this.schedulePushToHistory();
				}
			}
		},
		headers(newVal, oldVal) {
			if (!isEqual(oldVal, newVal)) {
				this.setHeaders(newVal);
			}
		},
	},
	methods: {
		init() {
			this.searchString = this.$props.getSearchParams
				? this.$props.getSearchParams()
				: window.location.search;
			this.params = new URLSearchParams(this.searchString);
			this.currentSelectedState = this.selectedValues || {};
		},

		checkForURLParamsChange() {
			// we only compare the search string (window.location.search by default)
			// to see if the route has changed (or) not. This handles the following usecase:
			// search on homepage -> route changes -> search results page with same search query
			if (window) {
				const searchString = this.$props.getSearchParams
					? this.$props.getSearchParams()
					: window.location.search;

				if (searchString !== this.searchString) {
					let event;
					if (typeof Event === 'function') {
						event = new Event('popstate');
					} else {
						// Correctly fire popstate event on IE11 to prevent app crash.
						event = document.createEvent('Event');
						event.initEvent('popstate', true, true);
					}

					window.dispatchEvent(event);
				}
			}
		},

		hasValidValue(component) {
			if (!component) return false;
			if (Array.isArray(component.value)) return !!component.value.length;
			return !!component.value;
		},

		getValue(value) {
			if (Array.isArray(value) && value.length) {
				return value.map((item) => this.getValue(item));
			}
			if (value && typeof value === 'object') {
				// TODO: support for NestedList
				if (value.location) return value;
				if (value.category) return value;
				return value.label || value.key || null;
			}
			return value;
		},

		setURL(component, value) {
			if (
				!value
				|| (typeof value === 'string' && value.trim() === '')
				|| (Array.isArray(value) && value.length === 0)
			) {
				this.params.delete(component);
				return true;
			}
			const data = JSON.stringify(value);
			if (data !== this.params.get(component)) {
				this.params.set(component, data);
				return true;
			}
			return false;
		},

		clearPendingHistoryPush() {
			if (this.historyPushTimer) {
				clearTimeout(this.historyPushTimer);
				this.historyPushTimer = null;
			}
			this.hasPendingHistoryPush = false;
		},

		schedulePushToHistory() {
			// Trailing debounce: every new change resets the timer, so a
			// continuous burst of changes (e.g. typing) results in a single
			// history entry carrying the final value.
			this.clearPendingHistoryPush();
			this.hasPendingHistoryPush = true;
			this.historyPushTimer = setTimeout(() => {
				this.historyPushTimer = null;
				this.hasPendingHistoryPush = false;
				this.pushToHistory();
			}, URL_PARAMS_HISTORY_UPDATE_DELAY);
		},

		pushToHistory() {
			this.clearPendingHistoryPush();
			const paramsSting = this.params.toString() ? `?${this.params.toString()}` : '';

			// A burst can end where it started (e.g. typing then deleting
			// the text again before the debounce fires). Pushing the
			// unchanged URL would add a duplicate entry that the back
			// button appears to do nothing on, so skip it. The current
			// params are only a trustworthy comparison when they are read
			// from the same source that history is written to.
			const canReadCurrentParams = !this.$props.setSearchParams || this.$props.getSearchParams;
			if (canReadCurrentParams) {
				const currentSearchParams = this.$props.getSearchParams
					? this.$props.getSearchParams()
					: window.location.search;
				const currentParamsString = new URLSearchParams(currentSearchParams || '').toString();
				const currentParamsSting = currentParamsString ? `?${currentParamsString}` : '';
				if (currentParamsSting === paramsSting) {
					this.init();
					return;
				}
			}

			const base = window.location.href.split('?')[0];
			const newURL = `${base}${paramsSting}`;

			if (this.$props.setSearchParams) {
				this.$props.setSearchParams(newURL);
			} else if (window.history.pushState) {
				window.history.pushState({ path: newURL }, '', newURL);
			}
			this.init();
		},
	},
	render() {
		const children = this.$slots.default();
		return (
			<Base
				as={this.$props.as}
				class={this.$props.className}
				userThemeProp={this.$props.userThemeProp}
			>
				{children}
			</Base>
		);
	},
};

const mapStateToProps = (state) => ({
	selectedValues: state.selectedValues,
	searchComponents: state.components,
});

const mapDispatchtoProps = {
	setHeaders,
	setValue,
};

URLParamsProvider.install = function (Vue) {
	Vue.component(URLParamsProvider.name, URLParamsProvider);
};
export default connect(mapStateToProps, mapDispatchtoProps)(URLParamsProvider);
