import React from 'react';
import renderer, { act } from 'react-test-renderer';
import DateRange from './DateRange';
import ReactiveBase from '../basic/ReactiveBase';

const RealDate = Date;
const DATE_ONLY_STRING = /^\d{4}-\d{2}-\d{2}$/;

// `new Date('YYYY-MM-DD')` is parsed as UTC midnight. In a timezone behind
// UTC (e.g. America/New_York) that instant falls on the previous local day.
// Emulate that here so the tests don't depend on the TZ of the machine
// running them: date-only strings resolve to 19:00 local time on the previous
// day, which is UTC midnight as seen from UTC-5.
function DateBehindUTC(...args) {
	if (args.length === 1 && typeof args[0] === 'string' && DATE_ONLY_STRING.test(args[0])) {
		const [year, month, day] = args[0].split('-').map(Number);
		return new RealDate(year, month - 1, day - 1, 19);
	}
	return new RealDate(...args);
}
DateBehindUTC.prototype = RealDate.prototype;
DateBehindUTC.now = RealDate.now;
DateBehindUTC.parse = RealDate.parse;
DateBehindUTC.UTC = RealDate.UTC;

const getInputValue = (tree, componentId, position) =>
	tree.root.find(node =>
		node.type === 'input' && node.props['aria-label'] === `${componentId}-${position}-input`)
		.props.value;

const renderDateRange = (props, baseProps = {}) => {
	let tree;
	act(() => {
		tree = renderer.create(
			<ReactiveBase
				app="test"
				url="https://a03a1cb71321:75b6603d-9456-4a5a-af6b-a487b309eb61@localhost:800"
				{...baseProps}
			>
				<DateRange componentId="date" dataField="date" {...props} />
			</ReactiveBase>,
		);
	});
	return tree;
};

describe('DateRange in a timezone behind UTC', () => {
	beforeEach(() => {
		global.Date = DateBehindUTC;
	});

	afterEach(() => {
		global.Date = RealDate;
	});

	it('should select a range without shifting it to earlier days', () => {
		const ref = React.createRef();
		const onValueChange = jest.fn();
		const tree = renderDateRange({ ref, onValueChange });

		act(() => {
			// react-day-picker hands out dates at 12:00 local time
			ref.current.handleDateChange({
				start: new Date(2023, 10, 9, 12),
				end: new Date(2023, 10, 15, 12),
			});
		});

		expect(onValueChange.mock.calls).toEqual([[{ start: '2023-11-09', end: '2023-11-15' }]]);
		expect(getInputValue(tree, 'date', 'start')).toBe('2023-11-09');
		expect(getInputValue(tree, 'date', 'end')).toBe('2023-11-15');
	});

	it('should restore a range from the URL params', () => {
		const onValueChange = jest.fn();
		const searchParams = `?date=${encodeURIComponent(JSON.stringify(['2023-11-09', '2023-11-15']))}`;
		const tree = renderDateRange(
			{ URLParams: true, onValueChange },
			{ getSearchParams: () => searchParams },
		);

		expect(onValueChange.mock.calls).toEqual([[{ start: '2023-11-09', end: '2023-11-15' }]]);
		expect(getInputValue(tree, 'date', 'start')).toBe('2023-11-09');
		expect(getInputValue(tree, 'date', 'end')).toBe('2023-11-15');
	});

	it('should render a date string defaultValue on the same day', () => {
		const onValueChange = jest.fn();
		const tree = renderDateRange({
			defaultValue: { start: '2023-11-09', end: '2023-11-15' },
			onValueChange,
		});

		expect(onValueChange.mock.calls).toEqual([[{ start: '2023-11-09', end: '2023-11-15' }]]);
		expect(getInputValue(tree, 'date', 'start')).toBe('2023-11-09');
		expect(getInputValue(tree, 'date', 'end')).toBe('2023-11-15');
	});

	it('should render a Date object defaultValue on the same day', () => {
		const onValueChange = jest.fn();
		const tree = renderDateRange({
			defaultValue: { start: new Date(2023, 10, 9), end: new Date(2023, 10, 15) },
			onValueChange,
		});

		expect(onValueChange.mock.calls).toEqual([[{ start: '2023-11-09', end: '2023-11-15' }]]);
		expect(getInputValue(tree, 'date', 'start')).toBe('2023-11-09');
		expect(getInputValue(tree, 'date', 'end')).toBe('2023-11-15');
	});
});
