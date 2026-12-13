import { URLParamsProvider, URL_PARAMS_HISTORY_UPDATE_DELAY } from './URLParamsProvider';

jest.mock(
	'@appbaseio/reactivecore/lib/actions',
	() => ({
		setHeaders: jest.fn(() => ({ type: 'SET_HEADERS' })),
		setValue: jest.fn(() => ({ type: 'SET_VALUE' })),
	}),
	{ virtual: true },
);

jest.mock(
	'@appbaseio/reactivecore/lib/utils/types',
	() => {
		const validator = () => null;
		validator.isRequired = validator;
		const types = {
			func: validator,
			selectedValues: validator,
			children: validator,
			string: validator,
			headers: validator,
			style: validator,
		};
		return { __esModule: true, default: types };
	},
	{ virtual: true },
);

jest.mock(
	'@appbaseio/reactivecore/lib/utils/helper',
	() => ({
		isEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b),
	}),
	{ virtual: true },
);

jest.mock('../../utils', () => ({
	connect: () => component => component,
}));

jest.mock('../../styles/Base', () => {
	const ReactMock = require('react'); // eslint-disable-line global-require
	const Base = props => ReactMock.createElement('div', null, props.children);
	return { __esModule: true, default: Base };
});

const advanceTimers = (ms) => {
	if (typeof jest.advanceTimersByTime === 'function') {
		jest.advanceTimersByTime(ms);
	} else {
		// Jest < 22
		jest.runTimersToTime(ms); // eslint-disable-line
	}
};

const selectedValue = value => ({
	q: { value, URLParams: true },
});

// Drive the unconnected component through its lifecycle directly. This
// keeps the test synchronous and independent of React's scheduler, which
// fake timers would otherwise interfere with.
const createProvider = (selectedValues) => {
	const props = {
		selectedValues,
		setValue: jest.fn(),
		setHeaders: jest.fn(),
	};
	const instance = new URLParamsProvider(props);
	instance.componentDidMount();
	return instance;
};

const updateProvider = (instance, selectedValues) => {
	const prevProps = instance.props;
	Object.assign(instance, { props: { ...prevProps, selectedValues } });
	instance.componentDidUpdate(prevProps);
};

describe('URLParamsProvider history updates', () => {
	let pushStateSpy;
	let provider;

	beforeEach(() => {
		jest.useFakeTimers();
		window.history.replaceState({}, '', '/');
		pushStateSpy = jest.spyOn(window.history, 'pushState');
	});

	afterEach(() => {
		if (provider) {
			provider.componentWillUnmount();
			provider = null;
		}
		jest.clearAllTimers();
		jest.useRealTimers();
		pushStateSpy.mockRestore();
		window.onpopstate = null;
		window.history.replaceState({}, '', '/');
	});

	it('coalesces rapid typing into a single history entry', () => {
		provider = createProvider({});

		// Typing "cheese" one character at a time, without pausing long
		// enough for the debounce window to elapse.
		updateProvider(provider, selectedValue('c'));
		updateProvider(provider, selectedValue('ch'));
		updateProvider(provider, selectedValue('che'));
		updateProvider(provider, selectedValue('cheese'));

		expect(pushStateSpy).not.toHaveBeenCalled();

		advanceTimers(URL_PARAMS_HISTORY_UPDATE_DELAY);

		expect(pushStateSpy).toHaveBeenCalledTimes(1);
		expect(decodeURIComponent(window.location.search)).toContain('"cheese"');
	});

	it('creates separate history entries for changes separated by the debounce delay', () => {
		provider = createProvider({});

		updateProvider(provider, selectedValue('c'));
		advanceTimers(URL_PARAMS_HISTORY_UPDATE_DELAY);
		expect(pushStateSpy).toHaveBeenCalledTimes(1);

		updateProvider(provider, selectedValue('cheese'));
		advanceTimers(URL_PARAMS_HISTORY_UPDATE_DELAY);

		expect(pushStateSpy).toHaveBeenCalledTimes(2);
		expect(decodeURIComponent(window.location.search)).toContain('"cheese"');
	});

	it('does not push a duplicate entry when a burst ends where it started', () => {
		provider = createProvider({});

		updateProvider(provider, selectedValue('c'));
		updateProvider(provider, selectedValue(''));

		advanceTimers(URL_PARAMS_HISTORY_UPDATE_DELAY);

		expect(pushStateSpy).not.toHaveBeenCalled();
		expect(window.location.search).toBe('');
	});

	it('cancels a pending history push on popstate', () => {
		provider = createProvider({});

		updateProvider(provider, selectedValue('c'));
		// Simulate pressing the back button before the debounce fires.
		window.onpopstate();
		advanceTimers(URL_PARAMS_HISTORY_UPDATE_DELAY * 2);

		expect(pushStateSpy).not.toHaveBeenCalled();
	});
});
